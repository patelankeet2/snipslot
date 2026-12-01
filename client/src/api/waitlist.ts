import { api } from './client';
import type { WaitlistEntry } from '../types';

export const waitlistApi = {
  mine: () => api.get<{ entries: WaitlistEntry[] }>('/waitlist').then((r) => r.entries),
  join: (input: { serviceId: string; barberId: string; date: string }) =>
    api.post<{ entry: WaitlistEntry }>('/waitlist', input).then((r) => r.entry),
  leave: (id: string) => api.delete<void>(`/waitlist/${id}`),
};
