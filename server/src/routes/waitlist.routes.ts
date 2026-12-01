import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import { waitlistJoinSchema } from '../validators/booking.schemas';
import { waitlistService } from '../container';

const router = Router();

// customers only ever see and change their own entries
router.use(requireAuth, requireRole('customer'));

router.get('/', async (req, res) => {
  res.json({ entries: await waitlistService.listFor(req.user!.id) });
});

router.post('/', validate({ body: waitlistJoinSchema }), async (req, res) => {
  const entry = await waitlistService.join({ ...req.body, customerId: req.user!.id });
  res.status(201).json({ entry });
});

router.delete('/:id', validate({ params: idParamSchema }), async (req, res) => {
  await waitlistService.leave(String(req.params.id), req.user!.id);
  res.status(204).end();
});

export default router;
