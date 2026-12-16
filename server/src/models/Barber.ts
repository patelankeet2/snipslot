import { Schema, Types, model, type HydratedDocument } from 'mongoose';
import { jsonOptions } from './schemaOptions';

export interface IBarber {
  shopId?: Types.ObjectId;
  name: string;
  bio?: string;
  photoUrl?: string;
  // 0 = Sunday ... 6 = Saturday, same as JavaScript's getDay()
  workingDays: number[];
  active: boolean;
  // raised inside every booking transaction, see BarberRepository.lockForBooking
  bookingLock?: number;
  // the barber's own sign in: the email the owner invited, and the account once they use it.
  // Never sent to customers, so both are left out unless asked for.
  inviteEmail?: string;
  account?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const barberSchema = new Schema<IBarber>(
  {
    // which shop this belongs to; optional until the live data has been moved
    shopId: { type: Schema.Types.ObjectId, ref: 'Shop' },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    bio: { type: String, trim: true, maxlength: 300 },
    photoUrl: { type: String },
    workingDays: {
      type: [{ type: Number, min: 0, max: 6 }],
      default: [1, 2, 3, 4, 5],
    },
    active: { type: Boolean, default: true },
    bookingLock: { type: Number, select: false },
    inviteEmail: { type: String, trim: true, lowercase: true, maxlength: 254, select: false },
    account: { type: Schema.Types.ObjectId, ref: 'User', select: false },
  },
  { timestamps: true, toJSON: jsonOptions },
);

// a signed in person's barbers, and an invite found by email
barberSchema.index({ account: 1 }, { sparse: true });
barberSchema.index({ inviteEmail: 1 }, { sparse: true });

export type BarberDoc = HydratedDocument<IBarber>;
export const BarberModel = model<IBarber>('Barber', barberSchema);
