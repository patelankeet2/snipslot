import { Router } from 'express';
import {
  deleteMe,
  exportMe,
  googleLogin,
  logout,
  me,
  session,
  updateMe,
} from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { authLimiter } from '../middleware/rateLimit';
import {
  accountDeleteSchema,
  googleLoginSchema,
  profileUpdateSchema,
} from '../validators/auth.schemas';

const router = Router();

router.post('/google', authLimiter, validate({ body: googleLoginSchema }), googleLogin);
router.get('/session', session);
router.get('/me', requireAuth, me);
router.patch('/me', requireAuth, validate({ body: profileUpdateSchema }), updateMe);
// the person's rights over their own data: a copy, and leaving for good
router.get('/me/export', requireAuth, exportMe);
router.delete('/me', requireAuth, validate({ body: accountDeleteSchema }), deleteMe);
router.post('/logout', logout);

export default router;
