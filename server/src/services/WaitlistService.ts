import { DateTime } from 'luxon';
import type { WaitlistRepository, WaitlistKey } from '../repositories/WaitlistRepository';
import type { ShopRepository } from '../repositories/ShopRepository';
import type { ShopDoc } from '../models/Shop';
import type { EmailFactory } from '../notifications/EmailFactory';
import type { BookingService } from './BookingService';
import type { EmailService } from './EmailService';
import type { PushService } from './PushService';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';
import { dayRange, todayIn } from '../utils/time';

const MAX_ENTRIES = 10;
const MAX_DAYS_AHEAD = 60;
const QUIET_MINUTES = 10;

type Named = { _id: unknown; name?: string };

export class WaitlistService {
  constructor(
    private readonly waitlist: WaitlistRepository,
    private readonly shops: ShopRepository,
    private readonly bookings: BookingService,
    private readonly push: PushService,
    private readonly emails: EmailService,
    private readonly emailFactory: EmailFactory,
  ) {}

  async join(shop: ShopDoc, key: WaitlistKey) {
    const { timezone } = shop;
    const today = todayIn(timezone);
    const last = DateTime.fromISO(today).plus({ days: MAX_DAYS_AHEAD }).toISODate()!;
    if (key.date < today || key.date > last) {
      throw AppError.badRequest('Pick a day in the next two months');
    }

    const day = await this.bookings.getFreeSlots(shop, key.serviceId, key.barberId, key.date);
    if (!day.open) throw AppError.badRequest('There are no appointments on that day');
    if (day.slots.length > 0) {
      throw AppError.conflict('There are free times on that day, you can book one now');
    }

    const mine = await this.waitlist.findForCustomer(shop._id, key.customerId);
    if (mine.length >= MAX_ENTRIES) {
      throw AppError.conflict(`You can wait for up to ${MAX_ENTRIES} days at a time`);
    }
    return this.waitlist.join(key, dayRange(key.date, timezone).end, shop._id);
  }

  listFor(shop: ShopDoc, customerId: string) {
    return this.waitlist.findForCustomer(shop._id, customerId);
  }

  async leave(shop: ShopDoc, entryId: string, customerId: string) {
    if (!(await this.waitlist.leave(shop._id, entryId, customerId))) {
      throw AppError.notFound('You are not on that waitlist');
    }
  }

  // They found a time on that day, so they are not waiting for it any more
  async stopWaiting(shopId: string, customerId: string, barberId: string, start: Date) {
    const shop = await this.shops.findById(shopId);
    if (shop) await this.waitlist.leaveDay(customerId, barberId, this.dayOf(start, shop));
  }

  // A booking went away. Everyone waiting for that day is told at once and the first
  // to book gets the time, which is fairer than holding it for someone who may be asleep.
  async timeFreed(
    shopId: string,
    barberId: string,
    start: Date,
    causedBy?: string,
    now = new Date(),
  ) {
    const shop = await this.shops.findById(shopId);
    // nobody can book at a closed shop, so there is nothing to tell them
    if (!shop || shop.status !== 'active' || start <= now) return 0;
    const date = this.dayOf(start, shop);
    const waiting = await this.waitlist.findWaiting(barberId, date);
    let told = 0;

    for (const entry of waiting) {
      const customerId = entry.customer.toString();
      if (customerId === causedBy) continue;

      const service = entry.service as unknown as Named;
      const barber = entry.barber as unknown as Named;
      // a short gap may still be too small for a long service
      const fits = await this.bookings
        .getFreeSlots(shop, String(service._id), barberId, date)
        .then((day) => day.slots.length > 0)
        .catch(() => false); // service or barber has been removed
      if (!fits) continue;

      const notSince = new Date(now.getTime() - QUIET_MINUTES * 60_000);
      if (!(await this.waitlist.claimNotify(entry.id, now, notSince))) continue;

      // one person's failed message must not stop the others
      try {
        await this.tell(shop, customerId, entry.id, service.name!, barber.name!, date);
        told++;
      } catch (err) {
        logger.warn('Waitlist message failed', {
          entry: entry.id,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return told;
  }

  private async tell(
    shop: ShopDoc,
    customerId: string,
    entryId: string,
    service: string,
    barber: string,
    date: string,
  ) {
    const day = DateTime.fromISO(date).setLocale('en-NZ').toFormat('cccc d LLLL');
    const message = `${service} with ${barber} on ${day}. Book soon, others may be waiting too.`;
    const title = 'A time has opened up';

    const sent = await this.push
      .sendToUser(customerId, {
        title,
        body: message,
        url: `/s/${shop.slug}/book`,
        tag: `waitlist-${entryId}`,
      })
      .then((result) => result.sent)
      .catch(() => 0);
    if (sent === 0) {
      await this.emails.send(customerId, (name) =>
        this.emailFactory.waitlist(name, title, message, `/s/${shop.slug}/book`),
      );
    }
  }

  private dayOf(start: Date, shop: ShopDoc) {
    return DateTime.fromJSDate(start).setZone(shop.timezone).toISODate()!;
  }
}
