import { DateTime } from 'luxon';
import type { WaitlistRepository, WaitlistKey } from '../repositories/WaitlistRepository';
import type { SettingsRepository } from '../repositories/SettingsRepository';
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
    private readonly settings: SettingsRepository,
    private readonly bookings: BookingService,
    private readonly push: PushService,
    private readonly emails: EmailService,
    private readonly emailFactory: EmailFactory,
  ) {}

  async join(key: WaitlistKey) {
    const { timezone } = await this.settings.get();
    const today = todayIn(timezone);
    const last = DateTime.fromISO(today).plus({ days: MAX_DAYS_AHEAD }).toISODate()!;
    if (key.date < today || key.date > last) {
      throw AppError.badRequest('Pick a day in the next two months');
    }

    const day = await this.bookings.getFreeSlots(key.serviceId, key.barberId, key.date);
    if (!day.open) throw AppError.badRequest('There are no appointments on that day');
    if (day.slots.length > 0) {
      throw AppError.conflict('There are free times on that day, you can book one now');
    }

    const mine = await this.waitlist.findForCustomer(key.customerId);
    if (mine.length >= MAX_ENTRIES) {
      throw AppError.conflict(`You can wait for up to ${MAX_ENTRIES} days at a time`);
    }
    return this.waitlist.join(key, dayRange(key.date, timezone).end, day.barber.shopId);
  }

  listFor(customerId: string) {
    return this.waitlist.findForCustomer(customerId);
  }

  async leave(entryId: string, customerId: string) {
    if (!(await this.waitlist.leave(entryId, customerId))) {
      throw AppError.notFound('You are not on that waitlist');
    }
  }

  // They found a time on that day, so they are not waiting for it any more
  async stopWaiting(customerId: string, barberId: string, start: Date) {
    await this.waitlist.leaveDay(customerId, barberId, await this.dayOf(start));
  }

  // A booking went away. Everyone waiting for that day is told at once and the first
  // to book gets the time, which is fairer than holding it for someone who may be asleep.
  async timeFreed(barberId: string, start: Date, causedBy?: string, now = new Date()) {
    if (start <= now) return 0;
    const date = await this.dayOf(start);
    const waiting = await this.waitlist.findWaiting(barberId, date);
    let told = 0;

    for (const entry of waiting) {
      const customerId = entry.customer.toString();
      if (customerId === causedBy) continue;

      const service = entry.service as unknown as Named;
      const barber = entry.barber as unknown as Named;
      // a short gap may still be too small for a long service
      const fits = await this.bookings
        .getFreeSlots(String(service._id), barberId, date)
        .then((day) => day.slots.length > 0)
        .catch(() => false); // service or barber has been removed
      if (!fits) continue;

      const notSince = new Date(now.getTime() - QUIET_MINUTES * 60_000);
      if (!(await this.waitlist.claimNotify(entry.id, now, notSince))) continue;

      // one person's failed message must not stop the others
      try {
        await this.tell(customerId, entry.id, service.name!, barber.name!, date);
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
      .sendToUser(customerId, { title, body: message, url: '/book', tag: `waitlist-${entryId}` })
      .then((result) => result.sent)
      .catch(() => 0);
    if (sent === 0) {
      await this.emails.send(customerId, (name) =>
        this.emailFactory.waitlist(name, title, message),
      );
    }
  }

  private async dayOf(start: Date) {
    const { timezone } = await this.settings.get();
    return DateTime.fromJSDate(start).setZone(timezone).toISODate()!;
  }
}
