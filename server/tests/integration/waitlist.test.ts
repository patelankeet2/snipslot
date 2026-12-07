import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../../src/app';
import { pushService, waitlistService } from '../../src/container';
import { bookingEvents } from '../../src/events/bookingEvents';
import { registerWaitlistListener } from '../../src/listeners/waitlistListener';
import { BookingModel } from '../../src/models/Booking';
import { WaitlistModel } from '../../src/models/WaitlistEntry';
import { ShopModel } from '../../src/models/Shop';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, seedShop } from '../helpers/factory';

const app = createApp();
const ZONE = 'Pacific/Auckland';

// the first Tuesday at least a week away, when both barbers work
const tuesday = (() => {
  let day = DateTime.now().setZone(ZONE).startOf('day').plus({ days: 7 });
  while (day.weekday !== 2) day = day.plus({ days: 1 });
  return day;
})();
const date = tuesday.toISODate()!;
const at = (hour: number, minute = 0) => tuesday.set({ hour, minute }).toJSDate();

const sendToUser = vi.spyOn(pushService, 'sendToUser');

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  sendToUser.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0 });
  registerWaitlistListener(waitlistService);
});
afterEach(() => bookingEvents.removeAllListeners());

async function fullDay() {
  const shop = await seedShop();
  const tane = await createUser('customer', 'Tane');
  const aroha = await createUser('customer', 'Aroha');
  const block = (from: Date, to: Date) =>
    BookingModel.create({
      customer: tane.user._id,
      barber: shop.jordan._id,
      service: shop.fade._id,
      start: from,
      end: to,
      priceAtBooking: 45,
    });
  const morning = await block(at(9), at(12));
  const short = await block(at(12), at(12, 30));
  await block(at(12, 30), at(18));
  return { ...shop, tane, aroha, morning, short };
}

type Shop = Awaited<ReturnType<typeof fullDay>>;
const join = (shop: Shop, auth: Record<string, string>, change = {}) =>
  request(app)
    .post('/api/waitlist')
    .set(auth)
    .send({ serviceId: shop.fade.id, barberId: shop.jordan.id, date, ...change });

const cancel = (id: string, auth: Record<string, string>) =>
  request(app).delete(`/api/bookings/${id}`).set(auth);

const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

describe('joining the waitlist', () => {
  it('works once per day, barber and service, and can be left again', async () => {
    const shop = await fullDay();
    const first = await join(shop, shop.aroha.auth);
    expect(first.status).toBe(201);
    expect(first.body.entry).toMatchObject({ date, barber: { name: 'Jordan' } });
    await join(shop, shop.aroha.auth);
    expect(await WaitlistModel.countDocuments()).toBe(1);

    const list = await request(app).get('/api/waitlist').set(shop.aroha.auth);
    expect(list.body.entries).toHaveLength(1);
    const url = `/api/waitlist/${first.body.entry.id}`;
    expect((await request(app).delete(url).set(shop.tane.auth)).status).toBe(404);
    expect((await request(app).delete(url).set(shop.aroha.auth)).status).toBe(204);
  });

  it('is refused when there are free times, or the day is closed, past or too far away', async () => {
    const shop = await fullDay();
    const { auth } = shop.aroha;
    expect((await join(shop, auth, { barberId: shop.mia.id })).status).toBe(409);
    const sunday = tuesday.plus({ days: 5 }).toISODate()!;
    expect((await join(shop, auth, { date: sunday })).status).toBe(400);
    expect((await join(shop, auth, { date: '2020-01-07' })).status).toBe(400);
    expect((await join(shop, auth, { date: '2099-01-06' })).status).toBe(400);
  });

  it('is for signed in customers', async () => {
    const shop = await fullDay();
    const owner = await createUser('owner');
    expect((await join(shop, {})).status).toBe(401);
    expect((await join(shop, owner.auth)).status).toBe(403);
  });
});

describe('when a time frees up', () => {
  it('tells everyone waiting, but not the person who cancelled', async () => {
    const shop = await fullDay();
    await join(shop, shop.aroha.auth);
    await join(shop, shop.tane.auth);
    await cancel(shop.morning.id, shop.tane.auth);

    await vi.waitFor(() => expect(sendToUser).toHaveBeenCalled());
    await settle();
    expect(sendToUser.mock.calls.map(([id]) => id)).toEqual([shop.aroha.user.id]);
    expect(sendToUser.mock.calls[0][1]).toMatchObject({
      title: 'A time has opened up',
      url: '/s/snipslot/book',
    });
  });

  it('says nothing when the shop has been suspended', async () => {
    const shop = await fullDay();
    await join(shop, shop.aroha.auth);
    await ShopModel.updateOne({ slug: 'snipslot' }, { status: 'suspended' });
    const res = await request(app)
      .delete(`/api/shops/snipslot/bookings/${shop.morning.id}`)
      .set(shop.tane.auth);
    expect(res.status).toBe(200);
    await settle();
    expect(sendToUser).not.toHaveBeenCalled();
  });

  it('says nothing when the gap is too short for the service', async () => {
    const shop = await fullDay();
    await join(shop, shop.aroha.auth); // 45 minutes
    await cancel(shop.short.id, shop.tane.auth); // frees 30 minutes
    await settle();
    expect(sendToUser).not.toHaveBeenCalled();
  });

  it('sends one message for several changes close together', async () => {
    const shop = await fullDay();
    await join(shop, shop.aroha.auth);
    await Promise.all([
      cancel(shop.morning.id, shop.tane.auth),
      cancel(shop.short.id, shop.tane.auth),
    ]);
    await vi.waitFor(() => expect(sendToUser).toHaveBeenCalled());
    await settle();
    expect(sendToUser).toHaveBeenCalledTimes(1);
  });

  it('tells people about the time a moved booking left behind', async () => {
    const shop = await fullDay();
    await join(shop, shop.aroha.auth);
    const nextDay = tuesday.plus({ days: 1 }).set({ hour: 10 }).toISO();
    const res = await request(app)
      .put(`/api/bookings/${shop.morning.id}`)
      .set(shop.tane.auth)
      .send({ start: nextDay });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(sendToUser).toHaveBeenCalledTimes(1));
  });

  it('takes people off the list once they book that day', async () => {
    const shop = await fullDay();
    await join(shop, shop.aroha.auth);
    await cancel(shop.morning.id, shop.tane.auth);
    const res = await request(app)
      .post('/api/bookings')
      .set(shop.aroha.auth)
      .send({ serviceId: shop.fade.id, barberId: shop.jordan.id, start: at(9).toISOString() });
    expect(res.status).toBe(201);
    await vi.waitFor(async () => expect(await WaitlistModel.countDocuments()).toBe(0));
  });
});
