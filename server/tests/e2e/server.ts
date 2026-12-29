// must stay first: puts test settings in place before the app reads its config
import '../setup';
import express from 'express';
import { DateTime } from 'luxon';
import { createApp } from '../../src/app';
import { BookingModel } from '../../src/models/Booking';
import { UserModel } from '../../src/models/User';
import { ShopModel } from '../../src/models/Shop';
import { BarberModel } from '../../src/models/Barber';
import { ServiceModel } from '../../src/models/Service';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createDemoShop } from '../../src/demo/demoShop';
import { MembershipModel } from '../../src/models/Membership';
import { createShop, createUser, seedShop } from '../helpers/factory';
import { FakePayments } from '../helpers/fakePayments';
import { payments } from '../../src/config/payments';

// The real API on an in-memory database, for the browser tests in /e2e.
// A second port lets the tests reset the data and get a signed in session, so the
// app itself needs no test login. None of this is part of the production build.
const API_PORT = 4100;
const CONTROL_PORT = 4101;

const pay = new FakePayments(`http://localhost:${CONTROL_PORT}/pay`);
payments.provider = pay;

const control = express();
control.use(express.json());

// one request resets everything and returns a fresh shop with three people in it
control.post('/reset', async (_req, res) => {
  await clearTestDb();
  const shop = await seedShop();
  const aroha = await createUser('customer', 'Aroha');
  const tane = await createUser('customer', 'Tane');
  const owner = await createUser('owner', 'Marcus');
  const person = ({ user, token }: typeof aroha) => ({
    id: user.id as string,
    email: user.email,
    token,
  });
  res.json({
    aroha: person(aroha),
    tane: person(tane),
    owner: person(owner),
    fadeId: shop.fade.id,
    jordanId: shop.jordan.id,
  });
});

// an appointment earlier today, which nobody could book through the app
control.post('/booking-today', async (req, res) => {
  const start = DateTime.now().setZone('Pacific/Auckland').startOf('day').plus({ hours: 9 });
  const booking = await BookingModel.create({
    customer: req.body.customerId,
    barber: req.body.jordanId,
    service: req.body.fadeId,
    start: start.toJSDate(),
    end: start.plus({ minutes: 45 }).toJSDate(),
    priceAtBooking: 45,
  });
  res.json({ id: booking.id });
});

// the sample shop, run by the owner, with Tane signing in as its barber Jordan and
// Aroha a regular there, for the screenshots in the README
control.post('/demo-shop', async (req, res) => {
  await createDemoShop({ owners: [req.body.ownerId] });
  const shop = await ShopModel.findOne({ slug: 'demo' });
  await MembershipModel.deleteMany({ shopId: { $ne: shop!._id }, user: req.body.ownerId });
  await BarberModel.updateOne(
    { shopId: shop!._id, name: 'Jordan' },
    { $set: { inviteEmail: req.body.barberEmail, account: req.body.barberId } },
  );
  // Aroha's own visits, so her loyalty card has stamps on it
  const demoAroha = await UserModel.findOne({ googleId: 'demo:aroha' });
  await BookingModel.updateMany(
    { shopId: shop!._id, customer: demoAroha!._id },
    { $set: { customer: req.body.customerId } },
  );
  res.json({ ok: true });
});

// a regular: completed visits on the last few days, after the loyalty card started
control.post('/past-visits', async (req, res) => {
  const today = DateTime.now().setZone('Pacific/Auckland').startOf('day').plus({ hours: 10 });
  const count = Number(req.body.count ?? 4);
  // the card only counts visits from when it started, so start it a month back
  await ShopModel.updateMany(
    { 'loyalty.every': { $gt: 0 } },
    { $set: { 'loyalty.since': today.minus({ days: 30 }).toJSDate() } },
  );
  await BookingModel.create(
    Array.from({ length: count }, (_, i) => ({
      customer: req.body.customerId,
      barber: req.body.jordanId,
      service: req.body.fadeId,
      start: today.minus({ days: i + 1 }).toJSDate(),
      end: today
        .minus({ days: i + 1 })
        .plus({ minutes: 45 })
        .toJSDate(),
      priceAtBooking: 45,
      status: 'completed' as const,
    })),
  );
  res.json({ ok: true });
});

// book Jordan out for the next two weeks, so every day is full
control.post('/fill-up', async (req, res) => {
  const today = DateTime.now().setZone('Pacific/Auckland').startOf('day');
  await BookingModel.create(
    Array.from({ length: 16 }, (_, i) => ({
      customer: req.body.customerId,
      barber: req.body.jordanId,
      service: req.body.fadeId,
      start: today.plus({ days: i }).toJSDate(),
      end: today.plus({ days: i + 1 }).toJSDate(),
      priceAtBooking: 45,
    })),
  );
  res.status(204).end();
});

// stands in for Stripe's payment page
control.get('/pay/:id', (req, res) => {
  const { id } = req.params;
  const { cancelUrl } = pay.sessions.get(id)!.request;
  res.send(
    `<h1>Test payment page</h1><a href="/pay/${id}/done">Pay</a> <a href="${cancelUrl}">Back</a>`,
  );
});

control.get('/pay/:id/done', (req, res) => {
  res.redirect(pay.pay(req.params.id).request.successUrl);
});

// a second open shop with its own owner, for the tests that cross between shops
control.post('/second-shop', async (_req, res) => {
  await createShop('north', { name: 'North Cuts' });
  const shop = await seedShop('north');
  const owner = await createUser('owner', 'Nina', 'north');
  res.json({ ownerToken: owner.token, fadeId: shop.fade.id, jordanId: shop.jordan.id });
});

// a booking for this customer at North Cuts in a few days, and then the shop is suspended
control.post('/suspend-north', async (req, res) => {
  const shop = await ShopModel.findOne({ slug: 'north' });
  const barber = await BarberModel.findOne({ shopId: shop!._id });
  const service = await ServiceModel.findOne({ shopId: shop!._id });
  const start = DateTime.now()
    .setZone('Pacific/Auckland')
    .startOf('day')
    .plus({ days: 3, hours: 10 });
  await BookingModel.create({
    customer: req.body.customerId,
    barber: barber!._id,
    service: service!._id,
    start: start.toJSDate(),
    end: start.plus({ minutes: 45 }).toJSDate(),
    priceAtBooking: 45,
  });
  await ShopModel.updateOne({ _id: shop!._id }, { status: 'suspended' });
  res.status(204).end();
});

// a platform admin: on the admin list (OWNER_EMAILS in the test settings) and owner of the first shop
control.post('/admin', async (_req, res) => {
  const admin = await createUser('owner', 'Platform Admin');
  await UserModel.updateOne({ _id: admin.user._id }, { email: 'owner@test.nz' });
  res.json({ token: admin.token });
});

async function start() {
  await startTestDb();
  // loopback only, so nothing else on the network can reach it
  control.listen(CONTROL_PORT, 'localhost');
  createApp().listen(API_PORT, 'localhost', () => console.log('E2E API ready'));
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void stopTestDb().finally(() => process.exit(0)));
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
