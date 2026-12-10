import { describe, expect, it } from 'vitest';
import { bookAgainPath, calendarLinks } from './calendarLinks';
import type { MyBooking } from '../types';

const booking = {
  id: 'b1',
  service: { id: 's1', name: 'Skin Fade', durationMin: 45 },
  barber: { id: 'j1', name: 'Jordan' },
  start: '2030-01-07T21:00:00.000Z',
  end: '2030-01-07T21:45:00.000Z',
  status: 'booked',
  priceAtBooking: 45,
  shop: { slug: 'north', name: 'North Cuts', timezone: 'Pacific/Auckland', status: 'active' },
} as MyBooking;

describe('calendarLinks', () => {
  it('fills in the visit for Google Calendar and Outlook', () => {
    const { google, outlook } = calendarLinks(booking);
    const g = new URL(google).searchParams;
    expect(g.get('text')).toBe('Skin Fade with Jordan');
    expect(g.get('dates')).toBe('20300107T210000Z/20300107T214500Z');
    expect(g.get('location')).toBe('North Cuts');
    const o = new URL(outlook).searchParams;
    expect(o.get('startdt')).toBe('2030-01-07T21:00:00.000Z');
    expect(o.get('enddt')).toBe('2030-01-07T21:45:00.000Z');
  });

  it('books again at the same shop with the same service and barber', () => {
    expect(bookAgainPath(booking)).toBe('/s/north/book?service=s1&barber=j1');
  });
});
