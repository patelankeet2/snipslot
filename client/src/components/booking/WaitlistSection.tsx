import { waitlistApi } from '../../api/waitlist';
import { errorMessage } from '../../api/client';
import { useLoader } from '../../hooks/useLoader';
import { useToast } from '../../hooks/useToast';
import { formatLongDate } from '../../utils/format';
import type { WaitlistEntry } from '../../types';

// The days a customer is waiting for, under their upcoming bookings
export function WaitlistSection() {
  const { data: entries, setData } = useLoader(() => waitlistApi.mine());
  const { notify } = useToast();

  if (!entries || entries.length === 0) return null;

  const leave = async (entry: WaitlistEntry) => {
    try {
      await waitlistApi.leave(entry);
      setData((list) => list?.filter((e) => e.id !== entry.id) ?? null);
      notify('You left the waitlist', 'info');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  return (
    <section className="card" aria-labelledby="waitlist-title">
      <h2 className="section-title" id="waitlist-title">
        Waitlist
      </h2>
      <ul className="waitlist">
        {entries.map((entry) => (
          <li key={entry.id}>
            <span>
              <strong>{formatLongDate(entry.date)}</strong>
              <span className="muted small">
                {entry.service.name} with {entry.barber.name}
                {entry.shop && ` at ${entry.shop.name}`}
              </span>
            </span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => leave(entry)}>
              Leave
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
