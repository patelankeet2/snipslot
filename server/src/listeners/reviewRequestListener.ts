import { bookingEvents, type ShopLookup } from '../events/bookingEvents';
import type { BookingRepository } from '../repositories/BookingRepository';
import type { EmailFactory } from '../notifications/EmailFactory';
import type { EmailService } from '../services/EmailService';
import type { PushService } from '../services/PushService';
import { safely } from './safely';

// After a visit is marked completed, the customer is asked once how it went.
// A push when it reaches them, otherwise an email, never both.
export function registerReviewRequestListener(
  bookings: BookingRepository,
  push: PushService,
  emails: EmailService,
  emailFactory: EmailFactory,
  shops: ShopLookup,
) {
  bookingEvents.on(
    'booking.completed',
    safely('booking.completed', async (data) => {
      // a guest has no account to leave a review with
      const customerId = data.customerId;
      if (!customerId) return;
      // only the first call gets the booking, so marking it twice never asks twice
      const claimed = await bookings.claimReviewRequest(data.bookingId);
      if (!claimed) return;

      const shop = await shops.info(data.shopId);
      const title = 'How was your visit?';
      const message = `Rate your ${data.serviceName} with ${data.barberName} at ${shop.name}. It takes a few seconds.`;
      const path = `/bookings?review=${data.bookingId}`;

      const sent = await push
        .sendToUser(customerId, {
          title,
          body: message,
          url: path,
          tag: `review-${data.bookingId}`,
        })
        .then((result) => result.sent)
        .catch(() => 0);
      if (sent === 0) {
        await emails.send(customerId, (name) =>
          emailFactory.notice(name, title, message, { text: 'Leave a review', path }),
        );
      }
    }),
  );
}
