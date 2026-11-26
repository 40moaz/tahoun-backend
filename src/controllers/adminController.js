import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { isProd } from '../config/env.js';
import { Category } from '../models/Category.js';
import { GovernorateShipping } from '../models/GovernorateShipping.js';
import { ORDER_STATUS_LIST, Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { ensureDefaultPromotion, Promotion } from '../models/Promotion.js';
import { User } from '../models/User.js';
import { createRefreshToken, signAccessToken } from '../services/tokenService.js';
import { processAndStoreImage } from '../services/uploadService.js';
import { AppError, asyncHandler } from '../utils/apiError.js';
import {
  escapeRegex,
  normalizeArabicSearch,
  normalizePhone,
  slugifyArabicSafe,
} from '../utils/arabic.js';

const REFRESH_COOKIE_NAME = 'tahoun_refresh_token';

function isReplicaSetUnsupportedError(err) {
  const msg = String(err?.message || '');
  return (
    err?.code === 20 ||
    msg.includes('Transaction numbers are only allowed on a replica set member')
  );
}

function formatAdminOrder(orderDoc) {
  const json = orderDoc.toJSON();
  const populatedUser =
    orderDoc.userId && typeof orderDoc.userId === 'object' && orderDoc.userId.email
      ? orderDoc.userId
      : null;

  return {
    ...json,
    customerId: populatedUser ? String(populatedUser._id) : String(orderDoc.userId),
    customerName: populatedUser?.fullName || json.delivery?.fullName || '',
    customerEmail: populatedUser?.email || '',
  };
}

function normalizeProductSpecs(rawSpecs) {
  if (!Array.isArray(rawSpecs)) return [];
  return rawSpecs
    .map((entry) => {
      if (entry && typeof entry === 'object' && entry.label && entry.value) {
        return {
          label: String(entry.label).trim(),
          value: String(entry.value).trim(),
        };
      }
      if (typeof entry === 'string' && entry.trim()) {
        const parts = entry.split(':');
        if (parts.length >= 2) {
          return {
            label: parts[0].trim(),
            value: parts.slice(1).join(':').trim(),
          };
        }
        return { label: 'مواصفة', value: entry.trim() };
      }
      return null;
    })
    .filter(Boolean);
}

async function resolveCategoryForProduct(input) {
  if (input.categoryId && mongoose.isValidObjectId(input.categoryId)) {
    const byId = await Category.findById(input.categoryId);
    if (byId) return byId;
  }
  if (input.categorySlug) {
    const bySlug = await Category.findOne({
      slug: String(input.categorySlug).trim().toLowerCase(),
    });
    if (bySlug) return bySlug;
  }
  if (input.category) {
    const clean = String(input.category).trim();
    const byNameOrSlug = await Category.findOne({
      $or: [{ name: clean }, { slug: clean.toLowerCase() }],
    });
    if (byNameOrSlug) return byNameOrSlug;
  }
  return null;
}

export const adminLogin = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body;
  const cleanEmail = identifier.trim().toLowerCase();
  const cleanPhone = normalizePhone(identifier);

  const user = await User.findOne({
    $or: [{ email: cleanEmail }, { phone: cleanPhone }],
  }).select('+passwordHash');

  if (!user || user.role !== 'admin') {
    throw new AppError(
      'بيانات دخول الإدارة غير صحيحة أو الحساب لا يملك صلاحية الإدارة.',
      401
    );
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new AppError('كلمة المرور غير صحيحة.', 401);
  }

  const accessToken = signAccessToken(user);
  const refreshToken = await createRefreshToken(user);

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth',
  });

  res.status(200).json({
    ok: true,
    message: 'تم تسجيل دخول الإدارة بنجاح.',
    accessToken,
    refreshToken,
    user: user.toPublicJSON(),
  });
});

