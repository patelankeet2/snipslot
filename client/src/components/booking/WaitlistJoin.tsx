import { useState } from 'react';
import { waitlistApi } from '../../api/waitlist';
import { errorMessage } from '../../api/client';
import { formatLongDate } from '../../utils/format';
import { Icon } from '../Icon';

interface Props {
  serviceId: string;
  barberId: string;
  date: string;
}

// Shown instead of the times when a day is fully booked
export function WaitlistJoin({ serviceId, barberId, date }: Props) {
  const [state, setState] = useState<'idle' | 'saving' | 'joined'>('idle');
  const [error, setError] = useState<string | null>(null);

  const join = async () => {
    setState('saving');
    setError(null);
    try {
      await waitlistApi.join({ serviceId, barberId, date });
      setState('joined');
    } catch (err) {
      setError(errorMessage(err));
      setState('idle');
    }
  };

  return (
    <div className="empty-inline waitlist-join" aria-live="polite">
      {state === 'joined' ? (
        <p>
          You are on the waitlist for {formatLongDate(date)}. We will let you know if a time opens
          up.
        </p>
      ) : (
        <>
          <p>This day is fully booked. Try another day, or hear from us if a time opens up.</p>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={join}
            disabled={state === 'saving'}
          >
            <Icon name="bell" size={18} /> Join the waitlist
          </button>
          {error && <p className="form-error">{error}</p>}
        </>
      )}
    </div>
  );
}
