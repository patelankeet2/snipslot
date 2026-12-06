import { api } from './client';
import type { ShopSummary } from '../types';

export interface ShopDirectory {
  shops: ShopSummary[]; // open for bookings
  owned: ShopSummary[]; // run by the signed in person, open or not
  emailEnabled: boolean;
}

export const shopsApi = {
  list: () => api.get<ShopDirectory>('/shops'),
};
