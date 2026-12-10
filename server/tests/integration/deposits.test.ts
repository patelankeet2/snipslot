import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DateTime } from 'luxon';
import { createApp } from '../../src/app';
import { payments } from '../../src/config/payments';
import { depositService, reminderJob } from '../../src/container';
import { bookingEvents } from '../../src/events/bookingEvents';
import { BookingModel } from '../../src/models/Booking';
import { ShopModel } from '../../src/models/Shop';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, seedShop } from '../helpers/factory';
import { FakePayments } from '../helpers/fakePayments';

const app = createApp();
let pay: FakePayments;

// the first Tuesday at least a week away, at an hour in shop time
const at = (hour: number) => {
  let day = DateTime.now().setZone('Pacific/Auckland').startOf('day').plus({ days: 7 });
  while (day.weekday !== 2) day = day.plus({ days: 1 });
  return day.set({ hour }).toJSDate();
};

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  pay = new FakePayments();
  payments.provider = pay;
});
afterEach(() => {
  payments.provider = null;
  vi.restoreAllMocks();
});

async function setup(depositAmount = 10) {
  const shop = await seedShop();
  await ShopModel.updateOne({ slug: 'snipslot' }, { depositAmount });
  const aroha = await createUser('customer', 'Aroha');
  const emit = vi.spyOn(bookingEvents, 'emit');
  const events = () => emit.mock.calls.map(([name]) => name);
  const book = (auth = aroha.auth, hour = 10, serviceId = shop.fade.id) =>
    request(app)
      .post('/api/bookings')
      .set(auth)
      .send({ serviceId, barberId: shop.jordan.id, start: at(hour).toISOString() });
  return { ...shop, aroha, events, book };
}

const webhook = (event: object, signature = 'good') =>
  request(app)
    .post('/api/payments/webhook')
    .set('stripe-signature', signature)
    .set('Content-Type', 'application/json')
    .send(JSON.stringify(event));

const paidWebhook = (id = 'cs_1') => webhook({ type: 'session', session: pay.sessions.get(id) });
const load = async (id: string) => (await BookingModel.findById(id))!;
const cancel = (id: string, auth: Record<string, string>) =>
  request(app).delete(`/api/bookings/${id}`).set(auth);
const makeDue = (id: string) =>
  BookingModel.updateOne({ _id: id }, { 'payment.expiresAt': new Date(Date.now() - 1000) });

async function paidBooking(s: Awaited<ReturnType<typeof setup>>) {
  const res = await s.book();
  pay.pay('cs_1');
  await paidWebhook();
  return res.body.booking.id as string;
}

