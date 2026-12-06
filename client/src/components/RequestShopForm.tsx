import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { FormField } from './FormField';
import { shopsApi } from '../api/shops';
import { ApiError, errorMessage } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { useShops } from '../hooks/useShops';
import { useToast } from '../hooks/useToast';
import { toSlug } from '../utils/slug';

// Anyone can ask to open a shop. It opens to customers once an admin approves it.
export function RequestShopForm() {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { refreshUser } = useAuth();
  const { reload } = useShops();
  const { notify } = useToast();
  const navigate = useNavigate();

  const address = slugTouched ? slug : toSlug(name);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problems: Record<string, string> = {};
    if (name.trim().length < 2) problems.name = 'Name is too short';
    if (address.length < 3) problems.slug = 'Use at least 3 characters';
    setErrors(problems);
    if (Object.keys(problems).length) return;

    setSaving(true);
    try {
      const shop = await shopsApi.request({ name: name.trim(), slug: address });
      // they run a shop now, so the app switches to the owner screens
      await refreshUser();
      reload();
      notify('Your shop is set up. It opens to customers once it is approved.');
      navigate(`/s/${shop.slug}/owner/services`);
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        setErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
      } else if (err instanceof ApiError && err.status === 409) {
        setErrors({ slug: err.message });
      } else {
        notify(errorMessage(err), 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card form" onSubmit={submit} noValidate>
      <h2 className="section-title">Open your own shop</h2>
      <p className="muted">
        Set up your menu, barbers and hours straight away. Customers can book once the shop is
        approved.
      </p>
      <FormField id="shop-name" label="Shop name" error={errors.name}>
        <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </FormField>
      <FormField
        id="shop-slug"
        label="Web address"
        hint={`snipslot.vercel.app/s/${address || 'your-shop'}`}
        error={errors.slug}
      >
        <input
          value={address}
          maxLength={40}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(toSlug(e.target.value));
          }}
        />
      </FormField>
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Setting up...' : 'Set up my shop'}
        </button>
      </div>
    </form>
  );
}
