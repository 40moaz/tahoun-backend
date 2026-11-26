import { Router } from 'express';
import {
  adminLogin,
  createCategory,
  createGovernorate,
  createProduct,
  deleteCategory,
  deleteProduct,
  getAdminPromotion,
  getCustomerDetail,
  getOrderDetail,
  getOverview,
  listAdminCategories,
  listAdminGovernorates,
  listAdminProducts,
  listCustomers,
  listOrders,
  toggleGovernorateActive,
  toggleProductStock,
  updateAdminPromotion,
  updateCategory,
  updateGovernorate,
  updateOrderStatus,
  updateProduct,
  uploadAdminImage,
} from '../../controllers/adminController.js';
import { requireAdmin, requireAuth } from '../../middlewares/auth.js';
import { authAttemptLimiter } from '../../middlewares/rateLimiter.js';
import { uploadSingleImage } from '../../middlewares/upload.js';
import { validate } from '../../middlewares/validate.js';
import {
  createCategorySchema,
  createGovernorateSchema,
  createProductSchema,
  updateCategorySchema,
  updateGovernorateSchema,
  updateOrderStatusSchema,
  updateProductSchema,
  updatePromotionSchema,
} from '../../validators/adminValidators.js';
import { loginSchema } from '../../validators/authValidators.js';

const router = Router();

router.post('/login', authAttemptLimiter, validate(loginSchema), adminLogin);

// All routes below require admin authentication
router.use(requireAuth, requireAdmin);

router.get('/overview', getOverview);

// Orders
router.get('/orders', listOrders);
router.get('/orders/:orderId', getOrderDetail);
router.patch(
  '/orders/:orderId/status',
  validate(updateOrderStatusSchema),
  updateOrderStatus
);

// Products
router.get('/products', listAdminProducts);
router.post('/products', validate(createProductSchema), createProduct);
router.patch('/products/:id', validate(updateProductSchema), updateProduct);
router.patch('/products/:id/toggle-stock', toggleProductStock);
router.delete('/products/:id', deleteProduct);

// Categories
router.get('/categories', listAdminCategories);
router.post('/categories', validate(createCategorySchema), createCategory);
router.patch('/categories/:id', validate(updateCategorySchema), updateCategory);
router.delete('/categories/:id', deleteCategory);

// Shipping governorates
router.get('/shipping/governorates', listAdminGovernorates);
router.post(
  '/shipping/governorates',
  validate(createGovernorateSchema),
  createGovernorate
);
router.patch(
  '/shipping/governorates/:id',
  validate(updateGovernorateSchema),
  updateGovernorate
);
router.patch('/shipping/governorates/:id/toggle', toggleGovernorateActive);

// Customers
router.get('/customers', listCustomers);
router.get('/customers/:id', getCustomerDetail);

// Promotional Banner / Hero Carousel
router.get('/promotion', getAdminPromotion);
router.patch('/promotion', validate(updatePromotionSchema), updateAdminPromotion);

// Direct Image Upload (Cloudinary when configured, compressed Data URI fallback)
router.post('/upload', uploadSingleImage, uploadAdminImage);

export default router;
