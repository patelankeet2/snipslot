import { Schema, Types, model, type HydratedDocument } from 'mongoose';
import { jsonOptions } from './schemaOptions';

export interface IWaitlistEntry {
  shopId?: Types.ObjectId;
  customer: Types.ObjectId;
  barber: Types.ObjectId;
  service: Types.ObjectId;
  date: string; // calendar day in shop time, "2030-01-08"
  // last time we told them, so one busy morning does not send a message per change
  notifiedAt?: Date;
  expiresAt: Date;
}

const waitlistSchema = new Schema<IWaitlistEntry>(
  {
    // which shop this belongs to; optional until the live data has been moved
    shopId: { type: Schema.Types.ObjectId, ref: 'Shop' },
    customer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    barber: { type: Schema.Types.ObjectId, ref: 'Barber', required: true },
    service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    date: { type: String, required: true },
    notifiedAt: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, toJSON: jsonOptions },
);

// joining twice changes nothing
waitlistSchema.index({ customer: 1, barber: 1, service: 1, date: 1 }, { unique: true });
// who is waiting for this barber on this day
waitlistSchema.index({ barber: 1, date: 1 });
// MongoDB deletes entries by itself once the day is over
waitlistSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type WaitlistDoc = HydratedDocument<IWaitlistEntry>;
export const WaitlistModel = model<IWaitlistEntry>('WaitlistEntry', waitlistSchema);