describe('booking with a deposit', () => {
  it('is only taken for the first visit, not for its repeats', async () => {
    const s = await setup();
    const res = await s.book();
    const repeat = (id: string) =>
      request(app)
        .post(`/api/bookings/${id}/repeat`)
        .set(s.aroha.auth)
        .send({ everyWeeks: 4, times: 2 });
    // nothing to repeat until the first visit is paid
    expect((await repeat(res.body.booking.id)).status).toBe(409);

    pay.pay('cs_1');
    await paidWebhook();
    const repeated = await repeat(res.body.booking.id);
    expect(repeated.status).toBe(201);
    expect(repeated.body.bookings).toHaveLength(2);
    for (const b of repeated.body.bookings) expect(b.payment).toBeUndefined();
    expect(pay.sessions.size).toBe(1);
  });

  it('holds the time and only becomes a booking once it is paid', async () => {
    const s = await setup();
    const res = await s.book();
    expect(res.status).toBe(201);
    expect(res.body.checkoutUrl).toBe('https://pay.test/cs_1');
    expect(res.body.booking.payment).toMatchObject({ status: 'pending', amount: 10 });
    expect(s.events()).toEqual([]);

    // nobody else can take the time meanwhile
    const tane = await createUser('customer');
    expect((await s.book(tane.auth)).status).toBe(409);

    pay.pay('cs_1');
    expect((await paidWebhook()).status).toBe(200);
    const booking = await load(res.body.booking.id);
    expect(booking.payment).toMatchObject({ status: 'paid', paymentId: 'pi_cs_1' });
    expect(s.events()).toEqual(['booking.created']);
  });

  it('announces it once when the same webhook comes twice and the customer returns', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    pay.pay('cs_1');
    await Promise.all([
      paidWebhook(),
      paidWebhook(),
      request(app).post(`/api/bookings/${id}/payment/refresh`).set(s.aroha.auth),
    ]);
    expect(s.events()).toEqual(['booking.created']);
    expect(pay.refunds).toEqual([]);
  });

  it('confirms when the customer returns, even if no webhook arrives', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    pay.pay('cs_1');
    const url = `/api/bookings/${id}/payment/refresh`;
    const stranger = await createUser('customer');
    expect((await request(app).post(url).set(stranger.auth)).status).toBe(403);
    const res = await request(app).post(url).set(s.aroha.auth);
    expect(res.body.booking.payment.status).toBe('paid');
  });

  it('never shows the provider ids to the browser', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    const res = await request(app).get(`/api/bookings/${id}`).set(s.aroha.auth);
    expect(res.text).not.toContain('cs_1');
  });

  it('is not needed when it is off, not set up, or for a free service', async () => {
    const s = await setup(0);
    expect((await s.book()).body.checkoutUrl).toBeUndefined();
    await ShopModel.updateOne({ slug: 'snipslot' }, { depositAmount: 10 });
    payments.provider = null;
    expect((await s.book(undefined, 12)).body.checkoutUrl).toBeUndefined();
  });

  it('is never more than the price, and not asked for within two hours', async () => {
    const s = await setup(100);
    expect((await s.book()).body.booking.payment.amount).toBe(45);
    const start = new Date('2030-01-08T00:00:00Z');
    const before = (h: number) => new Date(start.getTime() - h * 3_600_000);
    const shop = (await ShopModel.findOne({ slug: 'snipslot' }))!;
    expect(await depositService.newPayment(shop, 45, start, before(1.9))).toBeUndefined();
    expect(await depositService.newPayment(shop, 45, start, before(2.1))).toBeDefined();
  });

  it('gives the time back when the payment page cannot be opened', async () => {
    const s = await setup();
    pay.down = true;
    const res = await s.book();
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PAYMENT_UNAVAILABLE');
    pay.down = false;
    expect((await s.book()).status).toBe(201);
  });

  it('limits how many unpaid times one person can hold', async () => {
    const s = await setup();
    expect((await s.book(undefined, 9)).status).toBe(201);
    expect((await s.book(undefined, 11)).status).toBe(201);
    expect((await s.book(undefined, 13)).status).toBe(409);
  });

  it('keeps unpaid times out of everything that treats them as real', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    const owner = await createUser('owner');
    const move = await request(app)
      .put(`/api/bookings/${id}`)
      .set(s.aroha.auth)
      .send({ start: at(14).toISOString() });
    expect(move.status).toBe(409);
    expect(
      (await request(app).get(`/api/bookings/${id}/calendar.ics`).set(s.aroha.auth)).status,
    ).toBe(409);
    expect(await reminderJob.run(new Date(at(10).getTime() - 30 * 60_000))).toEqual({
      reminded: 0,
    });
    await BookingModel.updateOne({ _id: id }, { start: new Date() });
    const mark = await request(app)
      .patch(`/api/bookings/${id}/status`)
      .set(owner.auth)
      .send({ status: 'completed' });
    expect(mark.status).toBe(409);
  });
});

describe('webhooks', () => {
  it('ignores a payment of the wrong amount, currency or session', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    const session = { ...pay.pay('cs_1') };
    for (const change of [{ amount: 1 }, { currency: 'usd' }, { id: 'cs_other' }]) {
      await webhook({ type: 'session', session: { ...session, ...change } });
      expect((await load(id)).payment!.status).toBe('pending');
    }
  });

  it('refuses a bad signature and unknown bookings do no harm', async () => {
    await setup();
    expect((await webhook({ type: 'other' }, 'forged')).status).toBeGreaterThanOrEqual(400);
    const session = { id: 'x', bookingId: 'nonsense', status: 'paid', amount: 1, currency: 'nzd' };
    expect((await webhook({ type: 'session', session })).status).toBe(200);
  });

  it('answers 404 when payments are not set up', async () => {
    payments.provider = null;
    expect((await webhook({})).status).toBe(404);
  });
});

