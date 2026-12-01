import type { BarberRepository } from '../repositories/BarberRepository';
import type { BookingRepository } from '../repositories/BookingRepository';
import type { BarberInput } from '../validators/barber.schemas';
import type { ShopRepository } from '../repositories/ShopRepository';
import type { MediaService } from './MediaService';
import { database } from '../config/db';
import { AppError } from '../utils/AppError';

export class BarberService {
  constructor(
    private readonly barbers: BarberRepository,
    private readonly bookings: BookingRepository,
    private readonly media: MediaService,
    private readonly shops: ShopRepository,
  ) {}

  list(includeInactive: boolean) {
    return includeInactive ? this.barbers.findAll() : this.barbers.findActive();
  }

  // the list as JSON, with each barber's average rating added
  async listWithRatings(includeInactive: boolean) {
    const [barbers, ratings] = await Promise.all([
      this.list(includeInactive),
      this.bookings.ratings(),
    ]);
    return barbers.map((b) => ({ ...b.toJSON(), rating: ratings.get(b.id) ?? null }));
  }

  async get(id: string) {
    const barber = await this.barbers.findById(id);
    if (!barber) throw AppError.notFound('Barber not found');
    return barber;
  }

  async create(input: BarberInput) {
    this.assertOwnPhoto(input.photoUrl);
    return this.barbers.create({ ...input, shopId: await this.shops.firstShopId() });
  }

  async update(id: string, changes: Partial<BarberInput>) {
    this.assertOwnPhoto(changes.photoUrl);
    const before = await this.get(id);

    const barber = await this.barbers.updateById(id, changes);
    if (!barber) throw AppError.notFound('Barber not found');

    // new or removed photo: clean up the old file in S3
    if (changes.photoUrl !== undefined && before.photoUrl !== changes.photoUrl) {
      void this.media.deletePhoto(before.photoUrl);
    }
    return barber;
  }

  // Do not leave customers with a booking for a barber who has gone
  async remove(id: string) {
    const barber = await this.get(id);
    if (!barber.active) return { archived: true };

    // Holding the barber like a booking does, so nobody can book them in between
    const archived = await database.transaction(async (session) => {
      if (!(await this.barbers.lockForBooking(id, session))) {
        throw AppError.conflict('This barber was just changed. Please refresh.');
      }
      const upcoming = await this.bookings.count(
        { barber: barber._id, status: 'booked', start: { $gte: new Date() } },
        session,
      );
      if (upcoming > 0) {
        throw AppError.conflict(
          `${barber.name} still has ${upcoming} upcoming booking(s). Move or cancel them first.`,
        );
      }

      if ((await this.bookings.count({ barber: barber._id }, session)) > 0) {
        await this.barbers.updateById(id, { active: false }, session);
        return true;
      }
      await this.barbers.deleteById(id, session);
      return false;
    });

    if (!archived) void this.media.deletePhoto(barber.photoUrl);
    return { archived };
  }

  // only accept photos that were uploaded through our own upload endpoint
  private assertOwnPhoto(url?: string) {
    if (url && !this.media.isOurPhoto(url)) {
      throw AppError.badRequest('Upload the photo through the app first');
    }
  }
}
