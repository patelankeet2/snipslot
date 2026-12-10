import request from 'supertest';
import { DateTime } from 'luxon';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { BookingModel } from '../../src/models/Booking';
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

async function setup() {
  const shop = await seedShop();
  const owner = await createUser('owner', 'Owner');
  const aroha = await createUser('customer', 'Aroha');
  const book = async (hour: number, weeks = 0, auth = aroha.auth) => {
    const res = await request(app)
      .post('/api/bookings')
      .set(auth)
      .send({ serviceId: shop.fade.id, barberId: shop.jordan.id, start: at(hour, weeks) });
    expect(res.status).toBe(201);
    return res.body.booking.id as string;
  };
  const bookGuest = async (hour: number, guest: object) => {
    const res = await request(app)
      .post('/api/bookings/guest')
      .set(owner.auth)
      .send({ serviceId: shop.fade.id, barberId: shop.jordan.id, start: at(hour), ...guest });
    expect(res.status).toBe(201);
    return res.body.booking.id as string;
  };
  const history = (id: string, auth = owner.auth) =>
    request(app).get(`/api/customers/by-booking/${id}`).set(auth);
  const note = (id: string, text: string, auth = owner.auth) =>
    request(app).put(`/api/customers/by-booking/${id}/note`).set(auth).send({ text });
  return { ...shop, owner, aroha, book, bookGuest, history, note };
}

describe("the owner's view of a customer", () => {
  it('counts visits, no shows and what was spent, newest visit first', async () => {
    const s = await setup();
    const first = await s.book(9);
    const second = await s.book(9, 1);
    const third = await s.book(9, 2);
    const upcoming = await s.book(9, 3);
    // the visits are in the future, so mark them straight in the database
    await BookingModel.updateOne({ _id: first }, { status: 'completed' });
    await BookingModel.updateOne({ _id: second }, { status: 'completed' });
    await BookingModel.updateOne({ _id: third }, { status: 'no_show' });

    const res = await s.history(upcoming);

    expect(res.status).toBe(200);
    expect(res.body.customer).toMatchObject({
      name: 'Aroha',
      guest: false,
      canKeepNote: true,
      counts: { completed: 2, noShow: 1, cancelled: 0, upcoming: 1 },
      spent: 90,
      note: null,
    });
    expect(res.body.customer.visits.map((v: { id: string }) => v.id)).toEqual([
      upcoming,
      third,
      second,
      first,
    ]);
    expect(res.body.customer.visits[0]).toMatchObject({ service: 'Skin Fade', barber: 'Jordan' });
  });

  it('keeps one private note per person, shown on the schedule for every visit', async () => {
    const s = await setup();
    const one = await s.book(9);
    const two = await s.book(11);

    const saved = await s.note(one, '  Number 2 fade, short on top ');
    expect(saved.body.note).toBe('Number 2 fade, short on top');
    // saving again from another visit changes the same note
    await s.note(two, 'Number 1 fade now');

    expect((await s.history(one)).body.customer.note).toBe('Number 1 fade now');
    const day = await request(app)
      .get(`/api/bookings/schedule?date=${FUTURE_TUESDAY}`)
      .set(s.owner.auth);
    expect(day.body.notes).toEqual({ [one]: 'Number 1 fade now', [two]: 'Number 1 fade now' });

    // an empty note takes it away
    expect((await s.note(one, '')).body.note).toBeNull();
    expect((await s.history(two)).body.customer.note).toBeNull();
  });

  it('finds a guest again by their phone, however it was typed', async () => {
    const s = await setup();
    const first = await s.bookGuest(9, { name: 'Tama', phone: '021 555 0199' });
    const again = await s.bookGuest(11, { name: 'Tama R', phone: '0215550199' });
    const other = await s.bookGuest(13, { name: 'Mere', phone: '022 111 2222' });

    await s.note(first, 'Pays cash');
    const res = await s.history(again);

    expect(res.body.customer).toMatchObject({
      name: 'Tama R',
      phone: '0215550199',
      guest: true,
      note: 'Pays cash',
      counts: { upcoming: 2 },
    });
    expect((await s.history(other)).body.customer.note).toBeNull();
  });

  it('cannot keep a note for a guest with only a name', async () => {
    const s = await setup();
    const id = await s.bookGuest(9, { name: 'Just A Name' });

    expect((await s.history(id)).body.customer).toMatchObject({
      canKeepNote: false,
      visits: [{ id, service: 'Skin Fade' }],
    });
    expect((await s.note(id, 'Hi')).status).toBe(400);
  });

  it('is only for the owner of that shop', async () => {
    const s = await setup();
    const id = await s.book(9);
    const otherOwner = await createUser('owner', 'North Owner', 'north');

    expect((await s.history(id, s.aroha.auth)).status).toBe(403);
    expect((await s.note(id, 'x', s.aroha.auth)).status).toBe(403);
    expect((await s.note(id, 'x'.repeat(501))).status).toBe(400);
    const north = await request(app)
      .get(`/api/shops/north/customers/by-booking/${id}`)
      .set(otherOwner.auth);
    expect(north.status).toBe(404);
  });
});
