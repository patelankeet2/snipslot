import type { Types } from 'mongoose';
import { guestKeyOf, type BookingDoc } from '../models/Booking';
import type { ShopDoc } from '../models/Shop';
import type { BookingRepository } from '../repositories/BookingRepository';
import type { CustomerNoteRepository, Person } from '../repositories/CustomerNoteRepository';
import { AppError } from '../utils/AppError';
import { inShop } from '../utils/inShop';

type Named = { _id?: unknown; name?: string; email?: string };

// The owner's view of one person: their visits here, what they spent and a private note.
// A person is a customer's account, or a guest found again by their email or phone.
// Everything is reached through one of their bookings, so no list of people is exposed.
export class CustomerService {
  constructor(
    private readonly bookings: BookingRepository,
    private readonly notes: CustomerNoteRepository,
  ) {}

  async history(shop: ShopDoc, bookingId: string, now = new Date()) {
    const booking = await this.bookingIn(shop, bookingId);
    await booking.populate('customer', 'name email');
    const customer = booking.customer as unknown as Named | undefined;
    const person = personOf(booking);

    const { visits, totals } = person
      ? await this.bookings.historyFor(
          shop._id,
          'customer' in person ? person : { 'guest.key': person.guestKey },
          20,
          now,
        )
      : { visits: [await booking.populate(['barber', 'service'])], totals: [] };
    const count = (status: string) => totals.find((t) => t._id === status);
    const note = person ? await this.notes.findFor(shop._id, person) : null;

    return {
      name: customer?.name ?? booking.guest?.name ?? 'A customer',
      email: customer?.email ?? booking.guest?.email,
      phone: booking.guest?.phone,
      guest: !customer,
      // without an email or phone there is nobody to recognise next time
      canKeepNote: person !== null,
      since: totals.length ? new Date(Math.min(...totals.map((t) => +t.first))) : booking.start,
      counts: {
        completed: count('completed')?.count ?? 0,
        noShow: count('no_show')?.count ?? 0,
        cancelled: count('cancelled')?.count ?? 0,
        upcoming: count('booked')?.ahead ?? 0,
      },
      spent: count('completed')?.spent ?? 0,
      visits: visits.map((v) => ({
        id: v.id,
        start: v.start,
        status: v.status,
        price: v.priceAtBooking,
        service: (v.service as unknown as Named)?.name ?? 'Removed',
        barber: (v.barber as unknown as Named)?.name ?? 'Removed',
      })),
      note: note?.text ?? null,
    };
  }

  async saveNote(shop: ShopDoc, bookingId: string, text: string) {
    const person = personOf(await this.bookingIn(shop, bookingId));
    if (!person) {
      throw AppError.badRequest('Add a phone or email to this booking to keep a note');
    }
    if (!text) {
      await this.notes.remove(shop._id, person);
      return null;
    }
    return (await this.notes.save(shop._id, person, text))?.text ?? null;
  }

  // the note for each booking on a day's schedule, by booking id
  async notesFor(shop: ShopDoc, bookings: BookingDoc[]) {
    const people = bookings.map((b) => [b.id, personOf(b)] as const);
    const customers = people.flatMap(([, p]) => (p && 'customer' in p ? [p.customer] : []));
    const guestKeys = people.flatMap(([, p]) => (p && 'guestKey' in p ? [p.guestKey] : []));
    if (!customers.length && !guestKeys.length) return {};

    const notes = await this.notes.findForMany(shop._id, customers, guestKeys);
    const result: Record<string, string> = {};
    for (const [id, p] of people) {
      const note = notes.find((n) =>
        p && 'customer' in p ? n.customer?.equals(p.customer) : p && n.guestKey === p.guestKey,
      );
      if (note) result[id] = note.text;
    }
    return result;
  }

  private async bookingIn(shop: ShopDoc, id: string) {
    const booking = await this.bookings.findById(id);
    if (!booking || !inShop(booking, shop)) throw AppError.notFound('Booking not found');
    return booking;
  }
}

// works on a booking whether or not its customer has been filled in
function personOf(booking: BookingDoc): Person | null {
  if (booking.customer) {
    // once filled in, populated() still gives the plain id
    const id = (booking.populated('customer') ?? booking.customer) as Types.ObjectId;
    return { customer: id };
  }
  // phone bookings made before the key was stored work it out the same way
  const key = booking.guest && (booking.guest.key ?? guestKeyOf(booking.guest));
  return key ? { guestKey: key } : null;
}
