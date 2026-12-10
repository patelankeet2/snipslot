import { Router } from 'express';
import { requireShopOwner } from '../middleware/shop';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import { timeOffCreateSchema } from '../validators/timeOff.schemas';
import { timeOffService } from '../container';

// Barbers away and days the shop is closed. Owner only; customers simply see no times.
const router = Router();
router.use(requireShopOwner);

router.get('/', async (req, res) => {
  res.json({ timeOff: await timeOffService.list(req.shop!) });
});

// the answer lists the bookings already inside the new time off
router.post('/', validate({ body: timeOffCreateSchema }), async (req, res) => {
  res.status(201).json(await timeOffService.add(req.shop!, req.body));
});

router.delete('/:id', validate({ params: idParamSchema }), async (req, res) => {
  await timeOffService.remove(req.shop!, String(req.params.id));
  res.status(204).end();
});

export default router;
