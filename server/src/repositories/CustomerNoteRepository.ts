import { Types } from 'mongoose';
import { BaseRepository } from './BaseRepository';
import { CustomerNoteModel, type ICustomerNote } from '../models/CustomerNote';

// who a note is about: an account, or a guest's email or phone
export type Person = { customer: Types.ObjectId } | { guestKey: string };

export class CustomerNoteRepository extends BaseRepository<ICustomerNote> {
  constructor() {
    super(CustomerNoteModel);
  }

  findFor(shopId: Types.ObjectId, person: Person) {
    return this.model.findOne({ shopId, ...person });
  }

  save(shopId: Types.ObjectId, person: Person, text: string) {
    return this.model.findOneAndUpdate(
      { shopId, ...person },
      { $set: { text } },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );
  }

  remove(shopId: Types.ObjectId, person: Person) {
    return this.model.deleteOne({ shopId, ...person });
  }

  // every note for the people on one day's schedule, in one query
  findForMany(shopId: Types.ObjectId, customers: Types.ObjectId[], guestKeys: string[]) {
    return this.model.find({
      shopId,
      $or: [{ customer: { $in: customers } }, { guestKey: { $in: guestKeys } }],
    });
  }
}
