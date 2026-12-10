import { z } from 'zod';

export const googleLoginSchema = z.object({
  // the ID token (JWT) the Google button hands back to the browser
  credential: z.string().min(100, 'Missing Google credential').max(4096),
});

// the only thing people can change about their own account
export const profileUpdateSchema = z.object({ emailUpdates: z.boolean() });

// typed by the person, so an account is never deleted by one stray click or request
export const accountDeleteSchema = z.object({
  confirm: z.literal('DELETE', 'Type DELETE to confirm'),
});
