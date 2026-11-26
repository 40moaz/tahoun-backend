import mongoose from 'mongoose';

const { Schema } = mongoose;

export const PROMOTION_THEMES = ['navy-orange', 'orange', 'blue'];
export const PROMOTION_TRIGGERS = ['category', 'min_total', 'always'];

const promotionSchema = new Schema(
  {
    key: {
      type: String,
      default: 'main_banner',
      unique: true,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    badgeText: {
      type: String,
      default: 'عرض خاص + هدية',
      trim: true,
      maxlength: 60,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 220,
    },
    giftName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 140,
    },
    triggerType: {
      type: String,
      enum: PROMOTION_TRIGGERS,
      default: 'category',
    },
    triggerCategorySlug: {
      type: String,
      default: 'laptops',
      lowercase: true,
      trim: true,
    },
    triggerMinTotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    ctaText: {
      type: String,
      default: 'استفد من العرض',
      trim: true,
      maxlength: 60,
    },
    ctaLink: {
      type: String,
      default: '/products?category=laptops',
      trim: true,
      maxlength: 240,
    },
    theme: {
      type: String,
      enum: PROMOTION_THEMES,
      default: 'navy-orange',
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const Promotion = mongoose.model('Promotion', promotionSchema);

const DEFAULT_PROMOTION_DATA = {
  key: 'main_banner',
  isActive: true,
  badgeText: 'عرض خاص + هدية',
  title: 'اشترِ أي جهاز لابتوب الآن واحصل على ماوس لاسلكي احترافي هدية مجانًا!',
  giftName: 'ماوس لاسلكي احترافي (هدية مجانية)',
  triggerType: 'category',
  triggerCategorySlug: 'laptops',
  triggerMinTotal: 0,
  ctaText: 'اكتشف أجهزة اللابتوب',
  ctaLink: '/products?category=laptops',
  theme: 'navy-orange',
};

export async function ensureDefaultPromotion() {
  if (
    mongoose.connection.readyState !== 1 &&
    typeof Promotion.findOne.mock === 'undefined'
  ) {
    return null;
  }

  const existing = await Promotion.findOne({ key: 'main_banner' });
  if (existing) return existing;

  try {
    return await Promotion.create(DEFAULT_PROMOTION_DATA);
  } catch (err) {
    if (err?.code === 11000) {
      return Promotion.findOne({ key: 'main_banner' });
    }
    throw err;
  }
}

export async function getActivePromotionSafe(session = null) {
  if (
    mongoose.connection.readyState !== 1 &&
    typeof Promotion.findOne.mock === 'undefined'
  ) {
    return null;
  }

  const query = Promotion.findOne({ key: 'main_banner', isActive: true });
  if (session) query.session(session);
  return query;
}

export function evaluatePromotionGift(promotion, itemsWithProduct, subtotal) {
  if (!promotion || !promotion.isActive) return '';
  const gift = String(promotion.giftName || '').trim();
  if (!gift) return '';

  const triggerType = promotion.triggerType || 'always';
  if (triggerType === 'always') {
    return gift;
  }

  if (triggerType === 'min_total') {
    const minTotal = Number(promotion.triggerMinTotal || 0);
    return subtotal >= minTotal ? gift : '';
  }

  if (triggerType === 'category') {
    const targetSlug = String(promotion.triggerCategorySlug || '').trim().toLowerCase();
    if (!targetSlug) return '';
    const hasMatch = (itemsWithProduct || []).some(
      (entry) =>
        String(entry?.product?.categorySlug || '').trim().toLowerCase() ===
        targetSlug
    );
    return hasMatch ? gift : '';
  }

  return '';
}
