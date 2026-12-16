import request from 'supertest';
import { DateTime } from 'luxon';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { BarberModel } from '../../src/models/Barber';
import { BookingModel } from '../../src/models/Booking';
import { BarberRepository } from '../../src/repositories/BarberRepository';
import { PushSubscriptionRepository } from '../../src/repositories/PushSubscriptionRepository';
import { ShopRepository } from '../../src/repositories/ShopRepository';
import { UserRepository } from '../../src/repositories/UserRepository';
import { AuthService } from '../../src/services/AuthService';
import { PushService } from '../../src/services/PushService';
import type { TokenVerifier } from '../../src/services/GoogleTokenVerifier';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, FUTURE_TUESDAY, seedShop } from '../helpers/factory';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

const ZONE = 'Pacific/Auckland';
const nextDay = DateTime.fromISO(FUTURE_TUESDAY).toISODate()!;

// Jordan signs in as a barber; Mia does not
async function setup() {
  const shop = await seedShop();
  const owner = await createUser('owner', 'Owner');
  const jordanAccount = await createUser('customer', 'Jordan Smith');
  const invite = (barberId: string, email: string, auth = owner.auth) =>
    request(app).put(`/api/barbers/${barberId}/login`).set(auth).send({ email });
  await invite(shop.jordan.id, jordanAccount.user.email);
  return { ...shop, owner, jordanAccount, invite };
}

// a booking earlier today, so it can be marked; written straight in, as times in the past
// cannot be booked
async function bookedToday(barberId: string, customerId: string, serviceId: string) {
  const start = DateTime.now().setZone(ZONE).startOf('day').plus({ hours: 0, minutes: 1 });
  return BookingModel.create({
    customer: customerId,
    barber: barberId,
    service: serviceId,
    start: start.toJSDate(),
    end: start.plus({ minutes: 45 }).toJSDate(),
    priceAtBooking: 45,
  });
}

describe('inviting a barber to sign in', () => {
  it('links an existing account at once and lists the shop as theirs to work in', async () => {
    const s = await setup();

    const logins = await request(app).get('/api/barbers/logins').set(s.owner.auth);
    expect(logins.body.logins).toEqual([
      { barberId: s.jordan.id, email: s.jordanAccount.user.email, linked: true },
    ]);
    const shops = await request(app).get('/api/shops').set(s.jordanAccount.auth);
    expect(shops.body.staff).toMatchObject([
      { slug: 'snipslot', barberId: s.jordan.id, barberName: 'Jordan' },
    ]);
  });

  it('links someone new when they first sign in with that email', async () => {
    const s = await setup();
    await s.invite(s.mia.id, 'mia@barbers.nz');
    const before = await request(app).get('/api/barbers/logins').set(s.owner.auth);
    expect(before.body.logins).toContainEqual({
      barberId: s.mia.id,
      email: 'mia@barbers.nz',
      linked: false,
    });

    const verifier: TokenVerifier = {
      verify: async () => ({ googleId: 'g-mia', email: 'Mia@Barbers.nz', name: 'Mia K' }),
    };
    const auth = new AuthService(
      new UserRepository(),
      verifier,
      [],
      new ShopRepository(),
      new BarberRepository(),
    );
    const { user } = await auth.loginWithGoogle('token');

    const barber = await BarberModel.findById(s.mia.id).select('+account');
    expect(String(barber?.account)).toBe(user.id);
  });

  it('keeps one email to one barber, and never shows it to customers', async () => {
    const s = await setup();
    const res = await s.invite(s.mia.id, s.jordanAccount.user.email);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/already signs in as Jordan/);

    const customer = await createUser('customer');
    const list = await request(app).get('/api/barbers').set(customer.auth);
    expect(JSON.stringify(list.body)).not.toContain(s.jordanAccount.user.email);
    expect(list.body.barbers[0].account).toBeUndefined();

    expect((await s.invite(s.mia.id, 'x@test.nz', customer.auth)).status).toBe(403);
    expect((await request(app).get('/api/barbers/logins').set(customer.auth)).status).toBe(403);
  });
});

