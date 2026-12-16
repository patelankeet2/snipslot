import { Router } from 'express';
import { requireShopOwner, requireShopCustomer, requireShopStaff } from '../middleware/shop';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import {
  bookingCreateSchema,
  bookingRepeatSchema,
  guestBookingSchema,
  bookingRescheduleSchema,
  reviewSchema,
  myBookingsQuerySchema,
  scheduleQuerySchema,
  statusUpdateSchema,
} from '../validators/booking.schemas';
import {
  cancelBooking,
  createBooking,
  createGuestBooking,
  getBooking,
  getCalendarFile,
  getSchedule,
  myBookings,
  rescheduleBooking,
  refreshPayment,
  repeatBooking,
  reviewBooking,
  updateBookingStatus,
  editReview,
  deleteReview,
} from '../controllers/booking.controller';

const router = Router();

// fixed paths first, otherwise "/:id" would swallow "mine" and "schedule"
router.get('/mine', validate({ query: myBookingsQuerySchema }), myBookings);
router.get('/schedule', requireShopStaff, validate({ query: scheduleQuerySchema }), getSchedule);

// customers book for themselves
router.post('/', requireShopCustomer, validate({ body: bookingCreateSchema }), createBooking);
// the owner books for someone on the phone or at the door, who needs no account
router.post('/guest', requireShopOwner, validate({ body: guestBookingSchema }), createGuestBooking);

// the service layer checks the booking belongs to the customer (or the user is the owner)
router.get('/:id', validate({ params: idParamSchema }), getBooking);
router.get('/:id/calendar.ics', validate({ params: idParamSchema }), getCalendarFile);
// the same visit again every few weeks
router.post(
  '/:id/repeat',
  requireShopCustomer,
  validate({ params: idParamSchema, body: bookingRepeatSchema }),
  repeatBooking,
);
router.put(
  '/:id',
  validate({ params: idParamSchema, body: bookingRescheduleSchema }),
  rescheduleBooking,
);
router.delete('/:id', validate({ params: idParamSchema }), cancelBooking);

router.post('/:id/payment/refresh', validate({ params: idParamSchema }), refreshPayment);
router.post(
  '/:id/review',
  requireShopCustomer,
  validate({ params: idParamSchema, body: reviewSchema }),
  reviewBooking,
);
router.put(
  '/:id/review',
  requireShopCustomer,
  validate({ params: idParamSchema, body: reviewSchema }),
  editReview,
);
router.delete(
  '/:id/review',
  requireShopCustomer,
  validate({ params: idParamSchema }),
  deleteReview,
);

router.patch(
  '/:id/status',
  requireShopStaff,
  validate({ params: idParamSchema, body: statusUpdateSchema }),
  updateBookingStatus,
);

export default router;
