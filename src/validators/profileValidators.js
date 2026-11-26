import { z } from 'zod';

export const updateProfileSchema = z.object({
  fullName: z
    .string({ required_error: 'الاسم الكامل مطلوب.' })
    .trim()
    .min(3, 'يرجى إدخال الاسم الكامل (٣ أحرف على الأقل).')
    .max(120, 'الاسم طويل جدًا.'),
  phone: z
    .string({ required_error: 'رقم الهاتف مطلوب.' })
    .trim()
    .min(8, 'من فضلك أدخل رقم هاتف صحيح.'),
  email: z
    .string({ required_error: 'البريد الإلكتروني مطلوب.' })
    .trim()
    .email('يرجى إدخال بريد إلكتروني صحيح.'),
  governorate: z.string().trim().optional().default(''),
  city: z.string().trim().optional().default(''),
  address: z.string().trim().optional().default(''),
});

export const changePasswordSchema = z.object({
  currentPassword: z
    .string({ required_error: 'كلمة المرور الحالية مطلوبة.' })
    .min(1, 'يرجى إدخال كلمة المرور الحالية.'),
  newPassword: z
    .string({ required_error: 'كلمة المرور الجديدة مطلوبة.' })
    .min(6, 'كلمة المرور الجديدة يجب أن تكون ٦ أحرف على الأقل.')
    .max(128, 'كلمة المرور طويلة جدًا.'),
});
