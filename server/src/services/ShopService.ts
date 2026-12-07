import { Types } from 'mongoose';
import type { ShopRepository } from '../repositories/ShopRepository';
import type { UserRepository } from '../repositories/UserRepository';
import type { EmailFactory } from '../notifications/EmailFactory';
import type { EmailService } from './EmailService';
import type { PushService } from './PushService';
import { FIRST_SHOP_SLUG, type IShop } from '../models/Shop';
import { DEFAULT_OPENING_HOURS } from '../repositories/SettingsRepository';
import { AppError } from '../utils/AppError';
import { logger } from '../utils/logger';

const MAX_SHOPS = 3;

const isDuplicateKey = (err: unknown) =>
  typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;

// Opening new shops: anyone can ask, a platform admin decides
export class ShopService {
  constructor(
    private readonly shops: ShopRepository,
    private readonly users: UserRepository,
    private readonly push: PushService,
    private readonly emails: EmailService,
    private readonly emailFactory: EmailFactory,
    private readonly adminEmails: string[],
  ) {}

  isAdmin(email: string) {
    return this.adminEmails.includes(email.toLowerCase());
  }

  // The shop starts closed to customers. The person asking runs it straight away,
  // so it can be set up (menu, barbers, hours) while it waits for approval.
  async request(userId: string, input: { name: string; slug: string }) {
    const owned = await this.shops.ownedBy(userId);
    if (owned.some((s) => s.status === 'pending')) {
      throw AppError.conflict('You already have a shop waiting for approval');
    }
    if (owned.length >= MAX_SHOPS) {
      throw AppError.conflict(`You can run up to ${MAX_SHOPS} shops`);
    }

    let shop;
    try {
      shop = await this.shops.create({
        ...input,
        status: 'pending',
        depositsAllowed: false,
        openingHours: DEFAULT_OPENING_HOURS,
      });
    } catch (err) {
      if (isDuplicateKey(err)) throw AppError.conflict('That web address is taken, try another');
      throw err;
    }
    await this.shops.addOwner(shop._id, new Types.ObjectId(userId));
    await this.users.updateById(userId, { role: 'owner' });
    logger.info('Shop requested', { slug: shop.slug });
    return shop;
  }

  async listAll() {
    return this.shops.listWithOwners();
  }

  async setStatus(slug: string, status: IShop['status']) {
    // the shop the platform started with keeps running whatever happens
    if (slug === FIRST_SHOP_SLUG && status !== 'active') {
      throw AppError.badRequest('The first shop cannot be closed');
    }
    const before = await this.shops.findBySlug(slug);
    if (!before) throw AppError.notFound('Shop not found');
    const shop = await this.shops.setStatus(before._id, status);
    if (before.status !== 'active' && status === 'active') await this.tellOwners(shop!);
    logger.info('Shop status changed', { slug, status });
    return shop!;
  }

  // An admin hands a shop to someone else. They must have signed in once, so we know them.
  async addOwner(slug: string, email: string) {
    const shop = await this.findShop(slug);
    const user = await this.users.findByEmail(email);
    if (!user) throw AppError.notFound('No one with that email has signed in to SnipSlot yet');
    if (await this.shops.isOwner(shop.id, user.id)) {
      throw AppError.conflict('They already run this shop');
    }
    if ((await this.shops.countShopsOwnedBy(user._id)) >= MAX_SHOPS) {
      throw AppError.conflict(`They already run ${MAX_SHOPS} shops`);
    }
    await this.shops.addOwner(shop._id, user._id);
    await this.users.updateById(user.id, { role: 'owner' });
    logger.info('Owner added', { slug });
  }

  async removeOwner(slug: string, userId: string) {
    const shop = await this.findShop(slug);
    const owners = await this.shops.ownerIds(shop._id);
    if (!owners.includes(userId)) throw AppError.notFound('They do not run this shop');
    // a shop nobody runs could never be fixed or closed by its own people
    if (owners.length === 1) {
      throw AppError.conflict('A shop needs at least one owner. Suspend it instead.');
    }
    const user = await this.users.findById(userId);
    // the owner list in the server settings puts them back at every sign in
    if (slug === FIRST_SHOP_SLUG && user && this.isAdmin(user.email)) {
      throw AppError.conflict('Admins always run the first shop');
    }

    await this.shops.removeOwner(shop._id, userId);
    // someone who no longer runs any shop books like everyone else
    if ((await this.shops.countShopsOwnedBy(userId)) === 0) {
      await this.users.updateById(userId, { role: 'customer' });
    }
    logger.info('Owner removed', { slug });
  }

  private async findShop(slug: string) {
    const shop = await this.shops.findBySlug(slug);
    if (!shop) throw AppError.notFound('Shop not found');
    return shop;
  }

  // a failed message must never undo the approval
  private async tellOwners(shop: { _id: Types.ObjectId; slug: string; name: string }) {
    const title = 'Your shop is open';
    const message = `${shop.name} is approved. Customers can now book with you.`;
    const path = `/s/${shop.slug}/owner/today`;
    for (const ownerId of await this.shops.ownerIds(shop._id)) {
      try {
        const sent = await this.push
          .sendToUser(ownerId, { title, body: message, url: path, tag: `shop-${shop.slug}` })
          .then((r) => r.sent)
          .catch(() => 0);
        if (sent === 0) {
          await this.emails.send(ownerId, (name) =>
            this.emailFactory.notice(name, title, message, { text: 'Open your shop', path }),
          );
        }
      } catch (err) {
        logger.warn('Could not tell an owner their shop is open', {
          slug: shop.slug,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}
