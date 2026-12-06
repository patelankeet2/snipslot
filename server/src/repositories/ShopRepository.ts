import { Types } from 'mongoose';
import { BaseRepository } from './BaseRepository';
import { MembershipModel } from '../models/Membership';
import { FIRST_SHOP_SLUG, ShopModel, type IShop } from '../models/Shop';

export type ShopSettingsChange = Partial<
  Pick<IShop, 'openingHours' | 'slotStepMin' | 'depositAmount' | 'reminderLeadMin'>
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
      .populate<{ user: { name: string; email: string } }>('user', 'name email')
      .lean();
    return shops.map((shop) => ({
      slug: shop.slug,
      name: shop.name,
      status: shop.status,
      createdAt: shop.createdAt,
      owners: members
        .filter((m) => m.shopId.equals(shop._id) && m.user)
        .map((m) => ({ name: m.user.name, email: m.user.email })),
    }));
  }

  countShopsOwnedBy(userId: Types.ObjectId | string) {
    return MembershipModel.countDocuments({ user: userId });
  }

  addOwner(shopId: Types.ObjectId, userId: Types.ObjectId) {
    return MembershipModel.updateOne(
      { shopId, user: userId },
      { $setOnInsert: { role: 'owner' } },
      { upsert: true },
    );
  }
}
