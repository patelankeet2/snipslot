import { Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { EmptyState } from '../components/EmptyState';
import { Spinner } from '../components/Spinner';
import { Icon } from '../components/Icon';
import { useShops } from '../hooks/useShops';
import { useAuth } from '../hooks/useAuth';
import { RequestShopForm } from '../components/RequestShopForm';

// Choose a shop to book at. Owners also see the shops they run.
export default function ShopsPage() {
  const { shops, owned, loading } = useShops();
  const { user } = useAuth();

  if (loading) return <Spinner label="Finding shops" />;

  return (
    <section className="page narrow">
      <PageHeader title="Shops" subtitle="Pick where you would like to book." />

      {user?.role === 'owner' && owned.length > 0 && (
        <section className="card" aria-labelledby="owned-title">
          <h2 className="section-title" id="owned-title">
            Shops you run
          </h2>
          <ul className="shop-list">
            {owned.map((shop) => (
              <li key={shop.slug}>
                <Link className="choice" to={`/s/${shop.slug}/owner/today`}>
                  <span className="choice-main">
                    <strong>{shop.name}</strong>
                    {shop.status !== 'active' && (
                      <span className="muted small">Not open to customers yet</span>
                    )}
                  </span>
                  <Icon name="chevronRight" className="choice-arrow" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {shops.length === 0 ? (
        <EmptyState
          icon="scissors"
          title="No shops yet"
          text="Shops will show up here once they open."
        />
      ) : (
        <ul className="shop-list">
          {shops.map((shop) => (
            <li key={shop.slug}>
              <Link className="choice" to={`/s/${shop.slug}/book`}>
                <span className="choice-main">
                  <strong>{shop.name}</strong>
                  <span className="muted small">
                    {shop.rating
                      ? `★ ${shop.rating.average.toFixed(1)} (${shop.rating.count}) · Book a cut`
                      : 'Book a cut'}
                  </span>
                </span>
                <Icon name="chevronRight" className="choice-arrow" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {!owned.some((s) => s.status === 'pending') && <RequestShopForm />}
    </section>
  );
}
