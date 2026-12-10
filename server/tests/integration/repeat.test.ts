import request from 'supertest';
import { DateTime } from 'luxon';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { BookingModel } from '../../src/models/Booking';
import { bookingEvents } from '../../src/events/bookingEvents';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, FUTURE_TUESDAY, seedShop } from '../helpers/factory';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);
afterEach(() => vi.restoreAllMocks());

const ZONE = 'Pacific/Auckland';
// 10am on a day some weeks after the first Tuesday, in shop time
const tenAm = (weeks = 0) =>
  DateTime.fromISO(`${FUTURE_TUESDAY}T10:00`, { zone: ZONE }).plus({ weeks }).toUTC().toISO()!;

async function setup() {
  const shop = await seedShop();
  const aroha = await createUser('customer', 'Aroha');
  const first = await request(app)
    .post('/api/bookings')
    .set(aroha.auth)
    .send({ serviceId: shop.fade.id, barberId: shop.jordan.id, start: tenAm(), notes: 'Short' });
  const repeat = (body: object, auth = aroha.auth, id = first.body.booking.id) =>
    request(app).post(`/api/bookings/${id}/repeat`).set(auth).send(body);
  return { ...shop, aroha, first: first.body.booking, repeat };
}

describe('repeating a booking', () => {
  it('books the same visit every few weeks at the same time and tells the listeners', async () => {
    const s = await setup();
    const emit = vi.spyOn(bookingEvents, 'emit');

    const res = await s.repeat({ everyWeeks: 2, times: 3 });

    expect(res.status).toBe(201);
    expect(res.body.skipped).toEqual([]);
    expect(res.body.bookings.map((b: { start: string }) => b.start)).toEqual([
      new Date(tenAm(2)).toISOString(),
      new Date(tenAm(4)).toISOString(),
      new Date(tenAm(6)).toISOString(),
    ]);
    expect(res.body.bookings[0]).toMatchObject({
      status: 'booked',
      priceAtBooking: 45,
      notes: 'Short',
    });
    expect(emit.mock.calls.filter(([name]) => name === 'booking.created')).toHaveLength(3);
  });

  it('keeps the shop time when daylight saving ends', async () => {
    const s = await setup();
    // every 4 weeks from early January passes the April change in New Zealand
    const res = await s.repeat({ everyWeeks: 4, times: 6 });
    const hours = res.body.bookings.map(
      (b: { start: string }) => DateTime.fromISO(b.start, { zone: ZONE }).hour,
    );
    expect(hours).toEqual([10, 10, 10, 10, 10, 10]);
    const offsets = res.body.bookings.map(
      (b: { start: string }) => DateTime.fromISO(b.start, { zone: ZONE }).offset,
    );
    expect(new Set(offsets).size).toBe(2);
  });

  it('skips a time someone else has, lists it and never double books', async () => {
    const s = await setup();
    const other = await createUser('customer', 'Someone Else');
    await request(app)
      .post('/api/bookings')
      .set(other.auth)
      .send({ serviceId: s.fade.id, barberId: s.jordan.id, start: tenAm(2) });

    const res = await s.repeat({ everyWeeks: 1, times: 3 });

    expect(res.status).toBe(201);
    expect(res.body.bookings).toHaveLength(2);
    expect(res.body.skipped).toEqual([
      { start: new Date(tenAm(2)).toISOString(), reason: expect.any(String) },
    ]);
    expect(await BookingModel.countDocuments({ start: new Date(tenAm(2)) })).toBe(1);
  });

  it('only repeats your own confirmed booking', async () => {
    const s = await setup();
    const stranger = await createUser('customer', 'Stranger');
    expect((await s.repeat({ everyWeeks: 2, times: 1 }, stranger.auth)).status).toBe(403);

    const owner = await createUser('owner', 'Owner');
    expect((await s.repeat({ everyWeeks: 2, times: 1 }, owner.auth)).status).toBe(403);

    await request(app).delete(`/api/bookings/${s.first.id}`).set(s.aroha.auth);
    const res = await s.repeat({ everyWeeks: 2, times: 1 });
    expect(res.status).toBe(409);
    expect(await BookingModel.countDocuments()).toBe(1);
  });

  it('keeps to every 1 to 8 weeks and at most 6 visits', async () => {
    const s = await setup();
    expect((await s.repeat({ everyWeeks: 0, times: 2 })).status).toBe(400);
    expect((await s.repeat({ everyWeeks: 9, times: 2 })).status).toBe(400);
    expect((await s.repeat({ everyWeeks: 2, times: 7 })).status).toBe(400);
    expect((await s.repeat({ everyWeeks: 1.5, times: 2 })).status).toBe(400);
  });

  it('stops one person filling the calendar by repeating a repeat', async () => {
    const s = await setup();
    const one = await s.repeat({ everyWeeks: 1, times: 6 });
    const last = one.body.bookings.at(-1).id;

    // 7 booked, so only 3 more fit under the limit of 10
    const two = await s.repeat({ everyWeeks: 1, times: 6 }, s.aroha.auth, last);

    expect(two.status).toBe(201);
    expect(two.body.bookings).toHaveLength(3);
    expect(two.body.skipped).toHaveLength(3);
    expect(two.body.skipped[0].reason).toMatch(/already have 10 visits booked here/);
    expect(await BookingModel.countDocuments({ status: 'booked' })).toBe(10);

    // the limit is per person: someone else can still book
    const other = await createUser('customer', 'Someone Else');
    const res = await request(app)
      .post('/api/bookings')
      .set(other.auth)
      .send({ serviceId: s.fade.id, barberId: s.jordan.id, start: tenAm(20) });
    expect(res.status).toBe(201);
  });
});
