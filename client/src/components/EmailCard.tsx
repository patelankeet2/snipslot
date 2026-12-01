import { useState } from 'react';
import { settingsApi } from '../api/catalog';
import { errorMessage } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { useLoader } from '../hooks/useLoader';
import { useToast } from '../hooks/useToast';
import { Icon } from './Icon';

// Profile card: customers can turn booking emails off.
// Hidden when the shop has no email provider, so it never promises emails that cannot come.
export function EmailCard() {
  const { user, updateProfile } = useAuth();
  const { notify } = useToast();
  const { data: available } = useLoader(() => settingsApi.emailEnabled());
  const [busy, setBusy] = useState(false);

  if (!available || user?.role !== 'customer') return null;
  // accounts from before this setting existed have no value, which counts as on
  const on = user.emailUpdates !== false;

  const toggle = async () => {
    setBusy(true);
    try {
      await updateProfile({ emailUpdates: !on });
      notify(on ? 'Booking emails turned off' : 'Booking emails turned on', 'info');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card notify-card">
      <div className="notify-row">
        <span className={`notify-icon${on ? ' is-on' : ''}`}>
          <Icon name="mail" />
        </span>
        <div className="notify-text">
          <h2>Booking emails</h2>
          <p className="muted">
            Confirmations and changes, and a reminder when notifications are off.
          </p>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={on}
            disabled={busy}
            onChange={toggle}
            aria-label="Booking emails"
          />
          <span className="switch-track" aria-hidden="true" />
        </label>
      </div>
    </div>
  );
}
