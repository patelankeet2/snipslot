import { UserModel, type Role } from '../../src/models/User';
import { ServiceModel } from '../../src/models/Service';
import { BarberModel } from '../../src/models/Barber';
import { FIRST_SHOP_SLUG, ShopModel, type IShop } from '../../src/models/Shop';
import { MembershipModel } from '../../src/models/Membership';
import { DEFAULT_OPENING_HOURS } from '../../src/repositories/SettingsRepository';
import { signSessionToken } from '../../src/utils/jwt';

let counter = 0;

// A shop that is open for bookings: Mon to Fri 9 to 6, Sat 9 to 4
export async function createShop(slug = FIRST_SHOP_SLUG, change: Partial<IShop> = {}) {
  return ShopModel.findOneAndUpdate(
    { slug },
    {
      $setOnInsert: {
        slug,
        name: slug === FIRST_SHOP_SLUG ? 'SnipSlot Barbers' : `Shop ${slug}`,
        status: 'active',
        depositsAllowed: slug === FIRST_SHOP_SLUG,
        openingHours: DEFAULT_OPENING_HOURS,
        ...change,
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
}

// Create a user and a valid session token for them, like after a Google sign in.
// The first shop always exists, as it does once the data has been moved.
// An owner runs the first shop unless another shop is given.
export async function createUser(
  role: Role = 'customer',
  name = 'Test Customer',
  shopSlug?: string,
) {
  counter++;
  const user = await UserModel.create({
    googleId: `google-${counter}`,
    email: `${role}${counter}@test.nz`,
    name,
    role,
  });
  const shop = await createShop(role === 'owner' ? shopSlug : undefined);
  if (role === 'owner') await MembershipModel.create({ user: user._id, shopId: shop._id });
  const token = signSessionToken({ sub: user.id, role });
  return { user, token, auth: { Authorization: `Bearer ${token}` } };
}

// The same starter data the seed script creates, enough to book against
export async function seedShop(slug = FIRST_SHOP_SLUG) {
  const shop = await createShop(slug);
  const [fade, trim] = await ServiceModel.create([
    { name: 'Skin Fade', durationMin: 45, price: 45, shopId: shop._id },
    { name: 'Beard Trim', durationMin: 20, price: 20, shopId: shop._id },
  ]);
  const [jordan, mia] = await BarberModel.create([
    { name: 'Jordan', workingDays: [1, 2, 3, 4, 5], shopId: shop._id },
    { name: 'Mia', workingDays: [2, 3, 4, 5, 6], shopId: shop._id },
  ]);
  return { shop, fade, trim, jordan, mia };
}

// A Tuesday far enough ahead that no slot is ever "in the past"
export const FUTURE_TUESDAY = '2030-01-08';
