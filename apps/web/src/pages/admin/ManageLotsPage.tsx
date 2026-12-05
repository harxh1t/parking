import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { VEHICLE_TYPES, type VehicleType } from '@smart-parking/shared';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/api/client';

interface LotDetail {
  id: string;
  name: string;
  area: string;
  address: string;
  paymentHoldMinutes: number;
  noShowReleaseMinutes: number;
  earlyCheckInMinutes: number;
  freeCancelMinutes: number;
  checkoutGraceMinutes: number;
  overstayMultiplier: number;
  floors: Array<{ id: string; name: string; levelOrder: number; slots: Array<{ id: string; code: string; vehicleType: VehicleType }> }>;
  rateRules: Array<{ vehicleType: VehicleType; hourlyRatePaise: number; dailyCapPaise: number }>;
}

interface AttendantUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
}

export function ManageLotsPage() {
  const queryClient = useQueryClient();
  const [selectedLotId, setSelectedLotId] = useState('');
  const [newLotName, setNewLotName] = useState('');
  const [newLotArea, setNewLotArea] = useState('');
  const [newLotAddress, setNewLotAddress] = useState('');
  const [floorName, setFloorName] = useState('');
  const [floorOrder, setFloorOrder] = useState(0);
  const [slotFloorId, setSlotFloorId] = useState('');
  const [slotCode, setSlotCode] = useState('');
  const [slotType, setSlotType] = useState<VehicleType>('FOUR_WHEELER');
  const [attName, setAttName] = useState('');
  const [attEmail, setAttEmail] = useState('');
  const [attPassword, setAttPassword] = useState('');
  const [rateVehicleType, setRateVehicleType] = useState<VehicleType>('FOUR_WHEELER');
  const [hourlyInr, setHourlyInr] = useState(50);
  const [dailyCapInr, setDailyCapInr] = useState(300);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const { data: lots } = useQuery({
    queryKey: ['my-lots'],
    queryFn: () => apiRequest<Array<{ id: string; name: string; area: string }>>('/lots/mine'),
  });

  useEffect(() => {
    if (lots?.length && !selectedLotId) setSelectedLotId(lots[0]!.id);
  }, [lots, selectedLotId]);

  const { data: lotDetail } = useQuery({
    queryKey: ['lot-detail', selectedLotId],
    queryFn: () => apiRequest<LotDetail>(`/lots/${selectedLotId}`),
    enabled: Boolean(selectedLotId),
  });

  useEffect(() => {
    if (lotDetail?.floors.length && !slotFloorId) {
      setSlotFloorId(lotDetail.floors[0]!.id);
    }
  }, [lotDetail, slotFloorId]);

  const { data: attendants } = useQuery({
    queryKey: ['lot-attendants', selectedLotId],
    queryFn: () => apiRequest<AttendantUser[]>(`/lots/${selectedLotId}/attendants`),
    enabled: Boolean(selectedLotId),
  });

  const createLotMut = useMutation({
    mutationFn: () =>
      apiRequest<{ id: string }>('/lots', {
        method: 'POST',
        body: JSON.stringify({ name: newLotName, area: newLotArea, address: newLotAddress }),
      }),
    onSuccess: (created) => {
      setErr(null);
      setMsg('Lot created');
      setNewLotName('');
      setNewLotArea('');
      setNewLotAddress('');
      setSelectedLotId(created.id);
      queryClient.invalidateQueries({ queryKey: ['my-lots'] });
    },
    onError: (e) => setErr(e instanceof ApiClientError ? e.message : 'Failed to create lot'),
  });

  const addFloorMut = useMutation({
    mutationFn: () =>
      apiRequest(`/lots/${selectedLotId}/floors`, {
        method: 'POST',
        body: JSON.stringify({ name: floorName, levelOrder: floorOrder }),
      }),
    onSuccess: () => {
      setErr(null);
      setMsg('Floor added');
      setFloorName('');
      queryClient.invalidateQueries({ queryKey: ['lot-detail', selectedLotId] });
    },
    onError: (e) => setErr(e instanceof ApiClientError ? e.message : 'Failed to add floor'),
  });

  const addSlotMut = useMutation({
    mutationFn: () =>
      apiRequest(`/lots/${selectedLotId}/floors/${slotFloorId}/slots`, {
        method: 'POST',
        body: JSON.stringify({ slots: [{ code: slotCode, vehicleType: slotType }] }),
      }),
    onSuccess: () => {
      setErr(null);
      setMsg('Slot added');
      setSlotCode('');
      queryClient.invalidateQueries({ queryKey: ['lot-detail', selectedLotId] });
    },
    onError: (e) => setErr(e instanceof ApiClientError ? e.message : 'Failed to add slot'),
  });

  const addAttendantMut = useMutation({
    mutationFn: () =>
      apiRequest(`/lots/${selectedLotId}/attendants`, {
        method: 'POST',
        body: JSON.stringify({ name: attName, email: attEmail, password: attPassword }),
      }),
    onSuccess: () => {
      setErr(null);
      setMsg('Attendant assigned');
      setAttName('');
      setAttEmail('');
      setAttPassword('');
      queryClient.invalidateQueries({ queryKey: ['lot-attendants', selectedLotId] });
    },
    onError: (e) => setErr(e instanceof ApiClientError ? e.message : 'Failed to add attendant'),
  });

  const removeAttendantMut = useMutation({
    mutationFn: (attendantId: string) =>
      apiRequest(`/lots/${selectedLotId}/attendants/${attendantId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lot-attendants', selectedLotId] }),
  });

  const upsertRateMut = useMutation({
    mutationFn: () =>
      apiRequest(`/lots/${selectedLotId}/rates`, {
        method: 'PUT',
        body: JSON.stringify({
          rates: [
            {
              vehicleType: rateVehicleType,
              hourlyRatePaise: Math.round(hourlyInr * 100),
              dailyCapPaise: Math.round(dailyCapInr * 100),
            },
          ],
        }),
      }),
    onSuccess: () => {
      setErr(null);
      setMsg('Rate rule updated');
      queryClient.invalidateQueries({ queryKey: ['lot-detail', selectedLotId] });
    },
    onError: (e) => setErr(e instanceof ApiClientError ? e.message : 'Failed to update rate'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manage Lots, Floors, Slots & Staff</h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure your parking lots, capacity, and assigned attendants.
          </p>
        </div>

        <select
          aria-label="Select lot"
          value={selectedLotId}
          onChange={(e) => setSelectedLotId(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          {lots?.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name} ({l.area})
            </option>
          ))}
        </select>
      </div>

      {msg && <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</div>}
      {err && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createLotMut.mutate();
          }}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 className="text-base font-semibold text-slate-900">Create New Lot</h2>
          <input
            required
            placeholder="Lot name"
            value={newLotName}
            onChange={(e) => setNewLotName(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Area (e.g., Indiranagar)"
            value={newLotArea}
            onChange={(e) => setNewLotArea(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Full address"
            value={newLotAddress}
            onChange={(e) => setNewLotAddress(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Create Lot</span>
          </button>
        </form>

        {lotDetail && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900">
              Floors & Slots — {lotDetail.name}
            </h2>
            <div className="flex gap-2">
              <input
                placeholder="Floor name (e.g., Level 2)"
                value={floorName}
                onChange={(e) => setFloorName(e.target.value)}
                className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <input
                type="number"
                value={floorOrder}
                onChange={(e) => setFloorOrder(Number(e.target.value))}
                className="w-20 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              />
              <button
                type="button"
                onClick={() => addFloorMut.mutate()}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Add Floor
              </button>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              <select
                value={slotFloorId}
                onChange={(e) => setSlotFloorId(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                {lotDetail.floors.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.slots.length} slots)
                  </option>
                ))}
              </select>
              <input
                placeholder="Code (e.g., L2-01)"
                value={slotCode}
                onChange={(e) => setSlotCode(e.target.value)}
                className="w-28 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm"
              />
              <select
                value={slotType}
                onChange={(e) => setSlotType(e.target.value as VehicleType)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
              >
                {VEHICLE_TYPES.map((vt) => (
                  <option key={vt} value={vt}>
                    {vt}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => addSlotMut.mutate()}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Add Slot
              </button>
            </div>
          </div>
        )}
      </div>

      {selectedLotId && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Pricing & Rate Rules (INR)</h2>
          {lotDetail?.rateRules && lotDetail.rateRules.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {lotDetail.rateRules.map((r) => (
                <span
                  key={r.vehicleType}
                  className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                >
                  {r.vehicleType.replace('_', ' ')}: ₹{(r.hourlyRatePaise / 100).toFixed(0)}/hr (Cap ₹
                  {(r.dailyCapPaise / 100).toFixed(0)}/day)
                </span>
              ))}
            </div>
          )}
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            <select
              aria-label="Rate vehicle type"
              value={rateVehicleType}
              onChange={(e) => setRateVehicleType(e.target.value as VehicleType)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {VEHICLE_TYPES.map((vt) => (
                <option key={vt} value={vt}>
                  {vt}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              aria-label="Hourly rate INR"
              placeholder="Hourly ₹"
              value={hourlyInr}
              onChange={(e) => setHourlyInr(Number(e.target.value))}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={1}
              aria-label="Daily cap INR"
              placeholder="Daily cap ₹"
              value={dailyCapInr}
              onChange={(e) => setDailyCapInr(Number(e.target.value))}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => upsertRateMut.mutate()}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Save Rate
            </button>
          </div>
        </div>
      )}

      {selectedLotId && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Assigned Attendants</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            <input
              placeholder="Attendant name"
              value={attName}
              onChange={(e) => setAttName(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="email"
              placeholder="Email"
              value={attEmail}
              onChange={(e) => setAttEmail(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              placeholder="Password (min 8 chars)"
              value={attPassword}
              onChange={(e) => setAttPassword(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => addAttendantMut.mutate()}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Create & Assign
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {attendants?.map((a) => (
              <div key={a.id} className="flex items-center justify-between py-2 text-sm">
                <div>
                  <span className="font-medium text-slate-900">{a.name}</span>{' '}
                  <span className="text-slate-500">({a.email})</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeAttendantMut.mutate(a.id)}
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
