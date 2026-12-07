import { api, shopPath } from './client';
import type { Rating, ShopReview } from '../types';

const query = (params: Record<string, string | number | undefined>) => {
  const pairs = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  return pairs.length
    ? `?${pairs.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')}`
    : '';
};

export const reviewsApi = {
  // what customers see: the shop's rating and its visible reviews
  list: (barberId?: string) =>
    api.get<{ summary: Rating | null; reviews: ShopReview[] }>(
      shopPath(`/reviews${query({ barberId })}`),
    ),
  // the owner's view, hidden reviews included
  manage: (filter: { barberId?: string; rating?: number }) =>
    api
      .get<{ reviews: ShopReview[] }>(shopPath(`/reviews/manage${query(filter)}`))
      .then((r) => r.reviews),
  setHidden: (id: string, hidden: boolean) =>
    api.patch<{ review: ShopReview }>(shopPath(`/reviews/${id}`), { hidden }).then((r) => r.review),
  // an empty text removes the reply
  reply: (id: string, text: string) =>
    api
      .put<{ review: ShopReview }>(shopPath(`/reviews/${id}/reply`), { text })
      .then((r) => r.review),
};
