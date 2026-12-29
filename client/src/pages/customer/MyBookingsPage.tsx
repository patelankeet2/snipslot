import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState } from '../../components/EmptyState';
import { LoyaltyCards } from '../../components/booking/LoyaltyCards';
import { Spinner } from '../../components/Spinner';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { ReviewForm } from '../../components/booking/ReviewForm';
import { WaitlistSection } from '../../components/booking/WaitlistSection';
import { RescheduleForm } from '../../components/booking/RescheduleForm';
import { RepeatForm } from '../../components/booking/RepeatForm';
import { bookingsApi, type MyBooking } from '../../api/bookings';
import { barbersApi, settingsApi } from '../../api/catalog';
import { errorMessage } from '../../api/client';
import { useLoader } from '../../hooks/useLoader';
import { useToast } from '../../hooks/useToast';
import { useOutbox } from '../../hooks/useOutbox';
import { useShops } from '../../hooks/useShops';
import { DATA_SYNCED } from '../../components/SyncManager';
import {
  dateParts,
  formatDuration,
  formatPrice,
  formatShortDate,
  formatTime,
} from '../../utils/format';
import { depositText, refundNote } from '../../utils/deposit';
import { bookAgainPath, calendarLinks } from '../../utils/calendarLinks';
import type { BookingStatus } from '../../types';

type Tab = 'upcoming' | 'past';

const STATUS_LABEL: Record<BookingStatus, string> = {
  booked: 'Booked',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'Missed',
};

// bookings from several shops are listed together, each in its own shop's time
const zoneOf = (b: MyBooking) => b.shop?.timezone;
// a suspended shop: its customers can still cancel, nothing else
const closed = (b: MyBooking) => b.shop?.status === 'suspended';
// a review can be changed for 7 days after it was left (the server checks too)
const EDIT_DAYS = 7;
const canEditReview = (b: MyBooking) =>
  Boolean(b.review?.createdAt) &&
  Date.now() - Date.parse(b.review!.createdAt!) < EDIT_DAYS * 24 * 60 * 60 * 1000;

