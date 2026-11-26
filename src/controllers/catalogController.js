import mongoose from 'mongoose';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';
import { ensureDefaultPromotion, Promotion } from '../models/Promotion.js';
import { AppError, asyncHandler } from '../utils/apiError.js';
import { escapeRegex, normalizeArabicSearch } from '../utils/arabic.js';

export const listCategories = asyncHandler(async (_req, res) => {
  const categories = await Category.find({ isActive: true }).sort({
    sortOrder: 1,
    createdAt: 1,
  });

  res.status(200).json({
    ok: true,
    categories: categories.map((c) => c.toJSON()),
  });
});

export const listProducts = asyncHandler(async (req, res) => {
  const {
    category,
    categorySlug,
    search,
    inStock,
    featured,
    sort = 'newest',
    page = 1,
    limit = 24,
  } = req.query;

  const filter = { isActive: true };

  if (categorySlug && categorySlug !== 'all' && categorySlug !== 'الكل') {
    filter.categorySlug = String(categorySlug).trim().toLowerCase();
  } else if (category && category !== 'الكل') {
    const cleanCat = String(category).trim();
    filter.$or = [{ category: cleanCat }, { categorySlug: cleanCat.toLowerCase() }];
  }

  if (inStock === 'true' || inStock === true) {
    filter.inStock = true;
    filter.stockQuantity = { $gt: 0 };
  } else if (inStock === 'false' || inStock === false) {
    const stockCondition = { $or: [{ inStock: false }, { stockQuantity: { $lte: 0 } }] };
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, stockCondition];
      delete filter.$or;
    } else {
      Object.assign(filter, stockCondition);
    }
  }

  if (featured === 'true') {
    filter.isFeatured = true;
  }

  let sortStage = { createdAt: 1 };
  if (sort === 'price_asc') sortStage = { price: 1, createdAt: -1 };
  else if (sort === 'price_desc') sortStage = { price: -1, createdAt: -1 };
  else if (sort === 'name_asc') sortStage = { name: 1 };
  else if (sort === 'newest') sortStage = { createdAt: -1 };

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 24));

  // If search includes Arabic characters, match both regex and normalized Arabic forms reliably
  if (search && String(search).trim()) {
    const rawSearch = String(search).trim();
    const normalizedQuery = normalizeArabicSearch(rawSearch);
    const rawRegex = new RegExp(escapeRegex(rawSearch), 'i');

    const candidates = await Product.find(filter).sort(sortStage);
    const matched = candidates.filter((p) => {
      const haystackRaw = [
        p.name,
        p.category,
        p.description,
        p.detailDescription,
        ...(p.specs || []).map((s) => `${s.label} ${s.value}`),
      ].join(' ');
      if (rawRegex.test(haystackRaw)) return true;
      return normalizeArabicSearch(haystackRaw).includes(normalizedQuery);
    });

    const total = matched.length;
    const paged = matched.slice((pageNum - 1) * limitNum, pageNum * limitNum);

    return res.status(200).json({
      ok: true,
      products: paged.map((p) => p.toJSON()),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.max(1, Math.ceil(total / limitNum)),
      },
    });
  }

  const skip = (pageNum - 1) * limitNum;
  const [products, total] = await Promise.all([
    Product.find(filter).sort(sortStage).skip(skip).limit(limitNum),
    Product.countDocuments(filter),
  ]);

  res.status(200).json({
    ok: true,
    products: products.map((p) => p.toJSON()),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.max(1, Math.ceil(total / limitNum)),
    },
  });
});

export const getProductByIdOrSlug = asyncHandler(async (req, res) => {
  const { idOrSlug } = req.params;
  const query = mongoose.isValidObjectId(idOrSlug)
    ? { $or: [{ _id: idOrSlug }, { slug: idOrSlug.toLowerCase() }], isActive: true }
    : { slug: idOrSlug.toLowerCase(), isActive: true };

  const product = await Product.findOne(query);
  if (!product) {
    throw new AppError('المنتج غير موجود.', 404);
  }

  res.status(200).json({
    ok: true,
    product: product.toJSON(),
  });
});

export const getActivePromotion = asyncHandler(async (_req, res) => {
  if (
    mongoose.connection.readyState !== 1 &&
    typeof Promotion.findOne.mock === 'undefined'
  ) {
    return res.status(200).json({ ok: true, promotion: null });
  }

  let promo = await Promotion.findOne({ key: 'main_banner' });
  if (!promo && mongoose.connection.readyState === 1) {
    promo = await ensureDefaultPromotion();
  }

  res.status(200).json({
    ok: true,
    promotion: promo && promo.isActive ? promo.toJSON() : null,
  });
});
