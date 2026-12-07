import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { pushService } from '../../src/container';
import { MembershipModel } from '../../src/models/Membership';
import { ShopModel } from '../../src/models/Shop';
import { UserModel } from '../../src/models/User';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, seedShop } from '../helpers/factory';

const app = createApp();
const sendToUser = vi.spyOn(pushService, 'sendToUser');

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  sendToUser.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0 });
});
afterEach(() => vi.clearAllMocks());

type Auth = Record<string, string>;
const ask = (auth: Auth, body: object) => request(app).post('/api/shops').set(auth).send(body);

// owner@test.nz is on the admin list in the test settings
async function admin() {
  const user = await createUser('owner', 'Admin');
  await UserModel.updateOne({ _id: user.user._id }, { email: 'owner@test.nz' });
  return user;
}

describe('asking to open a shop', () => {
  it('creates a closed shop that the person can set up straight away', async () => {
    await seedShop();
    const nina = await createUser('customer', 'Nina');
    const res = await ask(nina.auth, { name: 'North Cuts', slug: '  North-Cuts ' });
    expect(res.status).toBe(201);
    expect(res.body.shop).toEqual({ slug: 'north-cuts', name: 'North Cuts', status: 'pending' });

    const shop = (await ShopModel.findOne({ slug: 'north-cuts' }))!;
    expect(shop).toMatchObject({ depositsAllowed: false, status: 'pending' });
    expect(shop.openingHours).toHaveLength(7);
    expect((await UserModel.findById(nina.user._id))!.role).toBe('owner');

    // they can set it up, customers cannot see it yet
    const add = await request(app)
      .post('/api/shops/north-cuts/services')
      .set(nina.auth)
      .send({ name: 'Fade', durationMin: 30, price: 30 });
    expect(add.status).toBe(201);
    const aroha = await createUser('customer');
    expect((await request(app).get('/api/shops/north-cuts/services').set(aroha.auth)).status).toBe(
      404,
    );
    const list = await request(app).get('/api/shops').set(aroha.auth);
    expect(list.body.shops.map((s: { slug: string }) => s.slug)).toEqual(['snipslot']);
  });

  it('refuses taken, reserved and badly formed addresses', async () => {
    await seedShop();
    const nina = await createUser('customer');
    for (const slug of ['snipslot', 'admin', 'ab', 'north_cuts', '-north', 'north--cuts']) {
      expect((await ask(nina.auth, { name: 'Shop', slug })).status).toBeGreaterThanOrEqual(400);
    }
    expect(await ShopModel.countDocuments()).toBe(1);
    expect((await ask({}, { name: 'Shop', slug: 'shop' })).status).toBe(401);
  });

  it('allows one waiting request at a time, and gives the shop to the right person', async () => {
    const nina = await createUser('customer');
    expect((await ask(nina.auth, { name: 'One', slug: 'one' })).status).toBe(201);
    expect((await ask(nina.auth, { name: 'Two', slug: 'two' })).status).toBe(409);

    // two people asking for the same address at the same moment: one gets it
    const [tane, mia] = [await createUser('customer'), await createUser('customer')];
    const results = await Promise.all(
      [tane, mia].map((who) => ask(who.auth, { name: 'Same', slug: 'same' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(
      await MembershipModel.countDocuments({
        shopId: (await ShopModel.findOne({ slug: 'same' }))!._id,
      }),
    ).toBe(1);
  });

  it('cannot be used to change other fields of the shop', async () => {
    const nina = await createUser('customer');
    await ask(nina.auth, {
      name: 'Sneaky',
      slug: 'sneaky',
      status: 'active',
      depositsAllowed: true,
    });
    expect(await ShopModel.findOne({ slug: 'sneaky' })).toMatchObject({
      status: 'pending',
      depositsAllowed: false,
    });
  });
});

describe('admins', () => {
  it('see every shop with its owners, and approve one', async () => {
    await seedShop();
    const boss = await admin();
    const nina = await createUser('customer', 'Nina');
    await ask(nina.auth, { name: 'North Cuts', slug: 'north' });

    const list = await request(app).get('/api/admin/shops').set(boss.auth);
    expect(list.body.shops.find((s: { slug: string }) => s.slug === 'north')).toMatchObject({
      status: 'pending',
      owners: [{ name: 'Nina' }],
    });

    const res = await request(app)
      .patch('/api/admin/shops/north')
      .set(boss.auth)
      .send({ status: 'active' });
    expect(res.body.shop.status).toBe('active');
    expect(sendToUser).toHaveBeenCalledWith(
      nina.user.id,
      expect.objectContaining({ title: 'Your shop is open', url: '/s/north/owner/today' }),
    );
    const aroha = await createUser('customer');
    expect((await request(app).get('/api/shops/north/services').set(aroha.auth)).status).toBe(200);
  });

  it('can suspend a shop, but never the first one', async () => {
    await seedShop();
    await seedShop('north');
    const boss = await admin();
    const patch = (slug: string, status: string) =>
      request(app).patch(`/api/admin/shops/${slug}`).set(boss.auth).send({ status });
    expect((await patch('north', 'suspended')).status).toBe(200);
    expect((await patch('snipslot', 'suspended')).status).toBe(400);
    expect((await patch('nowhere', 'active')).status).toBe(404);
    expect((await patch('north', 'deleted')).status).toBe(400);
    // the owner is only told when a shop opens, not when it closes
    expect(sendToUser).not.toHaveBeenCalled();
  });

  it('are only the people on the admin list, not every owner', async () => {
    await seedShop();
    const owner = await createUser('owner', 'Shop Owner');
    const customer = await createUser('customer');
    for (const user of [owner, customer]) {
      expect((await request(app).get('/api/admin/shops').set(user.auth)).status).toBe(403);
      const res = await request(app)
        .patch('/api/admin/shops/snipslot')
        .set(user.auth)
        .send({ status: 'active' });
      expect(res.status).toBe(403);
    }
    expect((await request(app).get('/api/shops').set(owner.auth)).body.isAdmin).toBe(false);
    expect(
      (
        await request(app)
          .get('/api/shops')
          .set((await admin()).auth)
      ).body.isAdmin,
    ).toBe(true);
  });

  it('still approve the shop when the message cannot be sent', async () => {
    const boss = await admin();
    const nina = await createUser('customer');
    await ask(nina.auth, { name: 'North', slug: 'north' });
    sendToUser.mockRejectedValue(new Error('push service down'));
    const res = await request(app)
      .patch('/api/admin/shops/north')
      .set(boss.auth)
      .send({ status: 'active' });
    expect(res.status).toBe(200);
  });
});

describe('admins manage who runs a shop', () => {
  const addOwner = (auth: Auth, slug: string, email: string) =>
    request(app).post(`/api/admin/shops/${slug}/owners`).set(auth).send({ email });
  const removeOwner = (auth: Auth, slug: string, userId: string) =>
    request(app).delete(`/api/admin/shops/${slug}/owners/${userId}`).set(auth);
  const services = (auth: Auth, slug: string) =>
    request(app)
      .post(`/api/shops/${slug}/services`)
      .set(auth)
      .send({ name: 'Buzz', durationMin: 15, price: 15 });

  it('add someone who has signed in, who can then run the shop', async () => {
    await seedShop();
    const boss = await admin();
    const north = await createUser('owner', 'North Owner', 'north');
    const tama = await createUser('customer', 'Tama');
    expect((await services(tama.auth, 'north')).status).toBe(403);

    const res = await addOwner(boss.auth, 'north', tama.user.email.toUpperCase());
    expect(res.status).toBe(201);
    const row = res.body.shops.find((s: { slug: string }) => s.slug === 'north');
    expect(row.owners.map((o: { id: string }) => o.id).sort()).toEqual(
      [north.user.id, tama.user.id].sort(),
    );
    expect((await UserModel.findById(tama.user._id))!.role).toBe('owner');
    expect((await services(tama.auth, 'north')).status).toBe(201);

    expect((await addOwner(boss.auth, 'north', tama.user.email)).status).toBe(409);
    expect((await addOwner(boss.auth, 'north', 'nobody@test.nz')).status).toBe(404);
    expect((await addOwner(boss.auth, 'nowhere', tama.user.email)).status).toBe(404);
    expect((await addOwner(boss.auth, 'north', 'not an email')).status).toBe(400);
  });

  it('remove an owner, who loses the shop at once and books like a customer again', async () => {
    await seedShop();
    const boss = await admin();
    await createUser('owner', 'North Owner', 'north');
    const tama = await createUser('owner', 'Tama', 'north');

    const res = await removeOwner(boss.auth, 'north', tama.user.id);
    expect(res.status).toBe(200);
    expect(await MembershipModel.countDocuments({ user: tama.user._id })).toBe(0);
    expect((await UserModel.findById(tama.user._id))!.role).toBe('customer');
    // the old session still says owner, but the shop check looks at who runs it now
    expect((await services(tama.auth, 'north')).status).toBe(403);
    expect((await removeOwner(boss.auth, 'north', tama.user.id)).status).toBe(404);
  });

  it('keep someone an owner while they still run another shop', async () => {
    await seedShop();
    const boss = await admin();
    const tama = await createUser('owner', 'Tama', 'north');
    await createUser('owner', 'Other', 'north');
    await MembershipModel.create({
      user: tama.user._id,
      shopId: (await ShopModel.findOne({ slug: 'snipslot' }))!._id,
    });
    expect((await removeOwner(boss.auth, 'north', tama.user.id)).status).toBe(200);
    expect((await UserModel.findById(tama.user._id))!.role).toBe('owner');
  });

  it('never leave a shop without an owner, or take the first shop from an admin', async () => {
    await seedShop();
    const boss = await admin();
    const north = await createUser('owner', 'North Owner', 'north');
    expect((await removeOwner(boss.auth, 'north', north.user.id)).status).toBe(409);

    await createUser('owner', 'Second', 'snipslot');
    const res = await removeOwner(boss.auth, 'snipslot', boss.user.id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('Admins always run the first shop');
  });

  it('is only for admins', async () => {
    await seedShop();
    const owner = await createUser('owner', 'Shop Owner');
    const tama = await createUser('customer', 'Tama');
    const other = await createUser('owner', 'Other', 'snipslot');
    expect((await addOwner(owner.auth, 'snipslot', tama.user.email)).status).toBe(403);
    expect((await removeOwner(owner.auth, 'snipslot', other.user.id)).status).toBe(403);
    expect((await removeOwner(owner.auth, 'snipslot', 'not-an-id')).status).toBe(403);
    expect(await MembershipModel.countDocuments({ user: tama.user._id })).toBe(0);
  });
});
