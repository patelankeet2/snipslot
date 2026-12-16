import type { Role } from '../models/User';
import type { ShopDoc } from '../models/Shop';

declare global {
  namespace Express {
    interface Request {
      // set by requireAuth once the session token checks out
      user?: {
        id: string;
        email: string;
        name: string;
        role: Role;
      };
      // set by loadShop: the shop this request is about, and whether the user runs it
      shop?: ShopDoc;
      isShopOwner?: boolean;
      // set by requireShopStaff when a barber signs in: the barber they are in this shop
      staffBarberId?: string;
    }
  }
}

export {};
