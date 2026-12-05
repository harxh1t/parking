import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { VEHICLE_TYPES, type LiveSlotState, type VehicleType } from '@smart-parking/shared';
import { UserPlus, CheckCircle2 } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/api/client';

interface AssignedLot {
  id: string;
  name: string;
  area: string;
}

interface LiveMap {
  floors: Array<{
    id: string;
    name: string;
    slots: Array<{ id: string; code: string; vehicleType: VehicleType; liveState: LiveSlotState }>;
  }>;
}

export function WalkInPage() {
  const queryClient = useQueryClient();
  const [lotId, setLotId] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('FOUR_WHEELER');
  const [walkInPlate, setWalkInPlate] = useState('');
  const [durationHours, setDurationHours] = useState(2);
  const [slotId, setSlotId] = useState('');
  const [collectCashNow, setCollectCashNow] = useState(true);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: lots } = useQuery({
    queryKey: ['my-lots'],
    queryFn: () => apiRequest<AssignedLot[]>('/lots/mine'),
  });

  useEffect(() => {
    if (lots?.length && !lotId) setLotId(lots[0]!.id);
  }, [lots, lotId]);

  const nowIso = new Date().toISOString();
  const endIso = new Date(Date.now() + durationHours * 60 * 60 * 1000).toISOString();

  const { data: liveMap } = useQuery({
    queryKey: ['walkin-live', lotId, durationHours],
    queryFn: () =>
      apiRequest<LiveMap>(
        `/lots/${lotId}/slots/live?startTime=${encodeURIComponent(nowIso)}&endTime=${encodeURIComponent(endIso)}`,
      ),
    enabled: Boolean(lotId),
  });

  const freeSlots =
    liveMap?.floors.flatMap((f) =>
      f.slots
        .filter((s) => s.liveState === 'FREE' && s.vehicleType === vehicleType)
        .map((s) => ({ ...s, floorName: f.name })),
    ) ?? [];

  useEffect(() => {
    if (freeSlots.length && !freeSlots.some((s) => s.id === slotId)) {
      setSlotId(freeSlots[0]!.id);
    } else if (!freeSlots.length) {
      setSlotId('');
    }
  }, [freeSlots, slotId]);

  const walkInMut = useMutation({
    mutationFn: () =>
      apiRequest('/gate/walk-in', {
        method: 'POST',
        body: JSON.stringify({
          lotId,
          slotId,
          vehicleType,
          walkInPlate: walkInPlate.trim().toUpperCase(),
          durationHours,
          collectCashNow,
        }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setSuccessMsg(`Walk-in checked in for ${walkInPlate.toUpperCase()}`);
      setWalkInPlate('');
      queryClient.invalidateQueries({ queryKey: ['walkin-live', lotId] });
    },
    onError: (err) => {
      setSuccessMsg(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Walk-in failed');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Walk-In Check-In</h1>
        <p className="mt-1 text-sm text-slate-600">
          Assign a compatible free slot that has no overlapping online bookings during the stay.
        </p>
      </div>

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          walkInMut.mutate();
        }}
        className="max-w-xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div>
          <label htmlFor="walkInLot" className="block text-xs font-medium text-slate-700">
            Parking Lot
          </label>
          <select
            id="walkInLot"
            value={lotId}
            onChange={(e) => setLotId(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {lots?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.area})
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="walkInType" className="block text-xs font-medium text-slate-700">
              Vehicle Type
            </label>
            <select
              id="walkInType"
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value as VehicleType)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {VEHICLE_TYPES.map((vt) => (
                <option key={vt} value={vt}>
                  {vt.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="walkInDuration" className="block text-xs font-medium text-slate-700">
              Estimated Stay (hours)
            </label>
            <input
              id="walkInDuration"
              type="number"
              min={1}
              max={24}
              value={durationHours}
              onChange={(e) => setDurationHours(Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="walkInPlate" className="block text-xs font-medium text-slate-700">
            Plate Number
          </label>
          <input
            id="walkInPlate"
            required
            placeholder="KA01XY9876"
            value={walkInPlate}
            onChange={(e) => setWalkInPlate(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase"
          />
        </div>

        <div>
          <label htmlFor="walkInSlot" className="block text-xs font-medium text-slate-700">
            Available Compatible Slot
          </label>
          <select
            id="walkInSlot"
            value={slotId}
            onChange={(e) => setSlotId(e.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {freeSlots.length === 0 ? (
              <option value="">No free compatible slots for this duration</option>
            ) : (
              freeSlots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} ({s.floorName})
                </option>
              ))
            )}
          </select>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={collectCashNow}
            onChange={(e) => setCollectCashNow(e.target.checked)}
          />
          <span>Collect cash payment upfront</span>
        </label>

        <button
          type="submit"
          disabled={!slotId || !walkInPlate.trim() || walkInMut.isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>{walkInMut.isPending ? 'Checking in...' : 'Check In Walk-In'}</span>
        </button>
      </form>
    </div>
  );
}
