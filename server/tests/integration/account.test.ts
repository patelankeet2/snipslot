import request from 'supertest';
import { DateTime } from 'luxon';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { BookingModel } from '../../src/models/Booking';
import { CustomerNoteModel } from '../../src/models/CustomerNote';
import { PushSubscriptionModel } from '../../src/models/PushSubscription';
import { UserModel } from '../../src/models/User';
import { WaitlistModel } from '../../src/models/WaitlistEntry';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, FUTURE_TUESDAY, seedShop } from '../helpers/factory';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

const at = (hour: number, weeks = 0) =>
  DateTime.fromISO(`${FUTURE_TUESDAY}T${String(hour).padStart(2, '0')}:00`, {
    zone: 'Pacific/Auckland',
  })
    .plus({ weeks })
    .toUTC()
    .toISO()!;

// Aroha has a past visit she reviewed, one coming up, a phone booking made with her
// email, a waitlist entry, a device for notifications and a note the shop keeps
async function setup() {
  const shop = await seedShop();
  const owner = await createUser('owner', 'Owner');
  const aroha = await createUser('customer', 'Aroha Ngata');
  const book = async (hour: number, weeks = 0) => {
    const res = await request(app)
      .post('/api/bookings')
      .set(aroha.auth)
      .send({
        serviceId: shop.fade.id,
        barberId: shop.jordan.id,
        start: at(hour, weeks),
        notes: 'Please be quick',
      });
    return res.body.booking.id as string;
  };
  const past = await book(9);
  await BookingModel.updateOne(
    { _id: past },
    {
      status: 'completed',
      review: { rating: 4, comment: 'Great cut, Aroha here', createdAt: new Date() },
    },
  );
  const upcoming = await book(9, 1);
  const phone = await request(app)
    .post('/api/bookings/guest')
    .set(owner.auth)
    .send({
      serviceId: shop.fade.id,
      barberId: shop.jordan.id,
      start: at(13),
      name: 'Aroha',
      email: aroha.user.email,
    });
  await request(app)
    .put(`/api/customers/by-booking/${upcoming}/note`)
    .set(owner.auth)
    .send({ text: 'Number 2 fade' });
  await WaitlistModel.create({
    shopId: shop.shop._id,
    customer: aroha.user._id,
    barber: shop.jordan._id,
    service: shop.fade._id,
    date: FUTURE_TUESDAY,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  await PushSubscriptionModel.create({
    user: aroha.user._id,
    endpoint: 'https://push.test/aroha',
    keys: { p256dh: 'k', auth: 'a' },
    userAgent: 'Phone browser',
  });
  return { ...shop, owner, aroha, past, upcoming, phone: phone.body.booking.id as string };
}

describe('download my data', () => {
  it('gives a file with everything held about the person', async () => {
    const s = await setup();

    const res = await request(app).get('/api/auth/me/export').set(s.aroha.auth);

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(
      /attachment; filename="?snipslot-my-data-\d{4}-\d{2}-\d{2}\.json/,
    );
    expect(res.body.profile).toMatchObject({ name: 'Aroha Ngata', email: s.aroha.user.email });
    expect(res.body.bookings).toHaveLength(3);
    expect(res.body.bookings[0]).toMatchObject({
      shop: 'SnipSlot Barbers',
      service: 'Skin Fade',
      barber: 'Jordan',
      status: 'completed',
      notes: 'Please be quick',
      review: { rating: 4, comment: 'Great cut, Aroha here' },
    });
    expect(res.body.bookings.some((b: { bookedByShop: boolean }) => b.bookedByShop)).toBe(true);
    expect(res.body.waitlist).toHaveLength(1);
    expect(res.body.notificationDevices).toEqual([
      { device: 'Phone browser', added: expect.any(String) },
    ]);
    expect(res.body.shopNotes).toMatchObject([{ note: 'Number 2 fade' }]);
    // the push address is a key to their device, not information about them
    expect(JSON.stringify(res.body)).not.toContain('push.test');
  });

  it('needs a signed in person', async () => {
    expect((await request(app).get('/api/auth/me/export')).status).toBe(401);
  });
});

describe('delete my account', () => {
  it('cancels what is coming, keeps the shop figures and forgets the person', async () => {
    const s = await setup();
    const remove = () =>
      request(app).delete('/api/auth/me').set(s.aroha.auth).send({ confirm: 'DELETE' });

    const res = await remove();

    expect(res.status).toBe(204);
    expect(String(res.headers['set-cookie'])).toMatch(/snipslot_session=;/);
    expect(await UserModel.findById(s.aroha.user._id)).toBeNull();

    const upcoming = await BookingModel.findById(s.upcoming).lean();
    expect(upcoming).toMatchObject({ status: 'cancelled', guest: { name: 'Former customer' } });
    expect(upcoming?.customer).toBeUndefined();
    expect(upcoming?.notes).toBeUndefined();

    // the visit still counts for the shop, the star rating stays, her words go
    const past = await BookingModel.findById(s.past).lean();
    expect(past).toMatchObject({ status: 'completed', priceAtBooking: 45, review: { rating: 4 } });
    expect(past?.review?.comment).toBeUndefined();
    expect(JSON.stringify(past)).not.toContain('Aroha');

    const phone = await BookingModel.findById(s.phone).lean();
    expect(phone?.guest).toEqual({ name: 'Former customer' });

    expect(await WaitlistModel.countDocuments()).toBe(0);
    expect(await PushSubscriptionModel.countDocuments()).toBe(0);
    expect(await CustomerNoteModel.countDocuments()).toBe(0);

    // the old session is no good any more
    expect((await request(app).get('/api/auth/me').set(s.aroha.auth)).status).toBe(401);
  });

  it('asks for the word DELETE, and leaves other people alone', async () => {
    const s = await setup();
    const other = await createUser('customer', 'Someone Else');

    const res = await request(app).delete('/api/auth/me').set(s.aroha.auth).send({});

    expect(res.status).toBe(400);
    expect(await UserModel.countDocuments({ _id: s.aroha.user._id })).toBe(1);
    await request(app).delete('/api/auth/me').set(other.auth).send({ confirm: 'DELETE' });
    expect(await BookingModel.countDocuments({ customer: s.aroha.user._id })).toBe(2);
  });

  it('will not delete someone who runs a shop', async () => {
    const s = await setup();
    const res = await request(app)
      .delete('/api/auth/me')
      .set(s.owner.auth)
      .send({ confirm: 'DELETE' });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/You run a shop/);
  });
});
