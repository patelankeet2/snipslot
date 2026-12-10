import { z } from 'zod';
import { isoDate } from './common.schemas';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const isoInstant = z.iso.datetime({ offset: true, message: 'Use an ISO date and time' });

export const scheduleQuerySchema = z.object({
  date: isoDate.optional(), // defaults to today in the shop's timezone
});

// the owner closes off a booking once the appointment time has come
export const statusUpdateSchema = z.object({
  status: z.enum(['completed', 'no_show']),
});

export const slotsQuerySchema = z.object({
  serviceId: objectId,
  barberId: objectId,
  date: isoDate,
  // when rescheduling, the booking being moved should not block its own time
  excludeBookingId: objectId.optional(),
});

export const bookingCreateSchema = z.object({
  serviceId: objectId,
  barberId: objectId,
  start: isoInstant,
  notes: z.string().trim().max(300, 'Keep notes under 300 characters').optional(),
});

// the owner books for someone who rang or walked in; they need no account
export const guestBookingSchema = bookingCreateSchema.extend({
  name: z.string().trim().min(1, 'Enter their name').max(60, 'Keep the name under 60 characters'),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d ()-]{6,20}$/, 'Enter a phone number with digits only')
    .optional(),
  // with an email they get the confirmation and the reminder like everyone else
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email')).optional(),
});

export const bookingRescheduleSchema = z.object({
  start: isoInstant,
  barberId: objectId.optional(), // optional switch to another barber
});

export const myBookingsQuerySchema = z.object({
  scope: z.enum(['upcoming', 'past']).default('upcoming'),
});

// whole weeks only, so a period is compared with the same weekdays before it
export const statsQuerySchema = z.object({
  days: z.enum(['7', '28', '84']).default('28'),
});

export const reviewSchema = z.object({
  rating: z.number().int().min(1, 'Pick 1 to 5 stars').max(5, 'Pick 1 to 5 stars'),
  comment: z.string().trim().max(500, 'Keep it under 500 characters').optional(),
});

export const reviewsQuerySchema = z.object({ barberId: objectId.optional() });

export const ownerReviewsQuerySchema = z.object({
  barberId: objectId.optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});

export const reviewHiddenSchema = z.object({ hidden: z.boolean() });

// an empty reply takes the reply away
export const reviewReplySchema = z.object({
  text: z.string().trim().max(500, 'Keep it under 500 characters'),
});

export const waitlistJoinSchema = z.object({
  serviceId: objectId,
  barberId: objectId,
  date: isoDate,
});

export type ReviewInput = z.infer<typeof reviewSchema>;
// the same visit every 1 to 8 weeks, up to 6 more times
export const bookingRepeatSchema = z.object({
  everyWeeks: z.number().int().min(1, 'At least every week').max(8, 'At most every 8 weeks'),
  times: z.number().int().min(1, 'Repeat at least once').max(6, 'At most 6 more visits'),
});

export type BookingRepeatInput = z.infer<typeof bookingRepeatSchema>;
export type BookingCreateInput = z.infer<typeof bookingCreateSchema>;
export type GuestBookingInput = z.infer<typeof guestBookingSchema>;
export type BookingRescheduleInput = z.infer<typeof bookingRescheduleSchema>;
