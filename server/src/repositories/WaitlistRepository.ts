import { Types } from 'mongoose';
import { BaseRepository } from './BaseRepository';
import { WaitlistModel, type IWaitlistEntry } from '../models/WaitlistEntry';

const id = (value: string) => new Types.ObjectId(value);

export interface WaitlistKey {
  customerId: string;
  barberId: string;
  serviceId: string;
  date: string;
}

export class WaitlistRepository extends BaseRepository<IWaitlistEntry> {
  constructor() {
    super(WaitlistModel);
  }

  join(
    { customerId, barberId, serviceId, date }: WaitlistKey,
    expiresAt: Date,
    shopId: Types.ObjectId,
  ) {
    return this.model
      .findOneAndUpdate(
        { customer: id(customerId), barber: id(barberId), service: id(serviceId), date },
        { $setOnInsert: { expiresAt, shopId } },
        { upsert: true, returnDocument: 'after' },
      )
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  findForCustomer(shopId: Types.ObjectId, customerId: string) {
    return this.model
      .find({ shopId, customer: id(customerId), expiresAt: { $gt: new Date() } })
      .sort({ date: 1 })
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  findForCustomerEverywhere(customerId: string) {
    return this.model
      .find({ customer: id(customerId), expiresAt: { $gt: new Date() } })
      .sort({ date: 1 })
      .populate('shopId', 'slug name timezone status')
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  findWaiting(barberId: string, date: string) {
    return this.model
      .find({ barber: id(barberId), date })
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  // Claim the right to notify in one step, so two changes at once cannot both send
  claimNotify(entryId: string, now: Date, notSince: Date) {
    return this.model.findOneAndUpdate(
      {
        _id: id(entryId),
        $or: [{ notifiedAt: { $exists: false } }, { notifiedAt: { $lt: notSince } }],
      },
      { $set: { notifiedAt: now } },
    );
  }

  leave(shopId: Types.ObjectId, entryId: string, customerId: string) {
    return this.model.findOneAndDelete({ _id: id(entryId), shopId, customer: id(customerId) });
  }

  leaveDay(customerId: string, barberId: string, date: string) {
    return this.model.deleteMany({ customer: id(customerId), barber: id(barberId), date });
  }

  // every entry, also past ones, for "download my data"
  allFor(customerId: string) {
    return this.model
      .find({ customer: id(customerId) })
      .sort({ date: 1 })
      .populate('shopId', 'name')
      .populate('barber', 'name')
      .populate('service', 'name');
  }

  removeAllFor(customerId: string) {
    return this.model.deleteMany({ customer: id(customerId) });
  }
}
