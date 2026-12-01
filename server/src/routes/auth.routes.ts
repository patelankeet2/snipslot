import { Router } from 'express';
import { googleLogin, logout, me, session, updateMe } from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { authLimiter } from '../middleware/rateLimit';
import { googleLoginSchema, profileUpdateSchema } from '../validators/auth.schemas';

const router = Router();

router.post('/google', authLimiter, validate({ body: googleLoginSchema }), googleLogin);
router.get('/session', session);
router.get('/me', requireAuth, me);
router.patch('/me', requireAuth, validate({ body: profileUpdateSchema }), updateMe);
router.post('/logout', logout);

export default router;
