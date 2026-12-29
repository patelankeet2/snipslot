import {
  isValidObjectId,
  Types,
  type ClientSession,
  type PipelineStage,
  type UpdateQuery,
} from 'mongoose';
import { BarberModel } from '../models/Barber';
import { ServiceModel } from '../models/Service';
import { BaseRepository } from './BaseRepository';
import { BookingModel, type IBooking, type IPayment } from '../models/Booking';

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

// reviews other customers can see, and that count towards averages
const VISIBLE = { 'review.rating': { $gte: 1 }, 'review.hidden': { $ne: true } };

export interface ReviewFilter {
  barberId?: string;
  rating?: number;
  withHidden?: boolean;
  limit?: number;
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

// held times are not real bookings (yet), so figures and reminders leave them out
const NOT_A_HOLD = { 'payment.status': { $nin: ['pending', 'expired'] as const } };

const WITH_NAMES = [
  { path: 'customer', select: 'name email picture' },
  { path: 'barber', select: 'name' },
  { path: 'service', select: 'name durationMin' },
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
  // The payment must also still be as we read it, since that decides about refunds.
  updateIfBooked(
    id: string,
    changes: UpdateQuery<IBooking>['$set'],
    payment: IPayment['status'] | undefined,
    session: ClientSession | null = null,
  ) {
    return this.model.findOneAndUpdate(
      // null also matches bookings without a payment
      { _id: new Types.ObjectId(id), status: 'booked', 'payment.status': payment ?? null },
      { $set: changes },
      { returnDocument: 'after', runValidators: true, session },
    );
  }

  // ---------- deposits ----------

  countHolds(customerId: string) {
    return this.model.countDocuments({
      customer: new Types.ObjectId(customerId),
      status: 'booked',
      'payment.status': 'pending',
    });
  }

  // how many visits someone has coming up in one shop
  countUpcoming(shopId: Types.ObjectId, customerId: string, now = new Date()) {
    return this.model.countDocuments({
      shopId,
      customer: new Types.ObjectId(customerId),
      status: 'booked',
      start: { $gt: now },
      'payment.status': { $ne: 'expired' },
    });
  }

  async findBySession(id: string, sessionId: string) {
    // the id comes from outside, and one that is not ours must not look like a failure
    if (!isValidObjectId(id)) return null;
    return this.findOne({ _id: id, 'payment.sessionId': sessionId });
  }

  findDueHolds(now: Date, barberId?: string) {
    return this.model.find({
      status: 'booked',
      'payment.status': 'pending',
      'payment.expiresAt': { $lte: now },
      ...(barberId ? { barber: new Types.ObjectId(barberId) } : {}),
    });
  }

  findUnfinishedRefunds() {
    return this.model.find({ 'payment.status': 'refund_pending' }).limit(50);
  }

  setCheckout(id: string, sessionId: string, checkoutUrl: string) {
    return this.model.updateOne(
      { _id: id },
      { $set: { 'payment.sessionId': sessionId, 'payment.checkoutUrl': checkoutUrl } },
    );
  }

  // Each of these only works from the one state it belongs to, so repeated or late
  // messages from the payment provider change nothing. Null means it did not apply.
  confirmDeposit(id: string, sessionId: string, paymentId?: string) {
    return this.model
      .findOneAndUpdate(
        {
          _id: id,
          status: 'booked',
          'payment.status': 'pending',
          'payment.sessionId': sessionId,
        },
        {
          $set: { 'payment.status': 'paid', 'payment.paymentId': paymentId },
          $unset: { 'payment.checkoutUrl': 1 },
        },
        { returnDocument: 'after' },
      )
      .populate(WITH_NAMES);
  }

  releaseHold(id: string) {
    return this.model
      .findOneAndUpdate(
        { _id: id, status: 'booked', 'payment.status': 'pending' },
        {
          $set: { status: 'cancelled', cancelledAt: new Date(), 'payment.status': 'expired' },
          $unset: { 'payment.checkoutUrl': 1 },
        },
        { returnDocument: 'after' },
      )
      .populate(WITH_NAMES);
  }

  refundLatePayment(id: string, sessionId: string, paymentId?: string) {
    return this.model.findOneAndUpdate(
      { _id: id, 'payment.status': 'expired', 'payment.sessionId': sessionId },
      { $set: { 'payment.status': 'refund_pending', 'payment.paymentId': paymentId } },
      { returnDocument: 'after' },
    );
  }

  async setRefund(id: string, to: 'refunded' | 'refund_failed') {
    if (!isValidObjectId(id)) return null;
    const from = to === 'refunded' ? ['refund_pending'] : ['refund_pending', 'refunded'];
    return this.model
      .findOneAndUpdate(
        { _id: id, 'payment.status': { $in: from as IPayment['status'][] } },
        { $set: { 'payment.status': to } },
        { returnDocument: 'after' },
      )
      .populate(WITH_NAMES);
  }

  // upcoming = still booked and not finished yet, past = everything else
  findForCustomer(
    shopId: Types.ObjectId,
    customerId: string,
    scope: 'upcoming' | 'past',
    now = new Date(),
  ) {
    const customer = new Types.ObjectId(customerId);
    const filter =
      scope === 'upcoming'
        ? { shopId, customer, status: 'booked' as const, end: { $gte: now } }
        : {
            shopId,
            customer,
            ...NOT_A_HOLD,
            $or: [{ status: { $ne: 'booked' as const } }, { end: { $lt: now } }],
          };

    return this.model
      .find(filter)
      .sort({ start: scope === 'upcoming' ? 1 : -1 })
      .limit(50)
      .populate('barber', 'name')
      .populate('service', 'name durationMin');
  }

  // a customer's own bookings in every shop, each with its shop filled in
  findForCustomerEverywhere(customerId: string, scope: 'upcoming' | 'past', now = new Date()) {
    const customer = new Types.ObjectId(customerId);
    const filter =
      scope === 'upcoming'
        ? { customer, status: 'booked' as const, end: { $gte: now } }
        : {
            customer,
            ...NOT_A_HOLD,
            $or: [{ status: { $ne: 'booked' as const } }, { end: { $lt: now } }],
          };
    return this.model
      .find(filter)
      .sort({ start: scope === 'upcoming' ? 1 : -1 })
      .limit(50)
      .populate('shopId', 'slug name timezone status')
      .populate('barber', 'name')
      .populate('service', 'name durationMin');
  }

  // real bookings that overlap the window, of one barber or of the whole shop
  findBookedInShop(shopId: Types.ObjectId, from: Date, to: Date, barberId?: string) {
    return this.model
      .find({
        shopId,
        ...(barberId && { barber: new Types.ObjectId(barberId) }),
        status: 'booked',
        'payment.status': { $ne: 'expired' },
        start: { $lt: to },
        end: { $gt: from },
      })
      .sort({ start: 1 })
      .populate('customer', 'name email')
      .populate('barber', 'name')
      .populate('service', 'name durationMin');
  }

  // One person's visits in a shop for the owner: the latest ones, and a count of
  // each status with what the completed ones were worth. Unpaid holds are not visits.
  async historyFor(
    shopId: Types.ObjectId,
    person: { customer: Types.ObjectId } | { 'guest.key': string },
    limit = 20,
    now = new Date(),
  ) {
    const match = { shopId, ...person, ...NOT_A_HOLD };
    const [visits, totals] = await Promise.all([
      this.model
        .find(match)
        .sort({ start: -1 })
        .limit(limit)
        .populate('barber', 'name')
        .populate('service', 'name'),
      this.model.aggregate<{
        _id: IBooking['status'];
        count: number;
        ahead: number;
        spent: number;
        first: Date;
      }>([
        { $match: match },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            ahead: { $sum: { $cond: [{ $gt: ['$start', now] }, 1, 0] } },
            spent: { $sum: '$priceAtBooking' },
            first: { $min: '$start' },
          },
        },
      ]),
    ]);
    return { visits, totals };
  }

  // every booking that starts inside the window, with names filled in for display
  findForDay(shopId: Types.ObjectId, from: Date, to: Date, barberId?: string) {
    return this.model
      .find({
        shopId,
        ...(barberId && { barber: new Types.ObjectId(barberId) }),
        start: { $gte: from, $lt: to },
        'payment.status': { $ne: 'expired' },
      })
      .sort({ start: 1 })
      .populate('customer', 'name email picture')
      .populate('barber', 'name')
      .populate('service', 'name durationMin');
  }

  // Grab one booking that is due a reminder and mark it in the same step.
  // Doing both at once means two job runs can never remind the same booking twice.
  claimDueReminder(shopId: Types.ObjectId, now: Date, until: Date) {
    return this.model
      .findOneAndUpdate(
        {
          shopId,
          status: 'booked',
          reminderSent: false,
          start: { $gt: now, $lte: until },
          ...NOT_A_HOLD,
        },
        { $set: { reminderSent: true } },
        { returnDocument: 'after', sort: { start: 1 } },
      )
      .populate('customer', 'name')
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  // Everything the dashboard shows, worked out by MongoDB in one round trip
  async statsBetween(
    shopId: Types.ObjectId,
    from: Date,
    to: Date,
    timezone: string,
  ): Promise<StatsRow> {
    const [row] = await this.model.aggregate<StatsRow>([
      { $match: { shopId, start: { $gte: from, $lt: to }, ...NOT_A_HOLD } },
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

  statusTotals(shopId: Types.ObjectId, from: Date, to: Date) {
    return this.model.aggregate<StatusTotal>([
      { $match: { shopId, start: { $gte: from, $lt: to }, ...NOT_A_HOLD } },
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
  async ratings(shopId: Types.ObjectId) {
    const rows = await this.model.aggregate<{
      _id: Types.ObjectId;
      average: number;
      count: number;
    }>([
      { $match: { shopId, ...VISIBLE } },
      { $group: { _id: '$barber', average: { $avg: '$review.rating' }, count: { $sum: 1 } } },
    ]);
    return new Map(
      rows.map((r) => [
        String(r._id),
        { average: Math.round(r.average * 10) / 10, count: r.count },
      ]),
    );
  }

  // average and number of ratings for each shop, or for one shop
  async shopRatings(shopId?: Types.ObjectId) {
    const rows = await this.model.aggregate<{
      _id: Types.ObjectId;
      average: number;
      count: number;
    }>([
      { $match: { ...(shopId && { shopId }), ...VISIBLE } },
      { $group: { _id: '$shopId', average: { $avg: '$review.rating' }, count: { $sum: 1 } } },
    ]);
    return new Map(
      rows.map((r) => [
        String(r._id),
        { average: Math.round(r.average * 10) / 10, count: r.count },
      ]),
    );
  }

  // A shop's reviews, newest first. Other customers never see hidden ones; the owner does.
  findReviews(
    shopId: Types.ObjectId,
    { barberId, rating, withHidden = false, limit = 20 }: ReviewFilter = {},
  ) {
    return this.model
      .find({
        shopId,
        ...(withHidden ? { 'review.rating': { $gte: 1 } } : VISIBLE),
        ...(barberId && { barber: new Types.ObjectId(barberId) }),
        ...(rating && { 'review.rating': rating }),
      })
      .sort({ 'review.createdAt': -1 })
      .limit(limit)
      .populate('customer', 'name')
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  // Each change below only works on a booking of this shop that has a review,
  // checked in the same step as the write
  setReviewHidden(shopId: Types.ObjectId, id: string, hidden: boolean) {
    return this.model.findOneAndUpdate(
      { _id: new Types.ObjectId(id), shopId, review: { $exists: true } },
      { $set: { 'review.hidden': hidden } },
      { returnDocument: 'after' },
    );
  }

  setReviewReply(shopId: Types.ObjectId, id: string, text: string | null) {
    return this.model.findOneAndUpdate(
      { _id: new Types.ObjectId(id), shopId, review: { $exists: true } },
      text
        ? { $set: { 'review.reply': { text, createdAt: new Date() } } }
        : { $unset: { 'review.reply': 1 } },
      { returnDocument: 'after', runValidators: true },
    );
  }

  // The customer may change or remove their own review for a while after leaving it
  editReview(
    id: string,
    customerId: string,
    since: Date,
    change: { rating: number; comment?: string },
  ) {
    return this.model.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        customer: new Types.ObjectId(customerId),
        'review.createdAt': { $gte: since },
      },
      {
        $set: {
          'review.rating': change.rating,
          'review.updatedAt': new Date(),
          ...(change.comment ? { 'review.comment': change.comment } : {}),
        },
        ...(change.comment ? {} : { $unset: { 'review.comment': 1 } }),
      },
      { returnDocument: 'after', runValidators: true },
    );
  }

  deleteReview(id: string, customerId: string, since: Date) {
    return this.model.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        customer: new Types.ObjectId(customerId),
        'review.createdAt': { $gte: since },
      },
      { $unset: { review: 1 } },
      { returnDocument: 'after' },
    );
  }

  // Claims the one review request a completed visit gets. Null when it was already sent.
  claimReviewRequest(id: string) {
    return this.model
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(id),
          status: 'completed',
          review: { $exists: false },
          reviewAskedAt: { $exists: false },
        },
        { $set: { reviewAskedAt: new Date() } },
        { returnDocument: 'after' },
      )
      .populate(WITH_NAMES);
  }

  // newest reviews of visits in a period, with names for the owner
  latestReviews(shopId: Types.ObjectId, from: Date, to: Date, limit = 10) {
    return this.model
      .find({ shopId, start: { $gte: from, $lt: to }, 'review.rating': { $gte: 1 } })
      .sort({ 'review.createdAt': -1 })
      .limit(limit)
      .populate('customer', 'name')
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  // finished appointments the owner has not marked as completed or no-show
  countUnmarked(shopId: Types.ObjectId, from: Date, now: Date) {
    return this.model.countDocuments({
      shopId,
      status: 'booked',
      ...NOT_A_HOLD,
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

  // Everything booked by or for one person: their account, and phone bookings made
  // with their email. For "download my data".
  allAbout(userId: string, email: string) {
    return this.model
      .find({
        $or: [{ customer: new Types.ObjectId(userId) }, { 'guest.key': email.toLowerCase() }],
      })
      .sort({ start: 1 })
      .populate('shopId', 'name')
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  // When someone deletes their account their past visits stay, so the shop's figures stay
  // right, but nothing in them points to the person any more. Star ratings stay, the
  // words they wrote go.
  async forgetPerson(userId: string, email: string) {
    const anonymous = {
      $set: { guest: { name: 'Former customer' } },
      $unset: { customer: 1, notes: 1, 'review.comment': 1 },
    };
    await this.model.updateMany({ customer: new Types.ObjectId(userId) }, anonymous);
    await this.model.updateMany({ 'guest.key': email.toLowerCase() }, anonymous);
  }

  // ---------- loyalty card ----------

  // Visits completed since the card started: how many were paid, and what the free ones
  // used up (each free visit took one card's worth of stamps, less the free one itself).
  async loyaltyCounts(shopId: Types.ObjectId, customerId: string, since: Date) {
    const [row] = await this.model.aggregate<{ paid: number; used: number }>([
      {
        $match: {
          shopId,
          customer: new Types.ObjectId(customerId),
          status: 'completed',
          start: { $gte: since },
        },
      },
      {
        $group: {
          _id: null,
          paid: { $sum: { $cond: [{ $eq: ['$loyaltyFree', true] }, 0, 1] } },
          used: {
            $sum: {
              $cond: [{ $eq: ['$loyaltyFree', true] }, { $subtract: ['$loyaltyEvery', 1] }, 0],
            },
          },
        },
      },
    ]);
    return { paid: row?.paid ?? 0, used: row?.used ?? 0 };
  }

  // a free visit already booked and still to come, so a full card gives one at a time
  findUpcomingFree(shopId: Types.ObjectId, customerId: string, now = new Date()) {
    return this.model.findOne({
      shopId,
      customer: new Types.ObjectId(customerId),
      loyaltyFree: true,
      status: 'booked',
      end: { $gt: now },
    });
  }
}
