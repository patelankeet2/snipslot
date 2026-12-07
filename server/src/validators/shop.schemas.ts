import { z } from 'zod';
import { SHOP_STATUSES } from '../models/Shop';
import { objectId } from './common.schemas';

// addresses the app itself uses, so a shop could never be mistaken for one of its pages
const RESERVED = ['admin', 'api', 'app', 'shops', 'new', 'login', 'owner', 'book', 'bookings'];

export const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Use at least 3 characters')
  .max(40, 'Use at most 40 characters')
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use letters, numbers and single dashes, eg north-cuts')
  .refine((s) => !RESERVED.includes(s), 'That web address is reserved, try another');

export const shopRequestSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(60, 'Name is too long'),
  slug,
});

export const shopStatusSchema = z.object({ status: z.enum(SHOP_STATUSES) });

export const slugParamSchema = z.object({ slug: z.string().max(40) });

export const ownerParamSchema = slugParamSchema.extend({ userId: objectId });

export const addOwnerSchema = z.object({
  email: z.email('Enter an email address').trim().toLowerCase().max(254),
});
