import type {
  CheckoutRequest,
  PaymentEvent,
  PaymentProvider,
  PaymentSession,
} from '../../src/services/PaymentProvider';

// Stands in for Stripe. Tests decide when a customer pays.
export class FakePayments implements PaymentProvider {
  sessions = new Map<string, PaymentSession & { request: CheckoutRequest }>();
  refunds: string[] = [];
  down = false;
  private count = 0;

  constructor(private readonly payPage = 'https://pay.test') {}

  async createCheckout(request: CheckoutRequest) {
    this.check();
    const id = `cs_${++this.count}`;
    this.sessions.set(id, {
      id,
      bookingId: request.bookingId,
      status: 'open',
      amount: request.amount,
      currency: 'nzd',
      request,
    });
    return { id, url: `${this.payPage}/${id}` };
  }

  async getSession(id: string) {
    this.check();
    return { ...this.sessions.get(id)! };
  }

  async closeSession(id: string) {
    const session = this.sessions.get(id)!;
    if (session.status !== 'open') throw new Error('Session is not open');
    session.status = 'expired';
  }

  async refund(paymentId: string, bookingId: string) {
    this.check();
    // same key as before: the provider does nothing the second time
    const key = `${paymentId}:${bookingId}`;
    if (!this.refunds.includes(key)) this.refunds.push(key);
  }

  readWebhook(body: Buffer, signature: string): PaymentEvent {
    if (signature !== 'good') throw new Error('bad signature');
    return JSON.parse(body.toString());
  }

  pay(id: string) {
    const session = this.sessions.get(id)!;
    if (session.status !== 'open') throw new Error('Session is not open');
    session.status = 'paid';
    session.paymentId = `pi_${id}`;
    return session;
  }

  private check() {
    if (this.down) throw new Error('provider is down');
  }
}
