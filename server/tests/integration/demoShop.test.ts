import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { createDemoShop, removeDemoShop } from '../../src/demo/demoShop';
import { BookingModel } from '../../src/models/Booking';
import { ShopModel } from '../../src/models/Shop';
import { UserModel } from '../../src/models/User';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, seedShop } from '../helpers/factory';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

describe('demo shop', () => {
  it('builds a shop full of sample data that the given owner can run', async () => {
    const owner = await createUser('customer', 'Marker');
    const made = await createDemoShop({ owners: [owner.user._id] });
    expect(made.bookings).toBeGreaterThan(80);

    const shop = await ShopModel.findOne({ slug: 'demo' });
    expect(shop).toMatchObject({ status: 'active', loyalty: { every: 6 } });
    // past visits, some free with the loyalty card, and some still to come
    expect(
      await BookingModel.countDocuments({ shopId: shop!._id, loyaltyFree: true }),
    ).toBeGreaterThan(0);
    expect(
      await BookingModel.countDocuments({
        shopId: shop!._id,
        status: 'booked',
        guest: { $exists: true },
      }),
    ).toBe(1);

    // the owner sees a full dashboard and a day with appointments
    const stats = await request(app).get('/api/shops/demo/stats?days=28').set(owner.auth);
    expect(stats.status).toBe(200);
    expect(stats.body.stats.current.revenue).toBeGreaterThan(0);
    const reviews = await request(app).get('/api/shops/demo/reviews').set(owner.auth);
    expect(reviews.body.reviews.length).toBeGreaterThan(5);
  });

  it('can be built again and taken away without touching any other shop', async () => {
    const other = await seedShop();
    const customer = await createUser('customer', 'Real Customer');
    await request(app).post('/api/bookings').set(customer.auth).send({
      serviceId: other.fade.id,
      barberId: other.jordan.id,
      start: '2030-01-07T21:00:00.000Z',
    });

    await createDemoShop();
    const first = await BookingModel.countDocuments();
    await createDemoShop();
    expect(await BookingModel.countDocuments()).toBe(first);

    await removeDemoShop();
    expect(await ShopModel.countDocuments({ slug: 'demo' })).toBe(0);
    expect(await UserModel.countDocuments({ googleId: /^demo:/ })).toBe(0);
    // the real shop and its booking are untouched
    expect(await BookingModel.countDocuments()).toBe(1);
    expect(await UserModel.countDocuments({ _id: customer.user._id })).toBe(1);
  });

  it('only uses addresses that can never receive email', async () => {
    await createDemoShop();
    const emails = (await UserModel.find({ googleId: /^demo:/ })).map((u) => u.email);
    expect(emails.length).toBe(6);
    for (const email of emails) expect(email).toMatch(/@example\.com$/);
  });
});
