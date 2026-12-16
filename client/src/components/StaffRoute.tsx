import { Link, Navigate, Outlet, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useShops } from '../hooks/useShops';
import { EmptyState } from './EmptyState';
import { ProtectedRoute } from './ProtectedRoute';
import { Spinner } from './Spinner';

// A barber's own pages in a shop where they sign in. The API checks again on every request.
export function StaffRoute() {
  const { slug } = useParams();
  const { loading, staffIn } = useShops();
  if (loading) return <Spinner label="Finding your shop" />;
  if (!staffIn(slug)) {
    return (
      <section className="page narrow">
        <EmptyState
          icon="lock"
          title="No access"
          text="This page is for the barbers of this shop. Ask the owner to add your email."
          action={
            <Link className="btn btn-primary" to="/">
              Back to home
            </Link>
          }
        />
      </section>
    );
  }
  return <Outlet />;
}

// The owner's pages. A barber who follows an owner link, eg from a notification about
// their own chair, is taken to their own day instead.
export function OwnerArea() {
  const { slug } = useParams();
  const { user } = useAuth();
  const { loading, staffIn } = useShops();
  if (user?.role !== 'owner') {
    if (loading) return <Spinner label="Finding your shop" />;
    if (staffIn(slug)) return <Navigate to={`/s/${slug}/staff/today`} replace />;
  }
  return <ProtectedRoute roles={['owner']} />;
}
