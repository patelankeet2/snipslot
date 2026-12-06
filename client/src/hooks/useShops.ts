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
  const remembered = lastShop();

  // the shop chosen last time, or the only one there is; with several and no choice, the list
  const bookShop =
    shops.find((s) => s.slug === remembered) ?? (shops.length === 1 ? shops[0] : null);
  const bookPath = bookShop ? `/s/${bookShop.slug}/book` : '/shops';
  const ownerPath = (page: string, slug = owned[0]?.slug) =>
    slug ? `/s/${slug}/owner/${page}` : '/shops';
  const nameOf = (slug?: string) =>
    [...shops, ...owned].find((s) => s.slug === slug)?.name ?? slug ?? '';

  return { ...value, bookPath, ownerPath, nameOf, several: shops.length > 1 };
}
