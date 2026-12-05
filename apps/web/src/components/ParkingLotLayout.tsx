import type { LiveSlotState, VehicleType } from '@smart-parking/shared';
import { Ban, CheckCircle2, Clock } from 'lucide-react';

export interface ParkingLayoutSlot {
  id: string;
  code: string;
  vehicleType: VehicleType;
  status: 'ACTIVE' | 'BLOCKED';
  blockReason: string | null;
  liveState: LiveSlotState;
  activeBooking?: {
    id: string;
    status: string;
    plateNumber: string | null;
  } | null;
}

function TopDownVehicleSvg({
  vehicleType,
  state,
}: {
  vehicleType: VehicleType;
  state: LiveSlotState;
}) {
  const isOccupied = state === 'OCCUPIED';
  const bodyFill = isOccupied
    ? vehicleType === 'EV'
      ? '#10b981'
      : vehicleType === 'HEAVY'
        ? '#f59e0b'
        : '#3b82f6'
    : '#f59e0b';

  if (vehicleType === 'TWO_WHEELER') {
    return (
      <svg
        viewBox="0 0 40 70"
        className={`h-12 w-7 ${isOccupied ? 'opacity-95' : 'opacity-45'}`}
        aria-hidden="true"
      >
        <rect x="14" y="6" width="12" height="58" rx="6" fill={bodyFill} />
        <rect x="10" y="16" width="20" height="5" rx="2" fill="#e2e8f0" />
        <rect x="15" y="26" width="10" height="22" rx="3" fill="#1e293b" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 60 96"
      className={`h-16 w-10 ${isOccupied ? 'opacity-95 drop-shadow-md' : 'opacity-45'}`}
      aria-hidden="true"
    >
      {/* Car / Heavy body */}
      <rect x="8" y="6" width="44" height="84" rx="10" fill={bodyFill} />
      {/* Windshield & rear glass */}
      <rect x="13" y="20" width="34" height="16" rx="4" fill="#0f172a" />
      <rect x="14" y="62" width="32" height="12" rx="3" fill="#0f172a" />
      {/* Roof */}
      <rect x="14" y="38" width="32" height="22" rx="4" fill="#e2e8f0" fillOpacity="0.28" />
      {/* Headlights */}
      <rect x="12" y="7" width="8" height="3" rx="1" fill="#fef08a" />
      <rect x="40" y="7" width="8" height="3" rx="1" fill="#fef08a" />
    </svg>
  );
}

function BayCell({
  slot,
  selectedSlotId,
  mode,
  onSelectSlot,
  onToggleBlock,
  isTopRow,
}: {
  slot: ParkingLayoutSlot;
  selectedSlotId?: string;
  mode: 'driver' | 'attendant';
  onSelectSlot?: (slot: ParkingLayoutSlot) => void;
  onToggleBlock?: (slot: ParkingLayoutSlot) => void;
  isTopRow: boolean;
}) {
  const isSelected = selectedSlotId === slot.id;
  const clickable = mode === 'driver' && slot.liveState === 'FREE';

  const statusMeta = {
    FREE: { label: 'Free', badgeCls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' },
    RESERVED: { label: 'Reserved', badgeCls: 'bg-amber-500/20 text-amber-200 border-amber-400/40' },
    OCCUPIED: { label: 'Occupied', badgeCls: 'bg-blue-500/25 text-blue-100 border-blue-400/50' },
    BLOCKED: { label: 'Blocked', badgeCls: 'bg-red-500/20 text-red-200 border-red-400/40' },
  }[slot.liveState];

  return (
    <div
      className={`relative flex min-h-[126px] flex-col justify-between border-x border-white/60 px-1.5 py-2 transition ${
        isTopRow ? 'border-t-2 border-t-white/80' : 'border-b-2 border-b-white/80'
      } ${
        slot.liveState === 'BLOCKED'
          ? 'bg-zinc-800/90'
          : isSelected
            ? 'bg-emerald-900/60 ring-2 ring-emerald-400'
            : 'bg-zinc-700/70'
      }`}
    >
      {/* Top painted code + status */}
      <div className="flex items-center justify-between gap-1">
        <span className="font-mono text-xs font-bold tracking-wider text-white">{slot.code}</span>
        <span
          className={`inline-flex items-center gap-0.5 rounded border px-1 py-0.5 text-[10px] font-medium ${statusMeta.badgeCls}`}
        >
          {slot.liveState === 'FREE' && <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />}
          {slot.liveState === 'RESERVED' && <Clock className="h-2.5 w-2.5" aria-hidden="true" />}
          {slot.liveState === 'BLOCKED' && <Ban className="h-2.5 w-2.5" aria-hidden="true" />}
          <span>{statusMeta.label}</span>
        </span>
      </div>

      {/* Center bay graphic */}
      <div className="my-1 flex flex-1 flex-col items-center justify-center">
        {slot.liveState === 'OCCUPIED' || slot.liveState === 'RESERVED' ? (
          <>
            <TopDownVehicleSvg vehicleType={slot.vehicleType} state={slot.liveState} />
            {slot.activeBooking?.plateNumber && (
              <span className="mt-0.5 rounded bg-black/50 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                {slot.activeBooking.plateNumber}
              </span>
            )}
          </>
        ) : slot.liveState === 'BLOCKED' ? (
          <div className="flex flex-col items-center text-center text-red-300">
            <Ban className="h-6 w-6 opacity-80" aria-hidden="true" />
            {slot.blockReason && (
              <span className="mt-1 line-clamp-2 text-[10px] text-red-200/90">
                {slot.blockReason}
              </span>
            )}
          </div>
        ) : (
          <span className="text-[11px] font-medium text-zinc-300/80">
            {slot.vehicleType.replace('_', ' ')}
          </span>
        )}
      </div>

      {/* Action footer */}
      {mode === 'driver' ? (
        <button
          type="button"
          disabled={!clickable}
          onClick={() => onSelectSlot?.(slot)}
          className={`w-full rounded py-1 text-[11px] font-semibold transition ${
            clickable
              ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              : 'cursor-not-allowed bg-white/5 text-zinc-400'
          }`}
        >
          {isSelected ? 'Selected' : clickable ? 'Select Bay' : statusMeta.label}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onToggleBlock?.(slot)}
          className="w-full rounded border border-white/25 bg-white/10 py-1 text-[11px] font-medium text-white hover:bg-white/20"
        >
          {slot.status === 'BLOCKED' ? 'Unblock Bay' : 'Block Bay'}
        </button>
      )}
    </div>
  );
}

export function ParkingLotLayout({
  slots,
  mode,
  selectedSlotId,
  onSelectSlot,
  onToggleBlock,
}: {
  slots: ParkingLayoutSlot[];
  mode: 'driver' | 'attendant';
  selectedSlotId?: string;
  onSelectSlot?: (slot: ParkingLayoutSlot) => void;
  onToggleBlock?: (slot: ParkingLayoutSlot) => void;
}) {
  if (slots.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
        No parking bays configured on this floor yet.
      </div>
    );
  }

  // Split slots into realistic top perimeter row and bottom back-to-back rows
  const half = Math.ceil(slots.length / 2);
  const topRow = slots.slice(0, half);
  const bottomRow = slots.slice(half);

  return (
    <div className="overflow-x-auto rounded-xl border-4 border-zinc-800 bg-zinc-700 p-4 shadow-inner">
      {/* Legend */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-200">
        <span className="font-semibold uppercase tracking-wider text-zinc-300">
          Aerial Bay View
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Free
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Reserved
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-400" /> Occupied
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-400" /> Blocked
          </span>
        </div>
      </div>

      {/* Top Row of Parking Bays */}
      <div
        className="grid min-w-[640px]"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, topRow.length)}, minmax(96px, 1fr))` }}
      >
        {topRow.map((slot) => (
          <BayCell
            key={slot.id}
            slot={slot}
            mode={mode}
            selectedSlotId={selectedSlotId}
            onSelectSlot={onSelectSlot}
            onToggleBlock={onToggleBlock}
            isTopRow={true}
          />
        ))}
      </div>

      {/* Driving Aisle / Lane */}
      <div className="relative my-3 flex min-w-[640px] items-center justify-between rounded bg-zinc-800/80 px-6 py-3 text-xs font-semibold tracking-widest text-zinc-300">
        <span>← ENTRY / DRIVE LANE</span>
        <div className="mx-4 flex-1 border-t-2 border-dashed border-amber-300/60" />
        <span>DRIVE LANE / EXIT →</span>
      </div>

      {/* Bottom Row of Parking Bays */}
      {bottomRow.length > 0 && (
        <div
          className="grid min-w-[640px]"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, bottomRow.length)}, minmax(96px, 1fr))`,
          }}
        >
          {bottomRow.map((slot) => (
            <BayCell
              key={slot.id}
              slot={slot}
              mode={mode}
              selectedSlotId={selectedSlotId}
              onSelectSlot={onSelectSlot}
              onToggleBlock={onToggleBlock}
              isTopRow={false}
            />
          ))}
        </div>
      )}
    </div>
  );
}
