import { Types, type ClientSession } from 'mongoose';
import { BaseRepository } from './BaseRepository';
import { BookingModel, type IBooking } from '../models/Booking';

export class BookingRepository extends BaseRepository<IBooking> {
  constructor() {
    super(BookingModel);
  }

  // Two time ranges overlap when each one starts before the other ends.
  // excludeId lets a reschedule ignore the booking that is being moved.
  findOverlapping(
    barberId: string,
    start: Date,
    end: Date,
    session: ClientSession,
    excludeId?: string,
  ) {
    return this.model
      .findOne({
        barber: new Types.ObjectId(barberId),
        status: 'booked',
        start: { $lt: end },
        end: { $gt: start },
        ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}),
      })
      .session(session);
  }

  async createInSession(data: Partial<IBooking>, session: ClientSession) {
    // create() only accepts a session when it is given an array
    const [booking] = await this.model.create([data], { session });
    return booking;
  }

  // Only changes a booking that is still active, checked in the same step as the write.
  // Returns null if someone else cancelled or finished it first.
  updateIfBooked(id: string, changes: Partial<IBooking>, session: ClientSession | null = null) {
    return this.model.findOneAndUpdate(
      { _id: new Types.ObjectId(id), status: 'booked' },
      { $set: changes },
      { returnDocument: 'after', runValidators: true, session },
    );
  }

  // upcoming = still booked and not finished yet, past = everything else
  findForCustomer(customerId: string, scope: 'upcoming' | 'past', now = new Date()) {
    const customer = new Types.ObjectId(customerId);
    const filter =
      scope === 'upcoming'
        ? { customer, status: 'booked' as const, end: { $gte: now } }
        : { customer, $or: [{ status: { $ne: 'booked' as const } }, { end: { $lt: now } }] };

    return this.model
      .find(filter)
      .sort({ start: scope === 'upcoming' ? 1 : -1 })
      .limit(50)
      .populate('barber', 'name')
      .populate('service', 'name durationMin');
  }

  // every booking that starts inside the window, with names filled in for display
  findForDay(from: Date, to: Date) {
    return this.model
      .find({ start: { $gte: from, $lt: to } })
      .sort({ start: 1 })
      .populate('customer', 'name email picture')
      .populate('barber', 'name')
      .populate('service', 'name durationMin');
  }

  // Grab one booking that is due a reminder and mark it in the same step.
  // Doing both at once means two job runs can never remind the same booking twice.
  claimDueReminder(now: Date, until: Date) {
    return this.model
      .findOneAndUpdate(
        { status: 'booked', reminderSent: false, start: { $gt: now, $lte: until } },
        { $set: { reminderSent: true } },
        { returnDocument: 'after', sort: { start: 1 } },
      )
      .populate('customer', 'name')
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  // active bookings for a barber inside a window, used to work out free slots
  findBookedBetween(barberId: string, from: Date, to: Date) {
    return this.model
      .find({
        barber: new Types.ObjectId(barberId),
        status: 'booked',
        start: { $lt: to },
        end: { $gt: from },
      })
      .sort({ start: 1 });
  }
}
