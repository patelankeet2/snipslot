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
}
