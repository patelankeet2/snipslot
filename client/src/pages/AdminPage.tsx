import { useState, type FormEvent } from 'react';
import { PageHeader } from '../components/PageHeader';
import { Spinner } from '../components/Spinner';
import { EmptyState } from '../components/EmptyState';
import { ConfirmDialog } from '../components/ConfirmDialog';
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

type Owner = AdminShop['owners'][number];

// Platform admins approve new shops, suspend one, and choose who runs it.
// The server checks who is an admin.
export default function AdminPage() {
  const { isAdmin, loading: loadingShops } = useShops();
  const { data: shops, setData, loading, error } = useLoader(() => adminApi.shops(), []);
  const { notify } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<{ shop: AdminShop; owner: Owner } | null>(null);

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

  const addOwner = async (e: FormEvent, shop: AdminShop) => {
    e.preventDefault();
    const email = (emails[shop.slug] ?? '').trim();
    if (!email) return;
    setBusy(shop.slug);
    try {
      setData(await adminApi.addOwner(shop.slug, email));
      setEmails((all) => ({ ...all, [shop.slug]: '' }));
      notify(`${email} now runs ${shop.name}`);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  // a refusal (eg the last owner) is shown as a message and the dialog closes
  const removeOwner = async () => {
    if (!removing) return;
    const { shop, owner } = removing;
    try {
      setData(await adminApi.removeOwner(shop.slug, owner.id));
      notify(`${owner.name} no longer runs ${shop.name}`);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  return (
    <section className="page narrow">
      <PageHeader
        title="Admin"
        subtitle="Approve new shops, suspend one, and choose who runs it."
      />
      {loading && !shops && <Spinner label="Loading shops" />}
      {error && <p className="notice">{error}</p>}
      <ul className="booking-list">
        {shops?.map((shop) => (
          <li key={shop.slug} className="card admin-shop">
            <div className="item-title">
              <h2>{shop.name}</h2>
              <span className={`badge admin-status-${shop.status}`}>{LABEL[shop.status]}</span>
            </div>
            <p className="muted small">/s/{shop.slug}</p>

            <h3 className="small">Run by</h3>
            <ul className="owner-list" aria-label={`Owners of ${shop.name}`}>
              {shop.owners.length === 0 && <li className="muted small">Nobody</li>}
              {shop.owners.map((owner) => (
                <li key={owner.id}>
                  <span className="small">
                    {owner.name} <span className="muted">({owner.email})</span>
                  </span>
                  {shop.owners.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Remove ${owner.name} from ${shop.name}`}
                      disabled={busy === shop.slug}
                      onClick={() => setRemoving({ shop, owner })}
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>

            <form className="add-owner" onSubmit={(e) => addOwner(e, shop)}>
              <label className="sr-only" htmlFor={`owner-${shop.slug}`}>
                Email of a new owner for {shop.name}
              </label>
              <input
                id={`owner-${shop.slug}`}
                type="email"
                placeholder="Email of someone who has signed in"
                value={emails[shop.slug] ?? ''}
                onChange={(e) => setEmails((all) => ({ ...all, [shop.slug]: e.target.value }))}
              />
              <button
                type="submit"
                className="btn btn-ghost btn-sm"
                disabled={busy === shop.slug || !(emails[shop.slug] ?? '').trim()}
              >
                Add owner
              </button>
            </form>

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

      <ConfirmDialog
        open={removing !== null}
        title="Remove this owner?"
        message={
          removing
            ? `${removing.owner.name} will no longer run ${removing.shop.name}. Their own bookings are not affected.`
            : ''
        }
        confirmLabel="Remove owner"
        danger
        onConfirm={removeOwner}
        onClose={() => setRemoving(null)}
      />
    </section>
  );
}
