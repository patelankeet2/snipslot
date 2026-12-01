import { BaseRepository } from './BaseRepository';
import { FIRST_SHOP_SLUG, ShopModel, type IShop } from '../models/Shop';

export class ShopRepository extends BaseRepository<IShop> {
  constructor() {
    super(ShopModel);
  }

  // The shop new services and barbers belong to while the app still has one shop.
  // Undefined until the data has been moved, which is fine: the migration fills it in later.
  async firstShopId() {
    const shop = await this.model.findOne({ slug: FIRST_SHOP_SLUG }).select('_id');
    return shop?._id;
  }
}
