import { Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useShops } from '../hooks/useShops';
import { Spinner } from '../components/Spinner';

// "/" sends each role to its main screen in the right shop
export default function HomeRedirect() {
  const { user } = useAuth();
  const { loading, bookPath, ownerPath, staffPath, staff } = useShops();
  if (loading) return <Spinner label="Finding your shop" />;
  if (user?.role === 'owner') return <Navigate to={ownerPath('today')} replace />;
  // a barber who signs in starts on their own day
  return <Navigate to={staff.length ? staffPath('today') : bookPath} replace />;
}

// The addresses from before there were several shops: /book and /owner/<page>
export function OldBookAddress() {
  const { loading, bookPath } = useShops();
  if (loading) return <Spinner />;
  return <Navigate to={bookPath} replace />;
}

export function OldOwnerAddress() {
  const { page = 'today' } = useParams();
  const { user } = useAuth();
  const { loading, ownerPath, bookPath } = useShops();
  if (loading) return <Spinner />;
  // a customer following an old owner link is better off booking
  return <Navigate to={user?.role === 'owner' ? ownerPath(page) : bookPath} replace />;
}