describe('what a barber who signs in can do', () => {
  it('sees and marks only their own appointments', async () => {
    const s = await setup();
    const aroha = await createUser('customer', 'Aroha');
    const own = await bookedToday(s.jordan.id, aroha.user.id, s.fade.id);
    const other = await bookedToday(s.mia.id, aroha.user.id, s.fade.id);

    const day = await request(app).get('/api/bookings/schedule').set(s.jordanAccount.auth);
    expect(day.status).toBe(200);
    expect(day.body.bookings.map((b: { id: string }) => b.id)).toEqual([own.id]);

    const mark = (id: string) =>
      request(app)
        .patch(`/api/bookings/${id}/status`)
        .set(s.jordanAccount.auth)
        .send({ status: 'completed' });
    expect((await mark(own.id)).body.booking.status).toBe('completed');
    expect((await mark(other.id)).status).toBe(403);
  });

  it('cannot reach anything else the owner can', async () => {
    const s = await setup();
    const auth = s.jordanAccount.auth;
    const checks = [
      request(app).get('/api/stats').set(auth),
      request(app).put('/api/settings/hours').set(auth).send({ openingHours: [] }),
      request(app).put('/api/settings/deposit').set(auth).send({ depositAmount: 0 }),
      request(app).put(`/api/barbers/${s.jordan.id}`).set(auth).send({ name: 'Boss' }),
      request(app).get('/api/barbers/logins').set(auth),
      request(app).post('/api/bookings/guest').set(auth).send({}),
      request(app).get('/api/reviews/manage').set(auth),
    ];
    for (const res of await Promise.all(checks)) {
      expect(res.status).toBe(403);
    }
  });

  it('manages their own time off, and sees but cannot change the shop closing', async () => {
    const s = await setup();
    const closed = await request(app)
      .post('/api/time-off')
      .set(s.owner.auth)
      .send({ from: nextDay, to: nextDay, reason: 'Public holiday' });
    await request(app)
      .post('/api/time-off')
      .set(s.owner.auth)
      .send({ from: nextDay, to: nextDay, barberId: s.mia.id });

    const mine = await request(app)
      .post('/api/time-off')
      .set(s.jordanAccount.auth)
      .send({ from: nextDay, to: nextDay, reason: 'Dentist' });
    expect(mine.status).toBe(201);
    expect(mine.body.timeOff.barber.name).toBe('Jordan');

    const forMia = await request(app)
      .post('/api/time-off')
      .set(s.jordanAccount.auth)
      .send({ from: nextDay, to: nextDay, barberId: s.mia.id });
    expect(forMia.status).toBe(403);

    const list = await request(app).get('/api/time-off').set(s.jordanAccount.auth);
    expect(list.body.timeOff.map((t: { reason?: string }) => t.reason).sort()).toEqual([
      'Dentist',
      'Public holiday',
    ]);

    const remove = (id: string) =>
      request(app).delete(`/api/time-off/${id}`).set(s.jordanAccount.auth);
    expect((await remove(closed.body.timeOff.id)).status).toBe(403);
    expect((await remove(mine.body.timeOff.id)).status).toBe(204);
  });

  it('loses access when the owner removes the sign in or the barber leaves', async () => {
    const s = await setup();
    const schedule = () => request(app).get('/api/bookings/schedule').set(s.jordanAccount.auth);
    expect((await schedule()).status).toBe(200);

    await request(app).delete(`/api/barbers/${s.jordan.id}/login`).set(s.owner.auth);
    expect((await schedule()).status).toBe(403);

    await s.invite(s.jordan.id, s.jordanAccount.user.email);
    await BarberModel.updateOne({ _id: s.jordan.id }, { active: false });
    expect((await schedule()).status).toBe(403);
  });

  it('gives a barber of one shop nothing in another', async () => {
    const s = await setup();
    await createUser('owner', 'North Owner', 'north');
    const res = await request(app)
      .get('/api/shops/north/bookings/schedule')
      .set(s.jordanAccount.auth);
    expect(res.status).toBe(403);
  });
});

describe('telling the team', () => {
  it('pushes to the owners and the barber whose chair it is, each once', async () => {
    const s = await setup();
    const subscriptions = new PushSubscriptionRepository();
    const findByUsers = vi.spyOn(subscriptions, 'findByUsers');
    const push = new PushService(subscriptions, new ShopRepository(), new BarberRepository());

    await push.sendToTeam(
      String(s.shop._id),
      [s.jordan.id, s.mia.id],
      { title: 'x', body: 'y', url: '/', tag: 't' },
      {
        owners: true,
      },
    );
    expect(findByUsers.mock.calls[0][0].sort()).toEqual(
      [s.owner.user.id, s.jordanAccount.user.id].sort(),
    );

    // the owner made the change, so only the barber hears
    await push.sendToTeam(
      String(s.shop._id),
      [s.jordan.id],
      { title: 'x', body: 'y', url: '/', tag: 't' },
      {
        owners: false,
      },
    );
    expect(findByUsers.mock.calls[1][0]).toEqual([s.jordanAccount.user.id]);
  });
});
