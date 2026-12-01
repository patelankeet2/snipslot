import { Types, type ClientSession, type PipelineStage } from 'mongoose';
import { BarberModel } from '../models/Barber';
import { ServiceModel } from '../models/Service';
import { BaseRepository } from './BaseRepository';
import { BookingModel, type IBooking } from '../models/Booking';

export interface StatusTotal {
  _id: string;
  count: number;
  revenue: number;
}

interface RankedRow {
  _id: Types.ObjectId;
  name: string;
  count: number;
  revenue: number;
}

export interface StatsRow {
  totals: StatusTotal[];
  daily: { _id: string; revenue: number; completed: number }[];
  hours: { _id: { weekday: number; hour: number }; count: number }[];
  services: RankedRow[];
  barbers: RankedRow[];
}

// price of the booking if it was completed, otherwise nothing
const EARNED = { $cond: [{ $eq: ['$status', 'completed'] }, '$priceAtBooking', 0] };
const DONE = { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] };
const BY_STATUS = { _id: '$status', count: { $sum: 1 }, revenue: { $sum: EARNED } };

// bookings per service or barber, most booked first, with the name filled in
const ranked = (field: 'service' | 'barber', from: string): PipelineStage.FacetPipelineStage[] => [
  { $match: { status: { $ne: 'cancelled' } } },
  { $group: { _id: `$${field}`, count: { $sum: 1 }, revenue: { $sum: EARNED } } },
  { $lookup: { from, localField: '_id', foreignField: '_id', as: 'found' } },
  { $set: { name: { $ifNull: [{ $first: '$found.name' }, 'Removed'] } } },
  { $unset: 'found' },
  { $sort: { count: -1, name: 1 } },
];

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

  // Everything the dashboard shows, worked out by MongoDB in one round trip
  async statsBetween(from: Date, to: Date, timezone: string): Promise<StatsRow> {
    const [row] = await this.model.aggregate<StatsRow>([
      { $match: { start: { $gte: from, $lt: to } } },
      {
        $facet: {
          totals: [{ $group: BY_STATUS }],
          daily: [
            {
              $group: {
                _id: { $dateToString: { date: '$start', format: '%Y-%m-%d', timezone } },
                revenue: { $sum: EARNED },
                completed: { $sum: DONE },
              },
            },
          ],
          hours: [
            { $match: { status: { $ne: 'cancelled' } } },
            {
              $group: {
                _id: {
                  weekday: { $dayOfWeek: { date: '$start', timezone } },
                  hour: { $hour: { date: '$start', timezone } },
                },
                count: { $sum: 1 },
              },
            },
          ],
          services: ranked('service', ServiceModel.collection.name),
          barbers: ranked('barber', BarberModel.collection.name),
        },
      },
    ]);
    return row;
  }

  statusTotals(from: Date, to: Date) {
    return this.model.aggregate<StatusTotal>([
      { $match: { start: { $gte: from, $lt: to } } },
      { $group: BY_STATUS },
    ]);
  }

  // Only a completed visit without a review can get one, checked in the same step
  addReview(id: string, review: NonNullable<IBooking['review']>) {
    return this.model.findOneAndUpdate(
      { _id: new Types.ObjectId(id), status: 'completed', review: { $exists: false } },
      { $set: { review } },
      { returnDocument: 'after', runValidators: true },
    );
  }

  // average and number of ratings per barber
  async ratings() {
    const rows = await this.model.aggregate<{
      _id: Types.ObjectId;
      average: number;
      count: number;
    }>([
      { $match: { 'review.rating': { $gte: 1 } } },
      { $group: { _id: '$barber', average: { $avg: '$review.rating' }, count: { $sum: 1 } } },
    ]);
    return new Map(
      rows.map((r) => [
        String(r._id),
        { average: Math.round(r.average * 10) / 10, count: r.count },
      ]),
    );
  }

  // newest reviews of visits in a period, with names for the owner
  latestReviews(from: Date, to: Date, limit = 10) {
    return this.model
      .find({ start: { $gte: from, $lt: to }, 'review.rating': { $gte: 1 } })
      .sort({ 'review.createdAt': -1 })
      .limit(limit)
      .populate('customer', 'name')
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  // finished appointments the owner has not marked as completed or no-show
  countUnmarked(from: Date, now: Date) {
    return this.model.countDocuments({
      status: 'booked',
      start: { $gte: from, $lt: now },
      end: { $lte: now },
    });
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
