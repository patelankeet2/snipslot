import { useState, type FormEvent } from 'react';
import { settingsApi } from '../../api/catalog';
import { errorMessage } from '../../api/client';
import { useToast } from '../../hooks/useToast';

// The owner decides how much customers pay when they book. Only shown when payments are set up.
export function DepositCard({ initial }: { initial: number }) {
  const [value, setValue] = useState(String(initial));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { notify } = useToast();

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(value);
    if (value.trim() === '' || !Number.isInteger(amount) || amount < 0 || amount > 100) {
      return setError('Enter whole dollars from 0 to 100');
    }
    setError(null);
    setSaving(true);
    try {
      await settingsApi.updateDeposit(amount);
      notify(amount === 0 ? 'Deposits turned off' : `Deposit set to $${amount}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card form" onSubmit={save} noValidate>
      <h2 className="section-title">Deposit</h2>
      <p className="muted">
        Customers pay this when they book. It is refunded when they cancel at least 24 hours before,
        or when you cancel. Use 0 for no deposit.
      </p>
      <div className={`field${error ? ' field-error' : ''}`}>
        <label htmlFor="deposit-amount">Deposit (NZD)</label>
        <input
          id="deposit-amount"
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          step={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'deposit-message' : undefined}
        />
        {error && (
          <p className="field-message" id="deposit-message" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving...' : 'Save deposit'}
        </button>
      </div>
    </form>
  );
}