describe('times that are never paid for', () => {
  it('are free again for others, and the customer is not told it was cancelled', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    await makeDue(id);
    const tane = await createUser('customer');
    expect((await s.book(tane.auth)).status).toBe(201);
    expect(s.events()).toEqual(['booking.released']);
    // the old payment page is closed, so it can no longer be paid
    expect(pay.sessions.get('cs_1')!.status).toBe('expired');

    const past = await request(app).get('/api/bookings/mine?scope=past').set(s.aroha.auth);
    expect(past.body.bookings).toEqual([]);
  });

  it('become a booking when the payment came in just in time', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    await makeDue(id);
    pay.pay('cs_1');
    await depositService.maintain();
    expect((await load(id)).payment!.status).toBe('paid');
    expect(s.events()).toEqual(['booking.created']);
  });

  it('stay held while the provider cannot say whether they were paid', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    await makeDue(id);
    pay.down = true;
    await depositService.maintain();
    expect((await load(id)).status).toBe('booked');
  });

  it('answer clearly when the provider is down', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    pay.down = true;
    const refresh = request(app).post(`/api/bookings/${id}/payment/refresh`).set(s.aroha.auth);
    for (const res of [await cancel(id, s.aroha.auth), await refresh]) {
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('PAYMENT_UNAVAILABLE');
    }
    // nothing was lost: still held, and can be cancelled once it is back
    pay.down = false;
    expect((await cancel(id, s.aroha.auth)).status).toBe(200);
  });

  it('do not slow down the free times when the provider hangs', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    await makeDue(id);
    let answer: () => void = () => undefined;
    const real = pay.getSession.bind(pay);
    pay.getSession = async (sid) => {
      await new Promise<void>((resolve) => (answer = resolve));
      return real(sid);
    };
    const date = DateTime.fromJSDate(at(10)).setZone('Pacific/Auckland').toISODate();
    const started = Date.now();
    const res = await request(app)
      .get(`/api/slots?serviceId=${s.fade.id}&barberId=${s.jordan.id}&date=${date}`)
      .set(s.aroha.auth);
    expect(res.status).toBe(200);
    expect(Date.now() - started).toBeLessThan(4000);
    // the held time is not offered while it is unclear whether it was paid
    expect(res.body.slots.map((x: { start: string }) => x.start)).not.toContain(
      at(10).toISOString(),
    );
    pay.getSession = real;
    answer();
    await vi.waitFor(async () => expect((await load(id)).payment!.status).toBe('expired'));
  });

  it('are refunded if a payment still arrives after the time was given back', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    await makeDue(id);
    await depositService.maintain();
    const session = { ...pay.sessions.get('cs_1')!, status: 'paid', paymentId: 'pi_late' };
    await webhook({ type: 'session', session });
    await webhook({ type: 'session', session });
    expect(pay.refunds).toEqual([`pi_late:${id}`]);
    expect(await load(id)).toMatchObject({ status: 'cancelled', payment: { status: 'refunded' } });
  });

  it('can be cancelled by the customer without any refund', async () => {
    const s = await setup();
    const { id } = (await s.book()).body.booking;
    expect((await cancel(id, s.aroha.auth)).status).toBe(200);
    expect(pay.refunds).toEqual([]);
    expect((await load(id)).payment!.status).toBe('expired');
  });
});

