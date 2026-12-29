import { DateTime } from 'luxon';
import { Types, type ClientSession } from 'mongoose';
import type { BookingRepository } from '../repositories/BookingRepository';
import type { ServiceRepository } from '../repositories/ServiceRepository';
import type { BarberRepository } from '../repositories/BarberRepository';
import type { TimeOffRepository } from '../repositories/TimeOffRepository';
import type { DepositService } from './DepositService';
import type { LoyaltyService } from './LoyaltyService';
import type { BookingDoc, IGuest } from '../models/Booking';
import type { ShopDoc } from '../models/Shop';
import type {
  BookingCreateInput,
  BookingRepeatInput,
  BookingRescheduleInput,
  GuestBookingInput,
  ReviewInput,
} from '../validators/booking.schemas';
import { database } from '../config/db';
import { AppError } from '../utils/AppError';
import { dayRange, todayIn } from '../utils/time';
import { computeSlots } from '../utils/slots';
import { inShop } from '../utils/inShop';
import { bookingEvents } from '../events/bookingEvents';
import { toEventData } from '../events/toEventData';

// who is asking, and whether they run the shop the booking is in
export interface Actor {
  id: string;
  owner: boolean;
}

const roleOf = (actor: Actor) => (actor.owner ? 'owner' : 'customer');

// one person cannot fill a barber's calendar, with repeats or without a deposit
export const MAX_UPCOMING = 10;

const isDuplicateKey = (err: unknown) =>
  typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;

// Every method gets the shop the request is about, so a booking, barber or service of
// another shop is simply "not found", whatever id is sent.
export class BookingService {
  constructor(
    private readonly bookings: BookingRepository,
    private readonly services: ServiceRepository,
    private readonly barbers: BarberRepository,
    private readonly deposits: DepositService,
    private readonly timeOff: TimeOffRepository,
    private readonly loyalty?: LoyaltyService,
  ) {}

  // ---------- slots ----------

  async getFreeSlots(
    shop: ShopDoc,
    serviceId: string,
    barberId: string,
    date: string,
    excludeBookingId?: string,
  ) {
    const [service, barber] = await Promise.all([
      this.services.findById(serviceId),
      this.barbers.findById(barberId),
    ]);
    if (!service?.active || !inShop(service, shop)) throw AppError.notFound('Service not found');
    if (!barber?.active || !inShop(barber, shop)) throw AppError.notFound('Barber not found');

    // times held for a payment that never came are free again
    await this.deposits.releaseDueQuickly(barberId);

    const { start, end } = dayRange(date, shop.timezone);
    const [booked, away] = await Promise.all([
      this.bookings.findBookedBetween(barberId, start, end),
      this.timeOff.overlapping(shop._id, barberId, start, end),
    ]);
    const busy = booked.filter((b) => b.id !== excludeBookingId);

    const slotsAround = (taken: typeof busy) =>
      computeSlots({
        date,
        timezone: shop.timezone,
        openingHours: shop.openingHours,
        slotStepMin: shop.slotStepMin,
        workingDays: barber.workingDays,
        durationMin: service.durationMin,
        // time off counts as always taken, so a whole day off reads as closed, not full
        busy: [...away, ...taken],
      });
    const slots = slotsAround(busy);
    // "fully booked" is not the same as "closed": would there be times on an empty day?
    const open = slots.length > 0 || slotsAround([]).length > 0;

    return { date, timezone: shop.timezone, slots, open, service, barber };
  }

  // The requested start must be one of the free slots we would have offered.
  // This one check covers opening hours, working days, step size, the past and clashes.
  private async claimSlot(
    shop: ShopDoc,
    serviceId: string,
    barberId: string,
    startIso: string,
    excludeId?: string,
  ) {
    const start = DateTime.fromISO(startIso).setZone(shop.timezone);
    const { slots, service, barber } = await this.getFreeSlots(
      shop,
      serviceId,
      barberId,
      start.toISODate()!,
      excludeId,
    );
    const match = slots.find((s) => +new Date(s.start) === start.toMillis());
    if (!match) {
      throw AppError.conflict('That time is not available any more. Please pick another slot.');
    }
    return { service, barber, start: new Date(match.start), end: new Date(match.end) };
  }

