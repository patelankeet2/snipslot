import { api } from './client';
import type { ShopSummary } from '../types';

export interface ShopDirectory {
  shops: ShopSummary[]; // open for bookings
  owned: ShopSummary[]; // run by the signed in person, open or not
  // shops where they are a barber who signs in to see their own day
  staff: StaffShop[];
  emailEnabled: boolean;
  isAdmin: boolean;
}

export interface StaffShop extends ShopSummary {
  barberId: string;
  barberName: string;
}

export interface AdminShop extends ShopSummary {
  owners: { id: string; name: string; email: string }[];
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
  // both answer with the updated list of every shop
  addOwner: (slug: string, email: string) =>
    api.post<{ shops: AdminShop[] }>(`/admin/shops/${slug}/owners`, { email }).then((r) => r.shops),
  removeOwner: (slug: string, userId: string) =>
    api
      .delete<{ shops: AdminShop[] }>(`/admin/shops/${slug}/owners/${userId}`)
      .then((r) => r.shops),
};
