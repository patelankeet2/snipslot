import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useShops, rememberShop } from './useShops';
import { ShopsContext, type ShopsValue } from '../context/shopsContextValue';
import type { ShopSummary } from '../types';

const shop = (slug: string, status: ShopSummary['status'] = 'active'): ShopSummary => ({
  slug,
  name: `Shop ${slug}`,
  status,
});

function shopsWith(value: Partial<ShopsValue>) {
  const full: ShopsValue = {
    shops: [],
    owned: [],
    staff: [],
    emailEnabled: false,
    isAdmin: false,
    loading: false,
    reload: () => undefined,
    ...value,
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ShopsContext.Provider value={full}>{children}</ShopsContext.Provider>
  );
  return renderHook(() => useShops(), { wrapper }).result.current;
}

afterEach(() => localStorage.clear());

describe('useShops', () => {
  it('books at the only shop there is', () => {
    expect(shopsWith({ shops: [shop('main')] }).bookPath).toBe('/s/main/book');
  });

  it('asks which shop when there are several, and remembers the choice', () => {
    const shops = [shop('main'), shop('north')];
    expect(shopsWith({ shops }).bookPath).toBe('/shops');
    rememberShop('north');
    expect(shopsWith({ shops }).bookPath).toBe('/s/north/book');
  });

  it('forgets a remembered shop that has closed', () => {
    rememberShop('gone');
    expect(shopsWith({ shops: [shop('main'), shop('north')] }).bookPath).toBe('/shops');
  });

  it("sends owners to their own shop's screens", () => {
    const value = shopsWith({ shops: [shop('main')], owned: [shop('north', 'pending')] });
    expect(value.ownerPath('today')).toBe('/s/north/owner/today');
    expect(value.ownerPath('services', 'main')).toBe('/s/main/owner/services');
    expect(shopsWith({}).ownerPath('today')).toBe('/shops');
  });

  it('names shops, including ones that are not open yet', () => {
    const value = shopsWith({ shops: [shop('main')], owned: [shop('north', 'pending')] });
    expect(value.nameOf('north')).toBe('Shop north');
    expect(value.several).toBe(false);
  });

  it('leads a barber who signs in to their own day', () => {
    const shops = shopsWith({
      staff: [{ ...shop('north'), barberId: 'b1', barberName: 'Jordan' }],
    });
    expect(shops.staffPath('today')).toBe('/s/north/staff/today');
    expect(shops.staffIn('north')?.barberName).toBe('Jordan');
    expect(shops.staffIn('south')).toBeUndefined();
  });
});
