import type { ShopDoc } from '../models/Shop';
import type { BarberRepository } from '../repositories/BarberRepository';
import type { UserRepository } from '../repositories/UserRepository';
import type { EmailFactory } from '../notifications/EmailFactory';
import type { EmailService } from './EmailService';
import { AppError } from '../utils/AppError';
import { inShop } from '../utils/inShop';

// Barbers who sign in to see their own day. The owner invites one by email; the barber is
// linked to that Google account straight away if it exists, otherwise when they first sign in.
export class StaffService {
  constructor(
    private readonly barbers: BarberRepository,
    private readonly users: UserRepository,
    private readonly emails: EmailService,
    private readonly emailFactory: EmailFactory,
  ) {}

  async logins(shop: ShopDoc) {
    const barbers = await this.barbers.logins(shop._id);
    return barbers.map((b) => ({
      barberId: b.id,
      email: b.inviteEmail!,
      // false while the invite waits for them to sign in
      linked: Boolean(b.account),
    }));
  }

  async invite(shop: ShopDoc, barberId: string, email: string) {
    const barber = await this.barberIn(shop, barberId);
    const other = await this.barbers.findInviteInShop(shop._id, email);
    if (other && !other._id.equals(barber._id)) {
      throw AppError.conflict(`${email} already signs in as ${other.name}`);
    }
    const user = await this.users.findByEmail(email);
    await this.barbers.setLogin(barber._id, email, user?._id);
    // the invite is a courtesy; the link works whether or not the email arrives
    await this.emails
      .sendTo(email, user?.name ?? barber.name, (name) =>
        this.emailFactory.staffInvite(name, shop.name, email),
      )
      .catch(() => false);
    return { barberId: barber.id, email, linked: Boolean(user) };
  }

  async removeLogin(shop: ShopDoc, barberId: string) {
    const barber = await this.barberIn(shop, barberId);
    await this.barbers.clearLogin(barber._id);
  }

  private async barberIn(shop: ShopDoc, id: string) {
    const barber = await this.barbers.findById(id);
    if (!barber || !inShop(barber, shop)) throw AppError.notFound('Barber not found');
    return barber;
  }
}
