import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { ShopModel } from '../../src/models/Shop';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, FUTURE_TUESDAY, seedShop } from '../helpers/factory';

const app = createApp();

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(clearTestDb);

async function bookIn(
  base: string,
  auth: Record<string, string>,
  serviceId: string,
  barberId: string,
) {
  const slots = await request(app)
    .get(`${base}/slots?serviceId=${serviceId}&barberId=${barberId}&date=${FUTURE_TUESDAY}`)
    .set(auth);
  return request(app)
    .post(`${base}/bookings`)
    .set(auth)
    .send({ serviceId, barberId, start: slots.body.slots[4].start });
}

describe('shop list', () => {
  it('lists the open shops, and the shops someone runs even before they open', async () => {
    await seedShop();
    await seedShop('north');
    await ShopModel.updateOne({ slug: 'north' }, { status: 'pending', name: 'North Cuts' });
    const owner = await createUser('owner', 'Nina', 'north');
    const customer = await createUser('customer');

    const seen = await request(app).get('/api/shops').set(customer.auth);
    expect(seen.body.shops.map((s: { slug: string }) => s.slug)).toEqual(['snipslot']);
    expect(seen.body.owned).toEqual([]);
    expect(seen.body.emailEnabled).toBe(false);

    const own = await request(app).get('/api/shops').set(owner.auth);
    expect(own.body.owned).toEqual([
      {
        slug: 'north',
        name: 'North Cuts',
        status: 'pending',
        timezone: 'Pacific/Auckland',
        rating: null,
      },
    ]);
    expect((await request(app).get('/api/shops')).status).toBe(401);
  });
});

describe('my things across shops', () => {
  it('shows bookings and waitlist entries of every shop, each with its shop', async () => {
    const main = await seedShop();
    const north = await seedShop('north');
    const aroha = await createUser('customer', 'Aroha');
    const other = await createUser('customer', 'Tane');
    await bookIn('/api', aroha.auth, main.fade.id, main.jordan.id);
    await bookIn('/api/shops/north', aroha.auth, north.fade.id, north.jordan.id);
    await bookIn('/api/shops/north', other.auth, north.fade.id, north.mia.id);

    const res = await request(app).get('/api/me/bookings').set(aroha.auth);
    expect(res.body.bookings).toHaveLength(2);
    expect(res.body.bookings.map((b: { shop: { slug: string } }) => b.shop.slug).sort()).toEqual([
      'north',
      'snipslot',
    ]);
    expect(res.body.bookings[0]).toMatchObject({ shopId: expect.any(String) });
    expect(JSON.stringify(res.body)).not.toContain('Tane');

    const past = await request(app).get('/api/me/bookings?scope=past').set(aroha.auth);
    expect(past.body.bookings).toEqual([]);
    const waiting = await request(app).get('/api/me/waitlist').set(aroha.auth);
    expect(waiting.body.entries).toEqual([]);
  });
});
