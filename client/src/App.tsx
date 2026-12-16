import { lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ShopsProvider } from './context/ShopsContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { OwnerArea, StaffRoute } from './components/StaffRoute';
import { Layout } from './components/Layout';
import { ShopScope } from './components/ShopScope';
import { SyncManager } from './components/SyncManager';
import LoginPage from './pages/LoginPage';
import HomeRedirect, { OldBookAddress, OldOwnerAddress } from './pages/HomeRedirect';
import NotFoundPage from './pages/NotFoundPage';

// Each page's code loads when it is first opened, so signing in does not wait for the
// owner's charts. The service worker keeps every page for offline use all the same.
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const ShopsPage = lazy(() => import('./pages/ShopsPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const BookPage = lazy(() => import('./pages/customer/BookPage'));
const MyBookingsPage = lazy(() => import('./pages/customer/MyBookingsPage'));
const SchedulePage = lazy(() => import('./pages/owner/SchedulePage'));
const DashboardPage = lazy(() => import('./pages/owner/DashboardPage'));
const ServicesPage = lazy(() => import('./pages/owner/ServicesPage'));
const BarbersPage = lazy(() => import('./pages/owner/BarbersPage'));
const ReviewsPage = lazy(() => import('./pages/owner/ReviewsPage'));
const StaffDayPage = lazy(() => import('./pages/staff/StaffDayPage'));
const StaffTimeOffPage = lazy(() => import('./pages/staff/StaffTimeOffPage'));

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          {/* sends changes made offline once the connection is back */}
          <SyncManager />
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            {/* everything below needs a signed in user */}
            <Route element={<ProtectedRoute />}>
              <Route
                element={
                  <ShopsProvider>
                    <Layout />
                  </ShopsProvider>
                }
              >
                <Route index element={<HomeRedirect />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="shops" element={<ShopsPage />} />
                <Route path="admin" element={<AdminPage />} />

                {/* every shop's bookings in one list; owners can be customers of other shops */}
                <Route path="bookings" element={<MyBookingsPage />} />

                {/* one shop: /s/<slug>/... */}
                <Route path="s/:slug" element={<ShopScope />}>
                  <Route index element={<OldBookAddress />} />
                  <Route path="book" element={<BookPage />} />
                  <Route path="owner" element={<OwnerArea />}>
                    <Route path="today" element={<SchedulePage />} />
                    <Route path="dashboard" element={<DashboardPage />} />
                    <Route path="services" element={<ServicesPage />} />
                    <Route path="barbers" element={<BarbersPage />} />
                    <Route path="reviews" element={<ReviewsPage />} />
                  </Route>
                  {/* a barber who signs in: their own day and time off */}
                  <Route path="staff" element={<StaffRoute />}>
                    <Route path="today" element={<StaffDayPage />} />
                    <Route path="time-off" element={<StaffTimeOffPage />} />
                  </Route>
                </Route>

                {/* old addresses, still used by installed apps and notifications */}
                <Route path="book" element={<OldBookAddress />} />
                <Route path="owner/:page" element={<OldOwnerAddress />} />
              </Route>
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
