import { DateTime } from 'luxon';
import { Types } from 'mongoose';
import type { TimeOffRepository } from '../repositories/TimeOffRepository';
import type { BarberRepository } from '../repositories/BarberRepository';
import type { BookingRepository } from '../repositories/BookingRepository';
import type { WaitlistService } from './WaitlistService';
import type { ShopDoc } from '../models/Shop';
import type { TimeOffCreateInput } from '../validators/timeOff.schemas';
import { AppError } from '../utils/AppError';
import { inShop } from '../utils/inShop';
import { logger } from '../utils/logger';

const MAX_DAYS = 92;

export class TimeOffService {
  constructor(
    private readonly timeOff: TimeOffRepository,
    private readonly barbers: BarberRepository,
    private readonly bookings: BookingRepository,
    private readonly waitlist: Pick<WaitlistService, 'timeFreed'>,
  ) {}

  // a barber who signs in (staffBarberId) sees their own time off and the shop's closed days
  async list(shop: ShopDoc, staffBarberId?: string) {
    const all = await this.timeOff.upcoming(shop._id);
    if (!staffBarberId) return all;
    return all.filter((t) => !t.barber || barberIdOf(t.barber) === staffBarberId);
  }

  // Saves the time off and lists the bookings already inside it, so the owner can
  // move or cancel them. They are not cancelled here: the owner decides, and the
  // customers hear about it the usual way.
  async add(shop: ShopDoc, input: TimeOffCreateInput, now = new Date(), staffBarberId?: string) {
    // a barber adds time off for themselves only, never for the whole shop
    if (staffBarberId) {
      if (input.barberId && input.barberId !== staffBarberId) {
        throw AppError.forbidden('You can only add your own time off');
      }
      input = { ...input, barberId: staffBarberId };
    }
    if (input.barberId) {
      const barber = await this.barbers.findById(input.barberId);
      if (!barber || !inShop(barber, shop)) throw AppError.notFound('Barber not found');
    }
    const zone = shop.timezone;
    const start = DateTime.fromISO(`${input.from}T${input.fromTime ?? '00:00'}`, { zone });
    const end = input.toTime
      ? DateTime.fromISO(`${input.to}T${input.toTime}`, { zone })
      : DateTime.fromISO(input.to, { zone }).plus({ days: 1 });

    if (end <= start) throw AppError.badRequest('The end must be after the start');
    if (end.toJSDate() <= now) throw AppError.badRequest('That time is already over');
    if (end.diff(start, 'days').days > MAX_DAYS) {
      throw AppError.badRequest('Time off can be at most 3 months at once');
    }

    const created = await this.timeOff.create({
      shopId: shop._id,
      barber: input.barberId ? new Types.ObjectId(input.barberId) : null,
      start: start.toJSDate(),
      end: end.toJSDate(),
      reason: input.reason || undefined,
    });
    const clashes = await this.bookings.findBookedInShop(
      shop._id,
      created.start,
      created.end,
      input.barberId,
    );
    return { timeOff: await this.timeOff.withBarber(created._id), clashes };
  }

  // The times are free again, so people waiting for those days are told
  async remove(shop: ShopDoc, id: string, now = new Date(), staffBarberId?: string) {
    if (staffBarberId) {
      const entry = await this.timeOff.findById(id);
      if (entry && (!entry.barber || String(entry.barber) !== staffBarberId)) {
        throw AppError.forbidden('Only the shop owner can remove this');
      }
    }
    const removed = await this.timeOff.removeInShop(shop._id, id);
    if (!removed) throw AppError.notFound('Time off not found');

    const barberIds = removed.barber
      ? [String(removed.barber)]
      : (await this.barbers.findActive(shop._id)).map((b) => b.id as string);
    const soon = new Date(now.getTime() + 60_000);
    let day = DateTime.fromJSDate(removed.start).setZone(shop.timezone);
    const last = DateTime.fromJSDate(removed.end).setZone(shop.timezone);
    const tells: Promise<unknown>[] = [];
    while (day < last) {
      // the part already past cannot be booked, so start from now
      const at = day.toJSDate() < soon ? soon : day.toJSDate();
      if (at < removed.end) {
        for (const barberId of barberIds) {
          tells.push(
            this.waitlist
              .timeFreed(String(shop._id), barberId, at, undefined, now)
              .catch((err) => logger.warn('Could not tell the waitlist', { err })),
          );
        }
      }
      day = day.startOf('day').plus({ days: 1 });
    }
    await Promise.all(tells);
  }
}

// the barber may be filled in with a name or still be a plain id
function barberIdOf(barber: unknown) {
  return String((barber as { _id?: unknown })._id ?? barber);
}
