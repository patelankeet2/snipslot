import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { BookingModel, type BookingStatus } from '../../src/models/Booking';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, seedShop } from '../helpers/factory';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

async function setup() {
  const shop = await seedShop();
  const aroha = await createUser('customer', 'Aroha');
  const visit = (status: BookingStatus = 'completed', hoursAgo = 2, barber = shop.jordan) => {
    const start = new Date(Date.now() - hoursAgo * 3_600_000);
    return BookingModel.create({
      customer: aroha.user._id,
      barber: barber._id,
      service: shop.fade._id,
      start,
      end: new Date(start.getTime() + 45 * 60_000),
      status,
      priceAtBooking: 45,
    });
  };
  return { ...shop, aroha, visit };
}

const review = (id: string, auth: Record<string, string>, body: object) =>
  request(app).post(`/api/bookings/${id}/review`).set(auth).send(body);

describe('reviews', () => {
  it('can be left once for a completed visit', async () => {
    const { aroha, visit } = await setup();
    const { id } = await visit();
    const res = await review(id, aroha.auth, { rating: 5, comment: '  Great fade  ' });
    expect(res.status).toBe(201);
    expect(res.body.booking.review).toMatchObject({ rating: 5, comment: 'Great fade' });

    expect((await review(id, aroha.auth, { rating: 1 })).status).toBe(409);
    expect((await BookingModel.findById(id))!.review!.rating).toBe(5);
  });

  it('keeps one review when the button is pressed twice', async () => {
    const { aroha, visit } = await setup();
    const { id } = await visit();
    const results = await Promise.all([
      review(id, aroha.auth, { rating: 5 }),
      review(id, aroha.auth, { rating: 4 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it.each(['booked', 'cancelled', 'no_show'] as const)('is refused for a %s visit', async (s) => {
    const { aroha, visit } = await setup();
    const { id } = await visit(s);
    expect((await review(id, aroha.auth, { rating: 5 })).status).toBe(409);
  });

  it('is refused for other customers, the owner and bad ratings', async () => {
    const { aroha, visit } = await setup();
    const { id } = await visit();
    const other = await createUser('customer');
    const owner = await createUser('owner');
    expect((await review(id, other.auth, { rating: 1 })).status).toBe(403);
    expect((await review(id, owner.auth, { rating: 5 })).status).toBe(403);
    for (const rating of [0, 6, 4.5, '5']) {
      expect((await review(id, aroha.auth, { rating })).status).toBe(400);
    }
  });

  it('gives customers the average but keeps the comments for the owner', async () => {
    const { aroha, visit, jordan, mia } = await setup();
    const [a, b] = [await visit('completed', 2), await visit('completed', 4)];
    await review(a.id, aroha.auth, { rating: 5, comment: 'Private words' });
    await review(b.id, aroha.auth, { rating: 4 });

    const other = await createUser('customer');
    const list = await request(app).get('/api/barbers').set(other.auth);
    const rating = (id: string) =>
      list.body.barbers.find((x: { id: string }) => x.id === id).rating;
    expect(rating(jordan.id)).toEqual({ average: 4.5, count: 2 });
    expect(rating(mia.id)).toBeNull();
    expect(JSON.stringify(list.body)).not.toContain('Private words');

    const owner = await createUser('owner');
    const { reviews } = (await request(app).get('/api/stats?days=7').set(owner.auth)).body.stats;
    expect(reviews).toHaveLength(2);
    expect(reviews).toContainEqual(
      expect.objectContaining({
        rating: 5,
        comment: 'Private words',
        customer: 'Aroha',
        barber: 'Jordan',
      }),
    );
  });
});
