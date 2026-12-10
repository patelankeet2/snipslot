import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '../api/auth';
import { errorMessage } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { Icon } from './Icon';
import { Modal } from './Modal';

// The person's rights over their own data: a copy to keep, and leaving for good
export function AccountDataCard() {
  const { signOut } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setWord('');
    setError(null);
  };

  const remove = async (e: FormEvent) => {
    e.preventDefault();
    setDeleting(true);
    setError(null);
    try {
      await authApi.deleteMe();
    } catch (err) {
      setError(errorMessage(err));
      setDeleting(false);
      return;
    }
    // the account is gone; clear this device too, whatever the sign out call says
    await signOut().catch(() => undefined);
    notify('Your account has been deleted');
    navigate('/login', { replace: true });
  };

  return (
    <section className="card form account-data">
      <h2 className="section-title">Your data</h2>
      <p className="muted">
        Download a copy of everything SnipSlot holds about you: your profile, bookings, reviews,
        waitlist and the notes shops keep about you.
      </p>
      <a className="btn btn-ghost" href={authApi.exportUrl()} download>
        <Icon name="download" size={18} /> Download my data
      </a>

      <p className="muted">
        Deleting your account cancels your upcoming bookings and removes your name, email and
        everything you wrote. Shops keep the record that a visit happened, without your details.
      </p>
      <button type="button" className="btn btn-danger" onClick={() => setOpen(true)}>
        Delete my account
      </button>

      <Modal open={open} title="Delete your account?" onClose={close}>
        {open && (
          <form className="form" onSubmit={remove}>
            <ul className="delete-list">
              <li>Your upcoming bookings are cancelled, and the shops are told.</li>
              <li>A deposit is refunded under the usual rule: with more than 24 hours notice.</li>
              <li>Your reviews keep their stars, but your words are removed.</li>
              <li>This cannot be undone. Signing in again starts a new, empty account.</li>
            </ul>
            <label htmlFor="delete-word">Type DELETE to confirm</label>
            <input
              id="delete-word"
              value={word}
              autoComplete="off"
              onChange={(e) => setWord(e.target.value)}
            />
            {error && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}
            <div className="item-actions">
              <button
                type="submit"
                className="btn btn-danger"
                disabled={word !== 'DELETE' || deleting}
              >
                {deleting ? 'Deleting…' : 'Delete my account'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={close}>
                Keep my account
              </button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
}
