import type { BookingEventData, BookingEventName } from '../events/bookingEvents';
import { logger } from '../utils/logger';

// A failed notification is logged and never breaks the booking request that caused it
export const safely =
  (event: BookingEventName, send: (data: BookingEventData) => Promise<unknown>) =>
  async (data: BookingEventData) => {
    try {
      await send(data);
    } catch (err) {
      logger.error('Notification listener failed', {
        event,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };
