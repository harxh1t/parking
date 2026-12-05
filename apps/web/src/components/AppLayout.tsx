import { Link, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Building2,
  Car,
  ClipboardList,
  Clock,
  LogOut,
  MapPin,
  QrCode,
  Ticket,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiRequest } from '@/api/client';
import { cn } from '@/lib/utils';

export function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();

  const { data: notifData } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () =>
      apiRequest<{ items: unknown[]; unreadCount: number }>('/notifications?page=1&limit=1'),
    enabled: Boolean(user),
  });

  if (!user) return null;

  const unreadCount = notifData?.unreadCount ?? 0;

  const navItems =
    user.role === 'DRIVER'
      ? [
          { to: '/driver/search', label: 'Find Parking', icon: MapPin },
          { to: '/driver/bookings', label: 'My Bookings', icon: Ticket },
          { to: '/driver/vehicles', label: 'My Vehicles', icon: Car },
          { to: '/driver/waitlist', label: 'Waitlist', icon: Clock },
          {
            to: '/driver/notifications',
            label: unreadCount > 0 ? `Alerts (${unreadCount})` : 'Alerts',
            icon: Bell,
          },
        ]
      : user.role === 'ATTENDANT'
        ? [
            { to: '/attendant/gate', label: 'Gate Scanner', icon: QrCode },
            { to: '/attendant/walk-in', label: 'Walk-In', icon: UserPlus },
            { to: '/attendant/monitor', label: 'Live Lot Map', icon: MapPin },
          ]
        : [
            { to: '/admin/dashboard', label: 'Dashboard', icon: BarChart3 },
            { to: '/admin/lots', label: 'Manage Lots', icon: Building2 },
            { to: '/admin/reports', label: 'Logs & Reports', icon: ClipboardList },
            { to: '/attendant/gate', label: 'Gate Scanner', icon: QrCode },
            { to: '/attendant/walk-in', label: 'Walk-In', icon: UserPlus },
          ];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2 text-blue-600">
              <Car className="h-6 w-6" aria-hidden="true" />
              <span className="text-lg font-bold tracking-tight text-slate-900">SmartPark</span>
            </Link>

            <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right text-xs">
              <div className="font-semibold text-slate-800">{user.name}</div>
              <div className="text-slate-500">{user.role}</div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
