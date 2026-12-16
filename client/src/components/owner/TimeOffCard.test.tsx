import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TimeOffCard } from './TimeOffCard';
import { timeOffApi } from '../../api/timeOff';
import { ToastProvider } from '../../context/ToastContext';
import type { Barber, Booking, TimeOff } from '../../types';

afterEach(() => vi.restoreAllMocks());

const jordan = { id: 'j1', name: 'Jordan', workingDays: [1, 2, 3, 4, 5], active: true } as Barber;
const christmas: TimeOff = {
  id: 't1',
  barber: null,
  start: '2030-12-24T11:00:00.000Z',
  end: '2030-12-25T11:00:00.000Z',
  reason: 'Christmas Day',
};

function show(list: TimeOff[] = [], self?: { id: string; name: string }) {
  vi.spyOn(timeOffApi, 'list').mockResolvedValue(list);
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/s/north/owner/barbers']}>
        <Routes>
          <Route
            path="/s/:slug/owner/barbers"
            element={<TimeOffCard barbers={self ? [] : [jordan]} self={self} />}
          />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe('TimeOffCard', () => {
  it('lists the time off that is coming up and removes it', async () => {
    const remove = vi.spyOn(timeOffApi, 'remove').mockResolvedValue(undefined);
    show([christmas]);
    expect(await screen.findByText('Whole shop')).toBeInTheDocument();
    expect(screen.getByText(/Wed, 25 Dec \(all day\)/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Remove time off: whole shop/ }));
    expect(remove).toHaveBeenCalledWith('t1');
  });

  it('adds part of a day for one barber and shows the bookings already in it', async () => {
    const add = vi.spyOn(timeOffApi, 'add').mockResolvedValue({
      timeOff: { ...christmas, barber: { id: 'j1', name: 'Jordan' } },
      clashes: [
        {
          id: 'b1',
          start: '2030-12-25T02:00:00.000Z',
          customer: { name: 'Aroha' },
          barber: { name: 'Jordan' },
        } as Booking,
      ],
    });
    show();
    await userEvent.selectOptions(screen.getByLabelText('Who'), 'Jordan');
    await userEvent.click(screen.getByLabelText('Only part of the day'));
    await userEvent.type(screen.getByLabelText('From (first day)'), '14:00');
    await userEvent.type(screen.getByLabelText(/Reason/), 'Dentist');
    await userEvent.click(screen.getByRole('button', { name: 'Add time off' }));

    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ barberId: 'j1', fromTime: '14:00', reason: 'Dentist' }),
    );
    expect(add.mock.calls[0][0]).not.toHaveProperty('toTime');
    expect(await screen.findByText(/This booking is inside the time off/)).toBeInTheDocument();
    expect(screen.getByText(/Aroha with Jordan/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Schedule' })).toHaveAttribute(
      'href',
      '/s/north/owner/today',
    );
  });

  it('lets a barber add only their own time off, and keep the shop closing', async () => {
    const own: TimeOff = { ...christmas, id: 't2', barber: { id: 'j1', name: 'Jordan' } };
    const add = vi.spyOn(timeOffApi, 'add').mockResolvedValue({ timeOff: own, clashes: [] });
    show([christmas, own], { id: 'j1', name: 'Jordan' });

    expect(await screen.findByRole('heading', { name: 'Your time off' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Who')).not.toBeInTheDocument();
    // the shop closing is the owner's to remove
    expect(screen.queryByRole('button', { name: /Remove time off: whole shop/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Remove time off: Jordan/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Add time off' }));
    expect(add.mock.calls[0][0]).not.toHaveProperty('barberId');
  });
});
