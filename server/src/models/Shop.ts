import { Schema, model, type HydratedDocument } from 'mongoose';
import { jsonOptions } from './schemaOptions';
import { openingHoursSchema, type IOpeningHours } from './ShopSettings';

// the shop that existed before there could be more than one
export const FIRST_SHOP_SLUG = 'snipslot';

// the clocks a shop can run on, New Zealand and Australia (the client offers the same list)
export const TIMEZONES = [
  'Pacific/Auckland',
  'Pacific/Chatham',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Australia/Hobart',
  'Australia/Brisbane',
  'Australia/Adelaide',
  'Australia/Darwin',
  'Australia/Perth',
] as const;

export const SHOP_STATUSES = ['pending', 'active', 'suspended'] as const;

export interface IShop {
  slug: string; // part of the web address, /s/<slug>
  name: string;
  status: (typeof SHOP_STATUSES)[number];
  // one Stripe account must not hold money for several businesses, so only the first shop has this
  depositsAllowed: boolean;
  timezone: string;
  slotStepMin: number;
  reminderLeadMin: number;
  depositAmount: number;
  // every Nth visit free; 0 is off. `since` is when it first started: only visits from then
  // count, and turning it off and on again keeps the stamps people already have
  loyalty?: { every: number; since: Date };
  openingHours: IOpeningHours[];
  createdAt: Date;
  updatedAt: Date;
}

const shopSchema = new Schema<IShop>(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      match: /^[a-z0-9]+(-[a-z0-9]+)*$/,
      maxlength: 40,
    },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    status: { type: String, enum: SHOP_STATUSES, default: 'pending' },
    depositsAllowed: { type: Boolean, default: false },
    timezone: { type: String, default: 'Pacific/Auckland' },
    slotStepMin: { type: Number, default: 15, enum: [5, 10, 15, 20, 30] },
    reminderLeadMin: { type: Number, default: 60, min: 15, max: 1440 },
    depositAmount: { type: Number, default: 0, min: 0, max: 100 },
    loyalty: {
      type: new Schema(
        {
          every: { type: Number, required: true, min: 0, max: 20 },
          since: { type: Date, required: true },
        },
        { _id: false },
      ),
    },
    openingHours: { type: [openingHoursSchema], default: [] },
  },
  { timestamps: true, toJSON: jsonOptions },
);

export type ShopDoc = HydratedDocument<IShop>;
export const ShopModel = model<IShop>('Shop', shopSchema);
