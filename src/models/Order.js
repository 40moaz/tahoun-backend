import mongoose from 'mongoose';
import { formatArabicDate } from '../utils/arabic.js';

const { Schema } = mongoose;

export const ORDER_STATUS_LIST = [
  'قيد التأكيد',
  'جاري التجهيز',
  'تم الشحن',
  'تم التوصيل',
  'ملغي',
];

const orderItemSchema = new Schema(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productSlug: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    image: {
      type: String,
      required: true,
    },
  },
  { _id: false }
);

const orderSchema = new Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ORDER_STATUS_LIST,
      default: 'قيد التأكيد',
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ['cash_on_delivery'],
      default: 'cash_on_delivery',
    },
    items: {
      type: [orderItemSchema],
      required: true,
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    shippingFee: {
      type: Number,
      required: true,
      min: 0,
    },
    total: {
      type: Number,
      required: true,
      min: 0,
    },
    giftSummary: {
      type: String,
      default: '',
      trim: true,
    },
    delivery: {
      fullName: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      governorate: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      address: { type: String, required: true, trim: true },
      notes: { type: String, default: '', trim: true },
    },
    emailVerifiedAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        const created = ret.createdAt ? new Date(ret.createdAt) : new Date();
        ret.mongoId = String(ret._id);
        ret.id = ret.orderNumber;
        ret.createdTimestamp = created.getTime();
        ret.createdAt = formatArabicDate(created);
        ret.items = (ret.items || []).map((item) => ({
          productId: item.productSlug || String(item.productId),
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          image: item.image,
        }));
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });

export const Order = mongoose.model('Order', orderSchema);
