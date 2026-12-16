import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bookingEvents, type BookingEventData } from '../../src/events/bookingEvents';
import { registerNotificationListener } from '../../src/listeners/notificationListener';
import { NotificationFactory } from '../../src/notifications/NotificationFactory';
import type { PushService } from '../../src/services/PushService';
import type { EmailService } from '../../src/services/EmailService';

const shop = { slug: 'north', name: 'North Cuts', timezone: 'Pacific/Auckland' };
const shops = { info: vi.fn() };

const data: BookingEventData = {
  shopId: 's1',
  bookingId: 'b1',
  customerId: 'c1',
  customerName: 'Aroha',
  serviceName: 'Skin Fade',
  barberId: 'j1',
  barberName: 'Jordan',
  start: new Date('2030-01-07T21:00:00Z'),
  end: new Date('2030-01-07T21:45:00Z'),
  updatedAt: new Date('2029-12-01T00:00:00Z'),
  actorRole: 'customer',
};

// emit is synchronous but the listeners are async, so let them finish
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('notification listener (observer)', () => {
  const push = { sendToTeam: vi.fn(), sendToUser: vi.fn() };
  const emails = { notifyCustomer: vi.fn() };

  beforeEach(() => {
    push.sendToTeam.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0 });
    push.sendToUser.mockReset().mockResolvedValue({ sent: 1, removed: 0, failed: 0 });
    emails.notifyCustomer.mockReset().mockResolvedValue(true);
    shops.info.mockReset().mockResolvedValue(shop);
    registerNotificationListener(
      push as unknown as PushService,
      new NotificationFactory(),
      emails as unknown as EmailService,
      shops,
    );
  });

  afterEach(() => bookingEvents.removeAllListeners());

  it('tells the owner when a customer books', async () => {
    bookingEvents.emit('booking.created', data);
    await settle();
    expect(push.sendToTeam).toHaveBeenCalledWith(
      's1',
      ['j1'],
      expect.objectContaining({ title: 'New booking', url: '/s/north/owner/today' }),
      { owners: true },
    );
    expect(shops.info).toHaveBeenCalledWith('s1');
  });

  it('tells the owner about moves and cancellations too', async () => {
    bookingEvents.emit('booking.rescheduled', {
      ...data,
      previousStart: new Date(),
      previousBarberId: 'm1',
    });
    bookingEvents.emit('booking.cancelled', data);
    await settle();
    expect(
      push.sendToTeam.mock.calls.map(([shop, barbers, p]) => `${shop} ${barbers} ${p.title}`),
    ).toEqual(['s1 j1,m1 Booking moved', 's1 j1 Booking cancelled']);
  });

  it('tells only the barber, not the owner, about changes the owner made', async () => {
    bookingEvents.emit('booking.cancelled', { ...data, actorRole: 'owner' });
    await settle();
    expect(push.sendToTeam).toHaveBeenCalledWith('s1', ['j1'], expect.anything(), {
      owners: false,
    });
  });

  it('sends the reminder to the customer, not the owner', async () => {
    bookingEvents.emit('booking.reminder', { ...data, actorRole: 'system' });
    await settle();
    expect(push.sendToUser).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ title: 'See you soon' }),
    );
    expect(push.sendToTeam).not.toHaveBeenCalled();
    // push worked, so no email as well
    expect(emails.notifyCustomer).not.toHaveBeenCalled();
  });

  it('emails the reminder when no device could be reached', async () => {
    push.sendToUser.mockResolvedValueOnce({ sent: 0, removed: 1, failed: 0 });
    bookingEvents.emit('booking.reminder', data);
    await settle();
    push.sendToUser.mockRejectedValueOnce(new Error('push service down'));
    bookingEvents.emit('booking.reminder', data);
    await settle();
    expect(emails.notifyCustomer.mock.calls).toEqual([
      ['booking.reminder', data, shop],
      ['booking.reminder', data, shop],
    ]);
  });

  it('never lets a push failure break the booking that caused it', async () => {
    push.sendToTeam.mockRejectedValue(new Error('push service down'));
    expect(() => bookingEvents.emit('booking.created', data)).not.toThrow();
    await settle(); // the error is caught and logged inside the listener
  });
});
