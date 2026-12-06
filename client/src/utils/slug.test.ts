import { describe, expect, it } from 'vitest';
import { toSlug } from './slug';

describe('shop web address', () => {
  it('is made from the name in lower case with single dashes', () => {
    expect(toSlug('North Cuts!')).toBe('north-cuts');
    expect(toSlug('  Tāne & Sons  Barbers ')).toBe('tane-sons-barbers');
    expect(toSlug('---')).toBe('');
    expect(toSlug('x'.repeat(60))).toHaveLength(40);
  });
});
