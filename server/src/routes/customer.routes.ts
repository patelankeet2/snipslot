import { Router } from 'express';
import { requireShopOwner } from '../middleware/shop';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import { customerNoteSchema } from '../validators/customer.schemas';
import { customerService } from '../container';

// The owner looks up the person behind a booking: past visits and a private note.
// Customers never reach this, not even for themselves.
const router = Router();
router.use(requireShopOwner);

router.get('/by-booking/:id', validate({ params: idParamSchema }), async (req, res) => {
  res.json({ customer: await customerService.history(req.shop!, String(req.params.id)) });
});

router.put(
  '/by-booking/:id/note',
  validate({ params: idParamSchema, body: customerNoteSchema }),
  async (req, res) => {
    const note = await customerService.saveNote(req.shop!, String(req.params.id), req.body.text);
    res.json({ note });
  },
);

export default router;
