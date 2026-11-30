import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from './AuthContext';
import { authApi } from '../api/auth';
import { ApiError, NetworkError } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { enqueue, pendingChanges } from '../offline/outbox';
import type { User } from '../types';

const aroha: User = { id: '1', email: 'a@test.nz', name: 'Aroha', role: 'customer' };

function WhoAmI() {
  const { user, loading } = useAuth();
  return <p>{loading ? 'loading' : (user?.name ?? 'signed out')}</p>;
}

const start = () =>
  render(
    <AuthProvider>
      <WhoAmI />
    </AuthProvider>,
  );

// Aroha used the app before and has one change waiting to be sent
beforeEach(async () => {
  localStorage.setItem('snipslot:user', JSON.stringify(aroha));
  await enqueue({
    method: 'DELETE',
    path: '/bookings/b1',
    bookingId: 'b1',
    kind: 'cancel',
    label: 'Cancel Skin Fade',
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('AuthProvider on start up', () => {
  it.each([
    ['offline', new NetworkError()],
    ['server starting or down (503)', new ApiError(503, 'DOWN', 'Waking up')],
    ['rate limited (429)', new ApiError(429, 'TOO_MANY_REQUESTS', 'Slow down')],
  ])('keeps the user and the queued changes when %s', async (_why, error) => {
    vi.spyOn(authApi, 'session').mockRejectedValue(error);
    start();
    expect(await screen.findByText('Aroha')).toBeInTheDocument();
    expect(await pendingChanges()).toHaveLength(1);
  });

  it('forgets everything when the API says nobody is signed in', async () => {
    vi.spyOn(authApi, 'session').mockResolvedValue(null);
    start();
    expect(await screen.findByText('signed out')).toBeInTheDocument();
    await vi.waitFor(async () => expect(await pendingChanges()).toHaveLength(0));
    expect(localStorage.getItem('snipslot:user')).toBeNull();
  });
});
