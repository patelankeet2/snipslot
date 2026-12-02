import { Router } from 'express';
import { requireShopCustomer } from '../middleware/shop';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import { waitlistJoinSchema } from '../validators/booking.schemas';
import { waitlistService } from '../container';

const router = Router();

// customers only ever see and change their own entries
router.use(requireShopCustomer);

router.get('/', async (req, res) => {
  res.json({ entries: await waitlistService.listFor(req.shop!, req.user!.id) });
});

router.post('/', validate({ body: waitlistJoinSchema }), async (req, res) => {
  const entry = await waitlistService.join(req.shop!, { ...req.body, customerId: req.user!.id });
  res.status(201).json({ entry });
});

router.delete('/:id', validate({ params: idParamSchema }), async (req, res) => {
  await waitlistService.leave(req.shop!, String(req.params.id), req.user!.id);
  res.status(204).end();
});

export default router;
