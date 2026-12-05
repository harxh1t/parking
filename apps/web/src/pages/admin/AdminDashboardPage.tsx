import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Car, IndianRupee, Percent } from 'lucide-react';
import { apiRequest } from '@/api/client';
import { formatPaiseToInr } from '@/lib/format';

interface LotItem {
  id: string;
  name: string;
  area: string;
}

interface DashboardData {
  summary: {
    totalSlots: number;
    occupiedNow: number;
    occupancyPercent: number;
    totalBookings: number;
    totalRevenuePaise: number;
    overstayCount: number;
  };
  peakHours: Array<{ hour: string; bookings: number }>;
  revenueByDay: Array<{ date: string; revenueInr: number }>;
}

export function AdminDashboardPage() {
  const [lotId, setLotId] = useState('');

  const { data: lots } = useQuery({
    queryKey: ['my-lots'],
    queryFn: () => apiRequest<LotItem[]>('/lots/mine'),
  });

  useEffect(() => {
    if (lots?.length && !lotId) setLotId(lots[0]!.id);
  }, [lots, lotId]);

  const { data: dashboard, isLoading } = useQuery({
    queryKey: ['admin-dashboard', lotId],
    queryFn: () => apiRequest<DashboardData>(`/analytics/lots/${lotId}/dashboard`),
    enabled: Boolean(lotId),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time occupancy, revenue, peak hours (IST), and overstay metrics.
          </p>
        </div>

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
      </div>

      {isLoading || !dashboard ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          Loading dashboard metrics...
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>LIVE OCCUPANCY</span>
                <Percent className="h-4 w-4 text-blue-600" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {dashboard.summary.occupancyPercent}%
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {dashboard.summary.occupiedNow} / {dashboard.summary.totalSlots} active slots
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>REVENUE (30D)</span>
                <IndianRupee className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {formatPaiseToInr(dashboard.summary.totalRevenuePaise)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {dashboard.summary.totalBookings} total bookings
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>ACTIVE VEHICLES</span>
                <Car className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {dashboard.summary.occupiedNow}
              </div>
              <div className="mt-1 text-xs text-slate-500">Currently checked in</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>OVERSTAYS (30D)</span>
                <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {dashboard.summary.overstayCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">Exceeded checkout grace</div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-base font-semibold text-slate-900">Peak Hours (IST)</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dashboard.peakHours}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="hour" tick={{ fontSize: 10 }} interval={2} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="bookings" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-base font-semibold text-slate-900">Daily Revenue (INR)</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dashboard.revenueByDay}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="revenueInr" fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
