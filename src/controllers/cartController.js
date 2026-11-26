import mongoose from 'mongoose';
import { Cart } from '../models/Cart.js';
import { Product } from '../models/Product.js';
import { AppError, asyncHandler } from '../utils/apiError.js';

async function findProductByIdentifier(identifier) {
  if (!identifier) return null;
  const query = mongoose.isValidObjectId(identifier)
    ? { $or: [{ _id: identifier }, { slug: identifier }] }
    : { slug: String(identifier) };
  return Product.findOne(query);
}

async function formatCartResponse(cartDoc) {
  if (!cartDoc || !cartDoc.items.length) {
    return {
      items: [],
      itemsCount: 0,
      subtotal: 0,
    };
  }

  const productIds = cartDoc.items.map((item) => item.productId);
  const products = await Product.find({ _id: { $in: productIds } });
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));

  const items = [];
  let itemsCount = 0;
  let subtotal = 0;

  for (const item of cartDoc.items) {
    const product = productMap.get(item.productId.toString());
    if (!product) continue;

    const lineTotal = product.price * item.quantity;
    itemsCount += item.quantity;
    subtotal += lineTotal;

    items.push({
      productId: product._id.toString(),
      slug: product.slug,
      quantity: item.quantity,
      lineTotal,
      product: product.toJSON(),
    });
  }

  return {
    items,
    itemsCount,
    subtotal,
  };
}

export const getCart = asyncHandler(async (req, res) => {
  const cart = await Cart.findOne({ userId: req.user._id });
  const formatted = await formatCartResponse(cart);

  res.status(200).json({
    ok: true,
    ...formatted,
  });
});

export const syncCart = asyncHandler(async (req, res) => {
  const incomingItems = req.body.items || [];

  const mergedMap = new Map();
  for (const entry of incomingItems) {
    const product = await findProductByIdentifier(entry.productId);
    if (!product) {
      throw new AppError(`المنتج غير موجود: ${entry.productId}`, 404);
    }
    const qty = Math.min(Math.max(1, Math.floor(entry.quantity)), 99);
    const key = product._id.toString();
    mergedMap.set(key, Math.min(99, (mergedMap.get(key) || 0) + qty));
  }

  const nextItems = Array.from(mergedMap.entries()).map(
    ([productId, quantity]) => ({ productId, quantity })
  );

  const cart = await Cart.findOneAndUpdate(
    { userId: req.user._id },
    { $set: { items: nextItems } },
    { new: true, upsert: true }
  );

  const formatted = await formatCartResponse(cart);

  res.status(200).json({
    ok: true,
    message: 'تمت مزامنة السلة بنجاح.',
    ...formatted,
  });
});

export const upsertCartItem = asyncHandler(async (req, res) => {
  const { productId, quantity } = req.body;
  const product = await findProductByIdentifier(productId);
  if (!product) {
    throw new AppError('المنتج غير موجود.', 404);
  }

  if (!product.inStock || product.stockQuantity <= 0) {
    throw new AppError(`المنتج "${product.name}" غير متوفر حاليًا.`, 400);
  }

  if (quantity > product.stockQuantity) {
    throw new AppError(
      `الكمية المتاحة من "${product.name}" هي ${product.stockQuantity} فقط.`,
      400
    );
  }

  let cart = await Cart.findOne({ userId: req.user._id });
  if (!cart) {
    cart = await Cart.create({
      userId: req.user._id,
      items: [{ productId: product._id, quantity }],
    });
  } else {
    const existing = cart.items.find(
      (i) => i.productId.toString() === product._id.toString()
    );
    if (existing) {
      existing.quantity = quantity;
    } else {
      cart.items.push({ productId: product._id, quantity });
    }
    await cart.save();
  }

  const formatted = await formatCartResponse(cart);

  res.status(200).json({
    ok: true,
    message: 'تم تحديث السلة بنجاح.',
    ...formatted,
  });
});

export const removeCartItem = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  const product = await findProductByIdentifier(productId);
  const targetId = product ? product._id.toString() : productId;

  const cart = await Cart.findOne({ userId: req.user._id });
  if (cart) {
    cart.items = cart.items.filter(
      (item) => item.productId.toString() !== targetId
    );
    await cart.save();
  }

  const formatted = await formatCartResponse(cart);

  res.status(200).json({
    ok: true,
    message: 'تم حذف المنتج من السلة.',
    ...formatted,
  });
});

export const clearCart = asyncHandler(async (req, res) => {
  await Cart.findOneAndUpdate(
    { userId: req.user._id },
    { $set: { items: [] } },
    { upsert: true }
  );

  res.status(200).json({
    ok: true,
    message: 'تم تفريغ السلة.',
    items: [],
    itemsCount: 0,
    subtotal: 0,
  });
});
