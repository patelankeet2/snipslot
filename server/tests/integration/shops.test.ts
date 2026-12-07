import request from 'supertest';
import type { Types } from 'mongoose';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// count pushes per device instead of sending them
const { sendNotification } = vi.hoisted(() => ({ sendNotification: vi.fn() }));
vi.mock('../../src/config/push', () => ({ webpush: { sendNotification } }));

import { createApp } from '../../src/app';
import { payments } from '../../src/config/payments';
import { notificationFactory, pushService, reminderJob } from '../../src/container';
import { bookingEvents } from '../../src/events/bookingEvents';
import { registerNotificationListener } from '../../src/listeners/notificationListener';
import { BookingModel } from '../../src/models/Booking';
import { PushSubscriptionModel } from '../../src/models/PushSubscription';
import { ShopModel } from '../../src/models/Shop';
import { emailService, shopRepository } from '../../src/container';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, FUTURE_TUESDAY, seedShop } from '../helpers/factory';
import { FakePayments } from '../helpers/fakePayments';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  sendNotification.mockReset().mockResolvedValue({ statusCode: 201 });
});
afterEach(() => {
  bookingEvents.removeAllListeners();
  payments.provider = null;
});

// Two shops, each with its own owner, services and barbers, and one customer for both
async function twoShops() {
  const main = await seedShop();
  const north = await seedShop('north');
  const mainOwner = await createUser('owner', 'Marcus');
  const northOwner = await createUser('owner', 'Nina', 'north');
  const aroha = await createUser('customer', 'Aroha');
  return { main, north, mainOwner, northOwner, aroha };
}

type Auth = Record<string, string>;
const call = (
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  url: string,
  auth: Auth,
  body = {},
) => request(app)[method](url).set(auth).send(body);

async function bookIn(slug: string, auth: Auth, serviceId: string, barberId: string, i = 4) {
  const base = slug === 'snipslot' ? '/api' : `/api/shops/${slug}`;
  const slots = await request(app)
    .get(`${base}/slots?serviceId=${serviceId}&barberId=${barberId}&date=${FUTURE_TUESDAY}`)
    .set(auth);
  return request(app)
    .post(`${base}/bookings`)
    .set(auth)
    .send({ serviceId, barberId, start: slots.body.slots[i].start });
}

