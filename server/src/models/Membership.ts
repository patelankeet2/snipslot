import { Schema, Types, model, type HydratedDocument } from 'mongoose';
import { jsonOptions } from './schemaOptions';

// Who runs which shop. Not used for permissions yet, that comes with the shop checks.
export interface IMembership {
  user: Types.ObjectId;
  shopId: Types.ObjectId;
  role: 'owner';
}

const membershipSchema = new Schema<IMembership>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    shopId: { type: Schema.Types.ObjectId, ref: 'Shop', required: true },
    role: { type: String, enum: ['owner'], default: 'owner' },
  },
  { timestamps: true, toJSON: jsonOptions },
);

membershipSchema.index({ user: 1, shopId: 1 }, { unique: true });
membershipSchema.index({ shopId: 1 });

export type MembershipDoc = HydratedDocument<IMembership>;
export const MembershipModel = model<IMembership>('Membership', membershipSchema);
