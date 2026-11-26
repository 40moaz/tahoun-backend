import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Cart } from '../models/Cart.js';
import { getNextOrderNumber } from '../models/Counter.js';
import { GovernorateShipping } from '../models/GovernorateShipping.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import {
  evaluatePromotionGift,
  getActivePromotionSafe,
} from '../models/Promotion.js';
import { User } from '../models/User.js';
import {
  sendAdminNewOrderAlert,
  sendOrderConfirmationEmail,
  sendOtpEmail,
} from '../services/emailService.js';
import { issueOtp, verifyOtp } from '../services/otpService.js';
import { AppError, asyncHandler } from '../utils/apiError.js';
import {
  formatPriceAr,
  isValidEgyptianPhone,
  normalizePhone,
} from '../utils/arabic.js';

function isReplicaSetUnsupportedError(err) {
  const msg = String(err?.message || '');
  return (
    err?.code === 20 ||
    msg.includes('Transaction numbers are only allowed on a replica set member')
  );
}

async function resolveDeliveryAndShipping(user, body) {
  const useDefault = Boolean(body.useDefaultAddress);

  const rawFullName = (
    body.fullName ||
    body.customerName ||
    user.fullName ||
    ''
  ).trim();
  const rawPhone = normalizePhone(body.phone || user.phone || '');

  if (rawFullName.length < 2) {
    throw new AppError('يرجى إدخال اسم المستلم بشكل صحيح.', 400);
  }
  if (!isValidEgyptianPhone(rawPhone)) {
    throw new AppError(
      'من فضلك أدخل رقم هاتف مصري صحيح (مثال: ٠١٠١٢٣٤٥٦٧٨).',
      400
    );
  }

  let governorate = '';
  let city = '';
  let address = '';

  if (useDefault) {
    governorate = (user.governorate || '').trim();
    city = (user.city || '').trim();
    address = (user.address || '').trim();

    if (!governorate || !city || !address) {
      throw new AppError(
        'لا يوجد عنوان توصيل افتراضي محفوظ. من فضلك اختر التوصيل إلى عنوان آخر وأدخل البيانات.',
        400
      );
    }
  } else {
    const addrObj = body.shippingAddress || body;
    governorate = (addrObj.governorate || '').trim();
    city = (addrObj.city || '').trim();
    address = (addrObj.address || '').trim();

    if (!governorate || !city || !address) {
      throw new AppError(
        'من فضلك أدخل المحافظة والمدينة وعنوان التوصيل بالتفصيل.',
        400
      );
    }
  }

  const govDoc = await GovernorateShipping.findOne({ name: governorate });
  if (!govDoc) {
    throw new AppError(`المحافظة المختارة غير موجودة: ${governorate}`, 400);
  }
  if (!govDoc.isActive) {
    throw new AppError(
      `التوصيل إلى محافظة "${governorate}" متوقف مؤقتًا حاليًا. يرجى اختيار محافظة أخرى.`,
      400
    );
  }

  return {
    fullName: rawFullName,
    phone: rawPhone,
    governorate: govDoc.name,
    city,
    address,
    eta: govDoc.eta,
    shippingFee: govDoc.fee,
  };
}

