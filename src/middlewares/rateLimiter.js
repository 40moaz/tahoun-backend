import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const skipInTest = () => env.NODE_ENV === 'test';

export const apiGeneralLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: {
    ok: false,
    error: 'تم إرسال عدد كبير من الطلبات. حاول مرة أخرى بعد قليل.',
  },
});

export const authAttemptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: {
    ok: false,
    error: 'محاولات تسجيل دخول كثيرة. يرجى الانتظار ١٥ دقيقة.',
  },
});

export const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: {
    ok: false,
    error: 'تم طلب عدد كبير من أكواد التحقق. يرجى الانتظار قليلاً.',
  },
});
