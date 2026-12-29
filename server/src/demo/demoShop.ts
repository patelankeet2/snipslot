import { DateTime } from 'luxon';
import type { Types } from 'mongoose';
import { ShopModel } from '../models/Shop';
import { ServiceModel } from '../models/Service';
import { BarberModel } from '../models/Barber';
import { BookingModel, type IBooking } from '../models/Booking';
import { UserModel } from '../models/User';
import { MembershipModel } from '../models/Membership';
import { CustomerNoteModel } from '../models/CustomerNote';
import { TimeOffModel } from '../models/TimeOff';
import { WaitlistModel } from '../models/WaitlistEntry';
import { DEFAULT_OPENING_HOURS } from '../repositories/SettingsRepository';

// A sample shop for showing the app: two months of visits, reviews, a loyalty card,
// tomorrow's appointments and a phone booking. Everything in it is made up and labelled
// as such. It lives at /s/demo and never touches another shop.
export const DEMO_SLUG = 'demo';
const ZONE = 'Pacific/Auckland';
// sample customers have no Google account; their emails can never be delivered
const DEMO_ID = (key: string) => `demo:${key}`;
const LOYALTY_EVERY = 6;

const SERVICES = [
  {
    name: 'Classic Cut',
    description: 'Scissor and clipper cut, finished with a style.',
    durationMin: 30,
    price: 35,
  },
  {
    name: 'Skin Fade',
    description: 'Fade down to the skin with a sharp line up.',
    durationMin: 45,
    price: 45,
  },
  {
    name: 'Beard Trim',
    description: 'Shape, line and hot towel finish.',
    durationMin: 20,
    price: 20,
  },
  {
    name: 'Cut and Beard',
    description: 'Any cut plus a full beard tidy.',
    durationMin: 60,
    price: 60,
  },
];

const BARBERS = [
  { name: 'Jordan', bio: 'Fades and modern styles.', workingDays: [1, 2, 3, 4, 5] },
  { name: 'Mia', bio: 'Scissor work and beard shaping.', workingDays: [2, 3, 4, 5, 6] },
  { name: 'Sam', bio: 'Classic cuts, quick and tidy.', workingDays: [3, 4, 5, 6] },
];

const CUSTOMERS = ['Aroha N', 'Tama W', 'Mere K', 'Wiremu T', 'Lily C', 'Ben H'];

const COMMENTS = [
  'Sharp fade and a good chat. Will be back.',
  'On time and really tidy work.',
  'Exactly what I asked for.',
  'Great beard trim, the hot towel was a nice touch.',
  'Friendly and quick, easy to book.',
  'Good cut, a little longer wait than planned.',
];

// a booking time on the shop's clock, some days from today
const at = (now: DateTime, days: number, hour: number, minute = 0) =>
  now.setZone(ZONE).startOf('day').plus({ days }).set({ hour, minute });

// Removes the demo shop and its sample customers, leaving everything else alone
export async function removeDemoShop() {
  const shop = await ShopModel.findOne({ slug: DEMO_SLUG });
  if (shop) {
    const shopId = shop._id;
    await Promise.all([
      BookingModel.deleteMany({ shopId }),
      ServiceModel.deleteMany({ shopId }),
      BarberModel.deleteMany({ shopId }),
      MembershipModel.deleteMany({ shopId }),
      CustomerNoteModel.deleteMany({ shopId }),
      TimeOffModel.deleteMany({ shopId }),
      WaitlistModel.deleteMany({ shopId }),
    ]);
    await ShopModel.deleteOne({ _id: shopId });
  }
  await UserModel.deleteMany({ googleId: /^demo:/ });
}

