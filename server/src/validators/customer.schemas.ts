import { z } from 'zod';

// an empty note takes the note away
export const customerNoteSchema = z.object({
  text: z.string().trim().max(500, 'Keep the note under 500 characters'),
});

export type CustomerNoteInput = z.infer<typeof customerNoteSchema>;
