import { bookingEvents } from '../events/bookingEvents';
import type { WaitlistService } from '../services/WaitlistService';
import { safely } from './safely';

// Third observer of the booking events: a freed time goes to the people waiting for it
export function registerWaitlistListener(waitlist: WaitlistService) {
  bookingEvents.on(
    'booking.created',
    safely('booking.created', async (data) => {
      // a guest booked by the owner was never on the waitlist
      if (data.customerId) {
        await waitlist.stopWaiting(data.shopId, data.customerId, data.barberId, data.start);
      }
    }),
  );
  bookingEvents.on(
    'booking.cancelled',
    safely('booking.cancelled', (data) =>
      waitlist.timeFreed(data.shopId, data.barberId, data.start, data.customerId),
    ),
  );
  bookingEvents.on(
    'booking.released',
    safely('booking.released', (data) =>
      waitlist.timeFreed(data.shopId, data.barberId, data.start, data.customerId),
    ),
  );
  bookingEvents.on(
    'booking.rescheduled',
    safely('booking.rescheduled', async (data) => {
      if (data.customerId) {
        await waitlist.stopWaiting(data.shopId, data.customerId, data.barberId, data.start);
      }
      await waitlist.timeFreed(
        data.shopId,
        data.previousBarberId,
        data.previousStart,
        data.customerId,
      );
    }),
  );
}
