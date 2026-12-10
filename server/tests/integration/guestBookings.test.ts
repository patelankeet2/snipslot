import request from 'supertest';
import { DateTime } from 'luxon';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { payments } from '../../src/config/payments';
import { bookingEvents, type BookingEventData } from '../../src/events/bookingEvents';
import { registerEmailListener } from '../../src/listeners/emailListener';
import { registerReviewRequestListener } from '../../src/listeners/reviewRequestListener';
import { ShopModel } from '../../src/models/Shop';
import { EmailFactory } from '../../src/notifications/EmailFactory';
import { BookingRepository } from '../../src/repositories/BookingRepository';
import { ShopRepository } from '../../src/repositories/ShopRepository';
import { UserRepository } from '../../src/repositories/UserRepository';
import { EmailService } from '../../src/services/EmailService';
import type { EmailMessage } from '../../src/services/EmailSender';
import type { PushService } from '../../src/services/PushService';
import { clearTestDb, startTestDb, stopTestDb } from '../helpers/db';
import { createUser, FUTURE_TUESDAY, seedShop } from '../helpers/factory';
import { FakePayments } from '../helpers/fakePayments';

const app = createApp();
const send = vi.fn<(message: EmailMessage) => Promise<void>>();
const emails = new EmailService(new UserRepository(), new EmailFactory('https://shop.test'), {
  send,
});

beforeAll(startTestDb);
afterAll(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  send.mockReset().mockResolvedValue(undefined);
  registerEmailListener(emails, new ShopRepository());
});
afterEach(() => {
  bookingEvents.removeAllListeners();
  payments.provider = null;
  vi.restoreAllMocks();
});

const tenAm = DateTime.fromISO(`${FUTURE_TUESDAY}T10:00`, { zone: 'Pacific/Auckland' })
  .toUTC()
  .toISO()!;

async function setup() {
  const shop = await seedShop();
  const owner = await createUser('owner', 'Owner');
  const book = (body: object, auth = owner.auth) =>
    request(app)
      .post('/api/bookings/guest')
      .set(auth)
      .send({ serviceId: shop.fade.id, barberId: shop.jordan.id, start: tenAm, ...body });
  return { ...shop, owner, book };
}

describe('bookings the owner makes for someone without an account', () => {
  it('books a phone customer, shows them on the schedule and takes the time', async () => {
    const s = await setup();

    const res = await s.book({ name: 'Tama', phone: '021 555 0199', notes: 'Rang in' });

    expect(res.status).toBe(201);
    expect(res.body.booking).toMatchObject({
      status: 'booked',
      guest: { name: 'Tama', phone: '021 555 0199' },
      priceAtBooking: 45,
      notes: 'Rang in',
    });
    expect(res.body.booking.customer).toBeUndefined();

    const day = await request(app)
      .get(`/api/bookings/schedule?date=${FUTURE_TUESDAY}`)
      .set(s.owner.auth);
    expect(day.body.bookings.map((b: { guest?: { name: string } }) => b.guest?.name)).toEqual([
      'Tama',
    ]);

    // nobody else is offered that time any more
    const customer = await createUser('customer');
    const slots = await request(app)
      .get(`/api/slots?serviceId=${s.fade.id}&barberId=${s.jordan.id}&date=${FUTURE_TUESDAY}`)
      .set(customer.auth);
    expect(slots.body.slots.map((x: { start: string }) => x.start)).not.toContain(
      new Date(tenAm).toISOString(),
    );
  });

  it('never double books, even for the owner', async () => {
    const s = await setup();
    const customer = await createUser('customer');
    await request(app)
      .post('/api/bookings')
      .set(customer.auth)
      .send({ serviceId: s.fade.id, barberId: s.jordan.id, start: tenAm });

    const res = await s.book({ name: 'Tama' });

    expect(res.status).toBe(409);
  });

  it('asks for no deposit, even when the shop takes them', async () => {
    payments.provider = new FakePayments();
    const s = await setup();
    await ShopModel.updateOne({ _id: s.shop._id }, { depositAmount: 10 });

    const res = await s.book({ name: 'Walk In' });

    expect(res.status).toBe(201);
    expect(res.body.booking.payment).toBeUndefined();
  });

  it('is only for the owner and checks what they type', async () => {
    const s = await setup();
    const customer = await createUser('customer');

    expect((await s.book({ name: 'Tama' }, customer.auth)).status).toBe(403);
    expect((await s.book({})).status).toBe(400);
    expect((await s.book({ name: 'Tama', phone: 'call me' })).status).toBe(400);
    expect((await s.book({ name: 'Tama', email: 'not an email' })).status).toBe(400);
  });

  it('keeps a guest booking away from customers who guess its id', async () => {
    const s = await setup();
    const { body } = await s.book({ name: 'Tama' });
    const customer = await createUser('customer');

    const res = await request(app).get(`/api/bookings/${body.booking.id}`).set(customer.auth);

    expect(res.status).toBe(403);
  });

  it('emails a guest who gave an address, with no account links', async () => {
    const s = await setup();
    await s.book({ name: 'Tama', email: 'Tama@Example.nz' });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));

    const message = send.mock.calls[0][0];
    expect(message.to).toEqual({ email: 'tama@example.nz', name: 'Tama' });
    expect(message.subject).toBe('Your booking is confirmed');
    expect(message.text).toContain('To change or cancel it, please contact');
    expect(message.text).not.toContain('/profile');
    expect(message.text).not.toContain('/bookings');
  });

  it('tells the guest when the owner cancels, and sends nothing without an address', async () => {
    const s = await setup();
    const withEmail = await s.book({ name: 'Tama', email: 'tama@example.nz' });
    const without = await s.book({ name: 'Mere', start: tenAm.replace('T21', 'T22') });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));

    await request(app).delete(`/api/bookings/${without.body.booking.id}`).set(s.owner.auth);
    const res = await request(app)
      .delete(`/api/bookings/${withEmail.body.booking.id}`)
      .set(s.owner.auth);

    expect(res.body.booking.status).toBe('cancelled');
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send.mock.calls[1][0]).toMatchObject({
      subject: 'The shop cancelled your booking',
      to: { email: 'tama@example.nz' },
    });
  });

  it('reminds a guest by email, and never asks them for a review', async () => {
    const data: BookingEventData = {
      shopId: 'x',
      bookingId: '507f1f77bcf86cd799439011',
      customerName: 'Tama',
      guestEmail: 'tama@example.nz',
      serviceName: 'Skin Fade',
      barberId: 'b',
      barberName: 'Jordan',
      start: new Date(tenAm),
      end: new Date(tenAm),
      updatedAt: new Date(),
      actorRole: 'system',
    };
    const shop = { slug: 'snipslot', name: 'SnipSlot', timezone: 'Pacific/Auckland' };
    await emails.notifyCustomer('booking.reminder', data, shop);
    expect(send.mock.calls[0][0].to).toEqual({ email: 'tama@example.nz', name: 'Tama' });

    const bookings = new BookingRepository();
    const claim = vi.spyOn(bookings, 'claimReviewRequest');
    const push = { sendToUser: vi.fn() } as unknown as PushService;
    registerReviewRequestListener(bookings, push, emails, new EmailFactory('https://x'), {
      info: async () => shop,
    });
    bookingEvents.emit('booking.completed', { ...data, actorRole: 'owner' });
    await new Promise((r) => setTimeout(r, 20));
    expect(claim).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
