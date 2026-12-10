import { Types } from 'mongoose';
import { BaseRepository } from './BaseRepository';
import { TimeOffModel, type ITimeOff } from '../models/TimeOff';

export class TimeOffRepository extends BaseRepository<ITimeOff> {
  constructor() {
    super(TimeOffModel);
  }

  // time off of this barber or of the whole shop that touches the window
  overlapping(shopId: Types.ObjectId, barberId: string, from: Date, to: Date) {
    return this.model.find({
      shopId,
      $or: [{ barber: null }, { barber: new Types.ObjectId(barberId) }],
      start: { $lt: to },
      end: { $gt: from },
    });
  }

  // still running or coming up, soonest first
  upcoming(shopId: Types.ObjectId, now = new Date()) {
    return this.model
      .find({ shopId, end: { $gt: now } })
      .sort({ start: 1 })
      .populate('barber', 'name');
  }

  withBarber(id: Types.ObjectId) {
    return this.model.findById(id).populate('barber', 'name');
  }

  removeInShop(shopId: Types.ObjectId, id: string) {
    if (!Types.ObjectId.isValid(id)) return null;
    return this.model.findOneAndDelete({ _id: id, shopId });
  }
}
