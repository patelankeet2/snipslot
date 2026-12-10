import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GuestBookingForm } from './GuestBookingForm';
import { barbersApi, scheduleApi, servicesApi } from '../../api/catalog';
import { bookingsApi } from '../../api/bookings';
import { ApiError } from '../../api/client';
import type { Barber, Booking, Service } from '../../types';

afterEach(() => vi.restoreAllMocks());

const fade = { id: 's1', name: 'Skin Fade', durationMin: 45, price: 45 } as Service;
const jordan = { id: 'j1', name: 'Jordan', workingDays: [1, 2, 3, 4, 5] } as Barber;
const ten = '2030-01-07T21:00:00.000Z';

function show() {
  vi.spyOn(servicesApi, 'list').mockResolvedValue([fade]);
  vi.spyOn(barbersApi, 'list').mockResolvedValue([jordan]);
  vi.spyOn(bookingsApi, 'slots').mockResolvedValue({
    date: '2030-01-08',
    open: true,
    slots: [{ start: ten, end: '2030-01-07T21:45:00.000Z' }],
  });
  const onDone = vi.fn();
  render(<GuestBookingForm date="2030-01-08" onDone={onDone} onCancel={() => {}} />);
  return onDone;
}

describe('GuestBookingForm', () => {
  it('books someone who rang, with only the details that were filled in', async () => {
    const booking = { id: 'b1', guest: { name: 'Tama' }, start: ten } as Booking;
    const add = vi.spyOn(scheduleApi, 'addGuest').mockResolvedValue(booking);
    const onDone = show();

    await userEvent.type(await screen.findByLabelText('Name'), ' Tama ');
    await userEvent.type(screen.getByLabelText('Phone (optional)'), '021 555 0199');
    await userEvent.click(await screen.findByRole('radio'));
    await userEvent.click(screen.getByRole('button', { name: 'Add booking' }));

    expect(add).toHaveBeenCalledWith({
      serviceId: 's1',
      barberId: 'j1',
      start: ten,
      name: 'Tama',
      phone: '021 555 0199',
    });
    expect(onDone).toHaveBeenCalledWith(booking);
  });

  it('needs a time picked, and shows why the server said no', async () => {
    vi.spyOn(scheduleApi, 'addGuest').mockRejectedValue(
      new ApiError(409, 'CONFLICT', 'Someone just booked that time. Please pick another.'),
    );
    show();
    await userEvent.type(await screen.findByLabelText('Name'), 'Tama');
    expect(screen.getByRole('button', { name: 'Add booking' })).toBeDisabled();

    await userEvent.click(await screen.findByRole('radio'));
    await userEvent.click(screen.getByRole('button', { name: 'Add booking' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Someone just booked that time');
  });
});
