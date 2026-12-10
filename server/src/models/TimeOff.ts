import { Schema, Types, model, type HydratedDocument } from 'mongoose';
import { jsonOptions } from './schemaOptions';

// A barber away (holiday, sick day, an afternoon off) or, without a barber,
// the whole shop closed, eg on Christmas Day. No times are offered inside it.
export interface ITimeOff {
  shopId: Types.ObjectId;
  barber?: Types.ObjectId | null; // empty means the whole shop
  start: Date;
  end: Date;
  reason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const timeOffSchema = new Schema<ITimeOff>(
  {
    shopId: { type: Schema.Types.ObjectId, ref: 'Shop', required: true },
    barber: { type: Schema.Types.ObjectId, ref: 'Barber', default: null },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    reason: { type: String, trim: true, maxlength: 100 },
  },
  { timestamps: true, toJSON: jsonOptions },
);

// what is still coming up in a shop, and what overlaps one day
timeOffSchema.index({ shopId: 1, end: 1 });

export type TimeOffDoc = HydratedDocument<ITimeOff>;
export const TimeOffModel = model<ITimeOff>('TimeOff', timeOffSchema);
