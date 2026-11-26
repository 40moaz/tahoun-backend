import bcrypt from 'bcryptjs';
import { isProd } from '../config/env.js';
import { GovernorateShipping } from '../models/GovernorateShipping.js';
import { Order } from '../models/Order.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { User } from '../models/User.js';
import { createRefreshToken, signAccessToken } from '../services/tokenService.js';
import { AppError, asyncHandler } from '../utils/apiError.js';
import { isValidEgyptianPhone, normalizePhone } from '../utils/arabic.js';

const REFRESH_COOKIE_NAME = 'tahoun_refresh_token';

export const getProfile = asyncHandler(async (req, res) => {
  const ordersCount = await Order.countDocuments({ userId: req.user._id });
  res.status(200).json({
    ok: true,
    user: req.user.toPublicJSON(),
    ordersCount,
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const { fullName, phone, email, governorate = '', city = '', address = '' } = req.body;

  const cleanEmail = email.trim().toLowerCase();
  const cleanPhone = normalizePhone(phone);

  if (!isValidEgyptianPhone(cleanPhone)) {
    throw new AppError(
      'من فضلك أدخل رقم هاتف مصري صحيح (مثال: ٠١٠١٢٣٤٥٦٧٨).',
      400
    );
  }

  const conflict = await User.findOne({
    _id: { $ne: req.user._id },
    $or: [{ email: cleanEmail }, { phone: cleanPhone }],
  });

  if (conflict) {
    throw new AppError(
      'البريد الإلكتروني أو رقم الهاتف مستخدم في حساب آخر.',
      409
    );
  }

  const cleanGov = governorate.trim();
  const cleanCity = city.trim();
  const cleanAddress = address.trim();

  const hasAnyAddress = Boolean(cleanGov || cleanCity || cleanAddress);
  const hasFullAddress = Boolean(cleanGov && cleanCity && cleanAddress);

  if (hasAnyAddress && !hasFullAddress) {
    throw new AppError(
      'عند إضافة عنوان التوصيل الافتراضي، من فضلك أكمل المحافظة والمدينة والعنوان بالتفصيل.',
      400
    );
  }

  if (cleanGov) {
    const govExists = await GovernorateShipping.findOne({
      name: cleanGov,
      isActive: true,
    });
    if (!govExists) {
      throw new AppError('المحافظة المختارة غير متاحة للتوصيل حاليًا.', 400);
    }
  }

  req.user.fullName = fullName.trim();
  req.user.email = cleanEmail;
  req.user.phone = cleanPhone;
  req.user.governorate = cleanGov;
  req.user.city = cleanCity;
  req.user.address = cleanAddress;

  await req.user.save();

  res.status(200).json({
    ok: true,
    message: 'تم حفظ بياناتك بنجاح.',
    user: req.user.toPublicJSON(),
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (currentPassword === newPassword) {
    throw new AppError(
      'كلمة المرور الجديدة يجب أن تختلف عن الحالية.',
      400
    );
  }

  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!user) {
    throw new AppError('الحساب غير موجود.', 404);
  }

  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) {
    throw new AppError('كلمة المرور الحالية غير صحيحة.', 400);
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  await user.save();

  // Invalidate all previous sessions and issue a fresh session for the current user
  await RefreshToken.deleteMany({ userId: user._id });
  const accessToken = signAccessToken(user);
  const refreshToken = await createRefreshToken(user);

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });

  res.status(200).json({
    ok: true,
    message: 'تم تحديث كلمة المرور بنجاح.',
    accessToken,
    refreshToken,
  });
});
