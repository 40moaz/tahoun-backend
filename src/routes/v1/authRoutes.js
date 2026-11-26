import { Router } from 'express';
import {
  forgotPasswordReset,
  forgotPasswordSendOtp,
  login,
  logout,
  refresh,
  registerSendOtp,
  registerVerify,
} from '../../controllers/authController.js';
import {
  authAttemptLimiter,
  otpLimiter,
} from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import {
  forgotPasswordResetSchema,
  forgotPasswordSendOtpSchema,
  loginSchema,
  refreshSchema,
  registerSendOtpSchema,
  registerVerifySchema,
} from '../../validators/authValidators.js';

const router = Router();

router.post(
  '/register/send-otp',
  otpLimiter,
  validate(registerSendOtpSchema),
  registerSendOtp
);
router.post(
  '/register/verify',
  authAttemptLimiter,
  validate(registerVerifySchema),
  registerVerify
);
router.post('/login', authAttemptLimiter, validate(loginSchema), login);
router.post('/refresh', validate(refreshSchema), refresh);
router.post('/logout', logout);
router.post(
  '/forgot-password/send-otp',
  otpLimiter,
  validate(forgotPasswordSendOtpSchema),
  forgotPasswordSendOtp
);
router.post(
  '/forgot-password/reset',
  authAttemptLimiter,
  validate(forgotPasswordResetSchema),
  forgotPasswordReset
);

export default router;
