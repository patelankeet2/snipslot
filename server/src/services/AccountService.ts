import type { BarberRepository } from '../repositories/BarberRepository';
import type { BookingRepository } from '../repositories/BookingRepository';
import type { CustomerNoteRepository } from '../repositories/CustomerNoteRepository';
import type { PushSubscriptionRepository } from '../repositories/PushSubscriptionRepository';
import type { ShopRepository } from '../repositories/ShopRepository';
import type { UserRepository } from '../repositories/UserRepository';
import type { WaitlistRepository } from '../repositories/WaitlistRepository';
import type { BookingService } from './BookingService';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';

type Named = { _id?: unknown; name?: string };
const nameOf = (ref: unknown) => (ref as Named | null)?.name ?? 'Removed';

// The person's own data: a copy to take away, and a way to leave for good.
// New Zealand's Privacy Act gives people the right to see what is held about them.
export class AccountService {
  constructor(
    private readonly users: UserRepository,
    private readonly bookings: BookingRepository,
    private readonly waitlist: WaitlistRepository,
    private readonly devices: PushSubscriptionRepository,
    private readonly notes: CustomerNoteRepository,
    private readonly shops: ShopRepository,
    private readonly bookingService: BookingService,
    private readonly barbers: BarberRepository,
  ) {}

  async export(userId: string) {
    const user = await this.userOrGone(userId);
    const [bookings, waitlist, devices, notes, owned, staffOf] = await Promise.all([
      this.bookings.allAbout(userId, user.email),
      this.waitlist.allFor(userId),
      this.devices.devicesOf(userId),
      this.notes.allAbout(userId, user.email),
      this.shops.ownedBy(userId),
      this.barbers.staffOf(userId),
    ]);

    return {
      exportedAt: new Date(),
      profile: {
        name: user.name,
        email: user.email,
        picture: user.picture,
        emailUpdates: user.emailUpdates !== false,
        joined: user.createdAt,
        lastSignIn: user.lastLoginAt,
      },
      bookings: bookings.map((b) => ({
        shop: nameOf(b.shopId),
        service: nameOf(b.service),
        barber: nameOf(b.barber),
        start: b.start,
        end: b.end,
        status: b.status,
        price: b.priceAtBooking,
        // booked for them by the shop, on the phone or at the door
        bookedByShop: Boolean(b.guest),
        ...(b.guest?.phone && { phone: b.guest.phone }),
        ...(b.notes && { notes: b.notes }),
        ...(b.payment && { deposit: { amount: b.payment.amount, status: b.payment.status } }),
        ...(b.review && {
          review: {
            rating: b.review.rating,
            comment: b.review.comment,
            createdAt: b.review.createdAt,
            reply: b.review.reply?.text,
          },
        }),
      })),
      waitlist: waitlist.map((w) => ({
        shop: nameOf(w.shopId),
        date: w.date,
        service: nameOf(w.service),
        barber: nameOf(w.barber),
      })),
      notificationDevices: devices.map((d) => ({ device: d.userAgent, added: d.createdAt })),
      // what each shop wrote down about them, eg how they like their cut
      shopNotes: notes.map((n) => ({
        shop: nameOf(n.shopId),
        note: n.text,
        updatedAt: n.updatedAt,
      })),
      shopsYouRun: owned.map((s) => s.name),
      barberAt: staffOf.map((b) => ({ shop: nameOf(b.shopId), as: b.name })),
    };
  }

  // Upcoming bookings are cancelled the usual way, so the shop knows and the deposit rules
  // apply. Past visits stay for the shop's figures, with nothing left that names the person.
  async remove(userId: string) {
    const user = await this.userOrGone(userId);
    if ((await this.shops.countShopsOwnedBy(userId)) > 0) {
      throw AppError.conflict(
        'You run a shop. Ask for it to be closed or handed to someone else first.',
      );
    }

    // a page at a time until none are left; one that cannot be cancelled is not tried twice
    const actor = { id: userId, owner: false };
    const tried = new Set<string>();
    for (;;) {
      const next = (await this.bookings.findForCustomerEverywhere(userId, 'upcoming')).filter(
        (b) => !tried.has(b.id),
      );
      if (next.length === 0) break;
      for (const booking of next) {
        tried.add(booking.id);
        const shop = await this.shops.findById(String((booking.shopId as Named | null)?._id));
        if (!shop) continue;
        try {
          await this.bookingService.cancel(shop, booking.id, actor);
        } catch (err) {
          // one that is under way now cannot be cancelled; it is made anonymous below
          if (!(err instanceof AppError)) throw err;
        }
      }
    }

    await this.bookings.forgetPerson(userId, user.email);
    await Promise.all([
      this.waitlist.removeAllFor(userId),
      this.devices.removeAllFor(userId),
      this.notes.removeAllAbout(userId, user.email),
      this.barbers.forgetAccount(userId),
    ]);
    await this.users.deleteById(userId);
    logger.info('Account deleted');
  }

  private async userOrGone(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw AppError.unauthorized('Your account no longer exists');
    return user;
  }
}
