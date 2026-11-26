import bcrypt from 'bcryptjs';
import { env, isProd } from '../config/env.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { User } from '../models/User.js';
import { sendOtpEmail } from '../services/emailService.js';
import { issueOtp, verifyOtp } from '../services/otpService.js';
import {
  createRefreshToken,
  revokeRefreshToken,
  rotateRefreshToken,
  signAccessToken,
} from '../services/tokenService.js';
import { AppError, asyncHandler } from '../utils/apiError.js';
import { isValidEgyptianPhone, normalizePhone } from '../utils/arabic.js';

const REFRESH_COOKIE_NAME = 'tahoun_refresh_token';

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth',
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/v1/auth',
  });
}

async function buildAuthSessionResponse(user, res) {
  const accessToken = signAccessToken(user);
  const refreshToken = await createRefreshToken(user);
  setRefreshCookie(res, refreshToken);
  return {
    accessToken,
    refreshToken,
    user: user.toPublicJSON(),
  };
}

export const registerSendOtp = asyncHandler(async (req, res) => {
  const { fullName, phone, email } = req.body;
  const cleanEmail = email.trim().toLowerCase();
  const cleanPhone = normalizePhone(phone);

  if (!isValidEgyptianPhone(cleanPhone)) {
    throw new AppError(
      'من فضلك أدخل رقم هاتف مصري صحيح (مثال: ٠١٠١٢٣٤٥٦٧٨).',
      400
    );
  }

  const existing = await User.findOne({
    $or: [{ email: cleanEmail }, { phone: cleanPhone }],
  });

  if (existing) {
    throw new AppError(
      'يوجد حساب مسجل بالفعل بهذا البريد الإلكتروني أو رقم الهاتف.',
      409
    );
  }

  const { code, expiresInSeconds, resendAfterSeconds } = await issueOtp({
    email: cleanEmail,
    purpose: 'register',
  });

  const mailResult = await sendOtpEmail({
    to: cleanEmail,
    purpose: 'register',
    code,
    customerName: fullName.trim(),
  });

  res.status(200).json({
    ok: true,
    message: 'تم إرسال كود تفعيل الحساب إلى بريدك الإلكتروني.',
    expiresInSeconds,
    resendAfterSeconds,
    mode: mailResult.mode,
    ...(env.NODE_ENV === 'test' && mailResult.previewCode
      ? { previewCode: mailResult.previewCode }
      : {}),
  });
});

export const registerVerify = asyncHandler(async (req, res) => {
  const { fullName, phone, email, password, code } = req.body;
  const cleanEmail = email.trim().toLowerCase();
  const cleanPhone = normalizePhone(phone);

  if (!isValidEgyptianPhone(cleanPhone)) {
    throw new AppError(
      'من فضلك أدخل رقم هاتف مصري صحيح (مثال: ٠١٠١٢٣٤٥٦٧٨).',
      400
    );
  }

  const existing = await User.findOne({
    $or: [{ email: cleanEmail }, { phone: cleanPhone }],
  });
  if (existing) {
    throw new AppError(
      'يوجد حساب مسجل بالفعل بهذا البريد الإلكتروني أو رقم الهاتف.',
      409
    );
  }

  await verifyOtp({
    email: cleanEmail,
    purpose: 'register',
    code,
  });

  const passwordHash = await bcrypt.hash(password, 10);

  const user = await User.create({
    fullName: fullName.trim(),
    email: cleanEmail,
    phone: cleanPhone,
    passwordHash,
    isEmailVerified: true,
    role: 'customer',
  });

  const session = await buildAuthSessionResponse(user, res);

  res.status(201).json({
    ok: true,
    message: 'تم تفعيل بريدك الإلكتروني وإنشاء حسابك بنجاح.',
    ...session,
  });
});

