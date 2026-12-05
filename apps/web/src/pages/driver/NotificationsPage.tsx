import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { apiRequest } from '@/api/client';
import { formatIstDateTime } from '@/lib/format';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export function NotificationsPage() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: () =>
      apiRequest<{ items: NotificationItem[]; unreadCount: number }>('/notifications?page=1&limit=50'),
  });

  const markReadMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllMut = useMutation({
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'PATCH' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          <p className="mt-1 text-sm text-slate-600">
            Booking confirmations, expiry alerts, overstays, refunds, and waitlist offers.
          </p>
        </div>
        {(data?.unreadCount ?? 0) > 0 && (
          <button
            type="button"
            onClick={() => markAllMut.mutate()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Loading notifications...
        </div>
      ) : data?.items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          No notifications yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {data?.items.map((n) => (
            <div
              key={n.id}
              className={`flex items-start justify-between gap-4 rounded-xl border p-4 ${
                n.isRead ? 'border-slate-200 bg-white' : 'border-blue-200 bg-blue-50/50'
              }`}
            >
              <div className="flex items-start gap-3">
                <Bell
                  className={`mt-0.5 h-4 w-4 ${n.isRead ? 'text-slate-400' : 'text-blue-600'}`}
                  aria-hidden="true"
                />
                <div>
                  <div className="text-sm font-semibold text-slate-900">{n.title}</div>
                  <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                  <p className="mt-1 text-xs text-slate-400">{formatIstDateTime(n.createdAt)}</p>
                </div>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markReadMut.mutate(n.id)}
                  className="shrink-0 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
