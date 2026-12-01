import { bookingEvents } from '../events/bookingEvents';
import type { EmailService } from '../services/EmailService';
import { safely } from './safely';

// A second observer of the booking events: the customer gets an email for every change.
// Reminders are different, see notificationListener: email is only the fallback there.
export function registerEmailListener(emails: EmailService) {
  for (const event of ['booking.created', 'booking.rescheduled', 'booking.cancelled'] as const) {
    bookingEvents.on(
      event,
      safely(event, (data) => emails.notifyCustomer(event, data)),
    );
  }
}
