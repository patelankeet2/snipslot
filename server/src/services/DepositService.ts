import type { BookingDoc, IPayment } from '../models/Booking';
import type { BookingRepository } from '../repositories/BookingRepository';
import type { ShopDoc } from '../models/Shop';
import type { PaymentProvider, PaymentSession } from './PaymentProvider';
import { bookingEvents } from '../events/bookingEvents';
import { toEventData } from '../events/toEventData';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// Stripe keeps a payment page open for at least 30 minutes
const PAY_WITHIN = 31 * MINUTE;
// the time is held a little longer, for a payment made at the last moment
const HOLD_FOR = 35 * MINUTE;
// too close to the appointment to hold it while someone pays
const NO_DEPOSIT_WITHIN = 2 * HOUR;
const REFUND_NOTICE = 24 * HOUR;
const MAX_HOLDS = 2;

const unavailable = () =>
  new AppError(
    503,
    'Payments are not available right now, please try again shortly',
    'PAYMENT_UNAVAILABLE',
  );

const problem = (err: unknown) => (err instanceof Error ? err.message : String(err));

// Everything about the money side of a booking. While a deposit is unpaid the booking
// already has status "booked" with payment "pending", so nobody else can take the time.
export class DepositService {
  constructor(
    private readonly bookings: BookingRepository,
    private readonly payments: { provider: PaymentProvider | null },
    private readonly appUrl: string,
  ) {}

  get enabled() {
    return this.payments.provider !== null;
  }

  // The unpaid payment a new booking starts with, or undefined when none is needed
  // Only shops allowed to take deposits through this account ask for one.
  async newPayment(
    shop: ShopDoc,
    price: number,
    start: Date,
    now = new Date(),
  ): Promise<IPayment | undefined> {
    if (!this.enabled || !shop.depositsAllowed) return undefined;
    if (start.getTime() - now.getTime() < NO_DEPOSIT_WITHIN) return undefined;
    const { depositAmount } = shop;
    const amount = Math.min(depositAmount ?? 0, price);
    if (amount < 1) return undefined;
    return { status: 'pending', amount, expiresAt: new Date(now.getTime() + HOLD_FOR) };
  }

  // Holding times without paying must not be a way to block the diary
  async assertMayHold(customerId: string) {
    if ((await this.bookings.countHolds(customerId)) >= MAX_HOLDS) {
      throw AppError.conflict('Pay for or cancel the bookings you have waiting first');
    }
  }

  // Opens the payment page for a held booking. If that fails the time is given back.
  async startCheckout(booking: BookingDoc) {
    const data = toEventData(booking, 'customer');
    const email = (booking.customer as unknown as { email?: string }).email;
    const back = (result: string) =>
      `${this.appUrl}/bookings?deposit=${result}&booking=${booking.id}`;
    try {
      const { id, url } = await this.provider().createCheckout({
        bookingId: booking.id,
        amount: booking.payment!.amount,
        description: `Deposit: ${data.serviceName} with ${data.barberName}`,
        email,
        expiresAt: new Date(Date.now() + PAY_WITHIN),
        successUrl: back('paid'),
        cancelUrl: back('later'),
      });
      await this.bookings.setCheckout(booking.id, id, url);
      return url;
    } catch (err) {
      logger.error('Could not start a deposit payment', { message: problem(err) });
      await this.bookings.releaseHold(booking.id);
      throw unavailable();
    }
  }

  // Called by the webhook and when the customer comes back. Safe to run any number of times.
  async settle(session: PaymentSession) {
    if (session.status === 'expired') {
      const booking = await this.bookings.findBySession(session.bookingId, session.id);
      if (booking?.payment?.status === 'pending') await this.giveBack(booking.id);
      return;
    }
    if (session.status !== 'paid') return;

    const booking = await this.bookings.findBySession(session.bookingId, session.id);
    if (!booking?.payment) {
      logger.error('Payment for an unknown booking', { session: session.id });
      return;
    }
    if (session.currency !== 'nzd' || session.amount !== booking.payment.amount) {
      logger.error('Payment does not match the deposit', { bookingId: booking.id });
      return;
    }

    const paid = await this.bookings.confirmDeposit(booking.id, session.id, session.paymentId);
    if (paid) {
      // only now is it a real booking, so only now does anyone hear about it
      bookingEvents.emit('booking.created', toEventData(paid, 'customer'));
      return;
    }

    // paid for a time that had already been given back: the money goes back too
    const late = await this.bookings.refundLatePayment(booking.id, session.id, session.paymentId);
    if (late) await this.refund(late);
  }