async function resolveAndCheckItems(userId, rawItems, session = null) {
  let itemEntries = Array.isArray(rawItems) ? rawItems : [];

  if (itemEntries.length === 0) {
    const cartQuery = Cart.findOne({ userId });
    if (session) cartQuery.session(session);
    const cart = await cartQuery;
    if (cart && cart.items.length > 0) {
      itemEntries = cart.items.map((item) => ({
        productId: item.productId.toString(),
        quantity: item.quantity,
      }));
    }
  }

  if (itemEntries.length === 0) {
    throw new AppError('سلة التسوق فارغة. أضف منتجات قبل إتمام الطلب.', 400);
  }

  const merged = [];
  const qtyByKey = new Map();

  for (const entry of itemEntries) {
    const key = String(entry.productId || '').trim();
    const qty = Math.floor(Number(entry.quantity || 0));
    if (!key || qty <= 0) {
      throw new AppError('بيانات المنتجات في الطلب غير صالحة.', 400);
    }

    const query = mongoose.isValidObjectId(key)
      ? { $or: [{ _id: key }, { slug: key.toLowerCase() }] }
      : { slug: key.toLowerCase() };
    const prodQuery = Product.findOne(query);
    if (session) prodQuery.session(session);
    const product = await prodQuery;

    if (!product || !product.isActive) {
      throw new AppError(`أحد المنتجات المطلوبة غير موجود: ${key}`, 404);
    }

    const idStr = product._id.toString();
    if (qtyByKey.has(idStr)) {
      qtyByKey.get(idStr).quantity += qty;
    } else {
      const record = { product, quantity: qty };
      qtyByKey.set(idStr, record);
      merged.push(record);
    }
  }

  let subtotal = 0;
  const orderItems = [];

  for (const { product, quantity } of merged) {
    if (!product.inStock || product.stockQuantity <= 0) {
      throw new AppError(
        `المنتج "${product.name}" غير متوفر حاليًا في المخزون.`,
        409
      );
    }
    if (quantity > product.stockQuantity) {
      throw new AppError(
        `الكمية المتوفرة من "${product.name}" هي ${product.stockQuantity} قطعة فقط.`,
        409
      );
    }

    subtotal += product.price * quantity;
    orderItems.push({
      productId: product._id,
      productSlug: product.slug,
      name: product.name,
      price: product.price,
      quantity,
      image: product.cardImage,
    });
  }

  return { merged, orderItems, subtotal };
}

export const sendCheckoutOtp = asyncHandler(async (req, res) => {
  const delivery = await resolveDeliveryAndShipping(req.user, req.body);
  const { merged, subtotal } = await resolveAndCheckItems(req.user._id, req.body.items);
  const total = subtotal + delivery.shippingFee;

  const activePromo = await getActivePromotionSafe().catch(() => null);
  const giftSummary = evaluatePromotionGift(activePromo, merged, subtotal);

  const { code, expiresInSeconds, resendAfterSeconds } = await issueOtp({
    email: req.user.email,
    purpose: 'checkout',
  });

  const mailResult = await sendOtpEmail({
    to: req.user.email,
    purpose: 'checkout',
    code,
    customerName: delivery.fullName,
    orderTotalText: formatPriceAr(total),
  });

  res.status(200).json({
    ok: true,
    message: `تم إرسال كود تأكيد الطلب إلى ${req.user.email}.`,
    targetEmail: req.user.email,
    summary: {
      subtotal,
      shippingFee: delivery.shippingFee,
      total,
      governorate: delivery.governorate,
      eta: delivery.eta,
      giftSummary,
    },
    expiresInSeconds,
    resendAfterSeconds,
    mode: mailResult.mode,
    ...(env.NODE_ENV === 'test' && mailResult.previewCode
      ? { previewCode: mailResult.previewCode }
      : {}),
  });
});

