import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RepeatForm } from './RepeatForm';
import { bookingsApi } from '../../api/bookings';
import { ApiError } from '../../api/client';
import type { MyBooking } from '../../types';

const booking = {
  id: 'b1',
  service: { id: 's1', name: 'Skin Fade', durationMin: 45 },
  barber: { id: 'j1', name: 'Jordan' },
  start: '2030-01-07T21:00:00.000Z',
  end: '2030-01-07T21:45:00.000Z',
  status: 'booked',
  priceAtBooking: 45,
  shop: { slug: 'north', name: 'North Cuts', timezone: 'Pacific/Auckland', status: 'active' },
} as MyBooking;

const show = (onDone = vi.fn()) => {
  render(
    <MemoryRouter>
      <RepeatForm booking={booking} onDone={onDone} />
    </MemoryRouter>,
  );
  return onDone;
};

afterEach(() => vi.restoreAllMocks());

describe('RepeatForm', () => {
  it('books the chosen visits and lists the times that were taken', async () => {
    const repeat = vi.spyOn(bookingsApi, 'repeat').mockResolvedValue({
      bookings: [{ ...booking, id: 'b2', start: '2030-01-21T21:00:00.000Z' }],
      skipped: [{ start: '2030-02-04T21:00:00.000Z', reason: 'That time is no longer free' }],
    });
    const onDone = show();

    await userEvent.selectOptions(screen.getByLabelText('Every'), '2 weeks');
    await userEvent.selectOptions(screen.getByLabelText('How many more visits'), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Book these visits' }));

    expect(repeat).toHaveBeenCalledWith(booking, 2, 2);
    expect(await screen.findByText('Booked 1 more visit:')).toBeInTheDocument();
    expect(screen.getByText(/22 Jan/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('This time was not free');
    expect(screen.getByRole('link', { name: 'Pick another time' })).toHaveAttribute(
      'href',
      '/s/north/book?service=s1&barber=j1',
    );
    expect(onDone).toHaveBeenCalledWith([expect.objectContaining({ id: 'b2' })]);
  });

  it('shows why it was refused', async () => {
    vi.spyOn(bookingsApi, 'repeat').mockRejectedValue(
      new ApiError(409, 'CONFLICT', 'Only a confirmed booking can be repeated'),
    );
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Book these visits' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Only a confirmed booking');
  });
});
