import { describe, expect, it } from 'vitest';
import { depositFor, depositText, refundNote } from './deposit';
import type { Payment, ShopSettings } from '../types';

const NOW = Date.parse('2030-01-07T00:00:00Z');
const inHours = (h: number) => new Date(NOW + h * 3_600_000).toISOString();
const settings = (change = {}) =>
  ({ paymentsEnabled: true, depositAmount: 10, ...change }) as ShopSettings;
const paid = (change: Partial<Payment> = {}): Payment => ({
  status: 'paid',
  amount: 10,
  ...change,
});

describe('deposits', () => {
  it('are the set amount, but never more than the price', () => {
    expect(depositFor(settings(), 45, inHours(48), NOW)).toBe(10);
    expect(depositFor(settings(), 8, inHours(48), NOW)).toBe(8);
  });

  it('are not asked for when off, not set up, free, or within two hours', () => {
    expect(depositFor(settings({ depositAmount: 0 }), 45, inHours(48), NOW)).toBe(0);
    expect(depositFor(settings({ paymentsEnabled: false }), 45, inHours(48), NOW)).toBe(0);
    expect(depositFor(settings(), 0, inHours(48), NOW)).toBe(0);
    expect(depositFor(settings(), 45, inHours(1.9), NOW)).toBe(0);
  });

  it('say before cancelling whether the money comes back', () => {
    expect(refundNote({ payment: paid(), start: inHours(25) }, NOW)).toContain('will be refunded');
    expect(refundNote({ payment: paid(), start: inHours(23) }, NOW)).toContain('will not be');
    const moved = paid({ movedLate: true });
    expect(refundNote({ payment: moved, start: inHours(90) }, NOW)).toContain('will not be');
    expect(refundNote({ start: inHours(25) }, NOW)).toBe('');
  });

  it('promise a refund at a suspended shop, however late', () => {
    const closed = { status: 'suspended' };
    expect(refundNote({ payment: paid(), start: inHours(1), shop: closed }, NOW)).toContain(
      'will be refunded',
    );
  });

  it('describe every state', () => {
    expect(depositText({ payment: paid() })).toBe('$10.00 deposit paid');
    expect(depositText({ payment: paid({ status: 'refunded' }) })).toContain('refunded');
    expect(depositText({})).toBeNull();
  });
});
