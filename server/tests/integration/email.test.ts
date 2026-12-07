import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { bookingEvents } from '../../src/events/bookingEvents';
import { registerEmailListener } from '../../src/listeners/emailListener';
import { EmailFactory } from '../../src/notifications/EmailFactory';
import { UserRepository } from '../../src/repositories/UserRepository';
import { ShopRepository } from '../../src/repositories/ShopRepository';
import { EmailService } from '../../src/services/EmailService';
import type { EmailMessage } from '../../src/services/EmailSender';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, FUTURE_TUESDAY, seedShop } from '../helpers/factory';

const app = createApp();
const send = vi.fn<(message: EmailMessage) => Promise<void>>();
const subjects = () => send.mock.calls.map(([m]) => m.subject);

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  send.mockReset().mockResolvedValue(undefined);
  registerEmailListener(
    new EmailService(new UserRepository(), new EmailFactory('https://shop.test'), { send }),
    new ShopRepository(),
  );
});
afterEach(() => bookingEvents.removeAllListeners());

async function bookFade(auth: Record<string, string>) {
  const { fade, jordan } = await seedShop();
  const slots = await request(app)
    .get(`/api/slots?serviceId=${fade.id}&barberId=${jordan.id}&date=${FUTURE_TUESDAY}`)
    .set(auth);
  const res = await request(app)
    .post('/api/bookings')
    .set(auth)
    .send({ serviceId: fade.id, barberId: jordan.id, start: slots.body.slots[4].start });
  expect(res.status).toBe(201);
  return { id: res.body.booking.id as string, slots: slots.body.slots as { start: string }[] };
}

describe('booking emails', () => {
  it('emails the customer when they book, move and cancel', async () => {
    const { user, auth } = await createUser('customer', 'Aroha');
    const { id, slots } = await bookFade(auth);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await request(app).put(`/api/bookings/${id}`).set(auth).send({ start: slots[8].start });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await request(app).delete(`/api/bookings/${id}`).set(auth);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(3));

    expect(subjects()).toEqual([
      'Your booking is confirmed',
      'Your booking has moved',
      'Your booking is cancelled',
    ]);
    expect(send.mock.calls[0][0].to).toEqual({ email: user.email, name: 'Aroha' });
  });

  it('tells the customer, not the owner, when the shop cancels', async () => {
    const { user, auth } = await createUser('customer');
    const owner = await createUser('owner');
    const { id } = await bookFade(auth);
    await request(app).delete(`/api/bookings/${id}`).set(owner.auth);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send.mock.calls[1][0]).toMatchObject({
      subject: 'The shop cancelled your booking',
      to: { email: user.email },
    });
  });

  it('sends nothing to people who turned emails off', async () => {
    const { auth } = await createUser('customer');
    const res = await request(app).patch('/api/auth/me').set(auth).send({ emailUpdates: false });
    expect(res.body.user.emailUpdates).toBe(false);
    const { id } = await bookFade(auth);
    await request(app).delete(`/api/bookings/${id}`).set(auth);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(send).not.toHaveBeenCalled();
  });

  it('still books when the email provider is down', async () => {
    send.mockRejectedValue(new Error('Email provider answered 503'));
    const { auth } = await createUser('customer');
    await bookFade(auth); // expects 201 inside
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
  });
});

describe('email setting', () => {
  it('needs a session and only accepts the one setting', async () => {
    const { auth } = await createUser('customer');
    const patch = (body: object, headers = {}) =>
      request(app).patch('/api/auth/me').set(headers).send(body);

    expect((await patch({ emailUpdates: false })).status).toBe(401);
    expect((await patch({ emailUpdates: 'no' }, auth)).status).toBe(400);
    // nobody can promote themselves through their own profile
    const res = await patch({ emailUpdates: true, role: 'owner' }, auth);
    expect(res.body.user.role).toBe('customer');
  });

  it('tells the app whether emails are set up', async () => {
    const { auth } = await createUser('customer');
    const res = await request(app).get('/api/settings').set(auth);
    expect(res.body.emailEnabled).toBe(false);
  });
});

describe('calendar download', () => {
  it('gives the customer a calendar file, and nobody else', async () => {
    const { auth } = await createUser('customer');
    const other = await createUser('customer');
    const { id } = await bookFade(auth);
    const url = `/api/bookings/${id}/calendar.ics`;

    const res = await request(app).get(url).set(auth);
    expect(res.headers['content-type']).toMatch(/text\/calendar/);
    expect(res.headers['content-disposition']).toContain('snipslot-booking.ics');
    expect(res.text).toContain('SUMMARY:Skin Fade with Jordan');

    expect((await request(app).get(url).set(other.auth)).status).toBe(403);
    expect((await request(app).get(url)).status).toBe(401);
    await request(app).delete(`/api/bookings/${id}`).set(auth);
    expect((await request(app).get(url).set(auth)).status).toBe(409);
  });
});
