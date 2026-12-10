import { bookingsApi, type Slot } from '../../api/bookings';
import { useLoader } from '../../hooks/useLoader';
import { formatTime, partOfDay, todayInShop } from '../../utils/format';
import { Spinner } from '../Spinner';
import { WaitlistJoin } from './WaitlistJoin';

interface Props {
  serviceId: string;
  barberId: string;
  date: string;
  selected: string | null;
  onSelect: (slot: Slot) => void;
  excludeBookingId?: string;
  // the booking's own shop when moving it from My bookings
  shop?: string;
  // the owner booking for someone else has no use for the waitlist
  noWaitlist?: boolean;
}

// Free start times for the chosen day, grouped into morning / afternoon / evening
export function SlotGrid({
  serviceId,
  barberId,
  date,
  selected,
  onSelect,
  excludeBookingId,
  shop,
  noWaitlist,
}: Props) {
  const { data, loading, error } = useLoader(
    () => bookingsApi.slots({ serviceId, barberId, date, excludeBookingId }, shop),
    [serviceId, barberId, date, excludeBookingId, shop],
  );

  if (loading) return <Spinner label="Finding free times" />;
  if (error) return <p className="notice">{error}</p>;
  const slots = data?.slots;
  // a day off or a closed day: nothing will free up, so no waitlist either
  if (data && !data.open) {
    return (
      <p className="empty-inline">
        No appointments on this day, the barber is away or the shop is closed. Try another day.
      </p>
    );
  }
  if (!slots || slots.length === 0) {
    // today may simply be over, and someone moving a booking already has a time
    if (date === todayInShop() || excludeBookingId || noWaitlist) {
      return <p className="empty-inline">No free times on this day. Try another day.</p>;
    }
    return <WaitlistJoin key={date} serviceId={serviceId} barberId={barberId} date={date} />;
  }

  const groups = new Map<string, Slot[]>();
  for (const slot of slots) {
    const key = partOfDay(slot.start);
    groups.set(key, [...(groups.get(key) ?? []), slot]);
  }

  return (
    <div className="slot-groups">
      {[...groups.entries()].map(([label, group]) => (
        <div key={label} className="slot-group">
          <h3 className="slot-group-title">{label}</h3>
          <div className="slot-grid" role="radiogroup" aria-label={`${label} times`}>
            {group.map((slot) => (
              <button
                key={slot.start}
                type="button"
                role="radio"
                aria-checked={selected === slot.start}
                className={`slot${selected === slot.start ? ' is-selected' : ''}`}
                onClick={() => onSelect(slot)}
              >
                {formatTime(slot.start)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
