import type { Request, Response } from 'express';
import { depositService } from '../container';

// Stripe calls this. The signature covers the exact bytes it sent, so the body must
// arrive here unparsed. An error answer makes Stripe send the message again later.
export async function paymentWebhook(req: Request, res: Response) {
  const event = depositService.readWebhook(req.body, req.get('stripe-signature') ?? '');
  if (event.type === 'session') await depositService.settle(event.session);
  if (event.type === 'refund_failed') await depositService.refundFailed(event.bookingId);
  res.json({ received: true });
}
