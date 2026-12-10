import { api, shopPath } from './client';
import type { Booking, TimeOff } from '../types';

export interface TimeOffInput {
  barberId?: string; // left out: the whole shop is closed
  from: string; // YYYY-MM-DD on the shop's clock
  to: string;
  fromTime?: string; // HH:MM, left out: from the start of the day
  toTime?: string; // left out: to the end of the last day
  reason?: string;
}

export const timeOffApi = {
  list: () => api.get<{ timeOff: TimeOff[] }>(shopPath('/time-off')).then((r) => r.timeOff),
  // the answer lists bookings already inside the new time off
  add: (input: TimeOffInput) =>
    api.post<{ timeOff: TimeOff; clashes: Booking[] }>(shopPath('/time-off'), input),
  remove: (id: string) => api.delete<void>(shopPath(`/time-off/${id}`)),
};
