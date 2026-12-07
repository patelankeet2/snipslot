import { describe, expect, it } from 'vitest';
import { NotificationFactory } from '../../src/notifications/NotificationFactory';
import type { BookingEventData } from '../../src/events/bookingEvents';

const data: BookingEventData = {
  shopId: 's1',
  bookingId: 'abc123',
  customerId: 'cust1',
  customerName: 'Aroha',
  serviceName: 'Skin Fade',
  barberId: 'j1',
  barberName: 'Jordan',
  start: new Date('2030-01-07T21:00:00Z'), // Tue 8 Jan, 10:00 am in Auckland
  end: new Date('2030-01-07T21:45:00Z'),
  updatedAt: new Date('2029-12-01T00:00:00Z'),
  actorRole: 'customer',
};

const shop = { slug: 'snipslot', name: 'SnipSlot Barbers', timezone: 'Pacific/Auckland' };

describe('NotificationFactory', () => {
  const factory = new NotificationFactory();

  it('tells the owner about a new booking, in shop time', () => {
    expect(factory.create('booking.created', data, shop)).toEqual({
      title: 'New booking',
      body: 'Aroha booked Skin Fade with Jordan, Tue 8 Jan at 10:00 AM',
      url: '/s/snipslot/owner/today',
      tag: 'booking-abc123',
    });
  });

  it('words cancellations and moves differently', () => {
    expect(factory.create('booking.cancelled', data, shop).title).toBe('Booking cancelled');
    expect(factory.create('booking.rescheduled', data, shop).body).toContain('moved Skin Fade to');
  });

  it('sends the customer to their bookings for a reminder', () => {
    const reminder = factory.create('booking.reminder', data, shop);
    expect(reminder.title).toBe('See you soon');
    expect(reminder.body).toBe(
      'Your Skin Fade with Jordan at SnipSlot Barbers is Tue 8 Jan at 10:00 AM',
    );
    expect(reminder.url).toBe('/bookings');
    // a separate tag so the reminder does not replace the booking notification
    expect(reminder.tag).toBe('reminder-abc123');
  });

  it('opens the shop the booking is for and uses its clock', () => {
    const perth = { slug: 'west-cuts', name: 'West Cuts', timezone: 'Australia/Perth' };
    const push = factory.create('booking.created', data, perth);
    expect(push.url).toBe('/s/west-cuts/owner/today');
    // 21:00 UTC is 5:00 am the next day in Perth
    expect(push.body).toContain('Tue 8 Jan at 5:00 AM');
  });
});
