import { Router } from 'express';
import {
  createOrder,
  getMyOrder,
  listMyOrders,
  sendCheckoutOtp,
} from '../../controllers/orderController.js';
import { requireAuth } from '../../middlewares/auth.js';
import { otpLimiter } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import {
  createOrderSchema,
  sendCheckoutOtpSchema,
} from '../../validators/orderValidators.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/checkout/send-otp',
  otpLimiter,
  validate(sendCheckoutOtpSchema),
  sendCheckoutOtp
);
router.post('/', validate(createOrderSchema), createOrder);
router.get('/my', listMyOrders);
router.get('/my/:orderId', getMyOrder);

export default router;
