import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ShopsProvider } from './context/ShopsContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';
import { ShopScope } from './components/ShopScope';
import { SyncManager } from './components/SyncManager';
import LoginPage from './pages/LoginPage';
import HomeRedirect, { OldBookAddress, OldOwnerAddress } from './pages/HomeRedirect';
import ProfilePage from './pages/ProfilePage';
import NotFoundPage from './pages/NotFoundPage';
import ShopsPage from './pages/ShopsPage';
import AdminPage from './pages/AdminPage';
import BookPage from './pages/customer/BookPage';
import MyBookingsPage from './pages/customer/MyBookingsPage';
import SchedulePage from './pages/owner/SchedulePage';
import DashboardPage from './pages/owner/DashboardPage';
import ServicesPage from './pages/owner/ServicesPage';
import BarbersPage from './pages/owner/BarbersPage';
import ReviewsPage from './pages/owner/ReviewsPage';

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
                  <Route path="owner" element={<ProtectedRoute roles={['owner']} />}>
                    <Route path="today" element={<SchedulePage />} />
                    <Route path="dashboard" element={<DashboardPage />} />
                    <Route path="services" element={<ServicesPage />} />
                    <Route path="barbers" element={<BarbersPage />} />
                    <Route path="reviews" element={<ReviewsPage />} />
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
