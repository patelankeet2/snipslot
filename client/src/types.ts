export type Role = 'customer' | 'owner';

export interface ShopSummary {
  slug: string;
  name: string;
  status: 'pending' | 'active' | 'suspended';
  timezone?: string;
  rating?: Rating | null;
}

export interface Rating {
  average: number;
  count: number;
}

// a review as other customers see it; the owner also gets hidden and the full name
export interface ShopReview {
  id: string;
  rating: number;
  comment?: string;
  createdAt: string;
  edited: boolean;
  reply?: { text: string; createdAt: string };
  barber: { id: string; name: string };
  service: string;
  customer: string;
  hidden?: boolean;
  // the owner only: an older comment that customers do not see
  commentPrivate?: boolean;
}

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
  rating?: { average: number; count: number } | null;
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
  depositAmount?: number;
  // every Nth visit free; every 0 means the card is paused
  loyalty?: { every: number; since: string };
  // false when the shop has not set up payments
  paymentsEnabled?: boolean;
}

export interface Payment {
  status: 'pending' | 'expired' | 'paid' | 'kept' | 'refund_pending' | 'refunded' | 'refund_failed';
  amount: number;
  checkoutUrl?: string;
  movedLate?: boolean;
}

export type BookingStatus = 'booked' | 'cancelled' | 'completed' | 'no_show';

// bookings come back with the related records filled in
// someone the owner booked on the phone or at the door; they have no account
export interface Guest {
  name: string;
  phone?: string;
  email?: string;
}

export interface Booking {
  id: string;
  // a booking has either a customer with an account or a guest
  customer?: Pick<User, 'id' | 'name' | 'email' | 'picture'>;
  guest?: Guest;
  barber: Pick<Barber, 'id' | 'name'>;
  service: Pick<Service, 'id' | 'name' | 'durationMin'>;
  start: string;
  end: string;
  status: BookingStatus;
  priceAtBooking: number;
  // the free visit of a full loyalty card
  loyaltyFree?: boolean;
  notes?: string;
  review?: { rating: number; comment?: string; createdAt?: string; updatedAt?: string };
  payment?: Payment;
}

// the owner's view of the person behind a booking
export interface CustomerHistory {
  name: string;
  email?: string;
  phone?: string;
  guest: boolean;
  canKeepNote: boolean;
  since: string;
  counts: { completed: number; noShow: number; cancelled: number; upcoming: number };
  spent: number;
  visits: {
    id: string;
    start: string;
    status: BookingStatus;
    price: number;
    service: string;
    barber: string;
  }[];
  note: string | null;
}

// a customer's loyalty card at one shop
export type LoyaltyCard =
  | { enabled: false }
  | {
      enabled: true;
      every: number;
      stamps: number;
      // the next booking here is free
      freeNext: boolean;
      // when the free visit is already booked
      freeBooked: string | null;
    };

export interface WaitlistEntry {
  id: string;
  shop?: Pick<ShopSummary, 'slug' | 'name' | 'timezone' | 'status'>;
  date: string;
  barber: Pick<Barber, 'id' | 'name'>;
  service: Pick<Service, 'id' | 'name'>;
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

export interface ReviewFigure {
  id: string;
  rating: number;
  comment?: string;
  customer: string;
  barber: string;
  service: string;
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
  reviews: ReviewFigure[];
  services: RankedFigure[];
  barbers: RankedFigure[];
}

// a customer's own booking: the customer field is left out because it is always them
export type MyBooking = Omit<Booking, 'customer'> & {
  shop?: Pick<ShopSummary, 'slug' | 'name' | 'timezone' | 'status'>;
};

// a barber away, or the whole shop closed when there is no barber
export interface TimeOff {
  id: string;
  barber: Pick<Barber, 'id' | 'name'> | null;
  start: string;
  end: string;
  reason?: string;
}
