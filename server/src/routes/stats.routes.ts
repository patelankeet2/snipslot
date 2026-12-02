import { Router } from 'express';
import { requireShopOwner } from '../middleware/shop';
import { validate } from '../middleware/validate';
import { statsQuerySchema } from '../validators/booking.schemas';
import { statsService } from '../container';

const router = Router();

// Dashboard figures. Revenue is private, so owner only.
router.get('/', requireShopOwner, validate({ query: statsQuerySchema }), async (req, res) => {
  res.json({ stats: await statsService.overview(req.shop!, Number(req.query.days)) });
});

export default router;
