import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useShops } from '../../hooks/useShops';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';
import { Icon } from '../../components/Icon';
import { PersonPhoto } from '../../components/PersonPhoto';
import { DateStrip } from '../../components/booking/DateStrip';
import { SlotGrid } from '../../components/booking/SlotGrid';
import { ReviewsPanel } from '../../components/booking/ReviewsPanel';
import { RepeatForm } from '../../components/booking/RepeatForm';
import { Modal } from '../../components/Modal';
import { barbersApi, servicesApi, settingsApi } from '../../api/catalog';
import { loyaltyApi } from '../../api/loyalty';
import { LoyaltyStamps } from '../../components/booking/LoyaltyStamps';
import { bookingsApi, type MyBooking, type Slot } from '../../api/bookings';
import { ApiError, errorMessage } from '../../api/client';
import { useLoader } from '../../hooks/useLoader';
import { useToast } from '../../hooks/useToast';
import {
  formatDuration,
  formatLongDate,
  formatPrice,
  formatShortDate,
  formatTime,
  formatWorkingDays,
} from '../../utils/format';
import { depositFor } from '../../utils/deposit';
import { calendarLinks } from '../../utils/calendarLinks';
import type { Barber, Service } from '../../types';

const STEPS = ['Service', 'Barber', 'Time', 'Confirm'];

