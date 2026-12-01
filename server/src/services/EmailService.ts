import type { BookingEventData, BookingEventName } from '../events/bookingEvents';
import type { EmailFactory } from '../notifications/EmailFactory';
import type { UserRepository } from '../repositories/UserRepository';
import type { EmailSender } from './EmailSender';
import { logger } from '../utils/logger';

export class EmailService {
  constructor(
    private readonly users: UserRepository,
    private readonly factory: EmailFactory,
    // null when no provider is set up: the app works the same, just without emails
    private readonly sender: EmailSender | null,
  ) {}

  get enabled() {
    return this.sender !== null;
  }

  // Returns false when there was nothing to send
  async notifyCustomer(event: BookingEventName, data: BookingEventData) {
    if (!this.sender) return false;

    const user = await this.users.findById(data.customerId);
    // accounts from before this setting existed have no value, which counts as on
    if (!user || user.emailUpdates === false) return false;

    await this.sender.send({
      ...this.factory.create(event, data),
      to: { email: user.email, name: user.name },
    });
    logger.info('Email sent', { event, bookingId: data.bookingId });
    return true;
  }
}
