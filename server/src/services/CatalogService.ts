import type { ServiceRepository } from '../repositories/ServiceRepository';
import type { BookingRepository } from '../repositories/BookingRepository';
import type { ShopDoc } from '../models/Shop';
import { inShop } from '../utils/inShop';
import type { MediaService } from './MediaService';
import type { ServiceInput } from '../validators/service.schemas';
import { database } from '../config/db';
import { AppError } from '../utils/AppError';

// Business rules for the shop's service menu (haircuts, beard trims...)
export class CatalogService {
  constructor(
    private readonly services: ServiceRepository,
    private readonly bookings: BookingRepository,
    private readonly media: MediaService,
  ) {}

  // customers only see what can be booked, the owner can ask for everything
  list(shop: ShopDoc, includeInactive: boolean) {
    return includeInactive ? this.services.findAll(shop._id) : this.services.findActive(shop._id);
  }

  async get(shop: ShopDoc, id: string) {
    const service = await this.services.findById(id);
    if (!service || !inShop(service, shop)) throw AppError.notFound('Service not found');
    return service;
  }

  async create(shop: ShopDoc, input: ServiceInput) {
    this.assertOwnPhoto(input.photoUrl);
    return this.services.create({ ...input, shopId: shop._id });
  }

  async update(shop: ShopDoc, id: string, changes: Partial<ServiceInput>) {
    this.assertOwnPhoto(changes.photoUrl);
    const before = await this.get(shop, id);

    const service = await this.services.updateById(id, changes);
    if (!service) throw AppError.notFound('Service not found');

    // the photo was swapped or removed, so the old file is no longer needed
    if (changes.photoUrl !== undefined && before.photoUrl !== changes.photoUrl) {
      void this.media.deletePhoto(before.photoUrl);
    }
    return service;
  }

  // A service that already has bookings is archived instead of deleted,
  // otherwise those bookings would point at nothing.
  async remove(shop: ShopDoc, id: string) {
    const service = await this.get(shop, id);
    if (!service.active) return { archived: true };

    // held like a booking does, so nobody can book it in between
    const archived = await database.transaction(async (session) => {
      if (!(await this.services.lockForBooking(id, session))) {
        throw AppError.conflict('This service was just changed. Please refresh.');
      }
      if ((await this.bookings.count({ service: service._id }, session)) > 0) {
        await this.services.updateById(id, { active: false }, session);
        return true;
      }
      await this.services.deleteById(id, session);
      return false;
    });

    if (!archived) void this.media.deletePhoto(service.photoUrl);
    return { archived };
  }

  // only accept photos that were uploaded through our own upload endpoint
  private assertOwnPhoto(url?: string) {
    if (url && !this.media.isOurPhoto(url)) {
      throw AppError.badRequest('Upload the photo through the app first');
    }
  }
}
