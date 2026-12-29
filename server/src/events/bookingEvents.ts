import { EventEmitter } from 'events';
import type { IPayment } from '../models/Booking';

// Observer pattern: the booking service only announces what happened.
// Whoever cares (push notifications today, maybe email or analytics later)
// subscribes here, so adding a new reaction never touches the booking code.

export interface BookingEventData {
  shopId: string;
  bookingId: string;
  // missing for a guest the owner booked, who has no account
  customerId?: string;
  customerName: string;
  // where a guest's emails go, when they gave one
  guestEmail?: string;
  serviceName: string;
  barberId: string;
  barberName: string;
  start: Date;
  end: Date;
  updatedAt: Date;
  deposit?: { amount: number; status: IPayment['status'] };
  // the free visit of a full loyalty card
  free?: boolean;
  // who triggered it, so we do not notify people about their own actions
  actorRole: 'customer' | 'owner' | 'system';
}

export interface BookingEvents {
  'booking.created': BookingEventData;
  'booking.rescheduled': BookingEventData & { previousStart: Date; previousBarberId: string };
  'booking.cancelled': BookingEventData;
  'booking.reminder': BookingEventData;
  // a held time that was never paid for; not a booking, so nobody is told it was cancelled
  'booking.released': BookingEventData;
  // the owner marked the visit as done, so the customer can be asked how it went
  'booking.completed': BookingEventData;
}

export type BookingEventName = keyof BookingEvents;

// What a message needs to know about the shop: where its pages are, its name and its clock
export interface ShopInfo {
  slug: string;
  name: string;
  timezone: string;
}

export interface ShopLookup {
  info(shopId: string): Promise<ShopInfo>;
}

// the events people get a message about
export type MessageEventName = Exclude<BookingEventName, 'booking.released' | 'booking.completed'>;

// A thin typed wrapper so emit / on both check the event name and its data
class BookingEventBus {
  private readonly emitter = new EventEmitter();

  emit<K extends BookingEventName>(event: K, data: BookingEvents[K]) {
    this.emitter.emit(event, data);
  }

  on<K extends BookingEventName>(
    event: K,
    listener: (data: BookingEvents[K]) => void | Promise<void>,
  ) {
    this.emitter.on(event, listener);
  }

  removeAllListeners() {
    this.emitter.removeAllListeners();
  }
}

export const bookingEvents = new BookingEventBus();
