import type { UserRepository } from '../repositories/UserRepository';
import type { ShopRepository } from '../repositories/ShopRepository';
import type { BarberRepository } from '../repositories/BarberRepository';
import type { TokenVerifier } from './GoogleTokenVerifier';
import type { Role, UserDoc } from '../models/User';
import type { Types } from 'mongoose';
import { signSessionToken } from '../utils/jwt';
import { AppError } from '../utils/AppError';

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly verifier: TokenVerifier,
    private readonly ownerEmails: string[],
    private readonly shops: ShopRepository,
    private readonly barbers?: BarberRepository,
  ) {}

  // People on the owner list in .env run the first shop, as before there were several.
  // Anyone who runs at least one shop is an owner; the shop checks decide which one.
  private async roleFor(userId: Types.ObjectId, email: string): Promise<Role> {
    const firstShop = await this.shops.firstShopId();
    if (firstShop && this.ownerEmails.includes(email.toLowerCase())) {
      await this.shops.addOwner(firstShop, userId);
    }
    return (await this.shops.countShopsOwnedBy(userId)) > 0 ? 'owner' : 'customer';
  }

  async loginWithGoogle(idToken: string): Promise<{ user: UserDoc; token: string }> {
    const profile = await this.verifier.verify(idToken);
    let user = await this.users.findByGoogleId(profile.googleId);
    if (user) {
      user.set({ name: profile.name, picture: profile.picture, email: profile.email });
    } else {
      user = await this.users.create({ ...profile, role: 'customer' });
    }
    user.set({ role: await this.roleFor(user._id, profile.email), lastLoginAt: new Date() });
    await user.save();
    // a barber the owner invited by this email can now see their day
    await this.barbers?.linkInvites(user._id, user.email);

    const token = signSessionToken({ sub: user.id, role: user.role });
    return { user, token };
  }

  async updateProfile(id: string, changes: { emailUpdates: boolean }) {
    const user = await this.users.updateById(id, changes);
    if (!user) throw AppError.unauthorized('Your account no longer exists');
    return user;
  }

  async getUser(id: string) {
    const user = await this.users.findById(id);
    if (!user) throw AppError.unauthorized('Your account no longer exists');
    return user;
  }
}
