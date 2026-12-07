import { useState, type FormEvent } from 'react';
import { settingsApi } from '../../api/catalog';
import { errorMessage } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import { TIMEZONES } from '../../config';

// The clock the shop runs on: opening hours, booking times and reminders all use it
export function TimezoneCard({ initial, onSaved }: { initial: string; onSaved: () => void }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { notify } = useToast();

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await settingsApi.updateTimezone(value);
      notify('Time zone saved');
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card form" onSubmit={save} noValidate>
      <h2 className="section-title">Time zone</h2>
      <p className="muted">
        Opening hours, booking times and reminders all use this clock. Existing bookings keep their
        real time, so check them after a change.
      </p>
      <div className={`field${error ? ' field-error' : ''}`}>
        <label htmlFor="shop-timezone">Shop time zone</label>
        <select
          id="shop-timezone"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'timezone-message' : undefined}
        >
          {TIMEZONES.map((zone) => (
            <option key={zone.id} value={zone.id}>
              {zone.label}
            </option>
          ))}
        </select>
        {error && (
          <p className="field-message" id="timezone-message" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving || value === initial}>
          {saving ? 'Saving...' : 'Save time zone'}
        </button>
      </div>
    </form>
  );
}
