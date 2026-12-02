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
    }
  }
}

export {};
