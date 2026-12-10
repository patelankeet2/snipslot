import type { Booking } from '../types';

// the person a booking is for, whether they have an account or the owner booked them
export const bookingName = (b: Pick<Booking, 'customer' | 'guest'>) =>
  b.customer?.name ?? b.guest?.name ?? 'A customer';
