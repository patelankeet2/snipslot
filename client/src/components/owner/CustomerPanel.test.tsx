import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CustomerPanel } from './CustomerPanel';
import { customersApi } from '../../api/catalog';
import type { CustomerHistory } from '../../types';

afterEach(() => vi.restoreAllMocks());

const aroha: CustomerHistory = {
  name: 'Aroha',
  email: 'aroha@test.nz',
  guest: false,
  canKeepNote: true,
  since: '2030-01-07T21:00:00.000Z',
  counts: { completed: 2, noShow: 1, cancelled: 0, upcoming: 1 },
  spent: 90,
  visits: [
    {
      id: 'v1',
      start: '2030-01-07T21:00:00.000Z',
      status: 'no_show',
      price: 45,
      service: 'Skin Fade',
      barber: 'Jordan',
    },
  ],
  note: 'Number 2 fade',
};

describe('CustomerPanel', () => {
  it('shows their visits and saves the private note', async () => {
    vi.spyOn(customersApi, 'history').mockResolvedValue(aroha);
    const save = vi.spyOn(customersApi, 'saveNote').mockResolvedValue('Number 1 fade');
    const onNoteSaved = vi.fn();
    render(<CustomerPanel bookingId="b1" onNoteSaved={onNoteSaved} />);

    expect(await screen.findByText('$90.00')).toBeInTheDocument();
    expect(screen.getByText('No show')).toBeInTheDocument();
    const note = screen.getByLabelText(/Private note/);
    expect(note).toHaveValue('Number 2 fade');

    await userEvent.clear(note);
    await userEvent.type(note, ' Number 1 fade ');
    await userEvent.click(screen.getByRole('button', { name: 'Save note' }));

    expect(save).toHaveBeenCalledWith('b1', 'Number 1 fade');
    expect(await screen.findByRole('status')).toHaveTextContent('Note saved');
    expect(onNoteSaved).toHaveBeenCalled();
  });

  it('explains why a name only guest has no note', async () => {
    vi.spyOn(customersApi, 'history').mockResolvedValue({
      ...aroha,
      guest: true,
      canKeepNote: false,
      note: null,
    });
    render(<CustomerPanel bookingId="b1" onNoteSaved={() => {}} />);
    expect(await screen.findByText(/Add a phone or email next time/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Private note/)).not.toBeInTheDocument();
  });
});
