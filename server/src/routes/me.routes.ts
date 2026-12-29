import { Router } from 'express';
import type { HydratedDocument } from 'mongoose';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { myBookingsQuerySchema } from '../validators/booking.schemas';
import {
  barberRepository,
  bookingRepository,
  emailService,
  loyaltyService,
  shopRepository,
  shopService,
  waitlistRepository,
} from '../container';
import { shopRequestSchema } from '../validators/shop.schemas';

// What belongs to the person across every shop, for the screens that are not about one shop
const router = Router();

type Shop = { _id: unknown; slug: string; name: string; timezone: string; status: string };

// the shop comes back filled in; the app needs its address and name next to each item
const withShop = (doc: HydratedDocument<{ shopId?: unknown }>) => {
  const shop = doc.shopId as Shop | null;
  return {
    ...doc.toJSON(),
    shopId: shop ? String(shop._id) : undefined,
    shop: shop
      ? { slug: shop.slug, name: shop.name, timezone: shop.timezone, status: shop.status }
      : undefined,
  };
};

// the shops people can book at, the ones they run, and what the platform has set up
router.get('/shops', requireAuth, async (req, res) => {
  const [open, owned, ratings, staffOf] = await Promise.all([
    shopRepository.findActive(),
    shopRepository.ownedBy(req.user!.id),
    bookingRepository.shopRatings(),
    barberRepository.staffOf(req.user!.id),
  ]);
  const short = (s: Shop & { status: string }) => ({
    slug: s.slug,
    name: s.name,
    status: s.status,
    timezone: s.timezone,
    rating: ratings.get(String(s._id)) ?? null,
  });
  res.json({
    shops: open.map(short),
    owned: owned.map(short),
    // shops where they cut hair and sign in to see their own day
    staff: staffOf.flatMap((b) => {
      const shop = b.shopId as unknown as Shop | null;
      return shop?.status === 'active'
        ? [{ ...short(shop), barberId: b.id, barberName: b.name }]
        : [];
    }),
    emailEnabled: emailService.enabled,
    isAdmin: shopService.isAdmin(req.user!.email),
  });
});

// ask to open a shop; it opens for customers once an admin approves it
router.post('/shops', requireAuth, validate({ body: shopRequestSchema }), async (req, res) => {
  const shop = await shopService.request(req.user!.id, req.body);
  res.status(201).json({ shop: { slug: shop.slug, name: shop.name, status: shop.status } });
});

router.get(
  '/me/bookings',
  requireAuth,
  validate({ query: myBookingsQuerySchema }),
  async (req, res) => {
    const scope = req.query.scope === 'past' ? 'past' : 'upcoming';
    const bookings = await bookingRepository.findForCustomerEverywhere(req.user!.id, scope);
    res.json({ bookings: bookings.map(withShop) });
  },
);

router.get('/me/waitlist', requireAuth, async (req, res) => {
  const entries = await waitlistRepository.findForCustomerEverywhere(req.user!.id);
  res.json({ entries: entries.map(withShop) });
});

// The loyalty cards someone has started, in every open shop that offers one
router.get('/me/loyalty', requireAuth, async (req, res) => {
  const shops = (await shopRepository.findActive()).filter((s) => (s.loyalty?.every ?? 0) > 0);
  const cards = await Promise.all(
    shops.map(async (shop) => ({
      shop: { slug: shop.slug, name: shop.name },
      ...(await loyaltyService.status(shop, req.user!.id)),
    })),
  );
  // a card with nothing on it yet is not worth showing
  res.json({
    cards: cards.filter((c) => c.enabled && (c.stamps > 0 || c.freeNext || c.freeBooked)),
  });
});

export default router;
