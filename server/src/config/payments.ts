import Stripe from 'stripe';
import { env } from './env';
import { StripeProvider, type PaymentProvider } from '../services/PaymentProvider';

// null when Stripe is not set up: the app works the same, bookings just need no deposit.
// An object, so tests can put a fake provider in.
export const payments: { provider: PaymentProvider | null } = {
  provider: env.paymentsEnabled
    ? new StripeProvider(
        new Stripe(env.STRIPE_SECRET_KEY!, { timeout: 15_000 }),
        env.STRIPE_WEBHOOK_SECRET!,
      )
    : null,
};
