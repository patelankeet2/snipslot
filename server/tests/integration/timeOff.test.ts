import request from 'supertest';
import { DateTime } from 'luxon';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { waitlistService } from '../../src/container';
import { ShopModel } from '../../src/models/Shop';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, FUTURE_TUESDAY, seedShop } from '../helpers/factory';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);
afterEach(() => vi.restoreAllMocks());

const ZONE = 'Pacific/Auckland';
const at = (time: string, date = FUTURE_TUESDAY) =>
  DateTime.fromISO(`${date}T${time}`, { zone: ZONE }).toUTC().toISO()!;

async function setup() {
  const shop = await seedShop();
  const owner = await createUser('owner', 'Owner');
  const aroha = await createUser('customer', 'Aroha');
  const slots = async (barberId = shop.jordan.id, date = FUTURE_TUESDAY) =>
    (
      await request(app)
        .get(`/api/slots?serviceId=${shop.fade.id}&barberId=${barberId}&date=${date}`)
        .set(aroha.auth)
    ).body as { slots: { start: string }[]; open: boolean };
  const addOff = (body: object) => request(app).post('/api/time-off').set(owner.auth).send(body);
  const book = (start: string, barberId = shop.jordan.id) =>
    request(app)
      .post('/api/bookings')
      .set(aroha.auth)
      .send({ serviceId: shop.fade.id, barberId, start });
  return { ...shop, owner, aroha, slots, addOff, book };
}

describe('time off', () => {
  it('a whole day off shows the barber as closed that day, others still work', async () => {
    const s = await setup();
    const res = await s.addOff({
      barberId: s.jordan.id,
      from: FUTURE_TUESDAY,
      to: FUTURE_TUESDAY,
      reason: 'Holiday',
    });
    expect(res.status).toBe(201);
    expect(res.body.timeOff).toMatchObject({ reason: 'Holiday', barber: { name: 'Jordan' } });
    expect(res.body.clashes).toEqual([]);

    expect(await s.slots()).toMatchObject({ slots: [], open: false });
    expect((await s.slots(s.mia.id)).slots.length).toBeGreaterThan(0);
    // and it cannot be booked around the screen either
    expect((await s.book(at('10:00'))).status).toBe(409);
  });

  it('part of a day only removes those times', async () => {
    const s = await setup();
    await s.addOff({
      barberId: s.jordan.id,
      from: FUTURE_TUESDAY,
      to: FUTURE_TUESDAY,
      fromTime: '14:00',
    });
    const starts = (await s.slots()).slots.map((x) => x.start);
    expect(starts).toContain(new Date(at('13:15')).toISOString());
    expect(starts).not.toContain(new Date(at('13:30')).toISOString()); // would end at 14:15
    expect(starts).not.toContain(new Date(at('15:00')).toISOString());
  });

  it('a shop closed day stops every barber and lists the bookings already in it', async () => {
    const s = await setup();
    const booked = await s.book(at('10:00'));
    const res = await s.addOff({ from: FUTURE_TUESDAY, to: '2030-01-09', reason: 'Closed' });
    expect(res.body.timeOff.barber).toBeNull();
    expect(res.body.clashes).toHaveLength(1);
    expect(res.body.clashes[0]).toMatchObject({
      id: booked.body.booking.id,
      customer: { name: 'Aroha' },
      barber: { name: 'Jordan' },
    });
    expect((await s.slots(s.mia.id, '2030-01-09')).open).toBe(false);
    // the day after is open again
    expect((await s.slots(s.jordan.id, '2030-01-10')).open).toBe(true);
  });

  it('removing it frees the times and tells the waitlist', async () => {
    const s = await setup();
    const told = vi.spyOn(waitlistService, 'timeFreed').mockResolvedValue(0);
    const added = await s.addOff({ barberId: s.jordan.id, from: FUTURE_TUESDAY, to: '2030-01-09' });

    const list = await request(app).get('/api/time-off').set(s.owner.auth);
    expect(list.body.timeOff).toHaveLength(1);

    const res = await request(app)
      .delete(`/api/time-off/${added.body.timeOff.id}`)
      .set(s.owner.auth);
    expect(res.status).toBe(204);
    expect((await s.slots()).slots.length).toBeGreaterThan(0);
    // one call per day for that barber
    expect(told).toHaveBeenCalledTimes(2);
    expect(told.mock.calls.every(([, barberId]) => barberId === s.jordan.id)).toBe(true);
  });

  it("uses the shop's own clock for the days", async () => {
    const s = await setup();
    await ShopModel.updateOne({ slug: 'snipslot' }, { timezone: 'Australia/Perth' });
    const res = await s.addOff({ barberId: s.jordan.id, from: FUTURE_TUESDAY, to: FUTURE_TUESDAY });
    // midnight to midnight in Perth, which is 8 hours ahead of UTC
    expect(res.body.timeOff.start).toBe('2030-01-07T16:00:00.000Z');
    expect(res.body.timeOff.end).toBe('2030-01-08T16:00:00.000Z');
  });

  it('checks the dates and is for the owner only', async () => {
    const s = await setup();
    expect((await s.addOff({ from: '2030-01-09', to: FUTURE_TUESDAY })).status).toBe(400);
    expect(
      (
        await s.addOff({
          from: FUTURE_TUESDAY,
          to: FUTURE_TUESDAY,
          fromTime: '15:00',
          toTime: '14:00',
        })
      ).status,
    ).toBe(400);
    expect((await s.addOff({ from: '2020-01-01', to: '2020-01-02' })).status).toBe(400);
    expect((await s.addOff({ from: '2030-01-01', to: '2030-06-01' })).status).toBe(400);
    expect(
      (await s.addOff({ barberId: '0'.repeat(24), from: FUTURE_TUESDAY, to: FUTURE_TUESDAY }))
        .status,
    ).toBe(404);

    const asCustomer = await request(app)
      .post('/api/time-off')
      .set(s.aroha.auth)
      .send({ from: FUTURE_TUESDAY, to: FUTURE_TUESDAY });
    expect(asCustomer.status).toBe(403);
    expect((await request(app).get('/api/time-off').set(s.aroha.auth)).status).toBe(403);
  });

  it("cannot touch another shop's time off", async () => {
    const s = await setup();
    const added = await s.addOff({ from: FUTURE_TUESDAY, to: FUTURE_TUESDAY });
    await seedShop('north');
    const other = await createUser('owner', 'North Owner', 'north');
    const res = await request(app)
      .delete(`/api/shops/north/time-off/${added.body.timeOff.id}`)
      .set(other.auth);
    expect(res.status).toBe(404);
  });
});
