import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { BookingModel, type BookingStatus } from '../../src/models/Booking';
import { UserModel } from '../../src/models/User';
import {
  bookingRepository,
  emailFactory,
  emailService,
  pushService,
  shopRepository,
} from '../../src/container';
import { bookingEvents } from '../../src/events/bookingEvents';
import { toEventData } from '../../src/events/toEventData';
import { registerReviewRequestListener } from '../../src/listeners/reviewRequestListener';
import { countReviews, keepOldCommentsPrivate } from '../../src/migrations/reviews';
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

describe('reading reviews', () => {
  const list = (auth: Record<string, string>, query = '') =>
    request(app).get(`/api/reviews${query}`).set(auth);

  it('shows the shop rating and comments with first names only', async () => {
    const { aroha, visit, jordan, mia } = await setup();
    await UserModel.updateOne({ _id: aroha.user._id }, { name: 'Aroha Ngata' });
    const [a, b] = [await visit('completed', 2), await visit('completed', 4, mia)];
    await review(a.id, aroha.auth, { rating: 5, comment: 'Great fade' });
    await review(b.id, aroha.auth, { rating: 4 });

    const other = await createUser('customer');
    const res = await list(other.auth);
    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual({ average: 4.5, count: 2 });
    // newest first
    expect(res.body.reviews.map((r: { id: string }) => r.id)).toEqual([b.id, a.id]);
    expect(res.body.reviews[1]).toMatchObject({
      rating: 5,
      comment: 'Great fade',
      customer: 'Aroha',
      service: 'Skin Fade',
      barber: { id: jordan.id, name: 'Jordan' },
    });
    expect(JSON.stringify(res.body)).not.toContain('Ngata');
    expect(res.body.reviews[0].hidden).toBeUndefined();

    const forMia = await list(other.auth, `?barberId=${mia.id}`);
    expect(forMia.body.reviews.map((r: { id: string }) => r.id)).toEqual([b.id]);

    const shops = await request(app).get('/api/shops').set(other.auth);
    expect(shops.body.shops[0].rating).toEqual({ average: 4.5, count: 2 });
  });
});

describe('the owner looks after reviews', () => {
  const hide = (id: string, auth: Record<string, string>, hidden: boolean) =>
    request(app).patch(`/api/reviews/${id}`).set(auth).send({ hidden });
  const reply = (id: string, auth: Record<string, string>, text: string) =>
    request(app).put(`/api/reviews/${id}/reply`).set(auth).send({ text });

  it('hides a review from customers and from the averages, but still sees it', async () => {
    const { aroha, visit, jordan } = await setup();
    const [a, b] = [await visit('completed', 2), await visit('completed', 4)];
    await review(a.id, aroha.auth, { rating: 1, comment: 'Rude words' });
    await review(b.id, aroha.auth, { rating: 5 });
    const owner = await createUser('owner');

    expect((await hide(a.id, owner.auth, true)).body.review).toMatchObject({ hidden: true });

    const other = await createUser('customer');
    const visible = await request(app).get('/api/reviews').set(other.auth);
    expect(visible.body.summary).toEqual({ average: 5, count: 1 });
    expect(JSON.stringify(visible.body)).not.toContain('Rude words');
    const barbers = await request(app).get('/api/barbers').set(other.auth);
    expect(barbers.body.barbers.find((x: { id: string }) => x.id === jordan.id).rating).toEqual({
      average: 5,
      count: 1,
    });

    const mine = await request(app).get('/api/reviews/manage').set(owner.auth);
    expect(mine.body.reviews).toHaveLength(2);
    expect(mine.body.reviews.find((r: { id: string }) => r.id === a.id)).toMatchObject({
      hidden: true,
      customer: 'Aroha',
    });
    const ones = await request(app).get('/api/reviews/manage?rating=1').set(owner.auth);
    expect(ones.body.reviews.map((r: { id: string }) => r.id)).toEqual([a.id]);

    await hide(a.id, owner.auth, false);
    const back = await request(app).get('/api/reviews').set(other.auth);
    expect(back.body.summary.count).toBe(2);
  });

  it('replies in public, and an empty reply takes it away', async () => {
    const { aroha, visit } = await setup();
    const a = await visit();
    await review(a.id, aroha.auth, { rating: 4 });
    const owner = await createUser('owner');

    expect((await reply(a.id, owner.auth, '  Thanks for coming in  ')).status).toBe(200);
    const other = await createUser('customer');
    const seen = await request(app).get('/api/reviews').set(other.auth);
    expect(seen.body.reviews[0].reply.text).toBe('Thanks for coming in');

    await reply(a.id, owner.auth, '');
    const gone = await request(app).get('/api/reviews').set(other.auth);
    expect(gone.body.reviews[0].reply).toBeUndefined();
  });

  it('is only for the owner of this shop, and only for visits with a review', async () => {
    const { aroha, visit } = await setup();
    const a = await visit();
    const b = await visit('completed', 5);
    await review(a.id, aroha.auth, { rating: 4 });
    const owner = await createUser('owner');
    const northOwner = await createUser('owner', 'Nina', 'north');

    expect((await hide(a.id, aroha.auth, true)).status).toBe(403);
    expect((await reply(a.id, aroha.auth, 'Fake reply')).status).toBe(403);
    expect((await request(app).get('/api/reviews/manage').set(aroha.auth)).status).toBe(403);
    // the owner of another shop reaches nothing here, and finds nothing from their own shop
    expect((await hide(a.id, northOwner.auth, true)).status).toBe(403);
    const fromNorth = await request(app)
      .patch(`/api/shops/north/reviews/${a.id}`)
      .set(northOwner.auth)
      .send({ hidden: true });
    expect(fromNorth.status).toBe(404);
    expect((await hide(b.id, owner.auth, true)).status).toBe(404);
    expect((await BookingModel.findById(a.id))!.review!.hidden).toBe(false);
  });
});

