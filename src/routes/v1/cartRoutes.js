import { Router } from 'express';
import {
  clearCart,
  getCart,
  removeCartItem,
  syncCart,
  upsertCartItem,
} from '../../controllers/cartController.js';
import { requireAuth } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  syncCartSchema,
  upsertCartItemSchema,
} from '../../validators/cartValidators.js';

const router = Router();

router.use(requireAuth);

router.get('/', getCart);
router.put('/sync', validate(syncCartSchema), syncCart);
router.put('/items', validate(upsertCartItemSchema), upsertCartItem);
router.delete('/items/:productId', removeCartItem);
router.delete('/', clearCart);

export default router;
