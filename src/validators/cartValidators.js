import { z } from 'zod';

const cartItemEntry = z.object({
  productId: z.string({ required_error: 'معرف المنتج مطلوب.' }).trim().min(1),
  quantity: z
    .number({ invalid_type_error: 'الكمية يجب أن تكون رقمًا.' })
    .int('الكمية يجب أن تكون رقمًا صحيحًا.')
    .min(1, 'الحد الأدنى للكمية هو ١.')
    .max(99, 'الحد الأقصى للكمية هو ٩٩.'),
});

export const syncCartSchema = z.object({
  items: z.array(cartItemEntry).default([]),
});

export const upsertCartItemSchema = cartItemEntry;
