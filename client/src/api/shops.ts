import { api } from './client';
import type { ShopSummary } from '../types';

export interface ShopDirectory {
  shops: ShopSummary[]; // open for bookings
  owned: ShopSummary[]; // run by the signed in person, open or not
  emailEnabled: boolean;
  isAdmin: boolean;
}

export interface AdminShop extends ShopSummary {
  owners: { name: string; email: string }[];
}

export const shopsApi = {
  list: () => api.get<ShopDirectory>('/shops'),
  request: (input: { name: string; slug: string }) =>
    api.post<{ shop: ShopSummary }>('/shops', input).then((r) => r.shop),
};

export const adminApi = {
  shops: () => api.get<{ shops: AdminShop[] }>('/admin/shops').then((r) => r.shops),
  setStatus: (slug: string, status: ShopSummary['status']) =>
    api.patch<{ shop: ShopSummary }>(`/admin/shops/${slug}`, { status }),
};
