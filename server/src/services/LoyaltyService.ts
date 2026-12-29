import type { ShopDoc } from '../models/Shop';
import type { BookingRepository } from '../repositories/BookingRepository';

// "Every 10th visit free". Each completed visit since the card started is a stamp. With
// every - 1 stamps, the next booking is free; once that visit is done the card starts again.
// Worked out from the bookings each time, so a cancelled or missed free visit simply
// leaves the reward there to use.
export class LoyaltyService {
  constructor(private readonly bookings: BookingRepository) {}

  async status(shop: ShopDoc, customerId: string, now = new Date()) {
    const every = shop.loyalty?.every ?? 0;
    if (!every || !shop.loyalty) return { enabled: false as const };

    const [{ paid, used }, upcoming] = await Promise.all([
      this.bookings.loyaltyCounts(shop._id, customerId, shop.loyalty.since),
      this.bookings.findUpcomingFree(shop._id, customerId, now),
    ]);
    // a lower number of visits later can leave more stamps than one card holds
    const stamps = Math.min(Math.max(0, paid - used), every - 1);
    return {
      enabled: true as const,
      every,
      stamps,
      // the next booking here is free
      freeNext: stamps >= every - 1 && !upcoming,
      // the free visit is already booked, for this time
      freeBooked: upcoming ? upcoming.start : null,
    };
  }

  // what a new booking costs, given the customer's card
  async priceFor(shop: ShopDoc, customerId: string, price: number) {
    const card = await this.status(shop, customerId);
    if (!card.enabled || !card.freeNext) return { price };
    return { price: 0, loyaltyFree: true, loyaltyEvery: card.every };
  }
}
