import { api, NetworkError, shopPath } from './client';
import { config } from '../config';
import type { MyBooking } from '../types';
import { getUpcoming, saveUpcoming } from '../offline/bookingCache';
import { enqueue } from '../offline/outbox';
import { requestBackgroundSync } from '../offline/backgroundSync';
import { formatShortDate, formatTime } from '../utils/format';

export interface Slot {
  start: string;
  end: string;
}

export type { MyBooking };

export interface NewBooking {
  serviceId: string;
  barberId: string;
  start: string;
  notes?: string;
}

// Either the server answered, or we were offline and the change was queued
export type ChangeResult = { queued: false; booking: MyBooking } | { queued: true };

// a booking is changed in its own shop, which may not be the one on screen
const pathOf = (b: MyBooking) => shopPath(`/bookings/${b.id}`, b.shop?.slug);

const describe = (b: MyBooking) =>
  `${b.service.name} on ${formatShortDate(b.start, b.shop?.timezone)}`;

export const bookingsApi = {
  calendarUrl: (b: MyBooking) =>
    `${config.apiBase}/api${shopPath(`/bookings/${b.id}/calendar.ics`, b.shop?.slug)}`,

  slots: (
    params: {
      serviceId: string;
      barberId: string;
      date: string;
      excludeBookingId?: string;
    },
    shop?: string,
  ) => {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v) as [string, string][],
    );
    // open is false when nobody works that day (closed, or the barber is away)
    return api.get<{ date: string; slots: Slot[]; open: boolean }>(
      shopPath(`/slots?${query}`, shop),
    );
  },

  // Booking needs a live check that the slot is still free, so it is online only
  // With a deposit the answer holds the address of the payment page
  create: (input: NewBooking) =>
    api.post<{ booking: MyBooking; checkoutUrl?: string }>(shopPath('/bookings'), input),
  // the same visit again every few weeks; times that are taken come back as skipped
  repeat: (b: MyBooking, everyWeeks: number, times: number) =>
    api.post<{ bookings: MyBooking[]; skipped: { start: string; reason: string }[] }>(
      shopPath(`/bookings/${b.id}/repeat`, b.shop?.slug),
      { everyWeeks, times },
    ),
  // back from the payment page: ask the server whether it was paid
  refreshPayment: (b: MyBooking) =>
    api
      .post<{ booking: MyBooking }>(shopPath(`/bookings/${b.id}/payment/refresh`, b.shop?.slug))
      .then((r) => r.booking),

  review: (b: MyBooking, rating: number, comment: string) =>
    api
      .post<{ booking: MyBooking }>(shopPath(`/bookings/${b.id}/review`, b.shop?.slug), {
        rating,
        ...(comment && { comment }),
      })
      .then((r) => r.booking),

  // the customer changes or removes their review, for 7 days after leaving it
  editReview: (b: MyBooking, rating: number, comment: string) =>
    api
      .put<{ booking: MyBooking }>(shopPath(`/bookings/${b.id}/review`, b.shop?.slug), {
        rating,
        ...(comment && { comment }),
      })
      .then((r) => r.booking),

  deleteReview: (b: MyBooking) =>
    api
      .delete<{ booking: MyBooking }>(shopPath(`/bookings/${b.id}/review`, b.shop?.slug))
      .then((r) => r.booking),

  // Upcoming bookings are copied into IndexedDB so the list still opens offline
  async mine(scope: 'upcoming' | 'past'): Promise<MyBooking[]> {
    try {
      const { bookings } = await api.get<{ bookings: MyBooking[] }>(`/me/bookings?scope=${scope}`);
      if (scope === 'upcoming') await saveUpcoming(bookings);
      return bookings;
    } catch (err) {
      if (err instanceof NetworkError && scope === 'upcoming') return getUpcoming();
      throw err;
    }
  },

  async reschedule(booking: MyBooking, start: string): Promise<ChangeResult> {
    try {
      const res = await api.put<{ booking: MyBooking }>(pathOf(booking), { start });
      return { queued: false, booking: res.booking };
    } catch (err) {
      if (!(err instanceof NetworkError)) throw err;
      await enqueue({
        method: 'PUT',
        path: pathOf(booking),
        body: { start },
        bookingId: booking.id,
        kind: 'reschedule',
        label: `Move ${describe(booking)} to ${formatShortDate(start)} ${formatTime(start)}`,
      });
      await requestBackgroundSync();
      return { queued: true };
    }
  },

  async cancel(booking: MyBooking): Promise<ChangeResult> {
    try {
      const res = await api.delete<{ booking: MyBooking }>(pathOf(booking));
      return { queued: false, booking: res.booking };
    } catch (err) {
      if (!(err instanceof NetworkError)) throw err;
      await enqueue({
        method: 'DELETE',
        path: pathOf(booking),
        bookingId: booking.id,
        kind: 'cancel',
        label: `Cancel ${describe(booking)}`,
      });
      await requestBackgroundSync();
      return { queued: true };
    }
  },
};