  // The free slot check above reads first and writes later, so another request can slip
  // in between. This checks again while holding the barber, then writes in one transaction.
  private async writeWithBarberHeld<T>(
    barberId: string,
    start: Date,
    end: Date,
    write: (session: ClientSession) => Promise<T>,
    excludeId?: string,
  ) {
    const taken = () => AppError.conflict('Someone just booked that time. Please pick another.');
    try {
      return await database.transaction(async (session) => {
        if (!(await this.barbers.lockForBooking(barberId, session))) {
          throw AppError.notFound('Barber not found');
        }
        const clash = await this.bookings.findOverlapping(barberId, start, end, session, excludeId);
        if (clash) throw taken();
        return write(session);
      });
    } catch (err) {
      // the unique index is still there as a second guard
      if (isDuplicateKey(err)) throw taken();
      throw err;
    }
  }

  // ---------- customer actions ----------

  async create(shop: ShopDoc, customerId: string, input: BookingCreateInput) {
    const { detailed, payment } = await this.book(shop, { customerId }, input, true);
    // with a deposit, the booking is only announced once it has been paid
    if (payment) {
      return { booking: detailed, checkoutUrl: await this.deposits.startCheckout(detailed) };
    }
    // let listeners (eg push to the owner) react without the booking code knowing about them
    bookingEvents.emit('booking.created', toEventData(detailed, 'customer'));
    return { booking: detailed };
  }

  // The same visit again every few weeks. Each one goes through every normal check;
  // a time that is not free is skipped and reported, never double booked.
  // Only the first visit took a deposit, so these ask for none.
  async repeat(shop: ShopDoc, id: string, actor: Actor, input: BookingRepeatInput) {
    const original = await this.findOwned(shop, id, actor);
    if (original.status !== 'booked' || original.payment?.status === 'pending') {
      throw AppError.conflict('Only a confirmed booking can be repeated');
    }
    // same time of day on the shop's clock, also across a daylight saving change
    const first = DateTime.fromJSDate(original.start).setZone(shop.timezone);
    const made: BookingDoc[] = [];
    const skipped: { start: Date; reason: string }[] = [];

    for (let i = 1; i <= input.times; i++) {
      const start = first.plus({ weeks: i * input.everyWeeks });
      try {
        const { detailed } = await this.book(
          shop,
          { customerId: actor.id },
          {
            serviceId: String(original.service),
            barberId: String(original.barber),
            start: start.toISO()!,
            notes: original.notes,
          },
          false,
        );
        bookingEvents.emit('booking.created', toEventData(detailed, 'customer'));
        made.push(detailed);
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        skipped.push({ start: start.toJSDate(), reason: err.message });
      }
    }
    return { made, skipped };
  }

  // Claims the time and writes the booking. Shared by a new booking, its repeats and
  // bookings the owner makes for someone without an account.
  private async book(
    shop: ShopDoc,
    who: { customerId: string } | { guest: IGuest },
    input: BookingCreateInput,
    withDeposit: boolean,
  ) {
    const { service, barber, start, end } = await this.claimSlot(
      shop,
      input.serviceId,
      input.barberId,
      input.start,
    );

    // a full loyalty card makes this visit free, and a free visit needs no deposit
    const cost =
      'customerId' in who && this.loyalty
        ? await this.loyalty.priceFor(shop, who.customerId, service.price)
        : { price: service.price };
    const payment =
      withDeposit && cost.price > 0
        ? await this.deposits.newPayment(shop, service.price, start)
        : undefined;
    if ('customerId' in who) {
      if ((await this.bookings.countUpcoming(shop._id, who.customerId)) >= MAX_UPCOMING) {
        throw AppError.conflict(
          `You already have ${MAX_UPCOMING} visits booked here. Cancel one to book another.`,
        );
      }
      if (payment) await this.deposits.assertMayHold(who.customerId);
    }

    const booking = await this.writeWithBarberHeld(barber.id, start, end, async (session) => {
      if (!(await this.services.lockForBooking(service.id, session))) {
        throw AppError.notFound('Service not found');
      }
      return this.bookings.createInSession(
        {
          ...('customerId' in who
            ? { customer: new Types.ObjectId(who.customerId) }
            : { guest: who.guest }),
          barber: barber._id,
          service: service._id,
          shopId: shop._id,
          start,
          end,
          priceAtBooking: cost.price,
          ...('loyaltyFree' in cost && {
            loyaltyFree: true,
            loyaltyEvery: cost.loyaltyEvery,
          }),
          notes: input.notes,
          payment,
        },
        session,
      );
    });
    return { detailed: await this.withDetails(booking), payment };
  }