describe('customers change their own review', () => {
  const edit = (id: string, auth: Record<string, string>, body: object) =>
    request(app).put(`/api/bookings/${id}/review`).set(auth).send(body);
  const remove = (id: string, auth: Record<string, string>) =>
    request(app).delete(`/api/bookings/${id}/review`).set(auth);

  it('edits or deletes it within 7 days', async () => {
    const { aroha, visit } = await setup();
    const [a, b] = [await visit(), await visit('completed', 5)];
    await review(a.id, aroha.auth, { rating: 2, comment: 'Too short' });
    await review(b.id, aroha.auth, { rating: 3 });

    const res = await edit(a.id, aroha.auth, { rating: 4 });
    expect(res.status).toBe(200);
    expect(res.body.booking.review).toMatchObject({ rating: 4 });
    expect(res.body.booking.review.comment).toBeUndefined();
    expect(res.body.booking.review.updatedAt).toBeDefined();

    expect((await remove(b.id, aroha.auth)).status).toBe(200);
    expect((await BookingModel.findById(b.id))!.review).toBeUndefined();
    expect((await remove(b.id, aroha.auth)).status).toBe(404);
  });

  it('cannot change it after 7 days, or change one that is not theirs', async () => {
    const { aroha, visit } = await setup();
    const a = await visit();
    await review(a.id, aroha.auth, { rating: 5 });
    const other = await createUser('customer');
    const owner = await createUser('owner');
    expect((await edit(a.id, other.auth, { rating: 1 })).status).toBe(403);
    expect((await remove(a.id, owner.auth)).status).toBe(403);

    await BookingModel.updateOne(
      { _id: a.id },
      { 'review.createdAt': new Date(Date.now() - 8 * 24 * 3_600_000) },
    );
    expect((await edit(a.id, aroha.auth, { rating: 1 })).status).toBe(409);
    expect((await remove(a.id, aroha.auth)).status).toBe(409);
    expect((await BookingModel.findById(a.id))!.review!.rating).toBe(5);
  });
});

describe('asking for a review', () => {
  const sendToUser = vi.spyOn(pushService, 'sendToUser');
  const sendEmail = vi.spyOn(emailService, 'send');

  beforeEach(() => {
    sendToUser.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0 });
    sendEmail.mockReset().mockResolvedValue(true);
    registerReviewRequestListener(
      bookingRepository,
      pushService,
      emailService,
      emailFactory,
      shopRepository,
    );
  });
  afterEach(() => bookingEvents.removeAllListeners());

  const complete = (id: string, auth: Record<string, string>) =>
    request(app).patch(`/api/bookings/${id}/status`).set(auth).send({ status: 'completed' });

  it('asks once when the visit is marked completed, with a link to the form', async () => {
    const { aroha, visit } = await setup();
    const a = await visit('booked');
    const owner = await createUser('owner');
    expect((await complete(a.id, owner.auth)).status).toBe(200);
    await vi.waitFor(() => expect(sendToUser).toHaveBeenCalledTimes(1));
    expect(sendToUser).toHaveBeenCalledWith(
      aroha.user.id,
      expect.objectContaining({
        title: 'How was your visit?',
        url: `/bookings?review=${a.id}`,
      }),
    );

    // the same event again (eg a retry) does not ask a second time
    const done = await BookingModel.findById(a.id).populate('customer barber service');
    bookingEvents.emit('booking.completed', toEventData(done!, 'owner'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(sendToUser).toHaveBeenCalledTimes(1);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('emails instead when no device is reached, and never asks after a review', async () => {
    const { aroha, visit } = await setup();
    const owner = await createUser('owner');
    sendToUser.mockResolvedValue({ sent: 0, removed: 0, failed: 0 });
    const a = await visit('booked');
    await complete(a.id, owner.auth);
    await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(1));

    // already reviewed before the event arrives: nothing is sent
    const b = await visit('completed', 6);
    await review(b.id, aroha.auth, { rating: 5 });
    const done = await BookingModel.findById(b.id).populate('customer barber service');
    bookingEvents.emit('booking.completed', toEventData(done!, 'owner'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });
});

describe('comments left before reviews were public', () => {
  it('stay for the shop only, while the stars still count', async () => {
    const { aroha, visit } = await setup();
    const [old, fresh] = [await visit('completed', 2), await visit('completed', 4)];
    await review(old.id, aroha.auth, { rating: 3, comment: 'Said in confidence' });
    await review(fresh.id, aroha.auth, { rating: 5, comment: 'Happy to share' });
    await BookingModel.updateOne(
      { _id: old.id },
      { 'review.createdAt': new Date('2026-12-01T00:00:00Z') },
    );

    const cutoff = new Date('2026-12-07T03:30:28Z');
    expect(await countReviews(cutoff)).toEqual({ reviews: 2, withComment: 2, toMakePrivate: 1 });
    expect(await keepOldCommentsPrivate(cutoff)).toBe(1);
    // running it again changes nothing
    expect(await keepOldCommentsPrivate(cutoff)).toBe(0);

    const other = await createUser('customer');
    const seen = await request(app).get('/api/reviews').set(other.auth);
    expect(seen.body.summary).toEqual({ average: 4, count: 2 });
    expect(JSON.stringify(seen.body)).not.toContain('Said in confidence');
    expect(JSON.stringify(seen.body)).toContain('Happy to share');

    const owner = await createUser('owner');
    const mine = await request(app).get('/api/reviews/manage').set(owner.auth);
    expect(mine.body.reviews.find((r: { id: string }) => r.id === old.id)).toMatchObject({
      comment: 'Said in confidence',
      commentPrivate: true,
    });
  });
});
