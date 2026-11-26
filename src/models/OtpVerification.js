import mongoose from 'mongoose';

const { Schema } = mongoose;

const otpVerificationSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    purpose: {
      type: String,
      enum: ['register', 'checkout', 'reset_password'],
      required: true,
    },
    codeHash: {
      type: String,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    resendAvailableAt: {
      type: Date,
      required: true,
    },
    consumedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

otpVerificationSchema.index({ email: 1, purpose: 1, consumedAt: 1 });
// MongoDB Atlas automatically removes expired OTP records when expiresAt passes
otpVerificationSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

export const OtpVerification = mongoose.model(
  'OtpVerification',
  otpVerificationSchema,
  'otp_verifications'
);
