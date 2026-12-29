import { Types } from 'mongoose';
import { BaseRepository } from './BaseRepository';
import { MembershipModel } from '../models/Membership';
import { FIRST_SHOP_SLUG, ShopModel, type IShop } from '../models/Shop';
import type { ShopInfo } from '../events/bookingEvents';

export type ShopSettingsChange = Partial<
  Pick<
    IShop,
    'openingHours' | 'slotStepMin' | 'depositAmount' | 'reminderLeadMin' | 'timezone' | 'loyalty'
  >
>;

export class ShopRepository extends BaseRepository<IShop> {
  constructor() {
    super(ShopModel);
  }

  findBySlug(slug: string) {
    return this.model.findOne({ slug });
  }

  findActive() {
    return this.model.find({ status: 'active' }).sort({ name: 1 });
  }

  // The bits of a shop that messages use. A booking always has a shop, but if it was
  // deleted the message still goes out, worded for the first shop.
  async info(shopId: string): Promise<ShopInfo> {
    const shop = Types.ObjectId.isValid(shopId)
      ? await this.model.findById(shopId).select('slug name timezone').lean()
      : null;
    return {
      slug: shop?.slug ?? FIRST_SHOP_SLUG,
      name: shop?.name ?? 'SnipSlot',
      timezone: shop?.timezone ?? 'Pacific/Auckland',
    };
  }

  async firstShopId() {
    const shop = await this.model.findOne({ slug: FIRST_SHOP_SLUG }).select('_id');
    return shop?._id;
  }

  updateSettings(shopId: Types.ObjectId, changes: ShopSettingsChange) {
    return this.model.findByIdAndUpdate(
      shopId,
      { $set: changes },
      { returnDocument: 'after', runValidators: true },
    );
  }

  async isOwner(shopId: string, userId: string) {
    return (await MembershipModel.exists({ shopId, user: userId })) !== null;
  }

  async ownerIds(shopId: Types.ObjectId | string) {
    const members = await MembershipModel.find({ shopId }).select('user');
    return members.map((m) => m.user.toString());
  }

  async ownedBy(userId: string) {
    const members = await MembershipModel.find({ user: userId }).select('shopId');
    return this.model.find({ _id: { $in: members.map((m) => m.shopId) } }).sort({ name: 1 });
  }

  setStatus(shopId: Types.ObjectId, status: IShop['status']) {
    return this.model.findByIdAndUpdate(shopId, { $set: { status } }, { returnDocument: 'after' });
  }

  // every shop with its owners, newest requests first, for the admin page
  async listWithOwners() {
    const shops = await this.model.find().sort({ status: 1, createdAt: -1 });
    const members = await MembershipModel.find({ shopId: { $in: shops.map((s) => s._id) } })
      .populate<{ user: { _id: Types.ObjectId; name: string; email: string } }>(
        'user',
        'name email',
      )
      .lean();
    return shops.map((shop) => ({
      slug: shop.slug,
      name: shop.name,
      status: shop.status,
      createdAt: shop.createdAt,
      owners: members
        .filter((m) => m.shopId.equals(shop._id) && m.user)
        .map((m) => ({ id: String(m.user._id), name: m.user.name, email: m.user.email })),
    }));
  }

  countShopsOwnedBy(userId: Types.ObjectId | string) {
    return MembershipModel.countDocuments({ user: userId });
  }

  async removeOwner(shopId: Types.ObjectId, userId: string) {
    const { deletedCount } = await MembershipModel.deleteOne({ shopId, user: userId });
    return deletedCount > 0;
  }

  addOwner(shopId: Types.ObjectId, userId: Types.ObjectId) {
    return MembershipModel.updateOne(
      { shopId, user: userId },
      { $setOnInsert: { role: 'owner' } },
      { upsert: true },
    );
  }
}
