import request from 'supertest';
import { DateTime } from 'luxon';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { payments } from '../../src/config/payments';
import { BookingModel } from '../../src/models/Booking';
import { ShopModel } from '../../src/models/Shop';
import { EmailFactory } from '../../src/notifications/EmailFactory';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, FUTURE_TUESDAY, seedShop } from '../helpers/factory';
import { FakePayments } from '../helpers/fakePayments';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);
afterEach(() => {
  payments.provider = null;
});

const at = (weeks: number, hour = 10) =>
  DateTime.fromISO(`${FUTURE_TUESDAY}T${String(hour).padStart(2, '0')}:00`, {
    zone: 'Pacific/Auckland',
  })
    .plus({ weeks })
    .toUTC()
    .toISO()!;

async function setup(every = 5) {
  const shop = await seedShop();
  const owner = await createUser('owner', 'Owner');
  const aroha = await createUser('customer', 'Aroha');
  const setEvery = (n: number, auth = owner.auth) =>
    request(app).put('/api/settings/loyalty').set(auth).send({ every: n });
  if (every) await setEvery(every);
  const book = async (weeks: number, auth = aroha.auth) => {
    const res = await request(app)
      .post('/api/bookings')
      .set(auth)
      .send({ serviceId: shop.fade.id, barberId: shop.jordan.id, start: at(weeks) });
    expect(res.status).toBe(201);
    return res.body.booking as { id: string; priceAtBooking: number; loyaltyFree?: boolean };
  };
  // visits are booked ahead, so mark them done straight in the database
  const visit = async (weeks: number) => {
    const b = await book(weeks);
    await BookingModel.updateOne({ _id: b.id }, { status: 'completed' });
    return b;
  };
  const card = async (auth = aroha.auth) =>
    (await request(app).get('/api/loyalty').set(auth)).body.loyalty;
  return { ...shop, owner, aroha, setEvery, book, visit, card };
}

describe('loyalty card', () => {
  it('is off until the owner turns it on', async () => {
    const s = await setup(0);
    expect(await s.card()).toEqual({ enabled: false });
    expect((await s.book(1)).priceAtBooking).toBe(45);
  });

  it('makes the 5th visit free after 4 stamps, one free visit at a time', async () => {
    const s = await setup(5);
    for (let w = 1; w <= 4; w++) await s.visit(w);
    expect(await s.card()).toMatchObject({ enabled: true, every: 5, stamps: 4, freeNext: true });

    const free = await s.book(5);
    expect(free).toMatchObject({ priceAtBooking: 0, loyaltyFree: true });
    expect(await s.card()).toMatchObject({ freeNext: false, freeBooked: expect.any(String) });

    // the card gives one free visit, so the next booking costs the usual price
    expect((await s.book(6)).priceAtBooking).toBe(45);

    // once the free visit is done, the card starts again
    await BookingModel.updateOne({ _id: free.id }, { status: 'completed' });
    expect(await s.card()).toMatchObject({ stamps: 0, freeNext: false, freeBooked: null });
  });

  it('keeps the reward when the free visit is cancelled', async () => {
    const s = await setup(5);
    for (let w = 1; w <= 4; w++) await s.visit(w);
    const free = await s.book(5);
    await request(app).delete(`/api/bookings/${free.id}`).set(s.aroha.auth);
    expect(await s.card()).toMatchObject({ stamps: 4, freeNext: true });
  });

  it('asks no deposit for the free visit', async () => {
    payments.provider = new FakePayments();
    const s = await setup(5);
    await ShopModel.updateOne({ _id: s.shop._id }, { depositAmount: 10 });
    for (let w = 1; w <= 4; w++) {
      const b = await s.book(w);
      await BookingModel.updateOne({ _id: b.id }, { status: 'completed', $unset: { payment: 1 } });
    }
    const res = await request(app)
      .post('/api/bookings')
      .set(s.aroha.auth)
      .send({ serviceId: s.fade.id, barberId: s.jordan.id, start: at(5) });
    expect(res.body.checkoutUrl).toBeUndefined();
    expect(res.body.booking.payment).toBeUndefined();
    expect(res.body.booking.priceAtBooking).toBe(0);
  });

  it('keeps stamps when the owner pauses the card or changes the number', async () => {
    const s = await setup(5);
    for (let w = 1; w <= 3; w++) await s.visit(w);
    await s.setEvery(0);
    expect(await s.card()).toEqual({ enabled: false });
    await s.setEvery(10);
    expect(await s.card()).toMatchObject({ every: 10, stamps: 3, freeNext: false });
  });

  it('is set by the owner only, between 5 and 20 visits', async () => {
    const s = await setup(0);
    expect((await s.setEvery(3)).status).toBe(400);
    expect((await s.setEvery(21)).status).toBe(400);
    expect((await s.setEvery(8, s.aroha.auth)).status).toBe(403);
    const ok = await s.setEvery(8);
    expect(ok.body.settings.loyalty).toMatchObject({ every: 8 });
  });

  it('lists the cards someone has started, for My bookings', async () => {
    const s = await setup(5);
    expect((await request(app).get('/api/me/loyalty').set(s.aroha.auth)).body.cards).toEqual([]);
    await s.visit(1);
    const res = await request(app).get('/api/me/loyalty').set(s.aroha.auth);
    expect(res.body.cards).toMatchObject([
      { shop: { slug: 'snipslot' }, every: 5, stamps: 1, freeNext: false },
    ]);
  });

  it('says so in the confirmation email', () => {
    const email = new EmailFactory('https://shop.test').create(
      'booking.created',
      {
        shopId: 's',
        bookingId: 'b',
        customerId: 'c',
        customerName: 'Aroha',
        serviceName: 'Skin Fade',
        barberId: 'j',
        barberName: 'Jordan',
        start: new Date(at(5)),
        end: new Date(at(5)),
        updatedAt: new Date(),
        actorRole: 'customer',
        free: true,
      },
      { slug: 'snipslot', name: 'SnipSlot', timezone: 'Pacific/Auckland' },
    );
    expect(email.text).toContain('This visit is free with your loyalty card.');
  });
});
