import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LiveSlotState, VehicleType } from '@smart-parking/shared';
import { apiRequest } from '@/api/client';
import { useSocket } from '@/context/SocketContext';
import { ParkingLotLayout, type ParkingLayoutSlot } from '@/components/ParkingLotLayout';

interface AssignedLot {
  id: string;
  name: string;
  area: string;
}

interface LiveMap {
  floors: Array<{
    id: string;
    name: string;
    slots: Array<{
      id: string;
      code: string;
      vehicleType: VehicleType;
      status: 'ACTIVE' | 'BLOCKED';
      blockReason: string | null;
      liveState: LiveSlotState;
      activeBooking: {
        id: string;
        status: string;
        plateNumber: string | null;
      } | null;
    }>;
  }>;
}

export function LiveLotMonitorPage() {
  const queryClient = useQueryClient();
  const { subscribeLot } = useSocket();
  const [lotId, setLotId] = useState('');
  const [blockReason, setBlockReason] = useState('Maintenance');

  const { data: lots } = useQuery({
    queryKey: ['my-lots'],
    queryFn: () => apiRequest<AssignedLot[]>('/lots/mine'),
  });

  useEffect(() => {
    if (lots?.length && !lotId) setLotId(lots[0]!.id);
  }, [lots, lotId]);

  const { data: liveMap, isLoading } = useQuery({
    queryKey: ['monitor-live', lotId],
    queryFn: () => apiRequest<LiveMap>(`/lots/${lotId}/slots/live`),
    enabled: Boolean(lotId),
  });

  useEffect(() => {
    if (!lotId) return;
    return subscribeLot(lotId, () => {
      queryClient.invalidateQueries({ queryKey: ['monitor-live', lotId] });
    });
  }, [lotId, subscribeLot, queryClient]);

  const blockMut = useMutation({
    mutationFn: ({ slotId, status }: { slotId: string; status: 'ACTIVE' | 'BLOCKED' }) =>
      apiRequest(`/lots/${lotId}/slots/${slotId}/block`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          blockReason: status === 'BLOCKED' ? blockReason : undefined,
        }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['monitor-live', lotId] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Live Lot Monitor</h1>
          <p className="mt-1 text-sm text-slate-600">
            Aerial bay-by-bay occupancy view with real-time updates and maintenance block controls.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Select lot"
            value={lotId}
            onChange={(e) => setLotId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {lots?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.area})
              </option>
            ))}
          </select>
          <input
            aria-label="Block reason"
            value={blockReason}
            onChange={(e) => setBlockReason(e.target.value)}
            placeholder="Block reason..."
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Loading live parking deck...
        </div>
      ) : (
        liveMap?.floors.map((floor) => (
          <div key={floor.id} className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">{floor.name}</h2>
            <ParkingLotLayout
              slots={floor.slots as ParkingLayoutSlot[]}
              mode="attendant"
              onToggleBlock={(slot) =>
                blockMut.mutate({
                  slotId: slot.id,
                  status: slot.status === 'BLOCKED' ? 'ACTIVE' : 'BLOCKED',
                })
              }
            />
          </div>
        ))
      )}
    </div>
  );
}
