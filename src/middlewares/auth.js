import { User } from '../models/User.js';
import { verifyAccessToken } from '../services/tokenService.js';
import { AppError, asyncHandler } from '../utils/apiError.js';

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  if (!token) {
    throw new AppError('يجب تسجيل الدخول أولاً للمتابعة.', 401);
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError('انتهت جلسة الدخول أو الرمز غير صالح. سجّل الدخول مجددًا.', 401);
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw new AppError('الحساب غير موجود.', 401);
  }

  req.user = user;
  next();
});

export function requireAdmin(req, _res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return next(
      new AppError('غير مصرح لك بالوصول إلى صلاحيات الإدارة.', 403)
    );
  }
  return next();
}
