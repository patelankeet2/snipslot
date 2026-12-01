import type { BookingEventName, BookingEvents } from '../events/bookingEvents';
import { logger } from '../utils/logger';

// A failed notification is logged and never breaks the booking request that caused it
export const safely =
  <K extends BookingEventName>(event: K, send: (data: BookingEvents[K]) => Promise<unknown>) =>
  async (data: BookingEvents[K]) => {
    try {
      await send(data);
    } catch (err) {
      logger.error('Booking listener failed', {
        event,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };
