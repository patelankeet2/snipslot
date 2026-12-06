import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi } from '../api/auth';
import { ApiError, UNAUTHORIZED_EVENT } from '../api/client';
import type { User } from '../types';
import { AuthContext } from './authContextValue';
import { API_CACHE, PHOTO_CACHE } from '../offline/cacheNames';
import { clearOfflineData } from '../offline/bookingCache';
import { forgetPushOnThisDevice } from '../push/pushClient';

// Only the public profile is remembered (never the token, that lives in an
// httpOnly cookie) so the app can still open while offline.
const STORAGE_KEY = 'snipslot:user';

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function cacheUser(user: User | null) {
  try {
    if (user) localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage can be blocked in private mode, the app still works without it
  }
}

// When nobody is signed in, wipe everything saved for offline use (cached API
// answers, profile photos, saved bookings, queued changes), so a shared device
// does not show the last person's appointments.
function forgetOfflineData() {
  if ('caches' in window) {
    caches.delete(API_CACHE).catch(() => undefined);
    caches.delete(PHOTO_CACHE).catch(() => undefined);
  }
  clearOfflineData();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const updateUser = useCallback((next: User | null) => {
    setUser(next);
    cacheUser(next);
    if (!next) forgetOfflineData();
  }, []);

  // On start up ask the API who we are. If it cannot answer (offline, or the server is
  // having trouble) trust the cached profile. Only a real 401 means signed out, because
  // signing out also deletes changes that are still waiting to be sent.
  useEffect(() => {
    authApi
      .session()
      .then(updateUser)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) updateUser(null);
        else setUser(readCachedUser());
      })
      .finally(() => setLoading(false));
  }, [updateUser]);

  // any 401 from the API means the session is over
  useEffect(() => {
    const onUnauthorized = () => updateUser(null);
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [updateUser]);

  const signIn = useCallback(
    async (credential: string) => {
      const signedIn = await authApi.loginWithGoogle(credential);
      updateUser(signedIn);
      return signedIn;
    },
    [updateUser],
  );

  const signOut = useCallback(async () => {
    try {
      // stop this device getting the signed out person's notifications (needs the session, so first)
      await forgetPushOnThisDevice();
      await authApi.logout();
    } finally {
      window.google?.accounts.id.disableAutoSelect();
      updateUser(null);
    }
  }, [updateUser]);

  const updateProfile = useCallback(
    async (changes: Pick<User, 'emailUpdates'>) => updateUser(await authApi.updateMe(changes)),
    [updateUser],
  );

  const refreshUser = useCallback(async () => updateUser(await authApi.session()), [updateUser]);

  const value = useMemo(
    () => ({ user, loading, signIn, signOut, updateProfile, refreshUser }),
    [user, loading, signIn, signOut, updateProfile, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
