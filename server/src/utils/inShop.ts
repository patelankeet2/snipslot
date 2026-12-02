import type { Types } from 'mongoose';

// True when a record belongs to the shop. Records without a shop belong to none.
export const inShop = (record: { shopId?: Types.ObjectId | null }, shop: { _id: Types.ObjectId }) =>
  Boolean(record.shopId?.equals(shop._id));
