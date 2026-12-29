import { useState } from 'react';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';
import { Icon } from '../../components/Icon';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { GuestBookingForm } from '../../components/owner/GuestBookingForm';
import { CustomerPanel } from '../../components/owner/CustomerPanel';
import { scheduleApi } from '../../api/catalog';
import { errorMessage } from '../../api/client';
import { useLoader } from '../../hooks/useLoader';
import { useToast } from '../../hooks/useToast';
import { formatLongDate, formatPrice, formatTime, shiftDay, todayInShop } from '../../utils/format';
import { depositText } from '../../utils/deposit';
import { bookingName } from '../../utils/bookingName';
import type { Booking, BookingStatus } from '../../types';

const STATUS_LABEL: Record<BookingStatus, string> = {
  booked: 'Booked',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'No-show',
};

// The owner's day across all barbers. With `staff`, a barber's own day: they mark their
// visits, but adding, cancelling and the customer card stay with the owner.
export default function SchedulePage({ staff = false }: { staff?: boolean }) {
  const today = todayInShop();
  const [date, setDate] = useState(today);
  const { notify } = useToast();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  // the booking whose customer the owner is looking at
  const [viewing, setViewing] = useState<Booking | null>(null);
  const [noteChanged, setNoteChanged] = useState(false);

  const { data, setData, loading, error, reload } = useLoader(
    () => scheduleApi.forDay(date),
    [date],
  );
  const bookings = data?.bookings ?? [];
  const notes = data?.notes ?? {};

  const counts = {
    total: bookings.filter((b) => b.status !== 'cancelled').length,
    done: bookings.filter((b) => b.status === 'completed').length,
    noShow: bookings.filter((b) => b.status === 'no_show').length,
  };

  const replace = (updated: Booking) =>
    setData((d) =>
      d ? { ...d, bookings: d.bookings.map((b) => (b.id === updated.id ? updated : b)) } : d,
    );

  const setStatus = async (booking: Booking, status: 'completed' | 'no_show') => {
    setUpdatingId(booking.id);
    try {
      replace(await scheduleApi.setStatus(booking.id, status));
      notify(`${bookingName(booking)} marked as ${STATUS_LABEL[status].toLowerCase()}`);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const cancel = async (booking: Booking) => {
    try {
      replace(await scheduleApi.cancel(booking.id));
      notify(`Booking for ${bookingName(booking)} cancelled`);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  // a booking still ahead can be cancelled; from today back it can be marked done
  const upcoming = (b: Booking) => new Date(b.start) > new Date();

  return (
    <section className="page">
      <PageHeader
        title={staff ? 'My day' : 'Schedule'}
        subtitle={
          staff ? 'Your appointments for the day.' : 'Appointments across all barbers for the day.'
        }
      />

      <div className="day-nav card">
        <button
          type="button"
          className="icon-btn"
          aria-label="Previous day"
          onClick={() => setDate((d) => shiftDay(d, -1))}
        >
          <Icon name="chevronLeft" />
        </button>

        <div className="day-nav-centre">
          <strong>{formatLongDate(date)}</strong>
          <input
            type="date"
            aria-label="Pick a date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>

        <button
          type="button"
          className="icon-btn"
          aria-label="Next day"
          onClick={() => setDate((d) => shiftDay(d, 1))}
        >
          <Icon name="chevronRight" />
        </button>

        {date !== today && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDate(today)}>
            Today
          </button>
        )}
      </div>

      {!staff && (
        <div className="schedule-actions">
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} /> Add booking
          </button>
          <span className="muted small">For someone who rang or walked in</span>
        </div>
      )}

      <div className="stats">
        <div className="stat">
          <span className="stat-value">{counts.total}</span>
          <span className="stat-label">Appointments</span>
        </div>
        <div className="stat">
          <span className="stat-value">{counts.done}</span>
          <span className="stat-label">Completed</span>
        </div>
        <div className="stat">
          <span className="stat-value">{counts.noShow}</span>
          <span className="stat-label">No-shows</span>
        </div>
      </div>

      {loading && !data && <Spinner label="Loading the schedule" />}
      {error && <p className="notice">{error}</p>}

      {data && bookings.length === 0 && (
        <EmptyState
          icon="calendar"
          title="Nothing booked"
          text={
            staff
              ? 'No appointments with you on this day yet.'
              : 'No appointments on this day yet. Online bookings appear here, and you can add one for someone who rang or walked in.'
          }
        />
      )}

      {bookings.length > 0 && (
        <ol className="timeline">
          {bookings.map((b) => (
            <li key={b.id} className={`card booking-row status-${b.status}`}>
              <div className="booking-time">
                <strong>{formatTime(b.start)}</strong>
                <span className="muted">{formatTime(b.end)}</span>
              </div>

              <div className="booking-info">
                <div className="item-title">
                  <h2>
                    {staff ? (
                      bookingName(b)
                    ) : (
                      <button
                        type="button"
                        className="customer-link"
                        onClick={() => setViewing(b)}
                        aria-label={`About ${bookingName(b)}: visits and note`}
                      >
                        {bookingName(b)}
                      </button>
                    )}
                  </h2>
                  <span className={`badge status-badge-${b.status}`}>{STATUS_LABEL[b.status]}</span>
                  {b.guest && <span className="badge">Phone or walk in</span>}
                  {b.loyaltyFree && <span className="badge">Free visit</span>}
                </div>
                <p className="muted">
                  {b.service.name} with {b.barber.name} · {formatPrice(b.priceAtBooking)}
                </p>
                {b.guest?.phone && (
                  <p className="muted small">
                    <a href={`tel:${b.guest.phone.replace(/[^\d+]/g, '')}`}>{b.guest.phone}</a>
                  </p>
                )}
                {depositText(b) && b.payment?.status !== 'pending' && (
                  <p className="muted small">{depositText(b)}</p>
                )}
                {b.notes && <p className="booking-notes">“{b.notes}”</p>}
                {notes[b.id] && (
                  <p className="customer-note">
                    <strong>Your note:</strong> {notes[b.id]}
                  </p>
                )}
              </div>

              {b.payment?.status === 'pending' && b.status === 'booked' && (
                <span className="badge status-badge-no_show">Awaiting deposit</span>
              )}
              {!staff && b.status === 'booked' && upcoming(b) && (
                <div className="item-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setCancelling(b)}
                    aria-label={`Cancel booking for ${bookingName(b)} at ${formatTime(b.start)}`}
                  >
                    <Icon name="close" size={16} /> Cancel
                  </button>
                </div>
              )}
              {b.status === 'booked' && date <= today && b.payment?.status !== 'pending' && (
                <div className="item-actions">
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    disabled={updatingId === b.id}
                    onClick={() => setStatus(b, 'completed')}
                  >
                    <Icon name="check" size={16} /> Completed
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={updatingId === b.id}
                    onClick={() => setStatus(b, 'no_show')}
                  >
                    <Icon name="ban" size={16} /> No-show
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      <Modal open={adding} title="Add a booking" onClose={() => setAdding(false)}>
        {adding && (
          <GuestBookingForm
            date={date}
            onCancel={() => setAdding(false)}
            onDone={(booking) => {
              setAdding(false);
              notify(`Booked ${bookingName(booking)} at ${formatTime(booking.start)}`);
              reload();
            }}
          />
        )}
      </Modal>

      <Modal
        open={viewing !== null}
        title={viewing ? bookingName(viewing) : 'Customer'}
        onClose={() => {
          setViewing(null);
          // the same note shows on all their visits that day
          if (noteChanged) reload();
          setNoteChanged(false);
        }}
      >
        {viewing && (
          <CustomerPanel bookingId={viewing.id} onNoteSaved={() => setNoteChanged(true)} />
        )}
      </Modal>

      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel this booking?"
        message={
          cancelling
            ? `${bookingName(cancelling)}, ${cancelling.service.name} at ${formatTime(cancelling.start)}. They are told about it, and any deposit is refunded.`
            : ''
        }
        confirmLabel="Cancel booking"
        danger
        onConfirm={() => (cancelling ? cancel(cancelling) : undefined)}
        onClose={() => setCancelling(null)}
      />
    </section>
  );
}
