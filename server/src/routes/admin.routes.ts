import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { shopService } from '../container';
import { AppError } from '../utils/AppError';
import {
  addOwnerSchema,
  ownerParamSchema,
  shopStatusSchema,
  slugParamSchema,
} from '../validators/shop.schemas';

// Platform admins are the people on OWNER_EMAILS. Running a shop is not enough.
const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!shopService.isAdmin(req.user!.email)) return next(AppError.forbidden('Admins only'));
  next();
};

const router = Router();

router.get('/admin/shops', requireAuth, requireAdmin, async (_req, res) => {
  res.json({ shops: await shopService.listAll() });
});

router.patch(
  '/admin/shops/:slug',
  requireAuth,
  requireAdmin,
  validate({ params: slugParamSchema, body: shopStatusSchema }),
  async (req, res) => {
    const shop = await shopService.setStatus(String(req.params.slug), req.body.status);
    res.json({ shop });
  },
);

router.post(
  '/admin/shops/:slug/owners',
  requireAuth,
  requireAdmin,
  validate({ params: slugParamSchema, body: addOwnerSchema }),
  async (req, res) => {
    await shopService.addOwner(String(req.params.slug), req.body.email);
    res.status(201).json({ shops: await shopService.listAll() });
  },
);

router.delete(
  '/admin/shops/:slug/owners/:userId',
  requireAuth,
  requireAdmin,
  validate({ params: ownerParamSchema }),
  async (req, res) => {
    await shopService.removeOwner(String(req.params.slug), String(req.params.userId));
    res.json({ shops: await shopService.listAll() });
  },
);

export default router;
