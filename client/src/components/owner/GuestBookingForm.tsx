import { useState, type FormEvent } from 'react';
import { barbersApi, scheduleApi, servicesApi } from '../../api/catalog';
import { errorMessage } from '../../api/client';
import { useLoader } from '../../hooks/useLoader';
import { formatPrice, todayInShop } from '../../utils/format';
import { FormField } from '../FormField';
import { Spinner } from '../Spinner';
import { SlotGrid } from '../booking/SlotGrid';
import type { Booking } from '../../types';

interface Props {
  // the day open on the Schedule, so a walk in today needs no date picking
  date: string;
  onDone: (booking: Booking) => void;
  onCancel: () => void;
}

// For someone who rang or walked in. They need no account; with an email address
// they get the same confirmation and reminder as everyone else.
export function GuestBookingForm({ date: startDate, onDone, onCancel }: Props) {
  const catalog = useLoader(() => Promise.all([servicesApi.list(), barbersApi.list()]));
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [barberId, setBarberId] = useState('');
  const [date, setDate] = useState(startDate < todayInShop() ? todayInShop() : startDate);
  const [start, setStart] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (catalog.loading) return <Spinner label="Loading services and barbers" />;
  if (catalog.error) return <p className="notice">{catalog.error}</p>;
  const [services, barbers] = catalog.data ?? [[], []];
  const service = serviceId || services[0]?.id || '';
  const barber = barberId || barbers[0]?.id || '';

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!start) return setError('Pick a time');
    setError(null);
    setSaving(true);
    try {
      const booking = await scheduleApi.addGuest({
        serviceId: service,
        barberId: barber,
        start,
        name: name.trim(),
        ...(phone.trim() && { phone: phone.trim() }),
        ...(email.trim() && { email: email.trim() }),
        ...(notes.trim() && { notes: notes.trim() }),
      });
      onDone(booking);
    } catch (err) {
      setError(errorMessage(err));
      // the time may have just gone, so show fresh times
      setStart(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="form guest-form" onSubmit={save}>
      <FormField id="guest-name" label="Name">
        <input
          value={name}
          maxLength={60}
          required
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </FormField>
      <div className="field-row">
        <FormField id="guest-phone" label="Phone (optional)">
          <input
            type="tel"
            value={phone}
            maxLength={20}
            autoComplete="off"
            onChange={(e) => setPhone(e.target.value)}
          />
        </FormField>
        <FormField
          id="guest-email"
          label="Email (optional)"
          hint="They get the confirmation and a reminder"
        >
          <input
            type="email"
            value={email}
            maxLength={254}
            autoComplete="off"
            onChange={(e) => setEmail(e.target.value)}
          />
        </FormField>
      </div>
      <div className="field-row">
        <FormField id="guest-service" label="Service">
          <select
            value={service}
            onChange={(e) => {
              setServiceId(e.target.value);
              setStart(null);
            }}
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}, {s.durationMin} min, {formatPrice(s.price)}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id="guest-barber" label="Barber">
          <select
            value={barber}
            onChange={(e) => {
              setBarberId(e.target.value);
              setStart(null);
            }}
          >
            {barbers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      <FormField id="guest-date" label="Day">
        <input
          type="date"
          value={date}
          min={todayInShop()}
          required
          onChange={(e) => {
            if (!e.target.value) return;
            setDate(e.target.value);
            setStart(null);
          }}
        />
      </FormField>
      {service && barber && (
        <SlotGrid
          serviceId={service}
          barberId={barber}
          date={date}
          selected={start}
          onSelect={(slot) => setStart(slot.start)}
          noWaitlist
        />
      )}
      <FormField id="guest-notes" label="Notes (optional)">
        <input value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
      </FormField>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <div className="item-actions">
        <button type="submit" className="btn btn-primary" disabled={saving || !start}>
          {saving ? 'Booking…' : 'Add booking'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
