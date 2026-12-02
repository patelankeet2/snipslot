import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { BookingModel, type BookingStatus } from '../../src/models/Booking';
import { BookingRepository } from '../../src/repositories/BookingRepository';
import { ShopModel } from '../../src/models/Shop';
import { StatsService } from '../../src/services/StatsService';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, seedShop } from '../helpers/factory';

const app = createApp();
const stats = new StatsService(new BookingRepository());
const overview = async (days: number, now: Date) =>
  stats.overview((await ShopModel.findOne({ slug: 'snipslot' }))!, days, now);

// Tue 8 Jan 2030, 3:00 pm in Auckland (UTC+13)
const NOW = new Date('2030-01-08T02:00:00Z');

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

async function setup() {
  const shop = await seedShop();
  const { user } = await createUser('customer');
  const add = (
    start: string,
    status: BookingStatus,
    price: number,
    { service = shop.fade, barber = shop.jordan } = {},
  ) =>
    BookingModel.create({
      customer: user._id,
      barber: barber._id,
      service: service._id,
      start: new Date(start),
      end: new Date(Date.parse(start) + 30 * 60_000),
      status,
      priceAtBooking: price,
    });
  return { ...shop, add };
}

describe('dashboard figures', () => {
  it('adds up only completed work and works out the no-show rate', async () => {
    const { add } = await setup();
    await add('2030-01-07T20:00:00Z', 'completed', 45); // Tue 9 am
    await add('2030-01-07T21:00:00Z', 'completed', 30);
    await add('2030-01-06T21:00:00Z', 'completed', 25); // Mon 10 am
    await add('2030-01-06T22:00:00Z', 'no_show', 45);
    await add('2030-01-06T23:00:00Z', 'cancelled', 45);
    await add('2030-01-08T04:00:00Z', 'booked', 45); // later today

    const { current, unmarked } = await overview(7, NOW);
    expect(current).toEqual({
      revenue: 100,
      completed: 3,
      noShow: 1,
      cancelled: 1,
      noShowRate: 0.25,
    });
    expect(unmarked).toBe(0);
  });

  it('puts bookings on the right day in shop time, with empty days as zero', async () => {
    const { add } = await setup();
    // 10:30 pm UTC on the 6th is already 11:30 am on the 7th in Auckland
    await add('2030-01-06T22:30:00Z', 'completed', 45);
    const { daily, from, to } = await overview(7, NOW);

    expect([from, to]).toEqual(['2030-01-02', '2030-01-08']);
    expect(daily).toHaveLength(7);
    expect(daily.filter((d) => d.revenue > 0)).toEqual([
      { date: '2030-01-07', revenue: 45, completed: 1 },
    ]);
  });

  it('has every day exactly once when the clocks change', async () => {
    await setup();
    // daylight saving ends in Auckland on 7 April 2030
    const { daily } = await overview(28, new Date('2030-04-20T00:00:00Z'));
    expect(new Set(daily.map((d) => d.date)).size).toBe(28);
    expect(daily.at(-1)!.date).toBe('2030-04-20');
  });

  it('compares with the same stretch before, up to the same time of day', async () => {
    const { add } = await setup();
    await add('2029-12-31T21:00:00Z', 'completed', 40); // a week ago, 10 am: counts
    await add('2030-01-01T03:00:00Z', 'completed', 99); // a week ago, 4 pm: later than now
    const { previous, current } = await overview(7, NOW);
    expect(previous.revenue).toBe(40);
    expect(current).toMatchObject({ revenue: 0, noShowRate: null });
  });

  it('counts demand by weekday and hour, without cancelled bookings', async () => {
    const { add, mia } = await setup();
    await add('2030-01-07T21:00:00Z', 'completed', 45); // Tue 10 am
    await add('2030-01-07T21:30:00Z', 'booked', 45, { barber: mia }); // Tue 10:30 am
    await add('2030-01-07T22:00:00Z', 'cancelled', 45); // Tue 11 am
    const { hours } = await overview(7, NOW);
    expect(hours).toEqual([{ weekday: 2, hour: 10, count: 2 }]);
  });

  it('ranks services and barbers', async () => {
    const { add, trim, mia } = await setup();
    await add('2030-01-07T20:00:00Z', 'completed', 45);
    await add('2030-01-07T21:00:00Z', 'completed', 20, { service: trim, barber: mia });
    await add('2030-01-07T22:00:00Z', 'no_show', 20, { service: trim, barber: mia });

    const { services, barbers } = await overview(7, NOW);
    expect(services.map(({ name, count, revenue }) => [name, count, revenue])).toEqual([
      ['Beard Trim', 2, 20],
      ['Skin Fade', 1, 45],
    ]);
    expect(barbers.map(({ name, count }) => [name, count])).toEqual([
      ['Mia', 2],
      ['Jordan', 1],
    ]);
  });

  it('points out past appointments nobody has marked', async () => {
    const { add } = await setup();
    await add('2030-01-07T20:00:00Z', 'booked', 45); // ended this morning
    await add('2030-01-08T04:00:00Z', 'booked', 45); // later today
    expect((await overview(7, NOW)).unmarked).toBe(1);
  });
});

describe('GET /api/stats', () => {
  it('is owner only and only accepts the offered periods', async () => {
    const owner = await createUser('owner');
    const customer = await createUser('customer');
    const get = (query: string, auth = {}) => request(app).get(`/api/stats${query}`).set(auth);

    expect((await get('')).status).toBe(401);
    expect((await get('', customer.auth)).status).toBe(403);
    expect((await get('?days=5000', owner.auth)).status).toBe(400);

    const res = await get('', owner.auth);
    expect(res.body.stats.days).toBe(28);
    expect((await get('?days=84', owner.auth)).body.stats.daily).toHaveLength(84);
  });
});
