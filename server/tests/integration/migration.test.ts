import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { BarberModel } from '../../src/models/Barber';
import { BookingModel } from '../../src/models/Booking';
import { MembershipModel } from '../../src/models/Membership';
import { ServiceModel } from '../../src/models/Service';
import { ShopModel } from '../../src/models/Shop';
import { checkBackup, readBackup, writeBackup } from '../../src/migrations/backup';
import { countShops, findProblems, migrateToShops, undoShops } from '../../src/migrations/shops';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { FUTURE_TUESDAY } from '../helpers/factory';
import { UserModel } from '../../src/models/User';
import { SettingsRepository } from '../../src/repositories/SettingsRepository';
import { signSessionToken } from '../../src/utils/jwt';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

let people = 0;
const person = async (role: 'owner' | 'customer') => {
  people++;
  const user = await UserModel.create({
    googleId: `old-${people}`,
    email: `old${people}@test.nz`,
    name: `Person ${people}`,
    role,
  });
  return { user, auth: { Authorization: `Bearer ${signSessionToken({ sub: user.id, role })}` } };
};

// data as it was before shops existed: one settings document and nothing with a shopId
async function oldData() {
  await new SettingsRepository().get();
  const [fade, trim] = await ServiceModel.create([
    { name: 'Skin Fade', durationMin: 45, price: 45 },
    { name: 'Beard Trim', durationMin: 20, price: 20 },
  ]);
  const [jordan, mia] = await BarberModel.create([
    { name: 'Jordan', workingDays: [1, 2, 3, 4, 5] },
    { name: 'Mia', workingDays: [2, 3, 4, 5, 6] },
  ]);
  const shop = { fade, trim, jordan, mia };
  const owner = await person('owner');
  const customer = await person('customer');
  const booking = await BookingModel.create({
    customer: customer.user._id,
    barber: shop.jordan._id,
    service: shop.fade._id,
    start: new Date('2030-01-07T21:00:00Z'),
    end: new Date('2030-01-07T21:45:00Z'),
    priceAtBooking: 45,
  });
  return { ...shop, owner, customer, booking };
}

const book = (auth: Record<string, string>, serviceId: string, barberId: string, start: string) =>
  request(app).post('/api/bookings').set(auth).send({ serviceId, barberId, start });

describe('moving the data to shops', () => {
  it('gives everything to the first shop, with its settings and owners', async () => {
    const { owner } = await oldData();
    expect(await findProblems()).not.toEqual([]);
    const { shopId, moved } = await migrateToShops();

    expect(moved).toEqual({ services: 2, barbers: 2, bookings: 1, waitlist: 0 });
    expect(await findProblems()).toEqual([]);
    const shop = (await ShopModel.findById(shopId))!;
    expect(shop).toMatchObject({ slug: 'snipslot', status: 'active', depositsAllowed: true });
    expect(shop.openingHours).toHaveLength(7);
    expect(await MembershipModel.countDocuments({ user: owner.user._id, shopId })).toBe(1);
  });

  it('can be run again: changes nothing, and fills in what was added since', async () => {
    const { customer, fade, jordan } = await oldData();
    const first = await migrateToShops();
    await BookingModel.collection.insertOne({
      customer: customer.user._id,
      barber: jordan._id,
      service: fade._id,
      start: new Date('2030-01-08T21:00:00Z'),
      end: new Date('2030-01-08T21:45:00Z'),
      status: 'booked',
      priceAtBooking: 45,
    });
    const second = await migrateToShops();
    expect(second.shopId).toEqual(first.shopId);
    expect(second.moved).toEqual({ services: 0, barbers: 0, bookings: 1, waitlist: 0 });
    expect(await ShopModel.countDocuments()).toBe(1);
    expect(await MembershipModel.countDocuments()).toBe(1);
  });

  it('does not touch anything else in a booking', async () => {
    const { booking } = await oldData();
    const { shopId } = await migrateToShops();
    const after = (await BookingModel.findById(booking.id))!;
    expect(after.updatedAt).toEqual(booking.updatedAt);
    expect(after.toObject()).toEqual({ ...booking.toObject(), shopId });
  });

  it('notices a booking in another shop than its barber', async () => {
    const { jordan } = await oldData();
    await migrateToShops();
    await BarberModel.updateOne({ _id: jordan._id }, { shopId: new Types.ObjectId() });
    expect(await findProblems()).toEqual(['1 bookings in another shop than their barber']);
  });

  it('can be undone completely, but not once there is a second shop', async () => {
    const { booking } = await oldData();
    await migrateToShops();
    await ShopModel.create({ slug: 'other', name: 'Other' });
    await expect(undoShops()).rejects.toThrow('more than one shop');

    await ShopModel.deleteOne({ slug: 'other' });
    await undoShops();
    expect((await countShops()).bookings).toEqual({ total: 1, withoutShop: 1 });
    expect((await BookingModel.findById(booking.id))!.toObject()).toEqual(booking.toObject());
    expect(await ShopModel.countDocuments()).toBe(0);
  });
});

describe('the app after the move', () => {
  it('keeps working on the old addresses, and new records get the shop', async () => {
    const { owner, customer, fade, jordan } = await oldData();
    const { shopId } = await migrateToShops();
    const slots = await request(app)
      .get(`/api/slots?serviceId=${fade.id}&barberId=${jordan.id}&date=${FUTURE_TUESDAY}`)
      .set(customer.auth);
    const start = (i: number) => slots.body.slots[i].start as string;
    const after = await book(customer.auth, fade.id, jordan.id, start(16));
    expect((await BookingModel.findById(after.body.booking.id))!.shopId).toEqual(shopId);

    const service = await request(app)
      .post('/api/services')
      .set(owner.auth)
      // a shop from the request is ignored
      .send({ name: 'Kids Cut', durationMin: 30, price: 25, shopId: String(new Types.ObjectId()) });
    expect((await ServiceModel.findById(service.body.service.id))!.shopId).toEqual(shopId);
    const barber = await request(app)
      .post('/api/barbers')
      .set(owner.auth)
      .send({ name: 'Sam', workingDays: [1, 2] });
    expect((await BarberModel.findById(barber.body.barber.id))!.shopId).toEqual(shopId);

    const hours = (await request(app).get('/api/settings').set(owner.auth)).body.settings
      .openingHours;
    hours[2].close = '15:00';
    await request(app).put('/api/settings/hours').set(owner.auth).send({ openingHours: hours });
    expect((await ShopModel.findById(shopId))!.openingHours[2].close).toBe('15:00');
    expect(await findProblems()).toEqual([]);
  });

  it('refuses a service and a barber of different shops', async () => {
    const { customer, fade, mia } = await oldData();
    await migrateToShops();
    await BarberModel.updateOne({ _id: mia._id }, { shopId: new Types.ObjectId() });
    const res = await book(customer.auth, fade.id, mia.id, '2030-01-07T21:00:00.000Z');
    expect(res.status).toBe(404);
  });
});

describe('backup', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snipslot-backup-'));
  afterAll(() => fs.rmSync(dir, { recursive: true }));

  it('keeps every type, can be restored, and leaves no spare database behind', async () => {
    const { booking } = await oldData();
    const file = await writeBackup(dir);
    expect(await checkBackup(file)).toBeGreaterThanOrEqual(8);

    const saved = readBackup(file).bookings[0];
    expect(saved._id).toEqual(booking._id);
    expect(saved.start).toEqual(booking.start);
    const { databases } = await mongoose.connection.db!.admin().listDatabases();
    expect(databases.map((d) => d.name).join()).not.toContain('restorecheck');
  });
});
