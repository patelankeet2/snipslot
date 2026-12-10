import { Schema, Types, model, type HydratedDocument } from 'mongoose';
import { jsonOptions } from './schemaOptions';

// What the shop remembers about a regular, eg "number 2 fade, short on top".
// Only the shop's owners ever see it. One note per person per shop.
export interface ICustomerNote {
  shopId: Types.ObjectId;
  // a customer with an account, or a guest found by their email or phone
  customer?: Types.ObjectId;
  guestKey?: string;
  text: string;
  createdAt: Date;
  updatedAt: Date;
}

const customerNoteSchema = new Schema<ICustomerNote>(
  {
    shopId: { type: Schema.Types.ObjectId, ref: 'Shop', required: true },
    customer: { type: Schema.Types.ObjectId, ref: 'User' },
    guestKey: { type: String },
    text: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { timestamps: true, toJSON: jsonOptions },
);

customerNoteSchema.index(
  { shopId: 1, customer: 1 },
  { unique: true, partialFilterExpression: { customer: { $exists: true } } },
);
customerNoteSchema.index(
  { shopId: 1, guestKey: 1 },
  { unique: true, partialFilterExpression: { guestKey: { $exists: true } } },
);

export type CustomerNoteDoc = HydratedDocument<ICustomerNote>;
export const CustomerNoteModel = model<ICustomerNote>('CustomerNote', customerNoteSchema);
