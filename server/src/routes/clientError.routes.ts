import { Router } from 'express';
import { validate } from '../middleware/validate';
import { clientErrorLimiter } from '../middleware/rateLimit';
import { clientErrorSchema, type ClientErrorInput } from '../validators/clientError.schemas';
import { logger } from '../utils/logger';
import { pathOnly, scrub } from '../utils/scrub';

const router = Router();

// The app reports its own crashes here so they show up in the server logs.
// No sign in needed (a crash can happen before it), and nothing about the person is kept:
// no user id, no IP, no query string, and emails, tokens and long numbers are removed.
router.post('/', clientErrorLimiter, validate({ body: clientErrorSchema }), (req, res) => {
  const { message, stack, path, kind } = req.body as ClientErrorInput;
  logger.warn(`Client ${kind}: ${scrub(message)}`, {
    path: path ? scrub(pathOnly(path)) : undefined,
    stack: stack ? scrub(stack) : undefined,
  });
  res.status(204).end();
});

export default router;