export default function BookPage() {
  const { several, nameOf, shops } = useShops();
  const { slug } = useParams();
  // everything the flow needs, loaded once
  const catalog = useLoader(() =>
    Promise.all([servicesApi.list(), barbersApi.list(), settingsApi.get()]),
  );
  // the customer's loyalty card here; a full one makes this booking free
  const loyalty = useLoader(() => loyaltyApi.forShop().catch(() => null));
  const card = loyalty.data?.enabled ? loyalty.data : null;
  const free = Boolean(card?.freeNext);
  const { notify } = useToast();
  // "Book again" arrives with the service and barber of an earlier visit
  const [params] = useSearchParams();
  const [preset, setPreset] = useState(() => ({
    service: params.get('service'),
    barber: params.get('barber'),
  }));

  const [step, setStep] = useState(0);
  const [service, setService] = useState<Service | null>(null);
  const [barber, setBarber] = useState<Barber | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<MyBooking | null>(null);
  const [repeating, setRepeating] = useState(false);
  // the reviews being read: the whole shop, or one barber
  const [reading, setReading] = useState<{ title: string; barberId?: string } | null>(null);
  const shopRating = shops.find((s) => s.slug === slug)?.rating;

  if (catalog.loading && !catalog.data) return <Spinner label="Loading the menu" />;
  if (catalog.error && !catalog.data) return <p className="notice">{catalog.error}</p>;
  const [services, barbers, settings] = catalog.data!;

  // pick them once the menu is here; a service or barber that is gone is simply not picked
  if (preset.service) {
    const s = services.find((x) => x.id === preset.service);
    const b = barbers.find((x) => x.id === preset.barber);
    setPreset({ service: null, barber: null });
    if (s) {
      setService(s);
      setBarber(b ?? null);
      setStep(b ? 2 : 1);
    }
  }

  if (services.length === 0 || barbers.length === 0) {
    return (
      <section className="page">
        <PageHeader title="Book an appointment" />
        <EmptyState
          icon="scissors"
          title="Booking opens soon"
          text="The shop is still setting things up."
        />
      </section>
    );
  }

  const pickService = (s: Service) => {
    setService(s);
    setSlot(null);
    setStep(1);
  };

  const pickBarber = (b: Barber) => {
    setBarber(b);
    setDate(null);
    setSlot(null);
    setStep(2);
  };

  // a free visit asks no deposit
  const deposit = service && slot && !free ? depositFor(settings, service.price, slot.start) : 0;

  const book = async () => {
    if (!service || !barber || !slot) return;
    setSubmitting(true);
    setError(null);
    try {
      const { booking, checkoutUrl } = await bookingsApi.create({
        serviceId: service.id,
        barberId: barber.id,
        start: slot.start,
        notes: notes.trim() || undefined,
      });
      if (checkoutUrl) {
        // Stripe's own page takes the payment and sends them back to My bookings
        window.location.assign(checkoutUrl);
        return;
      }
      setConfirmed(booking);
      notify('Booking confirmed');
    } catch (err) {
      setError(errorMessage(err));
      // the slot was taken while they were deciding: send them back to pick again
      if (err instanceof ApiError && err.status === 409) {
        setSlot(null);
        setStep(2);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const startOver = () => {
    setConfirmed(null);
    setRepeating(false);
    setService(null);
    setBarber(null);
    setDate(null);
    setSlot(null);
    setNotes('');
    setStep(0);
  };

  // ---------- success screen ----------
  if (confirmed) {
    // the shop is not part of a new booking's answer, but the calendar and repeats use it
    const thisShop = shops.find((s) => s.slug === slug);
    const booked: MyBooking = { ...confirmed, shop: confirmed.shop ?? thisShop };
    const links = calendarLinks(booked);
    return (
      <section className="page narrow">
        <div className="card success-card">
          <span className="success-icon">
            <Icon name="check" size={32} />
          </span>
          <h1>You are booked in</h1>
          <p className="muted">
            {confirmed.service.name} with {confirmed.barber.name}
          </p>
          <p className="success-when">
            {formatShortDate(confirmed.start)} at {formatTime(confirmed.start)}
          </p>
          <div className="calendar-links">
            <a
              className="btn btn-ghost btn-sm"
              href={links.google}
              target="_blank"
              rel="noreferrer"
            >
              Add to Google Calendar
            </a>
            <a
              className="btn btn-ghost btn-sm"
              href={links.outlook}
              target="_blank"
              rel="noreferrer"
            >
              Add to Outlook
            </a>
            <a className="btn btn-ghost btn-sm" href={bookingsApi.calendarUrl(booked)} download>
              Calendar file
            </a>
          </div>
          {repeating ? (
            <div className="repeat-box">
              <h2 className="section-title">Book the same again</h2>
              <RepeatForm booking={booked} />
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setRepeating(true)}
            >
              Book the same time every few weeks
            </button>
          )}
          <div className="form-actions center">
            <button type="button" className="btn btn-ghost" onClick={startOver}>
              Book another
            </button>
            <Link to="/bookings" className="btn btn-primary">
              View my bookings
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="page">
      <PageHeader
        title="Book an appointment"
        subtitle={several ? `At ${nameOf(slug)}.` : 'Pick a service, a barber and a time.'}
        action={
          several && (
            <Link to="/shops" className="btn btn-ghost btn-sm">
              Change shop
            </Link>
          )
        }
      />

      {shopRating && (
        <button
          type="button"
          className="review-summary-button"
          onClick={() => setReading({ title: `Reviews of ${nameOf(slug)}` })}
        >
          <span aria-hidden="true">★</span> {shopRating.average.toFixed(1)} from {shopRating.count}{' '}
          {shopRating.count === 1 ? 'review' : 'reviews'} · Read reviews
        </button>
      )}

      {card && (card.stamps > 0 || card.freeNext || card.freeBooked) && (
        <LoyaltyStamps card={card} />
      )}

      <ol className="stepper" aria-label="Booking steps">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={i === step ? 'is-current' : i < step ? 'is-done' : ''}
            aria-current={i === step ? 'step' : undefined}
          >
            <button type="button" disabled={i > step} onClick={() => setStep(i)}>
              <span className="step-dot">{i < step ? <Icon name="check" size={14} /> : i + 1}</span>
              <span className="step-label">{label}</span>
            </button>
          </li>
        ))}
      </ol>

      {/* step 1: service */}
      {step === 0 && (
        <ul className="choice-list">
          {services.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className={`choice${service?.id === s.id ? ' is-selected' : ''}`}
                onClick={() => pickService(s)}
              >
                {s.photoUrl && (
                  <img className="choice-thumb" src={s.photoUrl} alt="" loading="lazy" />
                )}
                <span className="choice-main">
                  <strong>{s.name}</strong>
                  {s.description && <span className="muted">{s.description}</span>}
                </span>
                <span className="choice-side">
                  <span className="price">{formatPrice(s.price)}</span>
                  <span className="muted small">{formatDuration(s.durationMin)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* step 2: barber */}
      {step === 1 && (
        <ul className="choice-list">
          {barbers.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                className={`choice${barber?.id === b.id ? ' is-selected' : ''}`}
                onClick={() => pickBarber(b)}
              >
                <PersonPhoto name={b.name} photoUrl={b.photoUrl} />
                <span className="choice-main">
                  <strong>{b.name}</strong>
                  {b.rating && (
                    <span
                      className="rating small"
                      aria-label={`Rated ${b.rating.average} out of 5 by ${b.rating.count} customers`}
                    >
                      <span aria-hidden="true">
                        ★ {b.rating.average.toFixed(1)} ({b.rating.count})
                      </span>
                    </span>
                  )}
                  {b.bio && <span className="muted">{b.bio}</span>}
                  <span className="muted small">Works {formatWorkingDays(b.workingDays)}</span>
                </span>
                <Icon name="chevronRight" className="choice-arrow" />
              </button>
              {b.rating && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm choice-extra"
                  onClick={() => setReading({ title: `Reviews of ${b.name}`, barberId: b.id })}
                >
                  Read reviews of {b.name}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* step 3: day and time */}
      {step === 2 && service && barber && (
        <div className="card">
          <h2 className="section-title">Choose a day</h2>
          <DateStrip
            value={date}
            onChange={(d) => {
              setDate(d);
              setSlot(null);
            }}
            openingHours={settings.openingHours}
            workingDays={barber.workingDays}
          />

          {error && <p className="notice">{error}</p>}

          {date ? (
            <>
              <h2 className="section-title">Free times on {formatLongDate(date)}</h2>
              <SlotGrid
                serviceId={service.id}
                barberId={barber.id}
                date={date}
                selected={slot?.start ?? null}
                onSelect={(s) => {
                  setSlot(s);
                  setError(null);
                }}
              />
            </>
          ) : (
            <p className="empty-inline">Pick a day to see the free times.</p>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!slot}
              onClick={() => setStep(3)}
            >
              Continue <Icon name="arrowRight" size={18} />
            </button>
          </div>
        </div>
      )}

      {/* step 4: confirm */}
      {step === 3 && service && barber && slot && date && (
        <div className="card summary">
          <h2 className="section-title">Check your booking</h2>
          <dl className="summary-list">
            <div>
              <dt>Service</dt>
              <dd>
                {service.name}{' '}
                <span className="muted">({formatDuration(service.durationMin)})</span>
              </dd>
            </div>
            <div>
              <dt>Barber</dt>
              <dd>{barber.name}</dd>
            </div>
            <div>
              <dt>When</dt>
              <dd>
                {formatLongDate(date)}, {formatTime(slot.start)} to {formatTime(slot.end)}
              </dd>
            </div>
            <div>
              <dt>Price</dt>
              <dd className="price">
                {free ? (
                  <>
                    Free <span className="muted small">with your loyalty card</span>
                  </>
                ) : (
                  formatPrice(service.price)
                )}
              </dd>
            </div>
            {deposit > 0 && (
              <div>
                <dt>Deposit</dt>
                <dd>
                  {formatPrice(deposit)} now, the rest at the shop.{' '}
                  <span className="muted small">
                    Refunded if you cancel at least 24 hours before.
                  </span>
                </dd>
              </div>
            )}
          </dl>

          <div className="field">
            <label htmlFor="booking-notes">Notes for your barber (optional)</label>
            <textarea
              id="booking-notes"
              rows={2}
              maxLength={300}
              value={notes}
              placeholder="eg Number 2 on the sides, keep the length on top"
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setStep(2)}
              disabled={submitting}
            >
              Change time
            </button>
            <button type="button" className="btn btn-primary" onClick={book} disabled={submitting}>
              {submitting ? 'Booking...' : deposit > 0 ? 'Continue to payment' : 'Confirm booking'}
            </button>
          </div>
        </div>
      )}
      <Modal open={reading !== null} title={reading?.title ?? ''} onClose={() => setReading(null)}>
        {reading && <ReviewsPanel barberId={reading.barberId} />}
      </Modal>
    </section>
  );
}