describe('cancelling a paid booking', () => {
  // the appointment is this many hours away
  const startsIn = (id: string, hours: number) =>
    BookingModel.updateOne(
      { _id: id },
      {
        start: new Date(Date.now() + hours * 3_600_000),
        end: new Date(Date.now() + (hours + 1) * 3_600_000),
      },
    );

  it('refunds with a day of notice', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    const res = await cancel(id, s.aroha.auth);
    expect(res.body.booking.payment.status).toBe('refunded');
    expect(pay.refunds).toEqual([`pi_cs_1:${id}`]);
  });

  it('keeps the deposit with less notice', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    await startsIn(id, 23);
    expect((await cancel(id, s.aroha.auth)).body.booking.payment.status).toBe('kept');
    expect(pay.refunds).toEqual([]);
  });

  it('always refunds when the shop cancels', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    await startsIn(id, 1);
    const owner = await createUser('owner');
    expect((await cancel(id, owner.auth)).body.booking.payment.status).toBe('refunded');
  });

  it('does not refund after moving the booking away at the last moment', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    await startsIn(id, 3);
    const moved = await request(app)
      .put(`/api/bookings/${id}`)
      .set(s.aroha.auth)
      .send({ start: at(14).toISOString() });
    expect(moved.status).toBe(200);
    expect((await cancel(id, s.aroha.auth)).body.booking.payment.status).toBe('kept');
  });

  it('refunds in full, once, when the shop has been suspended', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    await startsIn(id, 2); // far too late for a refund at an open shop
    await ShopModel.updateOne({ slug: 'snipslot' }, { status: 'suspended' });
    const path = `/api/shops/snipslot/bookings/${id}`;

    // the customer can still see it, but not move it or book anything new
    expect((await request(app).get(path).set(s.aroha.auth)).status).toBe(200);
    const moved = await request(app)
      .put(path)
      .set(s.aroha.auth)
      .send({ start: at(14).toISOString() });
    expect(moved.status).toBe(404);
    expect((await s.book(s.aroha.auth, 15)).status).toBe(404);

    const results = await Promise.all([
      request(app).delete(path).set(s.aroha.auth),
      request(app).delete(path).set(s.aroha.auth),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await load(id)).payment!.status).toBe('refunded');
    expect(pay.refunds).toEqual([`pi_cs_1:${id}`]);
  });

  it('keeps a suspended shop out of reach for people who did not book there', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    await ShopModel.updateOne({ slug: 'snipslot' }, { status: 'suspended' });
    const stranger = await createUser('customer', 'Stranger');
    const path = `/api/shops/snipslot/bookings/${id}`;
    // not theirs, the same answer as at an open shop
    expect((await request(app).delete(path).set(stranger.auth)).status).toBe(403);
    expect((await request(app).get('/api/shops/snipslot/services').set(s.aroha.auth)).status).toBe(
      404,
    );
    expect((await load(id)).status).toBe('booked');
  });

  it('refunds once when the button is pressed twice', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    const results = await Promise.all([cancel(id, s.aroha.auth), cancel(id, s.aroha.auth)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(pay.refunds).toHaveLength(1);
  });

  it('still cancels when the refund fails, and the job finishes it later', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    pay.down = true;
    const res = await cancel(id, s.aroha.auth);
    expect(res.body.booking).toMatchObject({
      status: 'cancelled',
      payment: { status: 'refund_pending' },
    });
    pay.down = false;
    await request(app).post('/api/jobs/reminders').set('x-cron-secret', process.env.CRON_SECRET!);
    expect((await load(id)).payment!.status).toBe('refunded');
    expect(pay.refunds).toHaveLength(1);
  });

  it('shows when the bank refuses the refund', async () => {
    const s = await setup();
    const id = await paidBooking(s);
    await cancel(id, s.aroha.auth);
    await webhook({ type: 'refund_failed', bookingId: id });
    expect((await load(id)).payment!.status).toBe('refund_failed');
  });
});

describe('deposit setting', () => {
  it('is for the owner, in whole dollars up to 100', async () => {
    const owner = await createUser('owner');
    const customer = await createUser('customer');
    const put = (depositAmount: unknown, auth: Record<string, string>) =>
      request(app).put('/api/settings/deposit').set(auth).send({ depositAmount });
    expect((await put(10, customer.auth)).status).toBe(403);
    for (const bad of [-1, 101, 5.5, '10']) expect((await put(bad, owner.auth)).status).toBe(400);
    expect((await put(15, owner.auth)).body.settings.depositAmount).toBe(15);
    const res = await request(app).get('/api/settings').set(customer.auth);
    expect(res.body).toMatchObject({ paymentsEnabled: true, settings: { depositAmount: 15 } });
  });
});
