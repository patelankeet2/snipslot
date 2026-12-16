import type { BookingEventData, MessageEventName, ShopInfo } from '../events/bookingEvents';
import type { EmailContent, EmailFactory } from '../notifications/EmailFactory';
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

  notifyCustomer(event: MessageEventName, data: BookingEventData, shop: ShopInfo) {
    const write = () => this.factory.create(event, data, shop);
    if (data.customerId) return this.send(data.customerId, write);
    // a guest the owner booked: the address they gave, if they gave one
    return this.sendTo(data.guestEmail, data.customerName, write);
  }

  // Returns false when there was nothing to send
  async send(userId: string, write: (name: string) => EmailContent) {
    if (!this.sender) return false;

    const user = await this.users.findById(userId);
    // accounts from before this setting existed have no value, which counts as on
    if (!user || user.emailUpdates === false) return false;

    return this.sendTo(user.email, user.name, write);
  }

  // someone who may have no account yet, eg a barber who was just invited
  async sendTo(email: string | undefined, name: string, write: (name: string) => EmailContent) {
    if (!this.sender || !email) return false;
    const content = write(name);
    await this.sender.send({ ...content, to: { email, name } });
    logger.info('Email sent', { subject: content.subject });
    return true;
  }
}
