import { Router } from 'express';
import { requireShopOwner } from '../middleware/shop';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import {
  serviceCreateSchema,
  serviceListQuerySchema,
  serviceUpdateSchema,
} from '../validators/service.schemas';
import {
  createService,
  deleteService,
  getService,
  listServices,
  updateService,
} from '../controllers/service.controller';

const router = Router();

// anyone signed in can read the menu
router.get('/', validate({ query: serviceListQuerySchema }), listServices);
router.get('/:id', validate({ params: idParamSchema }), getService);

// only the owner can change it
router.post('/', requireShopOwner, validate({ body: serviceCreateSchema }), createService);
router.put(
  '/:id',
  requireShopOwner,
  validate({ params: idParamSchema, body: serviceUpdateSchema }),
  updateService,
);
router.delete('/:id', requireShopOwner, validate({ params: idParamSchema }), deleteService);

export default router;
