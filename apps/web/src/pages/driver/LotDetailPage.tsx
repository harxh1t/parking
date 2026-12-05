import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import type { LiveSlotState, VehicleType } from '@smart-parking/shared';
import { CreditCard, Lock, ShieldAlert } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/api/client';
import { useSocket } from '@/context/SocketContext';
import { formatIstDateTime, formatPaiseToInr } from '@/lib/format';
import { ParkingLotLayout, type ParkingLayoutSlot } from '@/components/ParkingLotLayout';

interface LiveSlot {
  id: string;
  code: string;
  vehicleType: VehicleType;
  status: 'ACTIVE' | 'BLOCKED';
  blockReason: string | null;
  liveState: LiveSlotState;
}

interface LiveMapResponse {
  lotId: string;
  lotName: string;
  windowStart: string;
  windowEnd: string;
  floors: Array<{
    id: string;
    name: string;
    levelOrder: number;
    slots: LiveSlot[];
  }>;
}

interface Vehicle {
  id: string;
  plateNumber: string;
  type: VehicleType;
}

interface QuoteResponse {
  lotId: string;
  slotId: string;
  vehicleType: VehicleType;
  billableHours: number;
  hourlyRatePaise: number;
  dailyCapPaise: number;
  amountPaise: number;
  rules: {
    paymentHoldMinutes: number;
    noShowReleaseMinutes: number;
    earlyCheckInMinutes: number;
    freeCancelMinutes: number;
    checkoutGraceMinutes: number;
    overstayMultiplier: number;
  };
}

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function LotDetailPage() {
  const { lotId } = useParams<{ lotId: string }>();
  const { subscribeLot } = useSocket();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [startLocal, setStartLocal] = useState(() => toLocalInputValue(new Date(Date.now() + 10 * 60_000)));
  const [endLocal, setEndLocal] = useState(() => toLocalInputValue(new Date(Date.now() + 130 * 60_000)));
  const [selectedFloorId, setSelectedFloorId] = useState<string>('');
  const [selectedSlot, setSelectedSlot] = useState<LiveSlot | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [waitlistType, setWaitlistType] = useState<VehicleType>('FOUR_WHEELER');
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [waitlistMsg, setWaitlistMsg] = useState<string | null>(null);

  const startIso = new Date(startLocal).toISOString();
  const endIso = new Date(endLocal).toISOString();

  const { data: liveMap, isLoading } = useQuery({
    queryKey: ['lot-live', lotId, startIso, endIso],
    queryFn: () =>
      apiRequest<LiveMapResponse>(
        `/lots/${lotId}/slots/live?startTime=${encodeURIComponent(startIso)}&endTime=${encodeURIComponent(endIso)}`,
      ),
    enabled: Boolean(lotId),
  });

  const { data: vehicles } = useQuery({
    queryKey: ['vehicles'],
    queryFn: () => apiRequest<Vehicle[]>('/vehicles'),
  });

  useEffect(() => {
    if (!lotId) return;
    return subscribeLot(lotId, () => {
      queryClient.invalidateQueries({ queryKey: ['lot-live', lotId] });
    });
  }, [lotId, subscribeLot, queryClient]);

  useEffect(() => {
    if (liveMap?.floors.length && !selectedFloorId) {
      setSelectedFloorId(liveMap.floors[0]!.id);
    }
  }, [liveMap, selectedFloorId]);

  const quoteMut = useMutation({
    mutationFn: (params: { slotId: string; vehicleId: string }) =>
      apiRequest<QuoteResponse>('/bookings/quote', {
        method: 'POST',
        body: JSON.stringify({
          lotId,
          slotId: params.slotId,
          vehicleId: params.vehicleId,
          startTime: startIso,
          endTime: endIso,
        }),
      }),
    onSuccess: (data) => {
      setErrorMsg(null);
      setQuote(data);
    },
    onError: (err) => {
      setQuote(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to quote slot');
    },
  });

  const bookAndPayMut = useMutation({
    mutationFn: async () => {
      if (!selectedSlot || !selectedVehicleId) throw new Error('Select slot and vehicle');
      const booking = await apiRequest<{ id: string }>('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          lotId,
          slotId: selectedSlot.id,
          vehicleId: selectedVehicleId,
          startTime: startIso,
          endTime: endIso,
        }),
      });

      const orderRes = await apiRequest<{
        payment: { id: string; providerOrderId: string };
        mockMode: boolean;
      }>('/payments/orders', {
        method: 'POST',
        body: JSON.stringify({ bookingId: booking.id, purpose: 'BOOKING' }),
      });

      if (orderRes.mockMode) {
        await apiRequest('/payments/verify', {
          method: 'POST',
          body: JSON.stringify({
            paymentId: orderRes.payment.id,
            razorpayOrderId: orderRes.payment.providerOrderId,
            razorpayPaymentId: `mock_pay_${Date.now()}`,
            razorpaySignature: 'mock_signature',
          }),
        });
      }

      return booking;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['lot-live', lotId] });
      navigate('/driver/bookings');
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Booking failed');
    },
  });

  const waitlistMut = useMutation({
    mutationFn: (vt: VehicleType) =>
      apiRequest('/waitlist', {
        method: 'POST',
        body: JSON.stringify({
          lotId,
          vehicleType: vt,
          desiredStart: startIso,
          desiredEnd: endIso,
        }),
      }),
    onSuccess: () => {
      setWaitlistMsg('Added to waitlist! You will be notified if a compatible slot frees up.');
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Could not join waitlist');
    },
  });

  const activeFloor = liveMap?.floors.find((f) => f.id === selectedFloorId) ?? liveMap?.floors[0];

  const handleSelectSlot = (slot: ParkingLayoutSlot) => {
    if (slot.liveState !== 'FREE') return;
    setSelectedSlot(slot);
    setQuote(null);
    setErrorMsg(null);
    const compatible = (vehicles ?? []).filter((v) => v.type === slot.vehicleType);
    if (compatible[0]) {
      setSelectedVehicleId(compatible[0].id);
      quoteMut.mutate({ slotId: slot.id, vehicleId: compatible[0].id });
    } else {
      setSelectedVehicleId('');
    }
  };

  const hasFreeSlots = activeFloor?.slots.some((s) => s.liveState === 'FREE') ?? false;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{liveMap?.lotName ?? 'Parking Lot'}</h1>
        <p className="mt-1 text-sm text-slate-600">
          Select your time window and click a free slot to see pricing and rules.
        </p>
      </div>

      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2">
        <div>
          <label htmlFor="startLocal" className="block text-xs font-medium text-slate-700">
            Arrival (IST)
          </label>
          <input
            id="startLocal"
            type="datetime-local"
            value={startLocal}
            onChange={(e) => setStartLocal(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="endLocal" className="block text-xs font-medium text-slate-700">
            Departure (IST)
          </label>
          <input
            id="endLocal"
            type="datetime-local"
            value={endLocal}
            onChange={(e) => setEndLocal(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      {waitlistMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {waitlistMsg}
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Loading live slot map...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Parking floors">
              {liveMap?.floors.map((floor) => (
                <button
                  key={floor.id}
                  type="button"
                  role="tab"
                  aria-selected={activeFloor?.id === floor.id}
                  onClick={() => setSelectedFloorId(floor.id)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                    activeFloor?.id === floor.id
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {floor.name}
                </button>
              ))}
            </div>

            <div className="space-y-4">
              <ParkingLotLayout
                slots={(activeFloor?.slots ?? []) as ParkingLayoutSlot[]}
                mode="driver"
                selectedSlotId={selectedSlot?.id}
                onSelectSlot={handleSelectSlot}
              />

              {!hasFreeSlots && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <span className="text-xs font-medium text-amber-900">
                    Floor full for this window? Join the waitlist for an automatic 10-min offer.
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Waitlist vehicle type"
                      value={waitlistType}
                      onChange={(e) => setWaitlistType(e.target.value as VehicleType)}
                      className="rounded border border-amber-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value="TWO_WHEELER">2W</option>
                      <option value="FOUR_WHEELER">4W</option>
                      <option value="EV">EV</option>
                      <option value="HEAVY">Heavy</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => waitlistMut.mutate(waitlistType)}
                      className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      Join Waitlist
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Booking Summary</h2>
            {!selectedSlot ? (
              <p className="mt-2 text-sm text-slate-500">
                Select a <strong>Free</strong> slot from the map to preview pricing and rules.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="rounded-lg bg-slate-50 p-3 text-sm">
                  <div className="font-semibold text-slate-900">
                    Slot {selectedSlot.code} ({selectedSlot.vehicleType.replace('_', ' ')})
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    {formatIstDateTime(startIso)} → {formatIstDateTime(endIso)}
                  </div>
                </div>

                <div>
                  <label htmlFor="vehicleSelect" className="block text-xs font-medium text-slate-700">
                    Select compatible vehicle
                  </label>
                  <select
                    id="vehicleSelect"
                    value={selectedVehicleId}
                    onChange={(e) => {
                      setSelectedVehicleId(e.target.value);
                      if (e.target.value) {
                        quoteMut.mutate({ slotId: selectedSlot.id, vehicleId: e.target.value });
                      }
                    }}
                    className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">-- Choose vehicle --</option>
                    {(vehicles ?? [])
                      .filter((v) => v.type === selectedSlot.vehicleType)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plateNumber}
                        </option>
                      ))}
                  </select>
                  {(vehicles ?? []).filter((v) => v.type === selectedSlot.vehicleType).length ===
                    0 && (
                    <p className="mt-1.5 text-xs text-amber-700">
                      No {selectedSlot.vehicleType.replace('_', ' ')} vehicle found. Add one in{' '}
                      <button
                        type="button"
                        onClick={() => navigate('/driver/vehicles')}
                        className="font-semibold underline"
                      >
                        My Vehicles
                      </button>
                      .
                    </p>
                  )}
                </div>

                {quote && (
                  <div className="space-y-3 border-t border-slate-200 pt-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        Duration ({quote.billableHours} hr billed)
                      </span>
                      <span className="font-semibold text-slate-900">
                        {formatPaiseToInr(quote.amountPaise)}
                      </span>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
                      <div className="flex items-center gap-1 font-semibold text-slate-900">
                        <ShieldAlert className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                        <span>Lot Rules</span>
                      </div>
                      <p>• Payment hold: {quote.rules.paymentHoldMinutes} minutes</p>
                      <p>• No-show release: {quote.rules.noShowReleaseMinutes} mins after start (no refund)</p>
                      <p>
                        • Cancellation: 100% refund ≥ {quote.rules.freeCancelMinutes} mins before
                        start, else 50%
                      </p>
                      <p>
                        • Checkout grace: {quote.rules.checkoutGraceMinutes} mins, then{' '}
                        {quote.rules.overstayMultiplier}× hourly rate
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={bookAndPayMut.isPending}
                      onClick={() => bookAndPayMut.mutate()}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      <CreditCard className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {bookAndPayMut.isPending
                          ? 'Processing...'
                          : `Book & Pay ${formatPaiseToInr(quote.amountPaise)}`}
                      </span>
                    </button>
                    <p className="flex items-center justify-center gap-1 text-[11px] text-slate-500">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      <span>Server-calculated price · Mock/Razorpay test mode</span>
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
