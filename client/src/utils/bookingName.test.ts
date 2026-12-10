import { describe, expect, it } from 'vitest';
import { bookingName } from './bookingName';

describe('bookingName', () => {
  it('uses the account name, then the guest name', () => {
    expect(bookingName({ customer: { id: 'u', name: 'Aroha', email: 'a@x.nz' } })).toBe('Aroha');
    expect(bookingName({ guest: { name: 'Tama' } })).toBe('Tama');
    expect(bookingName({})).toBe('A customer');
  });
});
