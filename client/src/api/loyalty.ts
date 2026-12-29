import { api, shopPath } from './client';
import type { LoyaltyCard } from '../types';

export type LoyaltyCardInShop = Extract<LoyaltyCard, { enabled: true }> & {
  shop: { slug: string; name: string };
};

export const loyaltyApi = {
  // the signed in person's card at the shop on screen
  forShop: () => api.get<{ loyalty: LoyaltyCard }>(shopPath('/loyalty')).then((r) => r.loyalty),
  // every card they have started, in any shop
  mine: () => api.get<{ cards: LoyaltyCardInShop[] }>('/me/loyalty').then((r) => r.cards),
};
