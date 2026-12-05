import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiRequest, getAccessToken } from '@/api/client';
import { formatIstDateTime } from '@/lib/format';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1';

interface LotItem {
  id: string;
  name: string;
  area: string;
}

interface ActivityLogItem {
  id: string;
  action: string;
  entityType: string;
  reason: string | null;
  createdAt: string;
  actor: { name: string; email: string; role: string };
}

export function ReportsPage() {
  const [lotId, setLotId] = useState('');

  const { data: lots } = useQuery({
    queryKey: ['my-lots'],
    queryFn: () => apiRequest<LotItem[]>('/lots/mine'),
  });

  useEffect(() => {
    if (lots?.length && !lotId) setLotId(lots[0]!.id);
  }, [lots, lotId]);

  const { data: logs, isLoading } = useQuery({
    queryKey: ['activity-logs', lotId],
    queryFn: () =>
      apiRequest<ActivityLogItem[]>(`/analytics/lots/${lotId}/activity-logs?page=1&limit=50`),
    enabled: Boolean(lotId),
  });

  const downloadReport = async (format: 'csv' | 'pdf') => {
    if (!lotId) return;
    const token = getAccessToken();
    const res = await fetch(`${API_BASE}/analytics/lots/${lotId}/reports/export?format=${format}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `parking-report.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Activity Log & Reports</h1>
          <p className="mt-1 text-sm text-slate-600">
            Audit trail of overrides, cancellations, rate changes, and downloadable CSV/PDF reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select lot"
            value={lotId}
            onChange={(e) => setLotId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {lots?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => downloadReport('csv')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => downloadReport('pdf')}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        {isLoading ? (
          <div className="p-6 text-center text-sm text-slate-600">Loading activity logs...</div>
        ) : logs?.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-600">No activity recorded yet.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Time (IST)</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs?.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatIstDateTime(log.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{log.action}</td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {log.actor.name} ({log.actor.role})
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{log.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
