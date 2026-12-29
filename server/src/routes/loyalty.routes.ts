import { Router } from 'express';
import { loyaltyService } from '../container';

// The signed in person's loyalty card at this shop: stamps so far, and whether the next
// booking is free. Everyone sees only their own.
const router = Router();

router.get('/', async (req, res) => {
  res.json({ loyalty: await loyaltyService.status(req.shop!, req.user!.id) });
});

export default router;
