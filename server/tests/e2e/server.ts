// must stay first: puts test settings in place before the app reads its config
import '../setup';
import express from 'express';
import { DateTime } from 'luxon';
import { createApp } from '../../src/app';
import { BookingModel } from '../../src/models/Booking';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, seedShop } from '../helpers/factory';

// The real API on an in-memory database, for the browser tests in /e2e.
// A second port lets the tests reset the data and get a signed in session, so the
// app itself needs no test login. None of this is part of the production build.
const API_PORT = 4100;
const CONTROL_PORT = 4101;

const control = express();
control.use(express.json());

// one request resets everything and returns a fresh shop with three people in it
control.post('/reset', async (_req, res) => {
  await clearTestDb();
  const shop = await seedShop();
  const aroha = await createUser('customer', 'Aroha');
  const tane = await createUser('customer', 'Tane');
  const owner = await createUser('owner', 'Marcus');
  const person = ({ user, token }: typeof aroha) => ({ id: user.id as string, token });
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