export const createOrder = asyncHandler(async (req, res) => {
  const {
    code,
    notes = '',
    saveAsDefaultAddress = false,
  } = req.body;

  const delivery = await resolveDeliveryAndShipping(req.user, req.body);

  const executeOrderCreation = async (session = null) => {
    const { verifiedAt } = await verifyOtp({
      email: req.user.email,
      purpose: 'checkout',
      code,
      session,
    });

    const { merged, orderItems, subtotal } = await resolveAndCheckItems(
      req.user._id,
      req.body.items,
      session
    );

    // Atomically decrement stock for each product
    for (const { product, quantity } of merged) {
      const updated = await Product.findOneAndUpdate(
        {
          _id: product._id,
          inStock: true,
          stockQuantity: { $gte: quantity },
        },
        {
          $inc: { stockQuantity: -quantity },
        },
        {
          new: true,
          ...(session ? { session } : {}),
        }
      );

      if (!updated) {
        throw new AppError(
          `نفدت الكمية المطلوبة من المنتج "${product.name}" أثناء إتمام الطلب.`,
          409
        );
      }

      if (updated.stockQuantity <= 0) {
        updated.stockQuantity = 0;
        updated.inStock = false;
        await updated.save(session ? { session } : undefined);
      }
    }

    const total = subtotal + delivery.shippingFee;
    const orderNumber = await getNextOrderNumber(session);

    const activePromo = await getActivePromotionSafe(session).catch(() => null);
    const giftSummary = evaluatePromotionGift(activePromo, merged, subtotal);

    const [createdOrder] = await Order.create(
      [
        {
          orderNumber,
          userId: req.user._id,
          status: 'قيد التأكيد',
          paymentMethod: 'cash_on_delivery',
          items: orderItems,
          subtotal,
          shippingFee: delivery.shippingFee,
          total,
          giftSummary,
          delivery: {
            fullName: delivery.fullName,
            phone: delivery.phone,
            governorate: delivery.governorate,
            city: delivery.city,
            address: delivery.address,
            notes: notes.trim(),
          },
          emailVerifiedAt: verifiedAt,
        },
      ],
      session ? { session } : undefined
    );

    const userHasAddress = Boolean(
      req.user.governorate && req.user.city && req.user.address
    );
    if (saveAsDefaultAddress || !userHasAddress) {
      await User.findByIdAndUpdate(
        req.user._id,
        {
          $set: {
            governorate: delivery.governorate,
            city: delivery.city,
            address: delivery.address,
            phone: delivery.phone,
          },
        },
        session ? { session } : undefined
      );
    }

    await Cart.findOneAndUpdate(
      { userId: req.user._id },
      { $set: { items: [] } },
      session ? { session } : undefined
    );

    return createdOrder;
  };

  let createdOrder;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      createdOrder = await executeOrderCreation(session);
    });
  } catch (err) {
    if (isReplicaSetUnsupportedError(err)) {
      createdOrder = await executeOrderCreation(null);
    } else {
      throw err;
    }
  } finally {
    await session.endSession();
  }

  await Promise.allSettled([
    sendOrderConfirmationEmail({
      to: req.user.email,
      orderNumber: createdOrder.orderNumber,
      customerName: delivery.fullName,
      totalText: formatPriceAr(createdOrder.total),
      deliverySummary: `${delivery.governorate} — ${delivery.city} — ${delivery.address}`,
      giftSummary: createdOrder.giftSummary || '',
    }).catch((mailErr) => {
      console.warn('Order confirmation email warning:', mailErr?.message);
    }),
    sendAdminNewOrderAlert({
      order: createdOrder.toJSON(),
      customerEmail: req.user.email,
    }).catch((alertErr) => {
      console.warn('Admin new order alert warning:', alertErr?.message);
    }),
  ]);

  res.status(201).json({
    ok: true,
    message: `تم تأكيد طلبك رقم ${createdOrder.orderNumber} بنجاح.`,
    order: createdOrder.toJSON(),
  });
});

export const listMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ userId: req.user._id }).sort({
    createdAt: -1,
  });

  res.status(200).json({
    ok: true,
    orders: orders.map((o) => o.toJSON()),
  });
});

export const getMyOrder = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  const query = mongoose.isValidObjectId(orderId)
    ? { $or: [{ _id: orderId }, { orderNumber: orderId }], userId: req.user._id }
    : { orderNumber: orderId, userId: req.user._id };

  const order = await Order.findOne(query);
  if (!order) {
    throw new AppError('الطلب غير موجود.', 404);
  }

  res.status(200).json({
    ok: true,
    order: order.toJSON(),
  });
});
