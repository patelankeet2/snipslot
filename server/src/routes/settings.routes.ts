import { Router } from 'express';
import { requireShopOwner } from '../middleware/shop';
import { validate } from '../middleware/validate';
import {
  depositUpdateSchema,
  hoursUpdateSchema,
  timezoneUpdateSchema,
} from '../validators/settings.schemas';
import {
  getSettings,
  updateDeposit,
  updateHours,
  updateTimezone,
} from '../controllers/settings.controller';

const router = Router();

router.get('/', getSettings);
router.put('/hours', requireShopOwner, validate({ body: hoursUpdateSchema }), updateHours);

router.put('/timezone', requireShopOwner, validate({ body: timezoneUpdateSchema }), updateTimezone);

router.put('/deposit', requireShopOwner, validate({ body: depositUpdateSchema }), updateDeposit);

export default router;
