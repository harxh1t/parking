import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { VehicleType, WaitlistStatus } from '@smart-parking/shared';
import { Clock, CheckCircle2, XCircle } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/api/client';
import { formatIstDateTime } from '@/lib/format';

interface WaitlistItem {
  id: string;
  vehicleType: VehicleType;
  desiredStart: string;
  desiredEnd: string;
  status: WaitlistStatus;
  offerExpiresAt: string | null;
  lot: { id: string; name: string; area: string };
  offeredSlot: { id: string; code: string } | null;
}

interface Vehicle {
  id: string;
  plateNumber: string;
  type: VehicleType;
}

export function WaitlistPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [selectedVehicleByEntry, setSelectedVehicleByEntry] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: entries, isLoading } = useQuery({
    queryKey: ['waitlist'],
    queryFn: () => apiRequest<WaitlistItem[]>('/waitlist'),
  });

  const { data: vehicles } = useQuery({
    queryKey: ['vehicles'],
    queryFn: () => apiRequest<Vehicle[]>('/vehicles'),
  });

  const acceptMut = useMutation({
    mutationFn: ({ id, vehicleId }: { id: string; vehicleId: string }) =>
      apiRequest(`/waitlist/${id}/accept`, {
        method: 'POST',
        body: JSON.stringify({ vehicleId }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['waitlist'] });
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      navigate('/driver/bookings');
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to accept offer');
    },
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/waitlist/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['waitlist'] }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Waitlist</h1>
        <p className="mt-1 text-sm text-slate-600">
          When a slot frees up, the first eligible driver receives a 10-minute offer.
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Loading waitlist...
        </div>
      ) : entries?.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          You are not on any waitlist.
        </div>
      ) : (
        <div className="space-y-3">
          {entries?.map((entry) => {
            const matchingVehicles = (vehicles ?? []).filter((v) => v.type === entry.vehicleType);
            const chosenVehicle =
              selectedVehicleByEntry[entry.id] ?? matchingVehicles[0]?.id ?? '';

            return (
              <div
                key={entry.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{entry.lot.name}</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {entry.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {entry.vehicleType.replace('_', ' ')} · {formatIstDateTime(entry.desiredStart)} to{' '}
                    {formatIstDateTime(entry.desiredEnd)}
                  </p>
                  {entry.status === 'OFFERED' && entry.offeredSlot && entry.offerExpiresAt && (
                    <p className="mt-1 text-xs font-semibold text-emerald-700">
                      Offered Slot {entry.offeredSlot.code} — Accept before{' '}
                      {formatIstDateTime(entry.offerExpiresAt)}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {entry.status === 'OFFERED' && (
                    <>
                      <select
                        value={chosenVehicle}
                        onChange={(e) =>
                          setSelectedVehicleByEntry((prev) => ({
                            ...prev,
                            [entry.id]: e.target.value,
                          }))
                        }
                        aria-label="Select vehicle for offer"
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        {matchingVehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.plateNumber}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!chosenVehicle || acceptMut.isPending}
                        onClick={() => acceptMut.mutate({ id: entry.id, vehicleId: chosenVehicle })}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Accept & Pay</span>
                      </button>
                    </>
                  )}
                  {['WAITING', 'OFFERED'].includes(entry.status) && (
                    <button
                      type="button"
                      onClick={() => cancelMut.mutate(entry.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Leave</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
