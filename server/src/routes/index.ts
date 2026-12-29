import { Router } from 'express';
import healthRoutes from './health.routes';
import authRoutes from './auth.routes';
import serviceRoutes from './service.routes';
import barberRoutes from './barber.routes';
import settingsRoutes from './settings.routes';
import bookingRoutes from './booking.routes';
import slotRoutes from './slot.routes';
import pushRoutes from './push.routes';
import jobRoutes from './job.routes';
import waitlistRoutes from './waitlist.routes';
import statsRoutes from './stats.routes';
import uploadRoutes from './upload.routes';
import reviewRoutes from './review.routes';
import clientErrorRoutes from './clientError.routes';
import timeOffRoutes from './timeOff.routes';
import customerRoutes from './customer.routes';
import loyaltyRoutes from './loyalty.routes';
import { apiLimiter } from '../middleware/rateLimit';
import { requireAuth } from '../middleware/auth';
import { loadShop } from '../middleware/shop';
import meRoutes from './me.routes';
import adminRoutes from './admin.routes';

// Everything that belongs to one shop
const PER_SHOP = {
  '/services': serviceRoutes,
  '/barbers': barberRoutes,
  '/settings': settingsRoutes,
  '/slots': slotRoutes,
  '/bookings': bookingRoutes,
  '/uploads': uploadRoutes,
  '/stats': statsRoutes,
  '/waitlist': waitlistRoutes,
  '/reviews': reviewRoutes,
  '/time-off': timeOffRoutes,
  '/customers': customerRoutes,
  '/loyalty': loyaltyRoutes,
};

// All API routes are mounted here under /api
const router = Router();

router.use('/health', healthRoutes);
// scheduler trigger, protected by its own secret rather than a user session
router.use('/jobs', jobRoutes);

router.use(apiLimiter);
// crash reports from the app, before any sign in
router.use('/client-errors', clientErrorRoutes);
// about the person, not a shop
router.use('/auth', authRoutes);
router.use('/push', pushRoutes);
// /shops and /me/...: across all shops
router.use('/', meRoutes);
router.use('/', adminRoutes);

// mergeParams lets the shop routes read :slug
const shopRoutes = Router({ mergeParams: true });
for (const [path, routes] of Object.entries(PER_SHOP)) {
  shopRoutes.use(path, requireAuth, loadShop, routes);
  // The addresses from before there were several shops still work and mean the first
  // shop, so apps that are already installed keep working.
  router.use(path, requireAuth, loadShop, routes);
}
router.use('/shops/:slug', shopRoutes);

export default router;
