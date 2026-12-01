import { Types } from 'mongoose';
import { BarberModel } from '../models/Barber';
import { BookingModel } from '../models/Booking';
import { MembershipModel } from '../models/Membership';
import { ServiceModel } from '../models/Service';
import { FIRST_SHOP_SLUG, ShopModel } from '../models/Shop';
import { ShopSettingsModel } from '../models/ShopSettings';
import { UserModel } from '../models/User';
import { WaitlistModel } from '../models/WaitlistEntry';

// Gives all existing data to the first shop. Can be run again at any time: it only
// fills in what is missing. Uses the driver directly, so nobody's updatedAt changes
// (calendar files use it as their version number).
const COLLECTIONS = {
  services: ServiceModel.collection,
  barbers: BarberModel.collection,
  bookings: BookingModel.collection,
  waitlist: WaitlistModel.collection,
};

type Name = keyof typeof COLLECTIONS;
export type Counts = Record<Name, { total: number; withoutShop: number }>;

export async function countShops(): Promise<Counts> {
  const entries = await Promise.all(
    Object.entries(COLLECTIONS).map(async ([name, c]) => [
      name,
      {
        total: await c.countDocuments({}),
        withoutShop: await c.countDocuments({ shopId: { $exists: false } }),
      },
    ]),
  );
  return Object.fromEntries(entries);
}

// What would be wrong if shopId became required now. Empty means all is well.
export async function findProblems(): Promise<string[]> {
  const problems: string[] = [];
  for (const [name, { withoutShop }] of Object.entries(await countShops())) {
    if (withoutShop > 0) problems.push(`${withoutShop} ${name} without a shop`);
  }

  // a booking must be in the same shop as its barber and its service
  for (const [field, model] of [
    ['barber', BarberModel],
    ['service', ServiceModel],
  ] as const) {
    const [row] = await BookingModel.aggregate<{ n: number }>([
      {
        $lookup: {
          from: model.collection.name,
          localField: field,
          foreignField: '_id',
          as: 'ref',
        },
      },
      // records that were deleted long ago cannot disagree
      { $match: { 'ref.0': { $exists: true } } },
      { $match: { $expr: { $ne: ['$shopId', { $first: '$ref.shopId' }] } } },
      { $count: 'n' },
    ]);
    if (row) problems.push(`${row.n} bookings in another shop than their ${field}`);
  }

  const shop = await ShopModel.findOne({ slug: FIRST_SHOP_SLUG });
  if (!shop) problems.push('the first shop does not exist');
  else {
    const owners = await UserModel.countDocuments({ role: 'owner' });
    const members = await MembershipModel.countDocuments({ shopId: shop._id });
    if (members < owners) problems.push(`${owners - members} owners without a membership`);
  }
  return problems;
}

export async function migrateToShops() {
  const settings = await ShopSettingsModel.findOne({ key: 'default' });
  if (!settings) throw new Error('There are no shop settings to move');

  // settings the owner changed since the last run are copied again
  const shop = await ShopModel.findOneAndUpdate(
    { slug: FIRST_SHOP_SLUG },
    {
      $set: {
        timezone: settings.timezone,
        slotStepMin: settings.slotStepMin,
        reminderLeadMin: settings.reminderLeadMin,
        depositAmount: settings.depositAmount,
        openingHours: settings.openingHours,
      },
      $setOnInsert: { name: settings.shopName, status: 'active', depositsAllowed: true },
    },
    { upsert: true, returnDocument: 'after', runValidators: true },
  );

  for (const owner of await UserModel.find({ role: 'owner' }).select('_id')) {
    await MembershipModel.updateOne(
      { user: owner._id, shopId: shop._id },
      { $setOnInsert: { role: 'owner' } },
      { upsert: true },
    );
  }

  const moved = {} as Record<Name, number>;
  for (const [name, c] of Object.entries(COLLECTIONS)) {
    const result = await c.updateMany(
      { shopId: { $exists: false } },
      { $set: { shopId: shop._id } },
    );
    moved[name as Name] = result.modifiedCount;
  }
  return { shopId: shop._id as Types.ObjectId, moved };
}

// Back to one shop. Refused once there is a second shop, because then it would lose data.
export async function undoShops() {
  if ((await ShopModel.countDocuments()) > 1) {
    throw new Error('There is more than one shop, undoing would mix their data');
  }
  for (const c of Object.values(COLLECTIONS)) await c.updateMany({}, { $unset: { shopId: '' } });
  await MembershipModel.deleteMany({});
  await ShopModel.deleteMany({});
}
