import { Router } from 'express';
import { validate } from '../middleware/validate';
import { slotsQuerySchema } from '../validators/booking.schemas';
import { getSlots } from '../controllers/booking.controller';

const router = Router();

// free start times for one service with one barber on one day
router.get('/', validate({ query: slotsQuerySchema }), getSlots);

export default router;
