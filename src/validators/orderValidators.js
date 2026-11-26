import { z } from 'zod';
import { toWesternDigits } from '../utils/arabic.js';

const orderItemSchema = z.object({
  productId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(99),
});

const addressObjSchema = z
  .object({
    governorate: z.string().trim().optional().default(''),
    city: z.string().trim().optional().default(''),
    address: z.string().trim().optional().default(''),
  })
  .optional();

export const sendCheckoutOtpSchema = z.object({
  useDefaultAddress: z.boolean().default(false),
  customerName: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  governorate: z.string().trim().optional().default(''),
  city: z.string().trim().optional().default(''),
  address: z.string().trim().optional().default(''),
  shippingAddress: addressObjSchema,
  items: z.array(orderItemSchema).optional(),
});

export const createOrderSchema = sendCheckoutOtpSchema.extend({
  code: z
    .string({ required_error: 'يرجى إدخال كود التحقق المكون من ٦ أرقام.' })
    .transform((val) => toWesternDigits(val).replace(/\s+/g, ''))
    .refine((val) => /^\d{6}$/.test(val), {
      message: 'كود التحقق يجب أن يكون مكونًا من ٦ أرقام.',
    }),
  notes: z.string().trim().max(500).optional().default(''),
  saveAsDefaultAddress: z.boolean().optional().default(false),
  paymentMethod: z.string().trim().optional().default('الدفع عند الاستلام'),
});