export const login = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body;
  const cleanEmail = identifier.trim().toLowerCase();
  const cleanPhone = normalizePhone(identifier);

  const user = await User.findOne({
    $or: [{ email: cleanEmail }, { phone: cleanPhone }],
  }).select('+passwordHash');

  if (!user) {
    throw new AppError(
      'لم نجد حسابًا بهذا البريد الإلكتروني أو رقم الهاتف.',
      401
    );
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new AppError('كلمة المرور غير صحيحة. حاول مرة أخرى.', 401);
  }

  const session = await buildAuthSessionResponse(user, res);

  res.status(200).json({
    ok: true,
    message: `أهلاً بك، ${user.fullName}`,
    ...session,
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const rawToken =
    req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken || '';

  if (!rawToken) {
    throw new AppError('رمز تجديد الجلسة غير موجود.', 401);
  }

  let userId;
  try {
    userId = await rotateRefreshToken(rawToken);
  } catch {
    clearRefreshCookie(res);
    throw new AppError('انتهت صلاحية جلسة الدخول. سجّل الدخول مجددًا.', 401);
  }

  if (!userId) {
    clearRefreshCookie(res);
    throw new AppError('رمز تجديد الجلسة مستخدم أو غير صالح.', 401);
  }

  const user = await User.findById(userId);
  if (!user) {
    clearRefreshCookie(res);
    throw new AppError('الحساب غير موجود.', 401);
  }

  const session = await buildAuthSessionResponse(user, res);

  res.status(200).json({
    ok: true,
    ...session,
  });
});

export const logout = asyncHandler(async (req, res) => {
  const rawToken =
    req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken || '';
  await revokeRefreshToken(rawToken);
  clearRefreshCookie(res);

  res.status(200).json({
    ok: true,
    message: 'تم تسجيل خروجك بنجاح.',
  });
});

function maskEmail(email) {
  const [local, domain] = String(email || '').split('@');
  if (!local || !domain) return email;
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(5, local.length - 2))}${local.slice(-1)}@${domain}`;
}

export const forgotPasswordSendOtp = asyncHandler(async (req, res) => {
  const { identifier } = req.body;
  const cleanEmail = identifier.trim().toLowerCase();
  const cleanPhone = normalizePhone(identifier);

  const user = await User.findOne({
    $or: [{ email: cleanEmail }, { phone: cleanPhone }],
  });

  if (!user) {
    throw new AppError(
      'لا يوجد حساب مسجل بهذا البريد الإلكتروني أو رقم الهاتف.',
      404
    );
  }

  const { code, expiresInSeconds, resendAfterSeconds } = await issueOtp({
    email: user.email,
    purpose: 'reset_password',
  });

  const mailResult = await sendOtpEmail({
    to: user.email,
    purpose: 'reset_password',
    code,
    customerName: user.fullName,
  });

  res.status(200).json({
    ok: true,
    message: 'تم إرسال كود استعادة كلمة المرور إلى بريدك الإلكتروني.',
    targetEmail: maskEmail(user.email),
    expiresInSeconds,
    resendAfterSeconds,
    mode: mailResult.mode,
    ...(env.NODE_ENV === 'test' && mailResult.previewCode
      ? { previewCode: mailResult.previewCode }
      : {}),
  });
});

export const forgotPasswordReset = asyncHandler(async (req, res) => {
  const { identifier, code, newPassword } = req.body;
  const cleanEmail = identifier.trim().toLowerCase();
  const cleanPhone = normalizePhone(identifier);

  const user = await User.findOne({
    $or: [{ email: cleanEmail }, { phone: cleanPhone }],
  }).select('+passwordHash');

  if (!user) {
    throw new AppError(
      'لا يوجد حساب مسجل بهذا البريد الإلكتروني أو رقم الهاتف.',
      404
    );
  }

  await verifyOtp({
    email: user.email,
    purpose: 'reset_password',
    code,
  });

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  await user.save();

  // Revoke existing refresh tokens after password reset
  await RefreshToken.deleteMany({ userId: user._id });

  res.status(200).json({
    ok: true,
    message: 'تم تحديث كلمة المرور بنجاح، يمكنك تسجيل الدخول الآن.',
  });
});
