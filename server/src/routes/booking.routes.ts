import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import {
  bookingCreateSchema,
  bookingRescheduleSchema,
  reviewSchema,
  myBookingsQuerySchema,
  scheduleQuerySchema,
  statusUpdateSchema,
} from '../validators/booking.schemas';
import {
  cancelBooking,
  createBooking,
  getBooking,
  getCalendarFile,
  getSchedule,
  myBookings,
  rescheduleBooking,
  refreshPayment,
  reviewBooking,
  updateBookingStatus,
} from '../controllers/booking.controller';

const router = Router();

router.use(requireAuth);

// fixed paths first, otherwise "/:id" would swallow "mine" and "schedule"
router.get('/mine', validate({ query: myBookingsQuerySchema }), myBookings);
router.get(
  '/schedule',
  requireRole('owner'),
  validate({ query: scheduleQuerySchema }),
  getSchedule,
);

// customers book for themselves
router.post('/', requireRole('customer'), validate({ body: bookingCreateSchema }), createBooking);

// the service layer checks the booking belongs to the customer (or the user is the owner)
router.get('/:id', validate({ params: idParamSchema }), getBooking);
router.get('/:id/calendar.ics', validate({ params: idParamSchema }), getCalendarFile);
router.put(
  '/:id',
  validate({ params: idParamSchema, body: bookingRescheduleSchema }),
  rescheduleBooking,
);
router.delete('/:id', validate({ params: idParamSchema }), cancelBooking);

router.post('/:id/payment/refresh', validate({ params: idParamSchema }), refreshPayment);
router.post(
  '/:id/review',
  requireRole('customer'),
  validate({ params: idParamSchema, body: reviewSchema }),
  reviewBooking,
);

router.patch(
  '/:id/status',
  requireRole('owner'),
  validate({ params: idParamSchema, body: statusUpdateSchema }),
  updateBookingStatus,
);

export default router;
