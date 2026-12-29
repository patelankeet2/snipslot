import type { ShopDoc } from '../models/Shop';
import type { ShopRepository } from '../repositories/ShopRepository';
import type { HoursInput } from '../validators/settings.schemas';
import { AppError } from '../utils/AppError';

// The settings of one shop: opening hours, slot length and deposit
export class SettingsService {
  constructor(private readonly shops: ShopRepository) {}

  // the shape the app has always received
  view(shop: ShopDoc) {
    return { ...shop.toJSON(), shopName: shop.name };
  }

  updateDeposit(shop: ShopDoc, depositAmount: number) {
    return this.save(shop, { depositAmount });
  }

  // the start date stays when the number changes or the card is paused, so stamps are kept
  updateLoyalty(shop: ShopDoc, every: number) {
    return this.save(shop, { loyalty: { every, since: shop.loyalty?.since ?? new Date() } });
  }

  updateTimezone(shop: ShopDoc, timezone: string) {
    return this.save(shop, { timezone });
  }

  updateHours(shop: ShopDoc, { openingHours, slotStepMin }: HoursInput) {
    // keep the days in Sunday to Saturday order however the client sent them
    const sorted = [...openingHours].sort((a, b) => a.day - b.day);
    return this.save(shop, { openingHours: sorted, ...(slotStepMin ? { slotStepMin } : {}) });
  }

  private async save(shop: ShopDoc, changes: Parameters<ShopRepository['updateSettings']>[1]) {
    const saved = await this.shops.updateSettings(shop._id, changes);
    if (!saved) throw AppError.notFound('Shop not found');
    return saved;
  }
}
