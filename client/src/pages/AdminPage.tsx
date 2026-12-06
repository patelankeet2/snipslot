import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Spinner } from '../components/Spinner';
import { EmptyState } from '../components/EmptyState';
import { adminApi, type AdminShop } from '../api/shops';
import { errorMessage } from '../api/client';
import { useLoader } from '../hooks/useLoader';
import { useShops } from '../hooks/useShops';
import { useToast } from '../hooks/useToast';
import type { ShopSummary } from '../types';

const LABEL: Record<ShopSummary['status'], string> = {
  pending: 'Waiting for approval',
  active: 'Open',
  suspended: 'Suspended',
};

// Platform admins approve new shops and can suspend one. The server checks who is an admin.
export default function AdminPage() {
  const { isAdmin, loading: loadingShops } = useShops();
  const { data: shops, setData, loading, error } = useLoader(() => adminApi.shops(), []);
  const { notify } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  if (loadingShops) return <Spinner />;
  if (!isAdmin) {
    return (
      <section className="page narrow">
        <EmptyState icon="lock" title="No access" text="This page is only for platform admins." />
      </section>
    );
  }

  const change = async (shop: AdminShop, status: ShopSummary['status']) => {
    setBusy(shop.slug);
    try {
      await adminApi.setStatus(shop.slug, status);
      setData((list) => list?.map((s) => (s.slug === shop.slug ? { ...s, status } : s)) ?? null);
      notify(`${shop.name}: ${LABEL[status].toLowerCase()}`);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="page narrow">
      <PageHeader title="Admin" subtitle="Approve new shops, or suspend one." />
      {loading && !shops && <Spinner label="Loading shops" />}
      {error && <p className="notice">{error}</p>}
      <ul className="booking-list">
        {shops?.map((shop) => (
          <li key={shop.slug} className="card admin-shop">
            <div className="item-title">
              <h2>{shop.name}</h2>
              <span className={`badge admin-status-${shop.status}`}>{LABEL[shop.status]}</span>
            </div>
            <p className="muted small">
              /s/{shop.slug} · run by{' '}
              {shop.owners.map((o) => `${o.name} (${o.email})`).join(', ') || 'nobody'}
            </p>
            <div className="item-actions">
              {shop.status !== 'active' && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy === shop.slug}
                  onClick={() => change(shop, 'active')}
                >
                  {shop.status === 'pending' ? 'Approve' : 'Reopen'}
                </button>
              )}
              {shop.status === 'active' && shop.slug !== 'snipslot' && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={busy === shop.slug}
                  onClick={() => change(shop, 'suspended')}
                >
                  Suspend
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