export default function MyBookingsPage() {
  // a link from the review request opens the past visits, where the form is
  const [tab, setTab] = useState<Tab>(() =>
    new URLSearchParams(window.location.search).has('review') ? 'past' : 'upcoming',
  );
  const bookings = useLoader(() => bookingsApi.mine(tab), [tab]);
  const [moving, setMoving] = useState<MyBooking | null>(null);
  // the reschedule picker needs the working days and opening hours of the booking's own shop
  const movingShop = moving?.shop?.slug;
  const extras = useLoader(
    () => Promise.all([barbersApi.list(false, movingShop), settingsApi.get(movingShop)]),
    [movingShop],
  );
  const { bookPath, several } = useShops();
  const { notify } = useToast();

  const [cancelling, setCancelling] = useState<MyBooking | null>(null);
  const [reviewing, setReviewing] = useState<MyBooking | null>(null);
  const [repeating, setRepeating] = useState<MyBooking | null>(null);

  // changes made offline that have not reached the server yet, by booking id
  const outbox = useOutbox();
  const pendingFor = new Map(outbox.map((item) => [item.bookingId, item]));

  // once queued changes have synced, fetch the real state from the server
  const { reload } = bookings;
  useEffect(() => {
    window.addEventListener(DATA_SYNCED, reload);
    return () => window.removeEventListener(DATA_SYNCED, reload);
  }, [reload]);

  // Back from the payment page. The address is cleaned first, so a reload does nothing again.
  const [params, setParams] = useSearchParams();
  const handled = useRef(false);
  useEffect(() => {
    const result = params.get('deposit');
    const id = params.get('booking');
    // wait for the list, which says which shop the booking is in
    if (!result || !id || handled.current || !bookings.data) return;
    handled.current = true;
    setParams({}, { replace: true });
    if (result !== 'paid') return;
    const booking = bookings.data.find((b) => b.id === id);
    if (!booking) return;
    bookingsApi
      .refreshPayment(booking)
      .then((b) =>
        b.payment?.status === 'paid'
          ? notify('Deposit paid, you are booked in')
          : notify('Your payment is still being processed', 'info'),
      )
      .catch((err) => notify(errorMessage(err), 'error'))
      .finally(reload);
  }, [params, setParams, notify, reload, bookings.data]);

  const reschedule = async (start: string) => {
    if (!moving) return;
    const result = await bookingsApi.reschedule(moving, start);
    if (result.queued) {
      notify('You are offline. The new time will be saved when you reconnect.', 'info');
    } else {
      const updated = result.booking;
      bookings.setData(
        (list) =>
          list
            ?.map((b) => (b.id === updated.id ? updated : b))
            .sort((a, b) => a.start.localeCompare(b.start)) ?? null,
      );
      notify(
        `Moved to ${formatShortDate(updated.start, zoneOf(updated))} at ${formatTime(updated.start, zoneOf(updated))}`,
      );
    }
    setMoving(null);
  };

  // Opened from the "How was your visit?" message: the form opens for that visit
  const reviewId = params.get('review');
  const linkedVisit =
    (reviewId &&
      tab === 'past' &&
      bookings.data?.find((b) => b.id === reviewId && b.status === 'completed' && !b.review)) ||
    null;
  const shownReview = reviewing ?? linkedVisit;
  const closeReview = () => {
    setReviewing(null);
    if (reviewId) setParams({}, { replace: true });
  };

  const replaceBooking = (updated: MyBooking) =>
    bookings.setData((list) => list?.map((b) => (b.id === updated.id ? updated : b)) ?? null);

  const review = async (rating: number, comment: string) => {
    if (!shownReview) return;
    const editing = Boolean(shownReview.review);
    replaceBooking(
      editing
        ? await bookingsApi.editReview(shownReview, rating, comment)
        : await bookingsApi.review(shownReview, rating, comment),
    );
    closeReview();
    notify(editing ? 'Review updated' : 'Thanks for your review');
  };

  const deleteReview = async () => {
    if (!shownReview) return;
    replaceBooking(await bookingsApi.deleteReview(shownReview));
    closeReview();
    notify('Review deleted');
  };

  const cancel = async () => {
    if (!cancelling) return;
    try {
      const result = await bookingsApi.cancel(cancelling);
      if (result.queued) {
        notify('You are offline. The cancellation will be sent when you reconnect.', 'info');
      } else {
        bookings.setData((list) => list?.filter((b) => b.id !== cancelling.id) ?? null);
        notify('Booking cancelled');
      }
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const movingBarber = moving && extras.data?.[0].find((b) => b.id === moving.barber.id);

  return (
    <section className="page">
      <PageHeader
        title="My bookings"
        subtitle="Your upcoming and past appointments."
        action={
          <Link to={bookPath} className="btn btn-primary">
            <Icon name="plus" size={18} /> New booking
          </Link>
        }
      />

      <LoyaltyCards />

      <div className="tabs" role="tablist" aria-label="Bookings">
        {(['upcoming', 'past'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? 'is-active' : ''}
            onClick={() => setTab(t)}
          >
            {t === 'upcoming' ? 'Upcoming' : 'Past'}
          </button>
        ))}
      </div>

      {bookings.loading && !bookings.data && <Spinner label="Loading your bookings" />}
      {bookings.error && <p className="notice">{bookings.error}</p>}

      {bookings.data && bookings.data.length === 0 && (
        <EmptyState
          icon="calendar"
          title={tab === 'upcoming' ? 'No upcoming bookings' : 'Nothing here yet'}
          text={
            tab === 'upcoming'
              ? 'When you book a cut it will show up here.'
              : 'Past and cancelled appointments will show up here.'
          }
          action={
            tab === 'upcoming' && (
              <Link className="btn btn-primary" to={bookPath}>
                Book now
              </Link>
            )
          }
        />
      )}

      {bookings.data && bookings.data.length > 0 && (
        <ul className="booking-list">
          {bookings.data.map((b) => (
            <li
              key={b.id}
              className={`card my-booking status-${b.status}${pendingFor.has(b.id) ? ' is-pending' : ''}`}
            >
              <div className="date-badge" aria-hidden="true">
                <span>{dateParts(b.start, zoneOf(b)).weekday}</span>
                <strong>{dateParts(b.start, zoneOf(b)).day}</strong>
                <span>{dateParts(b.start, zoneOf(b)).month}</span>
              </div>

              <div className="booking-info">
                <div className="item-title">
                  <h2>{b.service.name}</h2>
                  {b.status === 'booked' && b.payment?.status === 'pending' ? (
                    <span className="badge status-badge-no_show">Awaiting deposit</span>
                  ) : (
                    <span className={`badge status-badge-${b.status}`}>
                      {STATUS_LABEL[b.status]}
                    </span>
                  )}
                </div>
                <p className="muted">
                  {formatShortDate(b.start, zoneOf(b))}, {formatTime(b.start, zoneOf(b))} to{' '}
                  {formatTime(b.end, zoneOf(b))}
                </p>
                <p className="muted">
                  with {b.barber.name}
                  {several && b.shop && ` at ${b.shop.name}`} ·{' '}
                  {formatDuration(b.service.durationMin)} ·{' '}
                  {b.loyaltyFree ? 'Free with your loyalty card' : formatPrice(b.priceAtBooking)}
                </p>
                {depositText(b) && <p className="muted small">{depositText(b)}</p>}
                {b.notes && <p className="booking-notes">“{b.notes}”</p>}
                {closed(b) && b.status === 'booked' && (
                  <p className="notice small" role="status">
                    This shop is closed for now. You can still cancel, and any deposit is refunded
                    in full.
                  </p>
                )}
                {pendingFor.has(b.id) && (
                  <p className="pending-note">
                    <Icon name="clock" size={14} /> Waiting to sync:{' '}
                    {pendingFor.get(b.id)!.kind === 'cancel' ? 'cancellation' : 'new time'}
                  </p>
                )}
              </div>

              {tab === 'past' && b.shop && !closed(b) && (
                <div className="item-actions">
                  <Link className="btn btn-ghost btn-sm" to={bookAgainPath(b)}>
                    <Icon name="calendar" size={16} /> Book again
                  </Link>
                </div>
              )}

              {b.status === 'completed' && !closed(b) && (
                <div className="item-actions">
                  {b.review ? (
                    <>
                      <span className="rating" aria-label={`You gave ${b.review.rating} out of 5`}>
                        <span aria-hidden="true">{'★'.repeat(b.review.rating)}</span>
                      </span>
                      {canEditReview(b) && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setReviewing(b)}
                        >
                          Edit review
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setReviewing(b)}
                    >
                      Rate this visit
                    </button>
                  )}
                </div>
              )}

              {tab === 'upcoming' && b.status === 'booked' && !pendingFor.has(b.id) && (
                <div className="item-actions">
                  {closed(b) ? null : b.payment?.status === 'pending' ? (
                    b.payment.checkoutUrl && (
                      <a className="btn btn-primary btn-sm" href={b.payment.checkoutUrl}>
                        Pay deposit
                      </a>
                    )
                  ) : (
                    <>
                      <a
                        className="btn btn-ghost btn-sm"
                        href={bookingsApi.calendarUrl(b)}
                        download
                      >
                        <Icon name="plus" size={16} /> Calendar
                      </a>
                      <a
                        className="btn btn-ghost btn-sm"
                        href={calendarLinks(b).google}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Google
                      </a>
                      <a
                        className="btn btn-ghost btn-sm"
                        href={calendarLinks(b).outlook}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Outlook
                      </a>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setRepeating(b)}
                      >
                        Repeat
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setMoving(b)}
                      >
                        <Icon name="calendar" size={16} /> Reschedule
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setCancelling(b)}
                  >
                    <Icon name="close" size={16} /> Cancel
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {tab === 'upcoming' && <WaitlistSection />}

      <Modal
        open={shownReview !== null}
        title={shownReview?.review ? 'Edit your review' : 'Rate your visit'}
        onClose={closeReview}
      >
        {shownReview && (
          <ReviewForm
            key={shownReview.id}
            booking={shownReview}
            onSubmit={review}
            onCancel={closeReview}
            onDelete={shownReview.review ? deleteReview : undefined}
          />
        )}
      </Modal>

      <Modal
        open={repeating !== null}
        title="Book the same again"
        onClose={() => setRepeating(null)}
      >
        {repeating && (
          <RepeatForm
            key={repeating.id}
            booking={repeating}
            onDone={(made) => made.length > 0 && reload()}
            onCancel={() => setRepeating(null)}
          />
        )}
      </Modal>

      <Modal open={moving !== null} title="Pick a new time" onClose={() => setMoving(null)}>
        {moving && movingBarber && extras.data ? (
          <RescheduleForm
            booking={moving}
            barber={movingBarber}
            openingHours={extras.data[1].openingHours}
            onSubmit={reschedule}
            onCancel={() => setMoving(null)}
          />
        ) : (
          <Spinner />
        )}
      </Modal>

      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel this booking?"
        message={
          cancelling
            ? `${cancelling.service.name} on ${formatShortDate(cancelling.start, zoneOf(cancelling))} at ${formatTime(cancelling.start, zoneOf(cancelling))} will be cancelled and the time freed up for someone else.${refundNote(cancelling)}`
            : ''
        }
        confirmLabel="Cancel booking"
        danger
        onConfirm={cancel}
        onClose={() => setCancelling(null)}
      />
    </section>
  );
}