// Builds the demo shop from scratch. `owners` are existing accounts that may run it.
export async function createDemoShop({
  now = DateTime.now(),
  owners = [] as Types.ObjectId[],
} = {}) {
  await removeDemoShop();

  const shop = await ShopModel.create({
    slug: DEMO_SLUG,
    name: 'SnipSlot Demo (sample data)',
    status: 'active',
    timezone: ZONE,
    openingHours: DEFAULT_OPENING_HOURS,
    loyalty: { every: LOYALTY_EVERY, since: at(now, -70, 0).toJSDate() },
  });
  const shopId = shop._id;
  const services = await ServiceModel.insertMany(SERVICES.map((s) => ({ ...s, shopId })));
  const barbers = await BarberModel.insertMany(BARBERS.map((b) => ({ ...b, shopId })));
  const customers = await UserModel.insertMany(
    CUSTOMERS.map((name) => {
      const key = name.split(' ')[0].toLowerCase();
      return { googleId: DEMO_ID(key), email: `demo.${key}@example.com`, name, role: 'customer' };
    }),
  );
  if (owners.length) {
    await MembershipModel.insertMany(owners.map((user) => ({ user, shopId })));
  }

  // Two months of visits: each barber sees one customer on each day they work,
  // with a few no shows and cancellations, and every 6th visit of a regular free.
  const visits: Partial<IBooking>[] = [];
  const completedOf = new Map<string, number>();
  let i = 0;
  for (let days = -56; days <= -1; days++) {
    const day = at(now, days, 0);
    barbers.forEach((barber, b) => {
      if (!barber.workingDays.includes(day.weekday % 7)) return;
      i++;
      const customer = customers[(i * 5 + b) % customers.length];
      const service = services[(i + b) % services.length];
      const start = at(now, days, 10 + ((i + b * 2) % 6));
      const status = i % 11 === 0 ? 'no_show' : i % 13 === 0 ? 'cancelled' : 'completed';
      const base: Partial<IBooking> = {
        shopId,
        customer: customer._id,
        barber: barber._id,
        service: service._id,
        start: start.toJSDate(),
        end: start.plus({ minutes: service.durationMin }).toJSDate(),
        status,
        priceAtBooking: service.price,
        reminderSent: true,
        ...(status === 'cancelled' && { cancelledAt: start.minus({ days: 1 }).toJSDate() }),
      };
      if (status === 'completed') {
        const count = (completedOf.get(customer.id) ?? 0) + 1;
        completedOf.set(customer.id, count);
        if (count % LOYALTY_EVERY === 0) {
          Object.assign(base, {
            priceAtBooking: 0,
            loyaltyFree: true,
            loyaltyEvery: LOYALTY_EVERY,
          });
        }
        if (i % 4 === 0) {
          base.reviewAskedAt = start.plus({ hours: 2 }).toJSDate();
          base.review = {
            rating: i % 12 === 0 ? 4 : 5,
            comment: COMMENTS[i % COMMENTS.length],
            createdAt: start.plus({ hours: 5 }).toJSDate(),
            ...(i % 8 === 0 && {
              reply: {
                text: 'Thanks, see you next time!',
                createdAt: start.plus({ days: 1 }).toJSDate(),
              },
            }),
          };
        }
      }
      visits.push(base);
    });
  }

  // The next few days: appointments for the schedule, and someone who rang in
  let n = 0;
  for (let days = 1; days <= 6; days++) {
    const day = at(now, days, 0);
    barbers.forEach((barber, b) => {
      if (!barber.workingDays.includes(day.weekday % 7)) return;
      n++;
      const service = services[(n + b) % services.length];
      const start = at(now, days, 9 + b * 2, n % 2 ? 30 : 0);
      const phone = n === 3;
      visits.push({
        shopId,
        ...(phone
          ? { guest: { name: 'Hemi (rang in)', phone: '021 555 0100' } }
          : { customer: customers[n % customers.length]._id }),
        barber: barber._id,
        service: service._id,
        start: start.toJSDate(),
        end: start.plus({ minutes: service.durationMin }).toJSDate(),
        status: 'booked',
        priceAtBooking: service.price,
        reminderSent: false,
        ...(n === 1 && { notes: 'Just a tidy up please' }),
      });
    });
  }
  // the pre-save checks (shop of the barber, guest key) run for each one
  await BookingModel.create(visits);

  // what the shop remembers about a regular, and Sam's day off next week
  await CustomerNoteModel.create({
    shopId,
    customer: customers[0]._id,
    text: 'Number 2 fade, short on top. Likes a hot towel.',
  });
  const away = at(now, 7, 0);
  await TimeOffModel.create({
    shopId,
    barber: barbers[2]._id,
    start: away.toJSDate(),
    end: away.plus({ days: 1 }).toJSDate(),
    reason: 'Course',
  });

  return { shop, bookings: visits.length, customers: customers.length };
}