export const getOverview = asyncHandler(async (_req, res) => {
  const [
    salesAgg,
    statusAgg,
    govAgg,
    topProductsAgg,
    recentOrders,
    totalOrders,
    pendingCount,
    inStockCount,
    outOfStockCount,
    totalProducts,
    totalCustomers,
  ] = await Promise.all([
    Order.aggregate([
      { $match: { status: { $ne: 'ملغي' } } },
      {
        $group: {
          _id: null,
          totalSales: { $sum: '$total' },
          totalShipping: { $sum: '$shippingFee' },
          activeOrders: { $sum: 1 },
        },
      },
    ]),
    Order.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          revenue: { $sum: '$total' },
        },
      },
    ]),
    Order.aggregate([
      { $match: { status: { $ne: 'ملغي' } } },
      {
        $group: {
          _id: '$delivery.governorate',
          ordersCount: { $sum: 1 },
          totalRevenue: { $sum: '$total' },
        },
      },
      { $sort: { totalRevenue: -1 } },
    ]),
    Order.aggregate([
      { $match: { status: { $ne: 'ملغي' } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.name',
          quantitySold: { $sum: '$items.quantity' },
          revenue: {
            $sum: { $multiply: ['$items.price', '$items.quantity'] },
          },
        },
      },
      { $sort: { quantitySold: -1 } },
      { $limit: 5 },
    ]),
    Order.find({})
      .sort({ createdAt: -1 })
      .limit(6)
      .populate('userId', 'fullName email phone'),
    Order.countDocuments({}),
    Order.countDocuments({ status: 'قيد التأكيد' }),
    Product.countDocuments({ inStock: true, stockQuantity: { $gt: 0 } }),
    Product.countDocuments({
      $or: [{ inStock: false }, { stockQuantity: { $lte: 0 } }],
    }),
    Product.countDocuments({}),
    User.countDocuments({ role: 'customer' }),
  ]);

  const statusMap = new Map(statusAgg.map((s) => [s._id, s]));
  const statusBreakdown = ORDER_STATUS_LIST.map((status) => ({
    status,
    count: statusMap.get(status)?.count || 0,
    revenue: statusMap.get(status)?.revenue || 0,
  }));

  res.status(200).json({
    ok: true,
    stats: {
      totalSales: salesAgg[0]?.totalSales || 0,
      totalShippingRevenue: salesAgg[0]?.totalShipping || 0,
      activeOrdersCount: salesAgg[0]?.activeOrders || 0,
      totalOrders,
      pendingCount,
      inStockCount,
      outOfStockCount,
      totalProducts,
      totalCustomers,
    },
    statusBreakdown,
    governorateSales: govAgg.map((g) => ({
      governorate: g._id,
      ordersCount: g.ordersCount,
      totalRevenue: g.totalRevenue,
    })),
    topProducts: topProductsAgg.map((p) => ({
      name: p._id,
      quantitySold: p.quantitySold,
      revenue: p.revenue,
    })),
    recentOrders: recentOrders.map(formatAdminOrder),
  });
});

// ---------------- ORDERS ----------------

export const listOrders = asyncHandler(async (req, res) => {
  const { status, search, governorate, page = 1, limit = 30 } = req.query;

  const filter = {};
  if (status && status !== 'الكل') {
    filter.status = status;
  }
  if (governorate && governorate !== 'الكل') {
    filter['delivery.governorate'] = governorate;
  }
  if (search && search.trim()) {
    const pattern = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { orderNumber: pattern },
      { 'delivery.fullName': pattern },
      { 'delivery.phone': pattern },
      { 'delivery.governorate': pattern },
      { 'delivery.city': pattern },
      { 'delivery.address': pattern },
    ];
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 30));
  const skip = (pageNum - 1) * limitNum;

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .populate('userId', 'fullName email phone'),
    Order.countDocuments(filter),
  ]);

  res.status(200).json({
    ok: true,
    orders: orders.map(formatAdminOrder),
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.max(1, Math.ceil(total / limitNum)),
    },
  });
});

