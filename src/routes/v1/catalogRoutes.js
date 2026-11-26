import { Router } from 'express';
import {
  getActivePromotion,
  getProductByIdOrSlug,
  listCategories,
  listProducts,
} from '../../controllers/catalogController.js';

const router = Router();

router.get('/categories', listCategories);
router.get('/products', listProducts);
router.get('/products/:idOrSlug', getProductByIdOrSlug);
router.get('/promotion', getActivePromotion);

export default router;
