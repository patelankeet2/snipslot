import { bookingEvents, type ShopLookup } from '../events/bookingEvents';
import type { NotificationFactory } from '../notifications/NotificationFactory';
import type { PushService } from '../services/PushService';
import type { EmailService } from '../services/EmailService';
import { safely } from './safely';

// Subscribes push notifications to booking events (the "observer" side)
export function registerNotificationListener(
  push: PushService,
  factory: NotificationFactory,
  emails: EmailService,
  shops: ShopLookup,
) {
  // the owner hears about every change a customer makes
  for (const event of ['booking.created', 'booking.rescheduled', 'booking.cancelled'] as const) {
    bookingEvents.on(
      event,
      safely(event, async (data) => {
        if (data.actorRole === 'owner') return; // the owner knows, they did it
        const shop = await shops.info(data.shopId);
        await push.sendToOwners(data.shopId, factory.create(event, data, shop));
      }),
    );
  }

  // The customer gets their reminder before the appointment. People who block
  // notifications, or whose push failed, get it by email instead of both.
  bookingEvents.on(
    'booking.reminder',
    safely('booking.reminder', async (data) => {
      const shop = await shops.info(data.shopId);
      // a guest has no account to push to, so only email is left
      const sent = data.customerId
        ? await push
            .sendToUser(data.customerId, factory.create('booking.reminder', data, shop))
            .then((result) => result.sent)
            .catch(() => 0)
        : 0;
      if (sent === 0) await emails.notifyCustomer('booking.reminder', data, shop);
    }),
  );
}