export const getOrderDetail = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const query = mongoose.isValidObjectId(orderId)
    ? { $or: [{ _id: orderId }, { orderNumber: orderId }] }
    : { orderNumber: orderId };

  const order = await Order.findOne(query).populate(
    'userId',
    'fullName email phone'
  );
  if (!order) {
    throw new AppError('الطلب غير موجود.', 404);
  }

  res.status(200).json({
    ok: true,
    order: formatAdminOrder(order),
  });
});

export const updateOrderStatus = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const { status: nextStatus } = req.body;

  const runUpdate = async (session = null) => {
    const query = mongoose.isValidObjectId(orderId)
      ? { $or: [{ _id: orderId }, { orderNumber: orderId }] }
      : { orderNumber: orderId };
    const findQuery = Order.findOne(query).populate(
      'userId',
      'fullName email phone'
    );
    if (session) findQuery.session(session);
    const order = await findQuery;

    if (!order) {
      throw new AppError('الطلب غير موجود.', 404);
    }

    const prevStatus = order.status;
    if (prevStatus === nextStatus) {
      return order;
    }

    // Restore stock when transitioning into 'ملغي'
    if (prevStatus !== 'ملغي' && nextStatus === 'ملغي') {
      for (const item of order.items) {
        await Product.findByIdAndUpdate(
          item.productId,
          {
            $inc: { stockQuantity: item.quantity },
            $set: { inStock: true },
          },
          session ? { session } : undefined
        );
      }
    }

    // Deduct stock again if un-cancelling an order
    if (prevStatus === 'ملغي' && nextStatus !== 'ملغي') {
      for (const item of order.items) {
        const updated = await Product.findOneAndUpdate(
          {
            _id: item.productId,
            stockQuantity: { $gte: item.quantity },
          },
          { $inc: { stockQuantity: -item.quantity } },
          { new: true, ...(session ? { session } : {}) }
        );
        if (!updated) {
          throw new AppError(
            `لا يمكن استعادة حالة الطلب لأن المخزون غير كافٍ للمنتج "${item.name}".`,
            409
          );
        }
        if (updated.stockQuantity <= 0) {
          updated.stockQuantity = 0;
          updated.inStock = false;
          await updated.save(session ? { session } : undefined);
        }
      }
    }

    order.status = nextStatus;
    await order.save(session ? { session } : undefined);

    return order;
  };

  let updatedOrder;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      updatedOrder = await runUpdate(session);
    });
  } catch (err) {
    if (isReplicaSetUnsupportedError(err)) {
      updatedOrder = await runUpdate(null);
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  res.status(200).json({
    ok: true,
    message: `تم تحديث حالة الطلب إلى "${nextStatus}".`,
    order: formatAdminOrder(updatedOrder),
  });
});

// ---------------- PRODUCTS ----------------

export const listAdminProducts = asyncHandler(async (req, res) => {
  const { category, search, inStock } = req.query;
  const filter = {};

  if (category && category !== 'الكل') {
    const clean = String(category).trim();
    filter.$or = [{ category: clean }, { categorySlug: clean.toLowerCase() }];
  }
  if (inStock === 'true') {
    filter.inStock = true;
    filter.stockQuantity = { $gt: 0 };
  } else if (inStock === 'false') {
    const cond = { $or: [{ inStock: false }, { stockQuantity: { $lte: 0 } }] };
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, cond];
      delete filter.$or;
    } else {
      Object.assign(filter, cond);
    }
  }

  let products = await Product.find(filter).sort({ createdAt: -1 });

  if (search && String(search).trim()) {
    const rawSearch = String(search).trim();
    const normSearch = normalizeArabicSearch(rawSearch);
    const rawRegex = new RegExp(escapeRegex(rawSearch), 'i');
    products = products.filter((p) => {
      const hay = `${p.name} ${p.category} ${p.slug} ${p.description}`;
      return (
        rawRegex.test(hay) || normalizeArabicSearch(hay).includes(normSearch)
      );
    });
  }

  res.status(200).json({
    ok: true,
    products: products.map((p) => p.toJSON()),
  });
});

