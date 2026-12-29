import type { BookingDoc } from '../models/Booking';
import type { BookingEventData } from './bookingEvents';

type Named = { _id?: unknown; id?: string; name?: string };

// Turn a populated booking into the plain data the event listeners need
export function toEventData(
  booking: BookingDoc,
  actorRole: BookingEventData['actorRole'],
): BookingEventData {
  const customer = booking.customer as unknown as Named;
  const service = booking.service as unknown as Named;
  const barber = booking.barber as unknown as Named;

  return {
    shopId: String(booking.shopId),
    bookingId: booking.id,
    ...(customer && { customerId: String(customer._id ?? customer) }),
    customerName: customer?.name ?? booking.guest?.name ?? 'A customer',
    ...(booking.guest?.email && { guestEmail: booking.guest.email }),
    serviceName: service?.name ?? 'an appointment',
    barberId: String(barber?._id ?? barber),
    barberName: barber?.name ?? 'your barber',
    start: booking.start,
    end: booking.end,
    updatedAt: booking.updatedAt,
    ...(booking.loyaltyFree && { free: true }),
    ...(booking.payment && {
      deposit: { amount: booking.payment.amount, status: booking.payment.status },
    }),
    actorRole,
  };
}
