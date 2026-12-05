import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { SocketProvider } from '@/context/SocketContext';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AppLayout } from '@/components/AppLayout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { FindParkingPage } from '@/pages/driver/FindParkingPage';
import { LotDetailPage } from '@/pages/driver/LotDetailPage';
import { MyBookingsPage } from '@/pages/driver/MyBookingsPage';
import { VehiclesPage } from '@/pages/driver/VehiclesPage';
import { WaitlistPage } from '@/pages/driver/WaitlistPage';
import { NotificationsPage } from '@/pages/driver/NotificationsPage';
import { GateScannerPage } from '@/pages/attendant/GateScannerPage';
import { WalkInPage } from '@/pages/attendant/WalkInPage';
import { LiveLotMonitorPage } from '@/pages/attendant/LiveLotMonitorPage';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { ManageLotsPage } from '@/pages/admin/ManageLotsPage';
import { ReportsPage } from '@/pages/admin/ReportsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

function RoleLandingRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'ADMIN') return <Navigate to="/admin/dashboard" replace />;
  if (user.role === 'ATTENDANT') return <Navigate to="/attendant/gate" replace />;
  return <Navigate to="/driver/search" replace />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SocketProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route path="/" element={<RoleLandingRedirect />} />

                  <Route element={<ProtectedRoute allowedRoles={['DRIVER']} />}>
                    <Route path="/driver/search" element={<FindParkingPage />} />
                    <Route path="/driver/lots/:lotId" element={<LotDetailPage />} />
                    <Route path="/driver/bookings" element={<MyBookingsPage />} />
                    <Route path="/driver/vehicles" element={<VehiclesPage />} />
                    <Route path="/driver/waitlist" element={<WaitlistPage />} />
                    <Route path="/driver/notifications" element={<NotificationsPage />} />
                  </Route>

                  <Route element={<ProtectedRoute allowedRoles={['ATTENDANT', 'ADMIN']} />}>
                    <Route path="/attendant/gate" element={<GateScannerPage />} />
                    <Route path="/attendant/walk-in" element={<WalkInPage />} />
                    <Route path="/attendant/monitor" element={<LiveLotMonitorPage />} />
                  </Route>

                  <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
                    <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
                    <Route path="/admin/lots" element={<ManageLotsPage />} />
                    <Route path="/admin/reports" element={<ReportsPage />} />
                  </Route>
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </SocketProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
