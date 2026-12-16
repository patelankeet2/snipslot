import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StaffLoginsCard } from './StaffLoginsCard';
import { barbersApi } from '../../api/catalog';
import { ToastProvider } from '../../context/ToastContext';
import type { Barber } from '../../types';

afterEach(() => vi.restoreAllMocks());

const jordan = { id: 'j1', name: 'Jordan', workingDays: [1], active: true } as Barber;
const mia = { id: 'm1', name: 'Mia', workingDays: [2], active: true } as Barber;

function show() {
  render(
    <ToastProvider>
      <StaffLoginsCard barbers={[jordan, mia]} />
    </ToastProvider>,
  );
}

describe('StaffLoginsCard', () => {
  it('shows who signs in and invites another barber by email', async () => {
    vi.spyOn(barbersApi, 'logins').mockResolvedValue([
      { barberId: 'j1', email: 'jordan@test.nz', linked: true },
    ]);
    const invite = vi
      .spyOn(barbersApi, 'invite')
      .mockResolvedValue({ barberId: 'm1', email: 'mia@test.nz', linked: false });
    show();

    expect(await screen.findByText(/jordan@test.nz · Signs in/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Google email for Mia'), ' mia@test.nz ');
    await userEvent.click(screen.getByRole('button', { name: 'Invite' }));

    expect(invite).toHaveBeenCalledWith('m1', 'mia@test.nz');
    expect(await screen.findByText(/Mia is invited/)).toBeInTheDocument();
  });

  it('takes a sign in away', async () => {
    vi.spyOn(barbersApi, 'logins').mockResolvedValue([
      { barberId: 'j1', email: 'jordan@test.nz', linked: false },
    ]);
    const remove = vi.spyOn(barbersApi, 'removeLogin').mockResolvedValue(undefined);
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Remove sign in for Jordan' }));
    expect(remove).toHaveBeenCalledWith('j1');
  });
});
