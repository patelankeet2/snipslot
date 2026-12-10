import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailFactory } from '../../src/notifications/EmailFactory';
import { BrevoEmailSender } from '../../src/services/EmailSender';
import { buildCalendarFile } from '../../src/utils/calendar';
import type { BookingEventData } from '../../src/events/bookingEvents';

const APP = 'https://shop.test';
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

describe('EmailFactory', () => {
  const factory = new EmailFactory(APP);

  it('confirms a booking in shop time with a calendar file', () => {
    const email = factory.create('booking.created', data, shop);
    expect(email.subject).toBe('Your booking is confirmed');
    expect(email.text).toContain(
      'Skin Fade with Jordan at SnipSlot Barbers, Tuesday 8 January 2030 at 10:00',
    );
    expect(email.text).toContain(`${APP}/profile`);
    expect(email.attachment?.content).toContain('DTSTART:20300107T210000Z');
    expect(email.attachment?.content).toContain('LOCATION:SnipSlot Barbers');
  });

  it('links to Google Calendar and Outlook for new and moved bookings only', () => {
    const email = factory.create('booking.created', data, shop);
    const google = new URL(email.text.match(/Google Calendar: (\S+)/)![1]);
    expect(google.searchParams.get('dates')).toBe('20300107T210000Z/20300107T214500Z');
    expect(google.searchParams.get('text')).toBe('Skin Fade with Jordan');
    expect(google.searchParams.get('location')).toBe('SnipSlot Barbers');
    const outlook = new URL(email.text.match(/Outlook: (\S+)/)![1]);
    expect(outlook.searchParams.get('startdt')).toBe('2030-01-07T21:00:00.000Z');
    expect(email.html).toContain('Google Calendar</a>');

    expect(factory.create('booking.rescheduled', data, shop).text).toContain('Add to Outlook');
    expect(factory.create('booking.cancelled', data, shop).text).not.toContain('Add to');
    expect(factory.create('booking.reminder', data, shop).text).not.toContain('Add to');
  });

  it('writes the time in the time zone of the shop', () => {
    const perth = { ...shop, name: 'West Cuts', timezone: 'Australia/Perth' };
    expect(factory.create('booking.created', data, perth).text).toContain(
      'at West Cuts, Tuesday 8 January 2030 at 5:00',
    );
  });

  it('says who made the change', () => {
    const byShop = { ...data, actorRole: 'owner' as const };
    expect(factory.create('booking.cancelled', data, shop).subject).toBe(
      'Your booking is cancelled',
    );
    expect(factory.create('booking.cancelled', byShop, shop).subject).toBe(
      'The shop cancelled your booking',
    );
    expect(factory.create('booking.rescheduled', byShop, shop).subject).toBe(
      'The shop moved your booking',
    );
  });

  it('only attaches a calendar file when there is an appointment to add', () => {
    expect(factory.create('booking.rescheduled', data, shop).attachment).toBeDefined();
    expect(factory.create('booking.cancelled', data, shop).attachment).toBeUndefined();
    expect(factory.create('booking.reminder', data, shop).attachment).toBeUndefined();
  });

  it('never puts a name into the page as HTML', () => {
    const { html } = factory.create(
      'booking.created',
      {
        ...data,
        customerName: '<img src=x onerror=alert(1)>',
      },
      shop,
    );
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
});

describe('calendar file', () => {
  it('escapes special characters so a name cannot add its own fields', () => {
    const file = buildCalendarFile(
      { ...data, serviceName: 'Cut, wash; style\nATTENDEE:evil@test.nz' },
      APP,
    );
    expect(file).not.toMatch(/^ATTENDEE/m);
    expect(file.replace(/\r\n /g, '')).toContain('Cut\\, wash\\; style\\nATTENDEE');
  });

  it('keeps every line within 75 bytes, also with macrons', () => {
    const file = buildCalendarFile({ ...data, serviceName: 'Tāne '.repeat(30) }, APP);
    for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  });

  it('keeps the id and raises the sequence when the booking moves', () => {
    const seq = (f: string) => Number(/SEQUENCE:(\d+)/.exec(f)![1]);
    const before = buildCalendarFile(data, APP);
    const after = buildCalendarFile({ ...data, updatedAt: new Date('2029-12-02') }, APP);
    expect(after).toContain('UID:abc123@snipslot');
    expect(seq(after)).toBeGreaterThan(seq(before));
  });
});

describe('BrevoEmailSender', () => {
  afterEach(() => vi.unstubAllGlobals());
  const sender = new BrevoEmailSender('secret-key', { email: 'shop@test.nz', name: 'SnipSlot' });
  const message = {
    ...new EmailFactory(APP).create('booking.created', data, shop),
    to: { email: 'aroha@test.nz', name: 'Aroha' },
  };

  it('sends the message and the calendar file in the format Brevo expects', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await sender.send(message);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('secret-key');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ to: [message.to], sender: { email: 'shop@test.nz' } });
    expect(Buffer.from(body.attachment[0].content, 'base64').toString()).toContain('BEGIN:VEVENT');
  });

  it('fails without leaking the address or the key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 401 })));
    await expect(sender.send(message)).rejects.toThrow(/^Email provider answered 401$/);
  });
});
