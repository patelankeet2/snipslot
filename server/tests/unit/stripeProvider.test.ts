import Stripe from 'stripe';
import { describe, expect, it, vi } from 'vitest';
import { StripeProvider } from '../../src/services/PaymentProvider';

const SECRET = 'whsec_test_secret';

// the real Stripe library with a fake network underneath, so nothing leaves the machine
function setup(answer: object = {}, status = 200) {
  const fetchMock = vi.fn(
    async (_url: string, _init: RequestInit) =>
      new Response(JSON.stringify(answer), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  const stripe = new Stripe('sk_test_123', {
    httpClient: Stripe.createFetchHttpClient(fetchMock as unknown as typeof fetch),
    maxNetworkRetries: 0,
  });
  return { provider: new StripeProvider(stripe, SECRET), fetchMock, stripe };
}

const session = (change: object) => ({
  id: 'cs_1',
  object: 'checkout.session',
  status: 'complete',
  payment_status: 'paid',
  amount_total: 1050,
  currency: 'nzd',
  payment_intent: 'pi_1',
  metadata: { bookingId: 'b1' },
  ...change,
});

describe('StripeProvider', () => {
  it('opens a card payment in cents, with a key that stops duplicates', async () => {
    const { provider, fetchMock } = setup({ id: 'cs_1', url: 'https://checkout.stripe.com/x' });
    const result = await provider.createCheckout({
      bookingId: 'b1',
      amount: 10.5,
      description: 'Deposit',
      expiresAt: new Date('2030-01-01T00:00:00Z'),
      successUrl: 'https://shop.test/ok',
      cancelUrl: 'https://shop.test/no',
    });
    expect(result).toEqual({ id: 'cs_1', url: 'https://checkout.stripe.com/x' });

    const [, init] = fetchMock.mock.calls[0];
    const body = new URLSearchParams(String(init.body));
    expect(body.get('line_items[0][price_data][unit_amount]')).toBe('1050');
    expect(body.get('line_items[0][price_data][currency]')).toBe('nzd');
    expect(body.get('allowed_payment_method_types[0]')).toBe('card');
    expect(body.get('metadata[bookingId]')).toBe('b1');
    expect(JSON.stringify(init.headers)).toContain('checkout-b1');
  });

  it.each([
    ['paid', { payment_status: 'paid', status: 'complete' }],
    ['open', { payment_status: 'unpaid', status: 'open' }],
    ['expired', { payment_status: 'unpaid', status: 'expired' }],
    // finished on the page, but the money is still on its way
    ['open', { payment_status: 'unpaid', status: 'complete' }],
  ])('reads a session as %s', async (expected, change) => {
    const { provider } = setup(session(change));
    expect(await provider.getSession('cs_1')).toEqual({
      id: 'cs_1',
      bookingId: 'b1',
      status: expected,
      amount: 10.5,
      currency: 'nzd',
      paymentId: 'pi_1',
    });
  });

  it('counts an already refunded payment as done, and other errors as errors', async () => {
    const failing = (code: string) =>
      setup({ error: { type: 'invalid_request_error', code, message: 'no' } }, 400).provider;
    await expect(failing('charge_already_refunded').refund('pi_1', 'b1')).resolves.toBeUndefined();
    await expect(failing('charge_disputed').refund('pi_1', 'b1')).rejects.toThrow();
  });

  it('accepts signed webhooks and refuses forged or changed ones', () => {
    const { provider, stripe } = setup();
    const payload = JSON.stringify({
      id: 'evt_1',
      object: 'event',
      type: 'checkout.session.completed',
      data: { object: session({}) },
    });
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });

    expect(provider.readWebhook(Buffer.from(payload), header)).toMatchObject({
      type: 'session',
      session: { status: 'paid', bookingId: 'b1' },
    });
    const changed = Buffer.from(payload.replace('"b1"', '"b2"'));
    expect(() => provider.readWebhook(changed, header)).toThrow('Invalid webhook signature');
    expect(() => provider.readWebhook(Buffer.from(payload), '')).toThrow();

    const old = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: SECRET,
      timestamp: Math.floor(Date.now() / 1000) - 3600,
    });
    expect(() => provider.readWebhook(Buffer.from(payload), old)).toThrow();
  });
});
