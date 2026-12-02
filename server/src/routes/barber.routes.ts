import { Router } from 'express';
import { requireShopOwner } from '../middleware/shop';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import { serviceListQuerySchema } from '../validators/service.schemas';
import { barberCreateSchema, barberUpdateSchema } from '../validators/barber.schemas';
import {
  createBarber,
  deleteBarber,
  getBarber,
  listBarbers,
  updateBarber,
} from '../controllers/barber.controller';

const router = Router();

router.get('/', validate({ query: serviceListQuerySchema }), listBarbers);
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
