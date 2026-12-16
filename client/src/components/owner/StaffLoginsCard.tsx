import { useState, type FormEvent } from 'react';
import { barbersApi, type BarberLogin } from '../../api/catalog';
import { errorMessage } from '../../api/client';
import { useLoader } from '../../hooks/useLoader';
import { useToast } from '../../hooks/useToast';
import type { Barber } from '../../types';

// Barbers who sign in see only their own day and add their own time off.
// The owner gives each one the Google email they will sign in with.
export function StaffLoginsCard({ barbers }: { barbers: Barber[] }) {
  const logins = useLoader(() => barbersApi.logins());
  const { notify } = useToast();
  const loginOf = (id: string) => logins.data?.find((l) => l.barberId === id);

  return (
    <section className="card form staff-logins">
      <h2 className="section-title">Barber sign in</h2>
      <p className="muted">
        A barber who signs in sees only their own appointments, marks them done and adds their own
        time off. They cannot see takings, customers' history or settings.
      </p>
      {logins.error && <p className="notice">{logins.error}</p>}
      <ul className="staff-list">
        {barbers.map((b) => (
          <StaffRow
            key={b.id}
            barber={b}
            login={loginOf(b.id)}
            onChange={(message) => {
              notify(message);
              logins.reload();
            }}
            onError={(message) => notify(message, 'error')}
          />
        ))}
      </ul>
    </section>
  );
}

interface RowProps {
  barber: Barber;
  login?: BarberLogin;
  onChange: (message: string) => void;
  onError: (message: string) => void;
}

function StaffRow({ barber, login, onChange, onError }: RowProps) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = await barbersApi.invite(barber.id, email.trim());
      setEmail('');
      onChange(
        saved.linked
          ? `${barber.name} can sign in now`
          : `${barber.name} is invited, and is set up when they first sign in`,
      );
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await barbersApi.removeLogin(barber.id);
      onChange(`${barber.name} can no longer sign in as a barber`);
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li>
      <strong>{barber.name}</strong>
      {login ? (
        <div className="staff-status">
          <span className="muted">
            {login.email} · {login.linked ? 'Signs in' : 'Invited, not signed in yet'}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={remove}
            aria-label={`Remove sign in for ${barber.name}`}
          >
            Remove
          </button>
        </div>
      ) : (
        <form className="staff-invite" onSubmit={invite}>
          <label className="sr-only" htmlFor={`staff-${barber.id}`}>
            Google email for {barber.name}
          </label>
          <input
            id={`staff-${barber.id}`}
            type="email"
            required
            placeholder="Their Google email"
            value={email}
            autoComplete="off"
            onChange={(e) => setEmail(e.target.value)}
          />
          <button type="submit" className="btn btn-ghost btn-sm" disabled={busy || !email.trim()}>
            Invite
          </button>
        </form>
      )}
    </li>
  );
}
