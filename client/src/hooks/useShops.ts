import { useContext } from 'react';
import { ShopsContext } from '../context/shopsContextValue';

const LAST_SHOP = 'snipslot:shop';

export const rememberShop = (slug: string) => {
  try {
    localStorage.setItem(LAST_SHOP, slug);
  } catch {
    // storage can be blocked, the app still works without it
  }
};

const lastShop = () => {
  try {
    return localStorage.getItem(LAST_SHOP);
  } catch {
    return null;
  }
};

// Where "Book" and the owner screens lead, worked out from the shops this person can use
export function useShops() {
  const value = useContext(ShopsContext);
  const { shops, owned } = value;
  // older answers from the server have no staff list
  const staff = value.staff ?? [];
  const remembered = lastShop();

  // the shop chosen last time, or the only one there is; with several and no choice, the list
  const bookShop =
    shops.find((s) => s.slug === remembered) ?? (shops.length === 1 ? shops[0] : null);
  const bookPath = bookShop ? `/s/${bookShop.slug}/book` : '/shops';
  const ownerPath = (page: string, slug = owned[0]?.slug) =>
    slug ? `/s/${slug}/owner/${page}` : '/shops';
  // a barber's own day and time off
  const staffPath = (page: string, slug = staff[0]?.slug) =>
    slug ? `/s/${slug}/staff/${page}` : '/shops';
  const staffIn = (slug?: string) => staff.find((s) => s.slug === slug);
  const nameOf = (slug?: string) =>
    [...shops, ...owned, ...staff].find((s) => s.slug === slug)?.name ?? slug ?? '';

  return {
    ...value,
    staff,
    bookPath,
    ownerPath,
    staffPath,
    staffIn,
    nameOf,
    several: shops.length > 1,
  };
}
