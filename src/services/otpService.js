import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { OtpVerification } from '../models/OtpVerification.js';
import { AppError } from '../utils/apiError.js';
import { toWesternDigits } from '../utils/arabic.js';

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_ATTEMPTS = 5;

function hashOtpCode(email, purpose, code) {
  return crypto
    .createHmac('sha256', env.OTP_HMAC_SECRET)
    .update(`${email.toLowerCase()}:${purpose}:${code}`)
    .digest('hex');
}

export async function issueOtp({ email, purpose }) {
  const cleanEmail = email.trim().toLowerCase();
  const now = new Date();

  const existing = await OtpVerification.findOne({
    email: cleanEmail,
    purpose,
    consumedAt: null,
  }).sort({ createdAt: -1 });

  if (existing && existing.resendAvailableAt > now) {
    const retryAfterSeconds = Math.ceil(
      (existing.resendAvailableAt.getTime() - now.getTime()) / 1000
    );
    throw new AppError(
      `من فضلك انتظر ${retryAfterSeconds} ثانية قبل إعادة إرسال الكود.`,
      429,
      { retryAfterSeconds }
    );
  }

  // Invalidate previous active OTPs for this email & purpose
  await OtpVerification.deleteMany({
    email: cleanEmail,
    purpose,
    consumedAt: null,
  });

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashOtpCode(cleanEmail, purpose, code);

  await OtpVerification.create({
    email: cleanEmail,
    purpose,
    codeHash,
    attempts: 0,
    resendAvailableAt: new Date(now.getTime() + RESEND_COOLDOWN_MS),
    expiresAt: new Date(now.getTime() + OTP_TTL_MS),
  });

  return {
    code,
    expiresInSeconds: OTP_TTL_MS / 1000,
    resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
  };
}

export async function verifyOtp({ email, purpose, code, session = null }) {
  const cleanEmail = email.trim().toLowerCase();
  const normalizedCode = toWesternDigits(String(code ?? '')).replace(/\D/g, '');

  if (normalizedCode.length !== 6) {
    throw new AppError('من فضلك أدخل كود التحقق المكوّن من ٦ أرقام.', 400);
  }

  const query = OtpVerification.findOne({
    email: cleanEmail,
    purpose,
    consumedAt: null,
  }).sort({ createdAt: -1 });

  if (session) query.session(session);
  const record = await query;

  if (!record) {
    throw new AppError(
      'لا يوجد كود تحقق نشط لهذا البريد. اضغط على إعادة إرسال الكود.',
      400
    );
  }

  const now = new Date();
  if (record.expiresAt <= now) {
    throw new AppError(
      'انتهت صلاحية كود التحقق. اضغط على إعادة إرسال الكود.',
      400
    );
  }

  if (record.attempts >= MAX_ATTEMPTS) {
    throw new AppError(
      'تم تجاوز الحد الأقصى للمحاولات. اضغط على إعادة إرسال الكود.',
      429
    );
  }

  const expectedHash = hashOtpCode(cleanEmail, purpose, normalizedCode);
  const a = Buffer.from(expectedHash, 'hex');
  const b = Buffer.from(record.codeHash, 'hex');

  const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!isMatch) {
    record.attempts += 1;
    await record.save();
    const remaining = Math.max(0, MAX_ATTEMPTS - record.attempts);
    throw new AppError(
      remaining > 0
        ? `كود التحقق غير صحيح. المحاولات المتبقية: ${remaining}`
        : 'كود التحقق غير صحيح وتم استنفاد المحاولات. اطلب كودًا جديدًا.',
      400,
      { remainingAttempts: remaining }
    );
  }

  record.consumedAt = now;
  await record.save(session ? { session } : undefined);

  return { verifiedAt: now };
}
