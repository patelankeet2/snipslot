import { useState } from 'react';
import { Link } from 'react-router-dom';
import { bookingsApi, type MyBooking } from '../../api/bookings';
import { errorMessage } from '../../api/client';
import { formatShortDate, formatTime } from '../../utils/format';
import { bookAgainPath } from '../../utils/calendarLinks';

interface Props {
  booking: MyBooking;
  onDone?: (made: MyBooking[]) => void;
  onCancel?: () => void;
}

type Result = Awaited<ReturnType<typeof bookingsApi.repeat>>;

// "Same time every 4 weeks": books the next few visits in one go.
// A time that is already taken is listed so the customer can pick another one.
export function RepeatForm({ booking, onDone, onCancel }: Props) {
  const [everyWeeks, setEveryWeeks] = useState(4);
  const [times, setTimes] = useState(3);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const zone = booking.shop?.timezone;
  const when = (iso: string) => `${formatShortDate(iso, zone)} at ${formatTime(iso, zone)}`;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const answer = await bookingsApi.repeat(booking, everyWeeks, times);
      setResult(answer);
      onDone?.(answer.bookings);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (result) {
    return (
      <div className="repeat-result">
        {result.bookings.length > 0 && (
          <>
            <p>
              Booked {result.bookings.length} more{' '}
              {result.bookings.length === 1 ? 'visit' : 'visits'}:
            </p>
            <ul className="repeat-list">
              {result.bookings.map((b) => (
                <li key={b.id}>{when(b.start)}</li>
              ))}
            </ul>
          </>
        )}
        {result.skipped.length > 0 && (
          <>
            <p role="status">
              {result.skipped.length === 1 ? 'This time was' : 'These times were'} not free, so
              nothing was booked for {result.skipped.length === 1 ? 'it' : 'them'}:
            </p>
            <ul className="repeat-list">
              {result.skipped.map((s) => (
                <li key={s.start}>
                  {when(s.start)}{' '}
                  {booking.shop && (
                    <Link to={bookAgainPath(booking)} className="small">
                      Pick another time
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {onCancel && (
          <div className="form-actions">
            <button type="button" className="btn btn-primary" onClick={onCancel}>
              Done
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="repeat-form">
      <p className="muted">
        Same time and barber as {when(booking.start)}. Each visit is only booked if the time is
        free.{booking.payment && ' No deposit is needed for these.'}
      </p>
      <div className="field-row">
        <div className="field">
          <label htmlFor="repeat-every">Every</label>
          <select
            id="repeat-every"
            value={everyWeeks}
            onChange={(e) => setEveryWeeks(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                {n === 1 ? 'week' : `${n} weeks`}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="repeat-times">How many more visits</label>
          <select
            id="repeat-times"
            value={times}
            onChange={(e) => setTimes(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
            Not now
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
          {saving ? 'Booking...' : 'Book these visits'}
        </button>
      </div>
    </div>
  );
}
