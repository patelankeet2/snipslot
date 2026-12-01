import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReviewForm } from './ReviewForm';
import { ApiError } from '../../api/client';
import type { MyBooking } from '../../types';

const booking = {
  id: 'b1',
  service: { id: 's1', name: 'Skin Fade', durationMin: 45 },
  barber: { id: 'j1', name: 'Jordan' },
} as MyBooking;

const show = (onSubmit = vi.fn().mockResolvedValue(undefined)) => {
  render(<ReviewForm booking={booking} onSubmit={onSubmit} onCancel={vi.fn()} />);
  return onSubmit;
};
const send = () => userEvent.click(screen.getByRole('button', { name: 'Send review' }));

describe('ReviewForm', () => {
  it('asks for stars before sending', async () => {
    const onSubmit = show();
    await send();
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a number of stars');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('sends the stars and a trimmed comment', async () => {
    const onSubmit = show();
    await userEvent.click(screen.getByRole('radio', { name: '4 stars, Very good' }));
    await userEvent.type(screen.getByLabelText(/Anything to add/), '  Sharp  ');
    await send();
    expect(onSubmit).toHaveBeenCalledWith(4, 'Sharp');
  });

  it('shows why a review was refused', async () => {
    show(vi.fn().mockRejectedValue(new ApiError(409, 'CONFLICT', 'Already reviewed')));
    await userEvent.click(screen.getByRole('radio', { name: '1 star, Poor' }));
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent('Already reviewed');
  });
});
