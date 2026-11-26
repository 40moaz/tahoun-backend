import mongoose from 'mongoose';

const { Schema } = mongoose;

const governorateShippingSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    fee: {
      type: Number,
      required: true,
      min: 0,
    },
    eta: {
      type: String,
      required: true,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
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

export const GovernorateShipping = mongoose.model(
  'GovernorateShipping',
  governorateShippingSchema,
  'shipping_governorates'
);