  // Ask the provider what happened, in case its webhook is late
  async refresh(booking: BookingDoc) {
    const { status, sessionId } = booking.payment ?? {};
    if (status === 'pending' && sessionId) {
      await this.settle(await this.ask((provider) => provider.getSession(sessionId)));
    }
  }

  // Give a held time back. The payment page is closed first, so it can never be paid
  // for afterwards. Returns "paid" when the customer was just in time.
  async release(booking: BookingDoc): Promise<'paid' | 'released'> {
    const sessionId = booking.payment?.sessionId;
    if (sessionId) {
      let session = await this.ask((provider) => provider.getSession(sessionId));
      if (session.status === 'open') {
        session = await this.ask(async (provider) => {
          // fails when it was paid or closed this moment; the next line tells which
          await provider.closeSession(sessionId).catch(() => undefined);
          return provider.getSession(sessionId);
        });
      }
      if (session.status === 'open') {
        throw AppError.conflict('Your payment is still being processed, please try again shortly');
      }
      if (session.status === 'paid') {
        await this.settle(session);
        return 'paid';
      }
    }
    await this.giveBack(booking.id);
    return 'released';
  }

  // For people waiting to see the free times: if the provider is slow they get the list
  // without the held times, and the check carries on in the background.
  async releaseDueQuickly(barberId: string) {
    const work = this.releaseDue(barberId).catch((err) =>
      logger.warn('Could not check held times', { message: problem(err) }),
    );
    let timer: NodeJS.Timeout | undefined;
    const enough = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, 2000);
    });
    await Promise.race([work, enough]);
    clearTimeout(timer);
  }

  async releaseDue(barberId?: string, now = new Date()) {
    for (const booking of await this.bookings.findDueHolds(now, barberId)) {
      try {
        await this.release(booking);
      } catch (err) {
        // not sure whether it was paid, so keep holding it and try again later
        logger.warn('Could not release a held time', {
          bookingId: booking.id,
          message: problem(err),
        });
      }
    }
  }

  // What happens to a paid deposit when the booking is cancelled
  outcomeOfCancel(booking: BookingDoc, byShop: boolean, now = new Date()) {
    if (booking.payment?.status !== 'paid') return undefined;
    const enoughNotice = booking.start.getTime() - now.getTime() >= REFUND_NOTICE;
    return byShop || (enoughNotice && !booking.payment.movedLate) ? 'refund_pending' : 'kept';
  }

  // Moving a booking at the last moment and then cancelling it must not win a refund
  isLateMove(booking: BookingDoc, byShop: boolean, now = new Date()) {
    return (
      booking.payment?.status === 'paid' &&
      !byShop &&
      booking.start.getTime() - now.getTime() < REFUND_NOTICE
    );
  }

  // The booking already says refund_pending, so a failure here is retried by the job
  async refund(booking: BookingDoc) {
    try {
      await this.provider().refund(booking.payment!.paymentId!, booking.id);
      return await this.bookings.setRefund(booking.id, 'refunded');
    } catch (err) {
      logger.error('Refund failed, will try again', {
        bookingId: booking.id,
        message: problem(err),
      });
      return null;
    }
  }

  async refundFailed(bookingId: string) {
    logger.error('The bank refused a refund, contact the customer', { bookingId });
    await this.bookings.setRefund(bookingId, 'refund_failed');
  }

  readWebhook(body: Buffer, signature: string) {
    return this.provider().readWebhook(body, signature);
  }

  // Run by the timer: give unpaid times back and finish interrupted refunds
  async maintain() {
    if (!this.enabled) return;
    await this.releaseDue();
    for (const booking of await this.bookings.findUnfinishedRefunds()) await this.refund(booking);
  }

  private async giveBack(bookingId: string) {
    const released = await this.bookings.releaseHold(bookingId);
    if (released) bookingEvents.emit('booking.released', toEventData(released, 'system'));
  }

  // A question the customer is waiting for, with a clear message when nobody answers
  private async ask<T>(question: (provider: PaymentProvider) => Promise<T>) {
    const provider = this.provider();
    try {
      return await question(provider);
    } catch (err) {
      logger.error('The payment provider did not answer', { message: problem(err) });
      throw unavailable();
    }
  }

  private provider() {
    if (!this.payments.provider) throw AppError.notFound('Payments are not set up');
    return this.payments.provider;
  }
}
