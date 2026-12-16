import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { timeOffApi, type TimeOffInput } from '../../api/timeOff';
import { errorMessage } from '../../api/client';
import { useLoader } from '../../hooks/useLoader';
import { useToast } from '../../hooks/useToast';
import { formatShortDate, formatTime, todayInShop } from '../../utils/format';
import { timeOffLabel } from '../../utils/timeOff';
import { bookingName } from '../../utils/bookingName';
import type { Barber, Booking } from '../../types';

interface Props {
  barbers: Barber[];
  // a barber who signs in manages only their own time off
  self?: { id: string; name: string };
}

// Holidays, sick days and days the shop is closed. Customers just see no times then.
export function TimeOffCard({ barbers, self }: Props) {
  const { slug } = useParams();
  const list = useLoader(() => timeOffApi.list());
  const { notify } = useToast();
  const today = todayInShop();
  const [who, setWho] = useState('');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [partDay, setPartDay] = useState(false);
  const [fromTime, setFromTime] = useState('');
  const [toTime, setToTime] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // bookings already inside the time off that was just added
  const [clashes, setClashes] = useState<Booking[]>([]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const input: TimeOffInput = {
        from,
        to,
        // the server puts a barber's own time off on them
        ...(!self && who && { barberId: who }),
        ...(partDay && fromTime && { fromTime }),
        ...(partDay && toTime && { toTime }),
        ...(reason.trim() && { reason: reason.trim() }),
      };
      const answer = await timeOffApi.add(input);
      setClashes(answer.clashes);
      notify(
        answer.clashes.length ? 'Time off saved, some bookings need a look' : 'Time off saved',
      );
      setReason('');
      list.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await timeOffApi.remove(id);
      notify('Time off removed, those times can be booked again');
      list.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  return (
    <section className="card form time-off">
      <h2 className="section-title">{self ? 'Your time off' : 'Time off and closed days'}</h2>
      <p className="muted">
        {self
          ? 'A holiday, a sick day or an afternoon off. Customers are not offered times with you then. Days the whole shop is closed are set by the owner.'
          : 'A barber away, or the whole shop closed for a holiday. No times are offered then. Bookings you already have stay until you move or cancel them.'}
      </p>

      {list.data && list.data.length > 0 && (
        <ul className="time-off-list">
          {list.data.map((t) => (
            <li key={t.id}>
              <span>
                <strong>{t.barber ? t.barber.name : 'Whole shop'}</strong> · {timeOffLabel(t)}
                {t.reason && <span className="muted"> · {t.reason}</span>}
              </span>
              {(!self || t.barber?.id === self.id) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => remove(t.id)}
                  aria-label={`Remove time off: ${t.barber ? t.barber.name : 'whole shop'}, ${timeOffLabel(t)}`}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {clashes.length > 0 && (
        <div className="notice" role="status">
          {self ? (
            <p>
              {clashes.length === 1 ? 'This appointment is' : 'These appointments are'} inside your
              time off. Ask the owner to move or cancel {clashes.length === 1 ? 'it' : 'them'}.
            </p>
          ) : (
            <p>
              {clashes.length === 1 ? 'This booking is' : 'These bookings are'} inside the time off.
              Move or cancel {clashes.length === 1 ? 'it' : 'them'} on the{' '}
              <Link to={`/s/${slug}/owner/today`}>Schedule</Link>, and the customer will be told.
            </p>
          )}
          <ul className="repeat-list">
            {clashes.map((b) => (
              <li key={b.id}>
                {formatShortDate(b.start)} {formatTime(b.start)}, {bookingName(b)} with{' '}
                {b.barber.name}
              </li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={save} noValidate>
        {!self && (
          <div className="field">
            <label htmlFor="off-who">Who</label>
            <select id="off-who" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Whole shop (closed)</option>
              {barbers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field-row">
          <div className="field">
            <label htmlFor="off-from">First day</label>
            <input
              id="off-from"
              type="date"
              value={from}
              min={today}
              onChange={(e) => {
                setFrom(e.target.value);
                if (to < e.target.value) setTo(e.target.value);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="off-to">Last day</label>
            <input
              id="off-to"
              type="date"
              value={to}
              min={from}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        </div>
        <label className="check">
          <input type="checkbox" checked={partDay} onChange={(e) => setPartDay(e.target.checked)} />{' '}
          Only part of the day
        </label>
        {partDay && (
          <div className="field-row">
            <div className="field">
              <label htmlFor="off-from-time">From (first day)</label>
              <input
                id="off-from-time"
                type="time"
                step={900}
                value={fromTime}
                onChange={(e) => setFromTime(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="off-to-time">Until (last day)</label>
              <input
                id="off-to-time"
                type="time"
                step={900}
                value={toTime}
                onChange={(e) => setToTime(e.target.value)}
              />
            </div>
          </div>
        )}
        <div className="field">
          <label htmlFor="off-reason">
            {self
              ? 'Reason (optional, only you and the owner see it)'
              : 'Reason (optional, only you see it)'}
          </label>
          <input
            id="off-reason"
            maxLength={100}
            value={reason}
            placeholder="eg Holiday, Christmas Day"
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Add time off'}
          </button>
        </div>
      </form>
    </section>
  );
}
