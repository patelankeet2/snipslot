import { Outlet, useParams } from 'react-router-dom';
import { useShops, rememberShop } from '../hooks/useShops';
import { useAuth } from '../hooks/useAuth';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { setShop } from '../api/client';
import { setShopTimezone } from '../utils/format';
import { Spinner } from './Spinner';
import NotFoundPage from '../pages/NotFoundPage';

// Everything under /s/:slug is about that one shop. Requests made from here go to it.
export function ShopScope() {
  const { slug = '' } = useParams();
  const { shops, owned, loading } = useShops();
  const { user } = useAuth();
  const online = useOnlineStatus();

  // set before the pages below render, so their first request already goes to this shop
  setShop(slug);

  if (loading) return <Spinner label="Opening the shop" />;
  const here = [...shops, ...owned].find((s) => s.slug === slug);
  const known = here !== undefined;
  // times on these pages are the shop's own, wherever the phone is
  setShopTimezone(here?.timezone);
  // offline the list may be missing, so let the saved pages try
  if (!known && online) return <NotFoundPage />;
  if (user?.role === 'customer') rememberShop(slug);
  const mine = owned.find((s) => s.slug === slug);
  return (
    <>
      {mine && mine.status !== 'active' && (
        <p className="notice" role="status">
          {mine.status === 'pending'
            ? 'Your shop is waiting for approval. Customers cannot see it yet, but you can set up your services, barbers and hours.'
            : 'This shop is suspended, so customers cannot see it. Contact the platform admin.'}
        </p>
      )}
      <Outlet />
    </>
  );
}
