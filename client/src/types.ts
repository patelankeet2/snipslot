export type Role = 'customer' | 'owner';

export interface User {
  id: string;
  email: string;
  name: string;
  picture?: string;
  role: Role;
  emailUpdates?: boolean;
}

export interface Service {
  id: string;
  name: string;
  description?: string;
  durationMin: number;
  price: number;
  photoUrl?: string;
  active: boolean;
}

export interface Barber {
  id: string;
  name: string;
  bio?: string;
  photoUrl?: string;
  workingDays: number[]; // 0 = Sunday
  active: boolean;
}

export interface OpeningHours {
  day: number;
  open: string;
  close: string;
  closed: boolean;
}

export interface ShopSettings {
  shopName: string;
  timezone: string;
  slotStepMin: number;
  reminderLeadMin: number;
  openingHours: OpeningHours[];
}

export type BookingStatus = 'booked' | 'cancelled' | 'completed' | 'no_show';

// bookings come back with the related records filled in
export interface Booking {
  id: string;
  customer: Pick<User, 'id' | 'name' | 'email' | 'picture'>;
  barber: Pick<Barber, 'id' | 'name'>;
  service: Pick<Service, 'id' | 'name' | 'durationMin'>;
  start: string;
  end: string;
  status: BookingStatus;
  priceAtBooking: number;
  notes?: string;
}

// ---------- owner dashboard ----------

export interface PeriodTotals {
  revenue: number;
  completed: number;
  noShow: number;
  cancelled: number;
  noShowRate: number | null;
}

export interface DayFigure {
  date: string;
  revenue: number;
  completed: number;
}

export interface HourFigure {
  weekday: number; // 0 = Sunday
  hour: number;
  count: number;
}

export interface RankedFigure {
  id: string;
  name: string;
  count: number;
  revenue: number;
}

export interface Stats {
  days: number;
  from: string;
  to: string;
  current: PeriodTotals;
  previous: PeriodTotals;
  unmarked: number;
  daily: DayFigure[];
  hours: HourFigure[];
  services: RankedFigure[];
  barbers: RankedFigure[];
}

// a customer's own booking: the customer field is left out because it is always them
export type MyBooking = Omit<Booking, 'customer'>;
