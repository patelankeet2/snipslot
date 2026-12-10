import { z } from 'zod';
import { isoDate, objectId, timeOfDay } from './common.schemas';

// Days and times on the shop's clock. Without times it is the whole day:
// from the start of the first day to the end of the last one.
export const timeOffCreateSchema = z
  .object({
    barberId: objectId.optional(), // left out: the whole shop is closed
    from: isoDate,
    to: isoDate,
    fromTime: timeOfDay.optional(),
    toTime: timeOfDay.optional(),
    reason: z.string().trim().max(100).optional(),
  })
  .refine((v) => v.to >= v.from, {
    message: 'The last day must be on or after the first day',
    path: ['to'],
  });

export type TimeOffCreateInput = z.infer<typeof timeOffCreateSchema>;
