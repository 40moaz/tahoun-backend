import { z } from 'zod';
import { toWesternDigits } from '../utils/arabic.js';

const otpCodeSchema = z
  .string({ required_error: 'يرجى إدخال كود التحقق.' })
  .transform((val) => toWesternDigits(val).replace(/\s+/g, ''))
  .refine((val) => /^\d{6}$/.test(val), {
    message: 'كود التحقق يجب أن يكون مكونًا من ٦ أرقام.',
  });

export const registerSendOtpSchema = z.object({
  fullName: z
    .string({ required_error: 'الاسم الكامل مطلوب.' })
    .trim()
    .min(3, 'يرجى إدخال الاسم الكامل (٣ أحرف على الأقل).')
    .max(120, 'الاسم طويل جدًا.'),
  phone: z
    .string({ required_error: 'رقم الهاتف مطلوب.' })
    .trim()
    .min(8, 'رقم الهاتف غير مكتمل.'),
  email: z
    .string({ required_error: 'البريد الإلكتروني مطلوب.' })
    .trim()
    .email('يرجى إدخال بريد إلكتروني صحيح.'),
  password: z
    .string({ required_error: 'كلمة المرور مطلوبة.' })
    .min(6, 'كلمة المرور يجب أن تكون ٦ أحرف على الأقل.')
    .max(128, 'كلمة المرور طويلة جدًا.'),
});

export const registerVerifySchema = registerSendOtpSchema.extend({
  code: otpCodeSchema,
});

export const loginSchema = z.object({
  identifier: z
    .string({ required_error: 'البريد الإلكتروني أو رقم الهاتف مطلوب.' })
    .trim()
    .min(3, 'أدخل البريد الإلكتروني أو رقم الهاتف.'),
  password: z
    .string({ required_error: 'كلمة المرور مطلوبة.' })
    .min(1, 'كلمة المرور مطلوبة.'),
});

export const refreshSchema = z
  .object({
    refreshToken: z.string().optional(),
  })
  .optional()
  .default({});

export const forgotPasswordSendOtpSchema = z.object({
  identifier: z
    .string({ required_error: 'أدخل البريد الإلكتروني أو رقم الهاتف.' })
    .trim()
    .min(3, 'أدخل البريد الإلكتروني أو رقم الهاتف المسجل.'),
});

export const forgotPasswordResetSchema = z.object({
  identifier: z
    .string({ required_error: 'أدخل البريد الإلكتروني أو رقم الهاتف.' })
    .trim()
    .min(3, 'أدخل البريد الإلكتروني أو رقم الهاتف.'),
  code: otpCodeSchema,
  newPassword: z
    .string({ required_error: 'كلمة المرور الجديدة مطلوبة.' })
    .min(6, 'كلمة المرور الجديدة يجب أن تكون ٦ أحرف على الأقل.')
    .max(128, 'كلمة المرور طويلة جدًا.'),
});