export const createProduct = asyncHandler(async (req, res) => {
  const {
    name,
    slug,
    categoryId,
    category,
    categorySlug,
    price,
    cardImage,
    image,
    gallery = [],
    description,
    detailDescription = '',
    specs = [],
    stockQuantity = 25,
    inStock,
    isFeatured = true,
    isActive = true,
  } = req.body;

  const resolvedCat = await resolveCategoryForProduct({
    categoryId,
    category,
    categorySlug,
  });

  if (!resolvedCat) {
    throw new AppError('القسم المحدد غير موجود. اختر قسمًا صحيحًا.', 400);
  }

  const baseSlug = slug?.trim().toLowerCase() || slugifyArabicSafe(name, 'product');
  const existsSlug = await Product.findOne({ slug: baseSlug });
  const finalSlug = existsSlug
    ? `${baseSlug}-${Date.now().toString(36)}`
    : baseSlug;

  const primaryImg = (cardImage || image || '').trim();
  const normalizedGallery = Array.isArray(gallery) && gallery.length > 0
    ? gallery.map((g) => String(g).trim()).filter(Boolean)
    : [primaryImg];

  const qty = Math.max(0, Math.floor(Number(stockQuantity)));
  const resolvedInStock =
    typeof inStock === 'boolean' ? inStock && qty > 0 : qty > 0;

  const product = await Product.create({
    slug: finalSlug,
    name: name.trim(),
    categoryId: resolvedCat._id,
    category: resolvedCat.name,
    categorySlug: resolvedCat.slug,
    price: Number(price),
    stockQuantity: qty,
    inStock: resolvedInStock,
    cardImage: primaryImg,
    gallery: normalizedGallery,
    description: description.trim(),
    detailDescription: (detailDescription || description).trim(),
    specs: normalizeProductSpecs(specs),
    isFeatured: Boolean(isFeatured),
    isActive: Boolean(isActive),
  });

  res.status(201).json({
    ok: true,
    message: 'تمت إضافة المنتج بنجاح.',
    product: product.toJSON(),
  });
});

export const updateProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = mongoose.isValidObjectId(id)
    ? { $or: [{ _id: id }, { slug: id.toLowerCase() }] }
    : { slug: id.toLowerCase() };

  const product = await Product.findOne(query);
  if (!product) {
    throw new AppError('المنتج غير موجود.', 404);
  }

  const updates = req.body;

  if (updates.categoryId || updates.category || updates.categorySlug) {
    const resolvedCat = await resolveCategoryForProduct(updates);
    if (!resolvedCat) {
      throw new AppError('القسم المحدد غير موجود.', 400);
    }
    product.categoryId = resolvedCat._id;
    product.category = resolvedCat.name;
    product.categorySlug = resolvedCat.slug;
  }

  if (updates.name !== undefined) product.name = updates.name.trim();
  if (updates.price !== undefined) product.price = Number(updates.price);

  const imgInput = updates.cardImage ?? updates.image;
  if (imgInput !== undefined) {
    product.cardImage = imgInput.trim();
  }
  if (updates.gallery !== undefined && Array.isArray(updates.gallery)) {
    product.gallery = updates.gallery.map((g) => String(g).trim()).filter(Boolean);
  }
  if (updates.description !== undefined) {
    product.description = updates.description.trim();
  }
  if (updates.detailDescription !== undefined) {
    product.detailDescription = updates.detailDescription.trim();
  }
  if (updates.specs !== undefined) {
    product.specs = normalizeProductSpecs(updates.specs);
  }
  if (updates.isFeatured !== undefined) {
    product.isFeatured = Boolean(updates.isFeatured);
  }
  if (updates.isActive !== undefined) {
    product.isActive = Boolean(updates.isActive);
  }
  if (updates.stockQuantity !== undefined) {
    product.stockQuantity = Math.max(0, Math.floor(Number(updates.stockQuantity)));
  }

  if (updates.inStock !== undefined) {
    product.inStock = Boolean(updates.inStock) && product.stockQuantity > 0;
  } else if (updates.stockQuantity !== undefined) {
    product.inStock = product.stockQuantity > 0;
  }

  await product.save();

  res.status(200).json({
    ok: true,
    message: 'تم تحديث بيانات المنتج بنجاح.',
    product: product.toJSON(),
  });
});

