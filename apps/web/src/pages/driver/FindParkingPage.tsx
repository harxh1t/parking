import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { VEHICLE_TYPES, type VehicleType } from '@smart-parking/shared';
import { MapPin, Search, ArrowRight, Layers } from 'lucide-react';
import { apiRequest } from '@/api/client';
import { formatPaiseToInr } from '@/lib/format';

interface LotListItem {
  id: string;
  name: string;
  area: string;
  address: string;
  rateRules: Array<{ vehicleType: VehicleType; hourlyRatePaise: number; dailyCapPaise: number }>;
  floors: Array<{ id: string; name: string; _count: { slots: number } }>;
}

export function FindParkingPage() {
  const [search, setSearch] = useState('');
  const [vehicleType, setVehicleType] = useState<string>('');

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['lots', search, vehicleType],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (vehicleType) params.set('vehicleType', vehicleType);
      return apiRequest<LotListItem[]>(`/lots?${params.toString()}`);
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Find Parking</h1>
        <p className="mt-1 text-sm text-slate-600">
          Search lots by name or area and view live slot availability.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by lot name or area (e.g., MG Road)..."
            aria-label="Search parking lots"
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <select
          value={vehicleType}
          onChange={(e) => setVehicleType(e.target.value)}
          aria-label="Filter by vehicle type"
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        >
          <option value="">All vehicle types</option>
          {VEHICLE_TYPES.map((vt) => (
            <option key={vt} value={vt}>
              {vt.replace('_', ' ')}
            </option>
          ))}
        </select>
      </div>

      {isLoading && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Loading parking lots...
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {error instanceof Error ? error.message : 'Failed to load parking lots'}
        </div>
      )}

      {!isLoading && !isError && data?.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No parking lots match your search criteria.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {data?.map((lot) => {
          const totalSlots = lot.floors.reduce((acc, f) => acc + f._count.slots, 0);
          return (
            <div
              key={lot.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">{lot.name}</h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    <Layers className="h-3 w-3" aria-hidden="true" />
                    {totalSlots} slots
                  </span>
                </div>
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-blue-600">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  {lot.area}
                </p>
                <p className="mt-1 text-xs text-slate-500">{lot.address}</p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {lot.rateRules.map((r) => (
                    <span
                      key={r.vehicleType}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
                    >
                      {r.vehicleType.replace('_', ' ')}: {formatPaiseToInr(r.hourlyRatePaise)}/hr
                    </span>
                  ))}
                </div>
              </div>

              <Link
                to={`/driver/lots/${lot.id}`}
                className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <span>View Live Slots</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
