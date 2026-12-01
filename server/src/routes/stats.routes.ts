import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { statsQuerySchema } from '../validators/booking.schemas';
import { statsService } from '../container';

const router = Router();

// Dashboard figures. Revenue is private, so owner only.
router.get(
  '/',
  requireAuth,
  requireRole('owner'),
  validate({ query: statsQuerySchema }),
  async (req, res) => {
    res.json({ stats: await statsService.overview(Number(req.query.days)) });
  },
);

export default router;
