import { z } from 'zod';
import { ORDER_STATUS_LIST } from '../models/Order.js';
import { PROMOTION_THEMES, PROMOTION_TRIGGERS } from '../models/Promotion.js';

const productSpecInputSchema = z.union([
  z.object({
    label: z.string().trim().min(1),
    value: z.string().trim().min(1),
  }),
  z.string().trim().min(1),
]);

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUS_LIST, {
    errorMap: () => ({ message: 'حالة الطلب المرسلة غير صالحة.' }),
  }),
});

export const createProductSchema = z
  .object({
    name: z
      .string({ required_error: 'اسم المنتج مطلوب.' })
      .trim()
      .min(2, 'اسم المنتج قصير جدًا.')
      .max(200),
    slug: z.string().trim().optional(),
    categoryId: z.string().trim().optional(),
    category: z.string().trim().optional(),
    categorySlug: z.string().trim().optional(),
    price: z
      .number({ required_error: 'سعر المنتج مطلوب.' })
      .min(1, 'سعر المنتج يجب أن يكون أكبر من صفر.'),
    cardImage: z.string().trim().optional(),
    image: z.string().trim().optional(),
    gallery: z.array(z.string().trim()).optional().default([]),
    description: z
      .string({ required_error: 'وصف المنتج مطلوب.' })
      .trim()
      .min(3, 'أدخل وصفًا واضحًا للمنتج.'),
    detailDescription: z.string().trim().optional().default(''),
    specs: z.array(productSpecInputSchema).optional().default([]),
    stockQuantity: z.number().int().min(0).optional().default(25),
    inStock: z.boolean().optional(),
    isFeatured: z.boolean().optional().default(true),
    isActive: z.boolean().optional().default(true),
  })
  .refine((data) => Boolean(data.categoryId || data.category || data.categorySlug), {
    message: 'يرجى تحديد القسم للمنتج.',
    path: ['category'],
  })
  .refine((data) => Boolean((data.cardImage || data.image || '').trim()), {
    message: 'صورة المنتج مطلوبة.',
    path: ['cardImage'],
  });

export const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  categoryId: z.string().trim().optional(),
  category: z.string().trim().min(1).optional(),
  categorySlug: z.string().trim().min(1).optional(),
  price: z.number().min(1).optional(),
  cardImage: z.string().trim().min(1).optional(),
  image: z.string().trim().min(1).optional(),
  gallery: z.array(z.string().trim()).optional(),
  description: z.string().trim().min(1).optional(),
  detailDescription: z.string().trim().optional(),
  specs: z.array(productSpecInputSchema).optional(),
  stockQuantity: z.number().int().min(0).optional(),
  inStock: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const createCategorySchema = z.object({
  name: z
    .string({ required_error: 'اسم القسم مطلوب.' })
    .trim()
    .min(2, 'اسم القسم قصير جدًا.')
    .max(80),
  slug: z.string().trim().optional(),
  subtitle: z.string().trim().max(120).optional().default('اكتشف المنتجات'),
  image: z.string().trim().min(1).optional().default('/images/laptop.png'),
  sortOrder: z.number().int().min(0).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

export const updateCategorySchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  subtitle: z.string().trim().max(120).optional(),
  image: z.string().trim().min(1).optional(),
  sortOrder: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export const createGovernorateSchema = z.object({
  name: z
    .string({ required_error: 'اسم المحافظة مطلوب.' })
    .trim()
    .min(2, 'اسم المحافظة قصير جدًا.')
    .max(80),
  fee: z
    .number({ required_error: 'رسوم الشحن مطلوبة.' })
    .min(0, 'رسوم الشحن لا يمكن أن تكون سالبة.'),
  eta: z.string().trim().min(2).optional().default('خلال ٢–٣ أيام'),
  isActive: z.boolean().optional().default(true),
});

export const updateGovernorateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  fee: z.number().min(0).optional(),
  eta: z.string().trim().min(2).optional(),
  isActive: z.boolean().optional(),
});

export const updatePromotionSchema = z.object({
  isActive: z.boolean().optional(),
  badgeText: z.string().trim().max(60).optional(),
  title: z
    .string({ required_error: 'نص العرض الرئيسي مطلوب.' })
    .trim()
    .min(4, 'أدخل نصًا واضحًا للعرض.')
    .max(220),
  giftName: z.string().trim().max(140).optional().default(''),
  triggerType: z.enum(PROMOTION_TRIGGERS).optional().default('category'),
  triggerCategorySlug: z.string().trim().max(80).optional().default(''),
  triggerMinTotal: z.number().min(0).optional().default(0),
  ctaText: z.string().trim().max(60).optional().default('استفد من العرض'),
  ctaLink: z.string().trim().max(240).optional().default('/products'),
  theme: z.enum(PROMOTION_THEMES).optional().default('navy-orange'),
});