describe('owners only run their own shop', () => {
  it('cannot change another shop or read its figures (403)', async () => {
    const { north, mainOwner } = await twoShops();
    const n = '/api/shops/north';
    const hours = (await call('get', `${n}/settings`, mainOwner.auth)).body.settings.openingHours;
    const attempts = [
      call('post', `${n}/services`, mainOwner.auth, { name: 'Free', durationMin: 30, price: 0 }),
      call('put', `${n}/services/${north.fade.id}`, mainOwner.auth, { price: 1 }),
      call('delete', `${n}/services/${north.fade.id}`, mainOwner.auth),
      call('post', `${n}/barbers`, mainOwner.auth, { name: 'Spy', workingDays: [1] }),
      call('put', `${n}/barbers/${north.jordan.id}`, mainOwner.auth, { name: 'Renamed' }),
      call('delete', `${n}/barbers/${north.jordan.id}`, mainOwner.auth),
      call('put', `${n}/settings/hours`, mainOwner.auth, { openingHours: hours }),
      call('put', `${n}/settings/deposit`, mainOwner.auth, { depositAmount: 50 }),
      call('put', `${n}/settings/timezone`, mainOwner.auth, { timezone: 'Australia/Perth' }),
      call('get', `${n}/stats`, mainOwner.auth),
      call('get', `${n}/bookings/schedule`, mainOwner.auth),
      call('post', `${n}/uploads/image?folder=services`, mainOwner.auth),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(403);
    expect((await ShopModel.findOne({ slug: 'north' }))!.depositAmount).toBe(0);
  });

  it("cannot reach another shop's records from their own shop (404)", async () => {
    const { north, mainOwner, northOwner, aroha } = await twoShops();
    const { body } = await bookIn('north', aroha.auth, north.fade.id, north.jordan.id);
    const bookingId = body.booking.id;
    const attempts = [
      call('get', `/api/services/${north.fade.id}`, mainOwner.auth),
      call('put', `/api/services/${north.fade.id}`, mainOwner.auth, { price: 1 }),
      call('delete', `/api/services/${north.fade.id}`, mainOwner.auth),
      call('put', `/api/barbers/${north.jordan.id}`, mainOwner.auth, { name: 'Renamed' }),
      call('delete', `/api/barbers/${north.jordan.id}`, mainOwner.auth),
      call('get', `/api/bookings/${bookingId}`, mainOwner.auth),
      call('delete', `/api/bookings/${bookingId}`, mainOwner.auth),
      call('patch', `/api/bookings/${bookingId}/status`, mainOwner.auth, { status: 'no_show' }),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(404);

    // nothing changed, and the right owner still can
    expect((await BookingModel.findById(bookingId))!.status).toBe('booked');
    const own = await call('get', `/api/shops/north/bookings/${bookingId}`, northOwner.auth);
    expect(own.status).toBe(200);
  });

  it('only see their own shop in lists and figures', async () => {
    const { main, north, mainOwner, aroha } = await twoShops();
    await bookIn('north', aroha.auth, north.fade.id, north.jordan.id);
    await call('put', `/api/services/${main.fade.id}`, mainOwner.auth, { name: 'Main Fade' });

    const services = await call('get', '/api/services?all=true', mainOwner.auth);
    expect(services.body.services.map((s: { name: string }) => s.name).sort()).toEqual([
      'Beard Trim',
      'Main Fade',
    ]);
    // a finished visit at the other shop yesterday, inside every dashboard period
    const yesterday = new Date(Date.now() - 24 * 3_600_000);
    await BookingModel.create({
      customer: aroha.user._id,
      barber: north.jordan._id,
      service: north.fade._id,
      start: yesterday,
      end: new Date(yesterday.getTime() + 45 * 60_000),
      status: 'completed',
      priceAtBooking: 99,
      review: { rating: 2, comment: 'North only', createdAt: yesterday },
    });
    const stats = (await call('get', '/api/stats?days=7', mainOwner.auth)).body.stats;
    expect(stats.current.revenue).toBe(0);
    expect(stats.hours).toEqual([]);
    expect(stats.reviews).toEqual([]);
    expect(stats.barbers).toEqual([]);
    const ratings = (await call('get', '/api/barbers', mainOwner.auth)).body.barbers;
    expect(ratings.every((b: { rating: unknown }) => b.rating === null)).toBe(true);
    const day = await call('get', `/api/bookings/schedule?date=${FUTURE_TUESDAY}`, mainOwner.auth);
    expect(day.body.bookings).toEqual([]);
  });

  it('can book at another shop like any customer, but not in their own', async () => {
    const { main, north, northOwner } = await twoShops();
    expect((await bookIn('snipslot', northOwner.auth, main.fade.id, main.jordan.id)).status).toBe(
      201,
    );
    expect((await bookIn('north', northOwner.auth, north.fade.id, north.jordan.id)).status).toBe(
      403,
    );
  });
});

describe('customers', () => {
  it('see each shop on its own address', async () => {
    const { aroha } = await twoShops();
    await ShopModel.updateOne({ slug: 'north' }, { name: 'North Cuts' });
    await call(
      'post',
      '/api/shops/north/services',
      (await createUser('owner', 'x', 'north')).auth,
      {
        name: 'North Special',
        durationMin: 30,
        price: 30,
      },
    );
    const north = await call('get', '/api/shops/north/services', aroha.auth);
    const main = await call('get', '/api/services', aroha.auth);
    expect(north.body.services.map((s: { name: string }) => s.name)).toContain('North Special');
    expect(main.body.services.map((s: { name: string }) => s.name)).not.toContain('North Special');
    expect(
      (await call('get', '/api/shops/north/settings', aroha.auth)).body.settings,
    ).toMatchObject({ shopName: 'North Cuts', slug: 'north' });
  });

  it("cannot mix one shop's service with another shop's barber, or use ids across shops", async () => {
    const { main, north, aroha } = await twoShops();
    const mixed = await call('post', '/api/bookings', aroha.auth, {
      serviceId: main.fade.id,
      barberId: north.jordan.id,
      start: '2030-01-07T21:00:00.000Z',
    });
    expect(mixed.status).toBe(404);
    const slots = await call(
      'get',
      `/api/shops/north/slots?serviceId=${main.fade.id}&barberId=${main.jordan.id}&date=${FUTURE_TUESDAY}`,
      aroha.auth,
    );
    expect(slots.status).toBe(404);
  });

  it('see their bookings per shop, and a booking only where it was made', async () => {
    const { main, north, aroha } = await twoShops();
    const inMain = (await bookIn('snipslot', aroha.auth, main.fade.id, main.jordan.id)).body
      .booking;
    const inNorth = (await bookIn('north', aroha.auth, north.fade.id, north.jordan.id)).body
      .booking;

    const mine = async (base: string) =>
      (await call('get', `${base}/bookings/mine`, aroha.auth)).body.bookings.map(
        (b: { id: string }) => b.id,
      );
    expect(await mine('/api')).toEqual([inMain.id]);
    expect(await mine('/api/shops/north')).toEqual([inNorth.id]);
    expect(
      (await call('delete', `/api/shops/north/bookings/${inMain.id}`, aroha.auth)).status,
    ).toBe(404);
    expect((await call('delete', `/api/bookings/${inMain.id}`, aroha.auth)).status).toBe(200);
  });

  it('cannot see a shop that is not open yet, but its owner can set it up', async () => {
    const { northOwner, aroha } = await twoShops();
    await ShopModel.updateOne({ slug: 'north' }, { status: 'pending' });
    expect((await call('get', '/api/shops/north/services', aroha.auth)).status).toBe(404);
    expect((await call('get', '/api/shops/north/services', northOwner.auth)).status).toBe(200);
    expect((await call('get', '/api/shops/nowhere/services', aroha.auth)).status).toBe(404);
  });
});

describe('messages and jobs stay within the shop', () => {
  it('tells only the owners of the shop where the booking was made', async () => {
    const { north, mainOwner, northOwner, aroha } = await twoShops();
    registerNotificationListener(pushService, notificationFactory, emailService, shopRepository);
    const device = (user: { _id: Types.ObjectId }, n: number) => ({
      user: user._id,
      endpoint: `https://fcm.googleapis.com/fcm/send/${n}`,
      keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
    });
    await PushSubscriptionModel.create([device(mainOwner.user, 1), device(northOwner.user, 2)]);

    await bookIn('north', aroha.auth, north.fade.id, north.jordan.id);
    await vi.waitFor(() => expect(sendNotification).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(sendNotification.mock.calls.map(([sub]) => sub.endpoint)).toEqual([
      'https://fcm.googleapis.com/fcm/send/2',
    ]);
    // tapping it opens the shop the booking is for, not the owner's first shop
    expect(JSON.parse(sendNotification.mock.calls[0][1]).url).toBe('/s/north/owner/today');
  });

  it('reminds each shop on its own schedule', async () => {
    const { main, north, aroha } = await twoShops();
    await ShopModel.updateOne({ slug: 'north' }, { reminderLeadMin: 120 });
    const now = new Date('2030-01-07T18:00:00Z');
    const in90min = new Date(now.getTime() + 90 * 60_000);
    for (const shop of [main, north]) {
      await BookingModel.create({
        customer: aroha.user._id,
        barber: shop.jordan._id,
        service: shop.fade._id,
        start: in90min,
        end: new Date(in90min.getTime() + 45 * 60_000),
        priceAtBooking: 45,
      });
    }
    expect(await reminderJob.run(now)).toEqual({ reminded: 1 });
    const reminded = await BookingModel.findOne({ reminderSent: true });
    expect(reminded!.shopId).toEqual(north.shop._id);
  });

  it('only takes deposits for the shop that is allowed to', async () => {
    const { north, northOwner, aroha } = await twoShops();
    payments.provider = new FakePayments();
    await call('put', '/api/shops/north/settings/deposit', northOwner.auth, { depositAmount: 20 });
    const res = await bookIn('north', aroha.auth, north.fade.id, north.jordan.id);
    expect(res.body.checkoutUrl).toBeUndefined();
    const settings = await call('get', '/api/shops/north/settings', aroha.auth);
    expect(settings.body.paymentsEnabled).toBe(false);
  });
});

describe('data rules', () => {
  it('keeps a booking in the same shop as its barber', async () => {
    const { main, north, aroha } = await twoShops();
    const base = {
      customer: aroha.user._id,
      service: main.fade._id,
      start: new Date('2030-01-07T21:00:00Z'),
      end: new Date('2030-01-07T21:45:00Z'),
      priceAtBooking: 45,
    };
    const filled = await BookingModel.create({ ...base, barber: main.jordan._id });
    expect(filled.shopId).toEqual(main.shop._id);
    await expect(
      BookingModel.create({ ...base, barber: north.jordan._id, shopId: main.shop._id }),
    ).rejects.toThrow('same shop as its barber');
  });
});
