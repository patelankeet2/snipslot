import { api, shopPath } from './client';
import type { WaitlistEntry } from '../types';

export const waitlistApi = {
  // the days someone waits for, in every shop
  mine: () => api.get<{ entries: WaitlistEntry[] }>('/me/waitlist').then((r) => r.entries),
  join: (input: { serviceId: string; barberId: string; date: string }) =>
    api.post<{ entry: WaitlistEntry }>(shopPath('/waitlist'), input).then((r) => r.entry),
  leave: (entry: WaitlistEntry) =>
    api.delete<void>(shopPath(`/waitlist/${entry.id}`, entry.shop?.slug)),
};
