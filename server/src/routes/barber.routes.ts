import { Router } from 'express';
import { requireShopOwner } from '../middleware/shop';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import { serviceListQuerySchema } from '../validators/service.schemas';
import {
  barberCreateSchema,
  barberLoginSchema,
  barberUpdateSchema,
} from '../validators/barber.schemas';
import { staffService } from '../container';
import {
  createBarber,
  deleteBarber,
  getBarber,
  listBarbers,
  updateBarber,
} from '../controllers/barber.controller';

const router = Router();

router.get('/', validate({ query: serviceListQuerySchema }), listBarbers);

// Which barbers can sign in to see their own day. Owner only, and before "/:id".
router.get('/logins', requireShopOwner, async (req, res) => {
  res.json({ logins: await staffService.logins(req.shop!) });
});
router.put(
  '/:id/login',
  requireShopOwner,
  validate({ params: idParamSchema, body: barberLoginSchema }),
  async (req, res) => {
    res.json({
      login: await staffService.invite(req.shop!, String(req.params.id), req.body.email),
    });
  },
);
router.delete(
  '/:id/login',
  requireShopOwner,
  validate({ params: idParamSchema }),
  async (req, res) => {
    await staffService.removeLogin(req.shop!, String(req.params.id));
    res.status(204).end();
  },
);
router.get('/:id', validate({ params: idParamSchema }), getBarber);

router.post('/', requireShopOwner, validate({ body: barberCreateSchema }), createBarber);
router.put(
  '/:id',
  requireShopOwner,
  validate({ params: idParamSchema, body: barberUpdateSchema }),
  updateBarber,
);
router.delete('/:id', requireShopOwner, validate({ params: idParamSchema }), deleteBarber);

export default router;
