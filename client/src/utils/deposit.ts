import type { Booking, ShopSettings } from '../types';
import { formatPrice } from './format';

const HOUR = 60 * 60 * 1000;

// What this booking will cost up front. Mirrors the server, which has the final say.
export function depositFor(settings: ShopSettings, price: number, start: string, now = Date.now()) {
  if (!settings.paymentsEnabled || Date.parse(start) - now < 2 * HOUR) return 0;
  const amount = Math.min(settings.depositAmount ?? 0, price);
  return amount < 1 ? 0 : amount;
}

// One line about the money on a booking card
export function depositText({ payment }: Pick<Booking, 'payment'>) {
  if (!payment) return null;
  const amount = formatPrice(payment.amount);
  switch (payment.status) {
    case 'pending':
      return `${amount} deposit to pay. The time is held for you for about 30 minutes.`;
    case 'paid':
      return `${amount} deposit paid`;
    case 'kept':
      return `${amount} deposit not refunded`;
    case 'refund_pending':
      return `${amount} deposit is being refunded`;
    case 'refunded':
      return `${amount} deposit refunded`;
    case 'refund_failed':
      return `The ${amount} refund did not work, please contact the shop`;
    case 'expired':
      return null;
  }
}

// What a customer should know before cancelling
export function refundNote(
  booking: Pick<Booking, 'payment' | 'start'> & { shop?: { status?: string } },
  now = Date.now(),
) {
  const { payment } = booking;
  if (payment?.status !== 'paid') return '';
  const amount = formatPrice(payment.amount);
  // a closed shop is not the customer's fault, so it always comes back
  if (booking.shop?.status === 'suspended') return ` Your ${amount} deposit will be refunded.`;
  return Date.parse(booking.start) - now >= 24 * HOUR && !payment.movedLate
    ? ` Your ${amount} deposit will be refunded.`
    : ` Your ${amount} deposit will not be refunded, because there is less than 24 hours notice.`;
}
