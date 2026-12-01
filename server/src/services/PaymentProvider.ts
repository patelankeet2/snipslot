import Stripe from 'stripe';
import { AppError } from '../utils/AppError';

export interface CheckoutRequest {
  bookingId: string;
  amount: number; // dollars
  description: string;
  email?: string;
  expiresAt: Date;
  successUrl: string;
  cancelUrl: string;
}

export interface PaymentSession {
  id: string;
  bookingId: string;
  status: 'open' | 'paid' | 'expired';
  amount: number; // dollars
  currency: string;
  paymentId?: string; // what a refund is made against
}

export type PaymentEvent =
  | { type: 'session'; session: PaymentSession }
  | { type: 'refund_failed'; bookingId: string }
  | { type: 'other' };

// Kept behind an interface so tests and the browser tests never contact Stripe
export interface PaymentProvider {
  createCheckout(request: CheckoutRequest): Promise<{ id: string; url: string }>;
  getSession(id: string): Promise<PaymentSession>;
  closeSession(id: string): Promise<void>;
  refund(paymentId: string, bookingId: string): Promise<void>;
  // throws when the signature shows the message did not come from the provider
  readWebhook(body: Buffer, signature: string): PaymentEvent;
}

export class StripeProvider implements PaymentProvider {
  constructor(
    private readonly stripe: Stripe,
    private readonly webhookSecret: string,
  ) {}

  async createCheckout(r: CheckoutRequest) {
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: 'payment',
        // cards confirm straight away, slower methods would outlive the held time
        allowed_payment_method_types: ['card'],
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'nzd',
              unit_amount: Math.round(r.amount * 100),
              product_data: { name: r.description },
            },
          },
        ],
        customer_email: r.email,
        metadata: { bookingId: r.bookingId },
        expires_at: Math.floor(r.expiresAt.getTime() / 1000),
        success_url: r.successUrl,
        cancel_url: r.cancelUrl,
      },
      { idempotencyKey: `checkout-${r.bookingId}` },
    );
    if (!session.url) throw new Error('Stripe did not return a checkout page');
    return { id: session.id, url: session.url };
  }

  async getSession(id: string) {
    return this.toSession(await this.stripe.checkout.sessions.retrieve(id));
  }

  async closeSession(id: string) {
    await this.stripe.checkout.sessions.expire(id);
  }

  async refund(paymentId: string, bookingId: string) {
    try {
      await this.stripe.refunds.create(
        { payment_intent: paymentId, metadata: { bookingId } },
        // trying again after a crash can never refund twice
        { idempotencyKey: `refund-${bookingId}` },
      );
    } catch (err) {
      // an earlier attempt did go through, we just never saw the answer
      if (err instanceof Stripe.errors.StripeError && err.code === 'charge_already_refunded')
        return;
      throw err;
    }
  }

  readWebhook(body: Buffer, signature: string): PaymentEvent {
    let event;
    try {
      event = this.stripe.webhooks.constructEvent(body, signature, this.webhookSecret);
    } catch {
      throw AppError.badRequest('Invalid webhook signature');
    }

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.expired':
        return { type: 'session', session: this.toSession(event.data.object) };
      case 'refund.failed':
        return { type: 'refund_failed', bookingId: event.data.object.metadata?.bookingId ?? '' };
      default:
        return { type: 'other' };
    }
  }

  private toSession(s: Stripe.Checkout.Session): PaymentSession {
    // "complete" but not paid means the money is still on its way, so it is not over yet
    const status =
      s.payment_status === 'paid' ? 'paid' : s.status === 'expired' ? 'expired' : 'open';
    const payment = s.payment_intent;
    return {
      id: s.id,
      bookingId: s.metadata?.bookingId ?? '',
      status,
      amount: (s.amount_total ?? 0) / 100,
      currency: s.currency ?? '',
      paymentId: typeof payment === 'string' ? payment : payment?.id,
    };
  }
}
