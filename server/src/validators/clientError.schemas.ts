import { z } from 'zod';

// What the browser sends when the app crashes. Kept short on purpose.
export const clientErrorSchema = z.object({
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(4000).optional(),
  // the page only, the query string is dropped before it is logged
  path: z.string().max(200).optional(),
  kind: z.enum(['render', 'error', 'rejection']).default('error'),
});

export type ClientErrorInput = z.infer<typeof clientErrorSchema>;
