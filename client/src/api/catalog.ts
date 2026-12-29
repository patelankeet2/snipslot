import { api, shopPath } from './client';
import type {
  Barber,
  Booking,
  BookingStatus,
  CustomerHistory,
  OpeningHours,
  Service,
  ShopSettings,
  Stats,
} from '../types';

export type ServiceInput = Pick<Service, 'name' | 'durationMin' | 'price'> & {
  description?: string;
  photoUrl?: string;
  active?: boolean;
};

export type BarberInput = Pick<Barber, 'name' | 'workingDays'> & {
  bio?: string;
  active?: boolean;
  photoUrl?: string;
};

// Everything here belongs to one shop: the one on screen, unless another is given
const all = (yes: boolean) => (yes ? '?all=true' : '');

export const servicesApi = {
  list: (everything = false, shop?: string) =>
    api
      .get<{ services: Service[] }>(shopPath(`/services${all(everything)}`, shop))
      .then((r) => r.services),
  create: (input: ServiceInput) =>
    api.post<{ service: Service }>(shopPath('/services'), input).then((r) => r.service),
  update: (id: string, input: Partial<ServiceInput>) =>
    api.put<{ service: Service }>(shopPath(`/services/${id}`), input).then((r) => r.service),
  remove: (id: string) => api.delete<{ archived: boolean }>(shopPath(`/services/${id}`)),
};

export interface BarberLogin {
  barberId: string;
  email: string;
  // false while the invite waits for them to sign in
  linked: boolean;
}

export const barbersApi = {
  // who can sign in as which barber, owner only
  logins: () =>
    api.get<{ logins: BarberLogin[] }>(shopPath('/barbers/logins')).then((r) => r.logins),
  invite: (id: string, email: string) =>
    api
      .put<{ login: BarberLogin }>(shopPath(`/barbers/${id}/login`), { email })
      .then((r) => r.login),
  removeLogin: (id: string) => api.delete<void>(shopPath(`/barbers/${id}/login`)),
  list: (everything = false, shop?: string) =>
    api
      .get<{ barbers: Barber[] }>(shopPath(`/barbers${all(everything)}`, shop))
      .then((r) => r.barbers),
  create: (input: BarberInput) =>
    api.post<{ barber: Barber }>(shopPath('/barbers'), input).then((r) => r.barber),
  update: (id: string, input: Partial<BarberInput>) =>
    api.put<{ barber: Barber }>(shopPath(`/barbers/${id}`), input).then((r) => r.barber),
  remove: (id: string) => api.delete<{ archived: boolean }>(shopPath(`/barbers/${id}`)),
};

export const settingsApi = {
  get: (shop?: string) =>
    api
      .get<{ settings: ShopSettings; paymentsEnabled?: boolean }>(shopPath('/settings', shop))
      .then((r) => ({ ...r.settings, paymentsEnabled: r.paymentsEnabled === true })),
  updateDeposit: (depositAmount: number) =>
    api.put<{ settings: ShopSettings }>(shopPath('/settings/deposit'), { depositAmount }),
  // false when the platform has not set up an email provider
  emailEnabled: () =>
    api.get<{ emailEnabled?: boolean }>('/shops').then((r) => r.emailEnabled === true),
  // every Nth visit free, 0 to pause the card
  updateLoyalty: (every: number) =>
    api.put<{ settings: ShopSettings }>(shopPath('/settings/loyalty'), { every }),
  updateTimezone: (timezone: string) =>
    api.put<{ settings: ShopSettings }>(shopPath('/settings/timezone'), { timezone }),
  updateHours: (openingHours: OpeningHours[]) =>
    api
      .put<{ settings: ShopSettings }>(shopPath('/settings/hours'), { openingHours })
      .then((r) => r.settings),
};

export interface GuestBookingInput {
  serviceId: string;
  barberId: string;
  start: string;
  name: string;
  phone?: string;
  email?: string;
  notes?: string;
}

export const scheduleApi = {
  // someone who rang or walked in; they need no account
  addGuest: (input: GuestBookingInput) =>
    api.post<{ booking: Booking }>(shopPath('/bookings/guest'), input).then((r) => r.booking),
  // the customer is told and gets any deposit back
  cancel: (id: string) =>
    api.delete<{ booking: Booking }>(shopPath(`/bookings/${id}`)).then((r) => r.booking),
  forDay: (date: string) =>
    // notes: the owner's note on each person, by booking id
    api.get<{
      date: string;
      timezone: string;
      bookings: Booking[];
      notes?: Record<string, string>;
    }>(shopPath(`/bookings/schedule?date=${encodeURIComponent(date)}`)),
  setStatus: (id: string, status: Extract<BookingStatus, 'completed' | 'no_show'>) =>
    api
      .patch<{ booking: Booking }>(shopPath(`/bookings/${id}/status`), { status })
      .then((r) => r.booking),
};

// the person behind a booking, for the owner only
export const customersApi = {
  history: (bookingId: string) =>
    api
      .get<{ customer: CustomerHistory }>(shopPath(`/customers/by-booking/${bookingId}`))
      .then((r) => r.customer),
  // an empty note takes it away
  saveNote: (bookingId: string, text: string) =>
    api
      .put<{ note: string | null }>(shopPath(`/customers/by-booking/${bookingId}/note`), { text })
      .then((r) => r.note),
};

export const statsApi = {
  overview: (days: number) =>
    api.get<{ stats: Stats }>(shopPath(`/stats?days=${days}`)).then((r) => r.stats),
};