export const toggleProductStock = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = mongoose.isValidObjectId(id)
    ? { $or: [{ _id: id }, { slug: id.toLowerCase() }] }
    : { slug: id.toLowerCase() };

  const product = await Product.findOne(query);
  if (!product) {
    throw new AppError('المنتج غير موجود.', 404);
  }

  const nextInStock = !product.inStock;
  product.inStock = nextInStock;
  if (nextInStock && product.stockQuantity <= 0) {
    product.stockQuantity = 10;
  }

  await product.save();

  res.status(200).json({
    ok: true,
    message: nextInStock
      ? 'تم تفعيل توفر المنتج في المخزون.'
      : 'تم تعيين المنتج كغير متوفر.',
    product: product.toJSON(),
  });
});

export const deleteProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = mongoose.isValidObjectId(id)
    ? { $or: [{ _id: id }, { slug: id.toLowerCase() }] }
    : { slug: id.toLowerCase() };

  const deleted = await Product.findOneAndDelete(query);
  if (!deleted) {
    throw new AppError('المنتج غير موجود.', 404);
  }

  res.status(200).json({
    ok: true,
    message: 'تم حذف المنتج بنجاح.',
  });
});

// ---------------- CATEGORIES ----------------

export const listAdminCategories = asyncHandler(async (_req, res) => {
  const [categories, countsAgg] = await Promise.all([
    Category.find({}).sort({ sortOrder: 1, createdAt: 1 }),
    Product.aggregate([
      { $group: { _id: '$categoryId', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = new Map(countsAgg.map((c) => [String(c._id), c.count]));

  res.status(200).json({
    ok: true,
    categories: categories.map((c) => ({
      ...c.toJSON(),
      productsCount: countMap.get(String(c._id)) || 0,
    })),
  });
});

export const createCategory = asyncHandler(async (req, res) => {
  const {
    name,
    slug,
    subtitle = 'اكتشف المنتجات',
    image = '/images/laptop.png',
    sortOrder = 0,
    isActive = true,
  } = req.body;

  const cleanName = name.trim();
  const baseSlug = slug?.trim().toLowerCase() || slugifyArabicSafe(cleanName, 'category');

  const category = await Category.create({
    name: cleanName,
    slug: baseSlug,
    subtitle: subtitle.trim(),
    image: image.trim(),
    sortOrder: Number(sortOrder) || 0,
    isActive: Boolean(isActive),
  });

  res.status(201).json({
    ok: true,
    message: 'تم إضافة القسم بنجاح.',
    category: category.toJSON(),
  });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = mongoose.isValidObjectId(id)
    ? { $or: [{ _id: id }, { slug: id.toLowerCase() }] }
    : { slug: id.toLowerCase() };

  const category = await Category.findOne(query);
  if (!category) {
    throw new AppError('القسم غير موجود.', 404);
  }

  const prevName = category.name;
  const { name, subtitle, image, sortOrder, isActive } = req.body;

  if (name !== undefined && name.trim()) category.name = name.trim();
  if (subtitle !== undefined) category.subtitle = subtitle.trim();
  if (image !== undefined) category.image = image.trim();
  if (sortOrder !== undefined) category.sortOrder = Number(sortOrder) || 0;
  if (isActive !== undefined) category.isActive = Boolean(isActive);

  await category.save();

  if (prevName !== category.name) {
    await Product.updateMany(
      { categoryId: category._id },
      { $set: { category: category.name, categorySlug: category.slug } }
    );
  }

  res.status(200).json({
    ok: true,
    message: 'تم تحديث بيانات القسم.',
    category: category.toJSON(),
  });
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = mongoose.isValidObjectId(id)
    ? { $or: [{ _id: id }, { slug: id.toLowerCase() }] }
    : { slug: id.toLowerCase() };

  const category = await Category.findOne(query);
  if (!category) {
    throw new AppError('القسم غير موجود.', 404);
  }

  const linkedProducts = await Product.countDocuments({
    categoryId: category._id,
  });
  if (linkedProducts > 0) {
    throw new AppError(
      `لا يمكن حذف القسم "${category.name}" لوجود ${linkedProducts} منتج مرتبط به.`,
      400
    );
  }

  await category.deleteOne();

  res.status(200).json({
    ok: true,
    message: 'تم حذف القسم بنجاح.',
  });
});

// ---------------- SHIPPING GOVERNORATES ----------------

export const listAdminGovernorates = asyncHandler(async (_req, res) => {
  const governorates = await GovernorateShipping.find({}).sort({
    fee: 1,
    createdAt: 1,
  });

  res.status(200).json({
    ok: true,
    governorates: governorates.map((g) => g.toJSON()),
  });
});

export const createGovernorate = asyncHandler(async (req, res) => {
  const {
    name,
    fee,
    eta = 'خلال ٢–٣ أيام',
    isActive = true,
  } = req.body;

  const gov = await GovernorateShipping.create({
    name: name.trim(),
    fee: Number(fee),
    eta: eta.trim(),
    isActive: Boolean(isActive),
  });

  res.status(201).json({
    ok: true,
    message: 'تمت إضافة المحافظة بنجاح.',
    governorate: gov.toJSON(),
  });
});

export const updateGovernorate = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = mongoose.isValidObjectId(id)
    ? { _id: id }
    : { name: id };

  const gov = await GovernorateShipping.findOne(query);
  if (!gov) {
    throw new AppError('المحافظة غير موجودة.', 404);
  }

  if (req.body.name !== undefined) gov.name = req.body.name.trim();
  if (req.body.fee !== undefined) gov.fee = Number(req.body.fee);
  if (req.body.eta !== undefined) gov.eta = req.body.eta.trim();
  if (req.body.isActive !== undefined) gov.isActive = Boolean(req.body.isActive);

  await gov.save();

  res.status(200).json({
    ok: true,
    message: 'تم تحديث إعدادات الشحن للمحافظة.',
    governorate: gov.toJSON(),
  });
});

export const toggleGovernorateActive = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = mongoose.isValidObjectId(id)
    ? { _id: id }
    : { name: id };

  const gov = await GovernorateShipping.findOne(query);
  if (!gov) {
    throw new AppError('المحافظة غير موجودة.', 404);
  }

  gov.isActive = !gov.isActive;
  await gov.save();

  res.status(200).json({
    ok: true,
    message: gov.isActive
      ? `تم تفعيل التوصيل لمحافظة ${gov.name}.`
      : `تم إيقاف التوصيل لمحافظة ${gov.name} مؤقتًا.`,
    governorate: gov.toJSON(),
  });
});

// ---------------- CUSTOMERS ----------------

export const listCustomers = asyncHandler(async (req, res) => {
  const { search } = req.query;
  const filter = { role: 'customer' };

  if (search && search.trim()) {
    const pattern = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { fullName: pattern },
      { email: pattern },
      { phone: pattern },
      { governorate: pattern },
    ];
  }

  const [customers, ordersStats] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }),
    Order.aggregate([
      {
        $group: {
          _id: '$userId',
          ordersCount: { $sum: 1 },
          totalSpent: {
            $sum: {
              $cond: [{ $ne: ['$status', 'ملغي'] }, '$total', 0],
            },
          },
          lastOrderAt: { $max: '$createdAt' },
        },
      },
    ]),
  ]);

  const statsMap = new Map(ordersStats.map((s) => [String(s._id), s]));

  res.status(200).json({
    ok: true,
    customers: customers.map((c) => {
      const stat = statsMap.get(c._id.toString());
      return {
        ...c.toPublicJSON(),
        orderCount: stat?.ordersCount || 0,
        ordersCount: stat?.ordersCount || 0,
        totalSpent: stat?.totalSpent || 0,
        lastOrderAt: stat?.lastOrderAt || null,
        orders: [],
      };
    }),
  });
});

