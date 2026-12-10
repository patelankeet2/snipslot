import { useState, type FormEvent } from 'react';
import { customersApi } from '../../api/catalog';
import { errorMessage } from '../../api/client';
import { useLoader } from '../../hooks/useLoader';
import { formatPrice, formatShortDate, formatTime } from '../../utils/format';
import { Spinner } from '../Spinner';
import type { BookingStatus } from '../../types';

const STATUS: Record<BookingStatus, string> = {
  booked: 'Booked',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'No show',
};

interface Props {
  bookingId: string;
  // tells the Schedule the note changed, so every visit of this person shows it
  onNoteSaved: () => void;
}

// Who is in the chair: how often they come, if they turn up, and what the shop
// keeps in mind about them. The note is never shown to the customer.
export function CustomerPanel({ bookingId, onNoteSaved }: Props) {
  const { data, error, loading } = useLoader(() => customersApi.history(bookingId), [bookingId]);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (loading) return <Spinner label="Loading their visits" />;
  if (error || !data) return <p className="notice">{error}</p>;
  const text = note ?? data.note ?? '';

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const saved = await customersApi.saveNote(bookingId, text.trim());
      setNote(saved ?? '');
      setMessage(saved ? 'Note saved' : 'Note removed');
      onNoteSaved();
    } catch (err) {
      setMessage(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="customer-panel">
      <p className="muted">
        {data.guest ? 'Booked by phone or walk in' : 'Books online'} · first booked{' '}
        {formatShortDate(data.since)}
        {data.phone && (
          <>
            {' · '}
            <a href={`tel:${data.phone.replace(/[^\d+]/g, '')}`}>{data.phone}</a>
          </>
        )}
        {data.email && (
          <>
            {' · '}
            <a href={`mailto:${data.email}`}>{data.email}</a>
          </>
        )}
      </p>

      <dl className="stats stats-four customer-stats">
        <div className="stat">
          <dt className="stat-label">Visits</dt>
          <dd className="stat-value">{data.counts.completed}</dd>
        </div>
        <div className="stat">
          <dt className="stat-label">No shows</dt>
          <dd className="stat-value">{data.counts.noShow}</dd>
        </div>
        <div className="stat">
          <dt className="stat-label">Cancelled</dt>
          <dd className="stat-value">{data.counts.cancelled}</dd>
        </div>
        <div className="stat">
          <dt className="stat-label">Spent</dt>
          <dd className="stat-value">{formatPrice(data.spent)}</dd>
        </div>
      </dl>

      {data.canKeepNote ? (
        <form className="form" onSubmit={save}>
          <label htmlFor="customer-note">Private note</label>
          <textarea
            id="customer-note"
            rows={3}
            maxLength={500}
            value={text}
            placeholder="eg number 2 fade, likes it short on top"
            aria-describedby="customer-note-hint"
            onChange={(e) => setNote(e.target.value)}
          />
          <p className="field-hint" id="customer-note-hint">
            Not shown to them in the app, but included if they download their data, as the Privacy
            Act allows. Write it as you would say it to their face.
          </p>
          <div className="item-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving…' : 'Save note'}
            </button>
            {message && (
              <span className="muted small" role="status">
                {message}
              </span>
            )}
          </div>
        </form>
      ) : (
        <p className="muted small">
          This booking has only a name. Add a phone or email next time to keep a note and see their
          visits together.
        </p>
      )}

      <h3 className="section-title">Visits</h3>
      <ul className="visit-list">
        {data.visits.map((v) => (
          <li key={v.id}>
            <span>
              {formatShortDate(v.start)}, {formatTime(v.start)} · {v.service} with {v.barber}
            </span>
            <span className={`badge status-badge-${v.status}`}>{STATUS[v.status]}</span>
          </li>
        ))}
      </ul>
      {data.visits.length === 20 && <p className="muted small">Showing the latest 20.</p>}
    </div>
  );
}
