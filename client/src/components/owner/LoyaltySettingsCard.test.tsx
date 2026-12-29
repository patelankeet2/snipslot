import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoyaltySettingsCard } from './LoyaltySettingsCard';
import { settingsApi } from '../../api/catalog';
import { ToastProvider } from '../../context/ToastContext';

afterEach(() => vi.restoreAllMocks());

const show = (initial: number) =>
  render(
    <ToastProvider>
      <LoyaltySettingsCard initial={initial} />
    </ToastProvider>,
  );

describe('LoyaltySettingsCard', () => {
  it('turns the card on for every Nth visit, within 5 to 20', async () => {
    const save = vi.spyOn(settingsApi, 'updateLoyalty').mockResolvedValue({} as never);
    show(0);
    await userEvent.click(screen.getByLabelText(/Give a free visit/));
    const every = screen.getByLabelText('Which visit is free');
    await userEvent.clear(every);
    await userEvent.type(every, '3');
    await userEvent.click(screen.getByRole('button', { name: 'Save loyalty card' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('from 5 to 20');
    expect(save).not.toHaveBeenCalled();

    await userEvent.clear(every);
    await userEvent.type(every, '8');
    await userEvent.click(screen.getByRole('button', { name: 'Save loyalty card' }));
    expect(save).toHaveBeenCalledWith(8);
    expect(await screen.findByText('Every 8th visit is now free')).toBeInTheDocument();
  });

  it('pauses the card with 0', async () => {
    const save = vi.spyOn(settingsApi, 'updateLoyalty').mockResolvedValue({} as never);
    show(10);
    await userEvent.click(screen.getByLabelText(/Give a free visit/));
    await userEvent.click(screen.getByRole('button', { name: 'Save loyalty card' }));
    expect(save).toHaveBeenCalledWith(0);
  });
});