export const getCustomerDetail = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const customer = await User.findById(id);
  if (!customer || customer.role !== 'customer') {
    throw new AppError('العميل غير موجود.', 404);
  }

  const orders = await Order.find({ userId: customer._id }).sort({
    createdAt: -1,
  });

  const totalSpent = orders
    .filter((o) => o.status !== 'ملغي')
    .reduce((sum, o) => sum + o.total, 0);

  res.status(200).json({
    ok: true,
    customer: {
      ...customer.toPublicJSON(),
      ordersCount: orders.length,
      totalSpent,
    },
    orders: orders.map((o) => o.toJSON()),
  });
});

// ---------------- PROMOTION BANNER ----------------

export const getAdminPromotion = asyncHandler(async (_req, res) => {
  let promo = await Promotion.findOne({ key: 'main_banner' });
  if (!promo && mongoose.connection.readyState === 1) {
    promo = await ensureDefaultPromotion();
  }

  res.status(200).json({
    ok: true,
    promotion: promo ? promo.toJSON() : null,
  });
});

export const updateAdminPromotion = asyncHandler(async (req, res) => {
  const {
    isActive = true,
    badgeText = 'عرض خاص + هدية',
    title,
    giftName = '',
    triggerType = 'category',
    triggerCategorySlug = '',
    triggerMinTotal = 0,
    ctaText = 'استفد من العرض',
    ctaLink = '/products',
    theme = 'navy-orange',
  } = req.body;

  const updated = await Promotion.findOneAndUpdate(
    { key: 'main_banner' },
    {
      $set: {
        key: 'main_banner',
        isActive: Boolean(isActive),
        badgeText: String(badgeText || '').trim(),
        title: String(title || '').trim(),
        giftName: String(giftName || '').trim(),
        triggerType,
        triggerCategorySlug: String(triggerCategorySlug || '').trim().toLowerCase(),
        triggerMinTotal: Math.max(0, Number(triggerMinTotal) || 0),
        ctaText: String(ctaText || '').trim() || 'استفد من العرض',
        ctaLink: String(ctaLink || '').trim() || '/products',
        theme,
      },
    },
    { upsert: true, new: true }
  );

  res.status(200).json({
    ok: true,
    message: updated.isActive
      ? 'تم حفظ وتفعيل العرض الترويجي بالمتجر.'
      : 'تم حفظ إعدادات العرض وإيقاف ظهوره مؤقتًا.',
    promotion: updated.toJSON(),
  });
});

export const uploadAdminImage = asyncHandler(async (req, res) => {
  if (!req.file || !req.file.buffer) {
    throw new AppError('يرجى اختيار ملف صورة لرفعه.', 400);
  }

  const uploaded = await processAndStoreImage({
    buffer: req.file.buffer,
    originalName: req.file.originalname,
  });

  res.status(201).json({
    ok: true,
    message:
      uploaded.storage === 'cloudinary'
        ? 'تم رفع الصورة على التخزين السحابي بنجاح.'
        : 'تم تجهيز الصورة ورفعها بنجاح.',
    ...uploaded,
  });
});
