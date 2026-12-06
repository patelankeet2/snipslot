import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailCard } from './EmailCard';
import { settingsApi } from '../api/catalog';
import { ApiError } from '../api/client';
import { AuthContext } from '../context/authContextValue';
import { ToastProvider } from '../context/ToastContext';
import type { User } from '../types';

afterEach(() => vi.restoreAllMocks());

function show(user: Partial<User>, emailEnabled = true) {
  vi.spyOn(settingsApi, 'emailEnabled').mockResolvedValue(emailEnabled);
  const updateProfile = vi.fn().mockResolvedValue(undefined);
  render(
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user: { id: '1', email: 'a@test.nz', name: 'Aroha', role: 'customer', ...user },
          loading: false,
          signIn: vi.fn(),
          signOut: vi.fn(),
          updateProfile,
          refreshUser: vi.fn(),
        }}
      >
        <EmailCard />
      </AuthContext.Provider>
    </ToastProvider>,
  );
  return updateProfile;
}

const findSwitch = () => screen.findByRole('checkbox', { name: 'Booking emails' });

describe('EmailCard', () => {
  it('is on for accounts without a saved choice, and can be turned off', async () => {
    const updateProfile = show({});
    expect(await findSwitch()).toBeChecked();
    await userEvent.click(await findSwitch());
    expect(updateProfile).toHaveBeenCalledWith({ emailUpdates: false });
  });

  it('explains when the change could not be saved', async () => {
    const updateProfile = show({ emailUpdates: false });
    updateProfile.mockRejectedValue(new ApiError(503, 'DOWN', 'Please try again shortly'));
    await userEvent.click(await findSwitch());
    expect(await screen.findByText('Please try again shortly')).toBeInTheDocument();
    expect(await findSwitch()).not.toBeChecked();
  });

  it.each([
    ['emails are not set up', {}, false],
    ['the owner is signed in', { role: 'owner' as const }, true],
  ])('is hidden when %s', async (_why, user, emailEnabled) => {
    show(user, emailEnabled);
    await vi.waitFor(() => expect(settingsApi.emailEnabled).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});
