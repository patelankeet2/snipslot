import { useState, type FormEvent } from 'react';
import { settingsApi } from '../../api/catalog';
import { errorMessage } from '../../api/client';
import { useToast } from '../../hooks/useToast';

// "Every 10th visit free". Turning it off keeps the stamps customers already have.
export function LoyaltySettingsCard({ initial }: { initial: number }) {
  const [on, setOn] = useState(initial > 0);
  const [every, setEvery] = useState(String(initial > 0 ? initial : 10));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { notify } = useToast();

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(every);
    if (on && (!Number.isInteger(n) || n < 5 || n > 20)) {
      return setError('Pick a number of visits from 5 to 20');
    }
    setError(null);
    setSaving(true);
    try {
      await settingsApi.updateLoyalty(on ? n : 0);
      notify(on ? `Every ${n}th visit is now free` : 'Loyalty card paused, stamps are kept');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card form" onSubmit={save} noValidate>
      <h2 className="section-title">Loyalty card</h2>
      <p className="muted">
        Each completed visit is a stamp. When a customer has a full card, their next booking is
        free, with no deposit. Only visits from when you first turn it on count.
      </p>
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Give a free
        visit to regulars
      </label>
      {on && (
        <div className={`field${error ? ' field-error' : ''}`}>
          <label htmlFor="loyalty-every">Which visit is free</label>
          <input
            id="loyalty-every"
            type="number"
            inputMode="numeric"
            min={5}
            max={20}
            step={1}
            value={every}
            onChange={(e) => setEvery(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby="loyalty-hint"
          />
          <p className="field-hint" id="loyalty-hint">
            eg 10 means every 10th visit is free, after 9 paid ones
          </p>
        </div>
      )}
      {error && (
        <p className="field-message" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving...' : 'Save loyalty card'}
        </button>
      </div>
    </form>
  );
}
