import type { ClientSession, Types } from 'mongoose';
import { BaseRepository } from './BaseRepository';
import { BarberModel, type IBarber } from '../models/Barber';

export class BarberRepository extends BaseRepository<IBarber> {
  constructor() {
    super(BarberModel);
  }

  // same idea as services: rarely changes, fine to read from a secondary
  findActive(shopId: Types.ObjectId) {
    return this.model.find({ shopId, active: true }).sort({ name: 1 }).read('secondaryPreferred');
  }

  // Changing the barber makes two bookings for the same barber conflict with each
  // other, so MongoDB handles them one after the other. Returns false if the barber has gone.
  async lockForBooking(id: string, session: ClientSession) {
    const result = await this.model.updateOne(
      { _id: id, active: true },
      { $inc: { bookingLock: 1 } },
      { session, timestamps: false },
    );
    return result.matchedCount === 1;
  }

  findAll(shopId: Types.ObjectId) {
    return this.model.find({ shopId }).sort({ active: -1, name: 1 });
  }

  // ---------- barbers who sign in ----------

  // the barber this person is in this shop, if they are one and still working there
  staffBarber(shopId: Types.ObjectId, userId: string) {
    return this.model.findOne({ shopId, account: userId, active: true });
  }

  // every shop where this person is a barber, with the shop filled in
  staffOf(userId: string) {
    return this.model
      .find({ account: userId, active: true })
      .populate('shopId', 'slug name timezone status');
  }

  // who can sign in as which barber, for the owner
  logins(shopId: Types.ObjectId) {
    return this.model
      .find({ shopId, inviteEmail: { $exists: true } })
      .select('+inviteEmail +account');
  }

  findInviteInShop(shopId: Types.ObjectId, email: string) {
    return this.model.findOne({ shopId, inviteEmail: email }).select('+inviteEmail');
  }

  setLogin(id: Types.ObjectId, email: string, account?: Types.ObjectId) {
    return this.model.updateOne(
      { _id: id },
      account
        ? { $set: { inviteEmail: email, account } }
        : { $set: { inviteEmail: email }, $unset: { account: 1 } },
    );
  }

  clearLogin(id: Types.ObjectId) {
    return this.model.updateOne({ _id: id }, { $unset: { inviteEmail: 1, account: 1 } });
  }

  // an invited barber signs in for the first time: their invites now point to the account
  linkInvites(userId: Types.ObjectId, email: string) {
    return this.model.updateMany(
      { inviteEmail: email.toLowerCase(), account: { $exists: false } },
      { $set: { account: userId } },
    );
  }

  // the accounts of these barbers, to tell them about their own bookings
  async accountsOf(barberIds: string[]) {
    const barbers = await this.model
      .find({ _id: { $in: barberIds }, account: { $exists: true } })
      .select('+account');
    return barbers.map((b) => String(b.account));
  }

  // the person deleted their account; the barber stays, without a sign in
  forgetAccount(userId: string) {
    return this.model.updateMany({ account: userId }, { $unset: { account: 1, inviteEmail: 1 } });
  }
}
