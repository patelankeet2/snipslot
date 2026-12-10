import { api } from './client';
import { config } from '../config';
import type { User } from '../types';

export const authApi = {
  loginWithGoogle: (credential: string) =>
    api.post<{ user: User }>('/auth/google', { credential }).then((r) => r.user),
  // null when nobody is signed in (no 401 noise on first load)
  session: () => api.get<{ user: User | null }>('/auth/session').then((r) => r.user),
  me: () => api.get<{ user: User }>('/auth/me').then((r) => r.user),
  updateMe: (changes: Pick<User, 'emailUpdates'>) =>
    api.patch<{ user: User }>('/auth/me', changes).then((r) => r.user),
  logout: () => api.post<void>('/auth/logout'),
  // a file with everything held about the person; the server sends it as a download
  exportUrl: () => `${config.apiBase}/api/auth/me/export`,
  // for good; the word is the person's own confirmation
  deleteMe: () => api.delete<void>('/auth/me', { confirm: 'DELETE' }),
};