  listForCustomer(shop: ShopDoc, customerId: string, scope: 'upcoming' | 'past') {
    return this.bookings.findForCustomer(shop._id, customerId, scope);
  }

  async getForActor(shop: ShopDoc, id: string, actor: Actor) {
    return this.withDetails(await this.findOwned(shop, id, actor));
  }

  async getCalendarEvent(shop: ShopDoc, id: string, actor: Actor) {
    const booking = await this.getForActor(shop, id, actor);
    if (booking.status !== 'booked' || booking.payment?.status === 'pending') {
      throw AppError.conflict('This booking is not active');
    }
    return toEventData(booking, roleOf(actor));
  }

  async reschedule(shop: ShopDoc, id: string, actor: Actor, input: BookingRescheduleInput) {
    const booking = await this.findOwned(shop, id, actor);
    this.assertChangeable(booking);
    this.assertPaid(booking);

    const barberId = input.barberId ?? booking.barber.toString();
    const { barber, start, end } = await this.claimSlot(
      shop,
      booking.service.toString(),
      barberId,
      input.start,
      booking.id,
    );

    const previousStart = booking.start;
    const previousBarberId = booking.barber.toString();
    const late = this.deposits.isLateMove(booking, actor.owner);
    // a new time means a new reminder
    const moved = await this.writeWithBarberHeld(
      barber.id,
      start,
      end,
      async (session) =>
        this.assertStillBooked(
          await this.bookings.updateIfBooked(
            id,
            {
              barber: barber._id,
              start,
              end,
              reminderSent: false,
              ...(late && { 'payment.movedLate': true }),
            },
            booking.payment?.status,
            session,
          ),
        ),
      booking.id,
    );
    const detailed = await this.withDetails(moved);
    bookingEvents.emit('booking.rescheduled', {
      ...toEventData(detailed, roleOf(actor)),
      previousStart,
      previousBarberId,
    });
    return detailed;
  }

  async addReview(shop: ShopDoc, id: string, actor: Actor, input: ReviewInput) {
    const booking = await this.findOwned(shop, id, actor);
    if (booking.status !== 'completed') {
      throw AppError.conflict('You can review a visit once it is completed');
    }
    const reviewed = await this.bookings.addReview(id, { ...input, createdAt: new Date() });
    if (!reviewed) throw AppError.conflict('You have already reviewed this visit');
    return this.withDetails(reviewed);
  }

  // The customer is back from the payment page
  async refreshPayment(shop: ShopDoc, id: string, actor: Actor) {
    await this.deposits.refresh(await this.findOwned(shop, id, actor));
    return this.getForActor(shop, id, actor);
  }

  // Cancelling keeps the record (status "cancelled") so the history stays complete
  async cancel(shop: ShopDoc, id: string, actor: Actor) {
    let booking = await this.findOwned(shop, id, actor);
    this.assertChangeable(booking);

    // Not paid yet: just give the time back, unless the payment came in this very moment
    if (booking.payment?.status === 'pending') {
      const result = await this.deposits.release(booking);
      booking = await this.findOwned(shop, id, actor);
      if (result === 'released') return this.withDetails(booking);
    }

    // a closed shop is not the customer's fault, so the deposit always comes back
    const outcome = this.deposits.outcomeOfCancel(booking, actor.owner || shop.status !== 'active');
    const cancelled = this.assertStillBooked(
      await this.bookings.updateIfBooked(
        id,
        {
          status: 'cancelled',
          cancelledAt: new Date(),
          ...(outcome && { 'payment.status': outcome }),
        },
        booking.payment?.status,
      ),
    );
    const detailed = await this.withDetails(cancelled);
    bookingEvents.emit('booking.cancelled', toEventData(detailed, roleOf(actor)));
    if (outcome === 'refund_pending') return (await this.deposits.refund(detailed)) ?? detailed;
    return detailed;
  }

