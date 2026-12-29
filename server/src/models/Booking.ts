import { Schema, Types, model, type HydratedDocument } from 'mongoose';
import { jsonOptions } from './schemaOptions';

export const BOOKING_STATUSES = ['booked', 'cancelled', 'completed', 'no_show'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'pending', // time is held, waiting for the customer to pay
  'expired', // never paid, the time was given back
  'paid',
  'kept', // cancelled too late for a refund
  'refund_pending',
  'refunded',
  'refund_failed',
] as const;

export interface IPayment {
  status: (typeof PAYMENT_STATUSES)[number];
  amount: number; // dollars
  expiresAt: Date; // when an unpaid time is given back
  checkoutUrl?: string;
  sessionId?: string;
  paymentId?: string;
  movedLate?: boolean;
}

export interface IReview {
  rating: number;
  comment?: string;
  createdAt: Date;
  updatedAt?: Date; // set when the customer edits it
  // hidden by the owner: kept, but not shown to other customers or counted in averages
  hidden?: boolean;
  reply?: { text: string; createdAt: Date };
  // left when the form said only the shop would read the comment, so it stays that way
  commentPrivate?: boolean;
}

// someone who rang or walked in: the owner booked for them, they have no account
export interface IGuest {
  name: string;
  phone?: string;
  email?: string;
  // the email, or else the phone digits, so the same person is found again next time
  key?: string;
}

// "021 555 0199" and "0215550199" are the same phone
export const guestKeyOf = (guest: Pick<IGuest, 'email' | 'phone'>) => {
  if (guest.email) return guest.email.toLowerCase();
  const digits = guest.phone?.replace(/\D/g, '');
  return digits && digits.length >= 6 ? `tel:${digits}` : undefined;
};

export interface IBooking {
  shopId?: Types.ObjectId;
  // a booking is either for a customer with an account or for a guest, never both
  customer?: Types.ObjectId;
  guest?: IGuest;
  barber: Types.ObjectId;
  service: Types.ObjectId;
  start: Date;
  end: Date;
  status: BookingStatus;
  // copied at booking time so later price changes do not rewrite history
  priceAtBooking: number;
  // the free visit of a full loyalty card, and how many visits that card needed
  loyaltyFree?: boolean;
  loyaltyEvery?: number;
  notes?: string;
  reminderSent: boolean;
  cancelledAt?: Date;
  payment?: IPayment;
  // left by the customer after a completed visit, at most once
  review?: IReview;
  // when the customer was asked for a review, so they are only asked once
  reviewAskedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const bookingSchema = new Schema<IBooking>(
  {
    // which shop this belongs to; optional until the live data has been moved
    shopId: { type: Schema.Types.ObjectId, ref: 'Shop' },
    customer: { type: Schema.Types.ObjectId, ref: 'User' },
    guest: {
      type: new Schema<IGuest>(
        {
          name: { type: String, required: true, trim: true, maxlength: 60 },
          phone: { type: String, trim: true, maxlength: 20 },
          email: { type: String, trim: true, lowercase: true, maxlength: 254 },
          key: { type: String },
        },
        { _id: false },
      ),
    },
    barber: { type: Schema.Types.ObjectId, ref: 'Barber', required: true },
    service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    status: { type: String, enum: BOOKING_STATUSES, default: 'booked' },
    priceAtBooking: { type: Number, required: true, min: 0 },
    loyaltyFree: { type: Boolean },
    loyaltyEvery: { type: Number, min: 2, max: 20 },
    notes: { type: String, trim: true, maxlength: 300 },
    reminderSent: { type: Boolean, default: false },
    cancelledAt: { type: Date },
    payment: {
      type: new Schema<IPayment>(
        {
          status: { type: String, enum: PAYMENT_STATUSES, required: true },
          amount: { type: Number, required: true, min: 1 },
          expiresAt: { type: Date, required: true },
          checkoutUrl: { type: String },
          sessionId: { type: String },
          paymentId: { type: String },
          movedLate: { type: Boolean },
        },
        {
          _id: false,
          // the provider's ids are of no use to a browser
          toJSON: {
            transform: (_doc: unknown, ret: Record<string, unknown>) => {
              delete ret.sessionId;
              delete ret.paymentId;
              return ret;
            },
          },
        },
      ),
    },
    review: {
      type: new Schema(
        {
          rating: { type: Number, required: true, min: 1, max: 5 },
          comment: { type: String, trim: true, maxlength: 500 },
          createdAt: { type: Date, required: true },
          updatedAt: { type: Date },
          hidden: { type: Boolean, default: false },
          commentPrivate: { type: Boolean },
          reply: {
            type: new Schema(
              {
                text: { type: String, required: true, trim: true, maxlength: 500 },
                createdAt: { type: Date, required: true },
              },
              { _id: false },
            ),
          },
        },
        { _id: false },
      ),
    },
    reviewAskedAt: { type: Date },
  },
  { timestamps: true, toJSON: jsonOptions },
);

// Last line of defence against double booking: only one active booking
// can start at the same time for the same barber. Cancelled ones are ignored.
bookingSchema.index(
  { barber: 1, start: 1 },
  { unique: true, partialFilterExpression: { status: 'booked' } },
);

// overlap checks and the owner's day view
bookingSchema.index({ barber: 1, start: 1, end: 1 });
// "my bookings" for a customer
bookingSchema.index({ customer: 1, start: -1 });
// the visits of someone the owner booked by phone, for their history
bookingSchema.index({ shopId: 1, 'guest.key': 1, start: -1 }, { sparse: true });
// unpaid holds and unfinished refunds
bookingSchema.index({ 'payment.status': 1, 'payment.expiresAt': 1 }, { sparse: true });
// average rating per barber
bookingSchema.index({ barber: 1, 'review.rating': 1 });
// a shop's reviews, newest first
bookingSchema.index({ shopId: 1, 'review.createdAt': -1 });
// dashboard figures over a range of days, all barbers
bookingSchema.index({ start: 1, status: 1 });
// reminder job looks for upcoming bookings that have not been reminded yet
bookingSchema.index({ status: 1, reminderSent: 1, start: 1 });

bookingSchema.pre('validate', function () {
  if (!this.customer === !this.guest?.name) {
    this.invalidate('customer', 'A booking needs either a customer or a guest name');
  }
  if (this.guest) this.guest.key = guestKeyOf(this.guest);
});

// A booking always belongs to its barber's shop: filled in when missing, refused when different
bookingSchema.pre('validate', async function () {
  if (!this.isNew && !this.isModified('barber') && !this.isModified('shopId')) return;
  const barber = await model('Barber').findById(this.barber).select('shopId').lean<{
    shopId?: Types.ObjectId;
  }>();
  if (!barber?.shopId) return;
  if (!this.shopId) this.shopId = barber.shopId;
  else if (!this.shopId.equals(barber.shopId)) {
    this.invalidate('shopId', 'A booking must be in the same shop as its barber');
  }
});

export type BookingDoc = HydratedDocument<IBooking>;
export const BookingModel = model<IBooking>('Booking', bookingSchema);