  // ---------- owner actions ----------

  // Someone rang or walked in. Same checks as any booking, so the time is really free,
  // but no deposit: the owner is right there, or will see them soon.
  async createForGuest(shop: ShopDoc, input: GuestBookingInput) {
    const { name, phone, email, ...booking } = input;
    const { detailed } = await this.book(shop, { guest: { name, phone, email } }, booking, false);
    // the owner made it, so only the guest hears about it (by email, if they gave one)
    bookingEvents.emit('booking.created', toEventData(detailed, 'owner'));
    return detailed;
  }

  // a barber who signs in (staffBarberId) gets their own chair only
  async getSchedule(shop: ShopDoc, date?: string, staffBarberId?: string) {
    const day = date ?? todayIn(shop.timezone);
    const { start, end } = dayRange(day, shop.timezone);
    const bookings = await this.bookings.findForDay(shop._id, start, end, staffBarberId);
    return { date: day, timezone: shop.timezone, bookings };
  }

  async updateStatus(
    shop: ShopDoc,
    id: string,
    status: 'completed' | 'no_show',
    staffBarberId?: string,
  ) {
    const booking = await this.bookings.findById(id);
    if (!booking || !inShop(booking, shop)) throw AppError.notFound('Booking not found');
    if (staffBarberId && String(booking.barber) !== staffBarberId) {
      throw AppError.forbidden("This is another barber's appointment");
    }

    if (booking.status !== 'booked') {
      throw AppError.conflict(`This booking is already ${booking.status.replace('_', ' ')}`);
    }

    // you cannot mark tomorrow's customer as a no show today
    const { end: endOfToday } = dayRange(todayIn(shop.timezone), shop.timezone);
    if (booking.start >= endOfToday) {
      throw AppError.badRequest('You can only update bookings from today or earlier');
    }

    this.assertPaid(booking);
    const updated = this.assertStillBooked(
      await this.bookings.updateIfBooked(id, { status }, booking.payment?.status),
    );
    const detailed = await this.withDetails(updated);
    if (status === 'completed') {
      bookingEvents.emit('booking.completed', toEventData(detailed, 'owner'));
    }
    return detailed;
  }

  // ---------- helpers ----------

  // A booking of another shop does not exist here. Within the shop, customers only see
  // their own bookings and the shop's owners see all of them.
  private async findOwned(shop: ShopDoc, id: string, actor: Actor) {
    const booking = await this.bookings.findById(id);
    if (!booking || !inShop(booking, shop)) throw AppError.notFound('Booking not found');
    if (!actor.owner && booking.customer?.toString() !== actor.id) {
      throw AppError.forbidden('This booking belongs to someone else');
    }
    return booking;
  }

  private assertChangeable(booking: BookingDoc) {
    if (booking.status !== 'booked') {
      throw AppError.conflict(`This booking is already ${booking.status.replace('_', ' ')}`);
    }
    if (booking.start <= new Date()) {
      throw AppError.badRequest('This appointment has already started');
    }
  }

  private assertPaid(booking: BookingDoc) {
    if (booking.payment?.status === 'pending') {
      throw AppError.conflict('The deposit for this booking has not been paid yet');
    }
  }

  // the booking was active when we read it, but may have changed since
  private assertStillBooked(booking: BookingDoc | null) {
    if (!booking) throw AppError.conflict('This booking was just changed. Please refresh.');
    return booking;
  }

  private withDetails(booking: BookingDoc) {
    return booking.populate([
      { path: 'customer', select: 'name email picture' },
      { path: 'barber', select: 'name' },
      { path: 'service', select: 'name durationMin' },
    ]);
  }
}
