import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  ALLOWED_ORIGIN: z.string().default('http://localhost:5173'),
  MONGODB_URI: z.string().optional().default(''),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16, 'JWT_ACCESS_SECRET must be at least 16 characters')
    .default('tahoun-dev-access-secret-change-in-production-32chars'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16, 'JWT_REFRESH_SECRET must be at least 16 characters')
    .default('tahoun-dev-refresh-secret-change-in-production-32chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  OTP_HMAC_SECRET: z
    .string()
    .min(16, 'OTP_HMAC_SECRET must be at least 16 characters')
    .default('tahoun-dev-otp-hmac-secret-change-in-production-32chars'),

  // Email Delivery: Resend or Brevo HTTP API, or SMTP
  RESEND_API_KEY: z.string().optional().default(''),
  BREVO_API_KEY: z.string().optional().default(''),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v !== 'false')),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  GMAIL_USER: z.string().optional().default(''),
  GMAIL_APP_PASSWORD: z.string().optional().default(''),
  MAIL_FROM: z.string().default('Tahoun Store <onboarding@resend.dev>'),

  // Cloud Image Upload (Cloudinary — optional, falls back to compressed embedded data URI)
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  CLOUDINARY_UPLOAD_FOLDER: z.string().optional().default('tahoun-store'),

  // Instant Admin Order Alerts (Email + Optional Telegram Bot)
  ADMIN_ALERT_EMAIL: z.string().optional().default(''),
  STORE_ADMIN_URL: z.string().optional().default(''),
  TELEGRAM_BOT_TOKEN: z.string().optional().default(''),
  TELEGRAM_CHAT_ID: z.string().optional().default(''),

  // Initial Store Bootstrap & Admin Account
  AUTO_SEED: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  SEED_CATALOG: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  SEED_ADMIN_NAME: z.string().default('مدير متجر Tahoun'),
  SEED_ADMIN_EMAIL: z.string().email().default('admin@tahoun.eg'),
  SEED_ADMIN_PHONE: z.string().default('01000000001'),
  SEED_ADMIN_PASSWORD: z.string().optional().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';

const smtpUser = (env.SMTP_USER || env.GMAIL_USER || '').trim();
const smtpPass = (env.SMTP_PASS || env.GMAIL_APP_PASSWORD || '').trim();

export const isResendConfigured = Boolean(env.RESEND_API_KEY.trim());
export const isBrevoConfigured = Boolean(env.BREVO_API_KEY.trim());
export const isSmtpConfigured = Boolean(smtpUser && smtpPass);
export const smtpCredentials = { user: smtpUser, pass: smtpPass };

export const isCloudinaryConfigured = Boolean(
  env.CLOUDINARY_CLOUD_NAME.trim() &&
    env.CLOUDINARY_API_KEY.trim() &&
    env.CLOUDINARY_API_SECRET.trim()
);

export const isTelegramConfigured = Boolean(
  env.TELEGRAM_BOT_TOKEN.trim() && env.TELEGRAM_CHAT_ID.trim()
);

// Fail fast in production if insecure defaults are left unchanged
if (isProd) {
  const insecureDefaults = [
    env.JWT_ACCESS_SECRET,
    env.JWT_REFRESH_SECRET,
    env.OTP_HMAC_SECRET,
  ].some((val) => val.includes('tahoun-dev-'));

  if (insecureDefaults) {
    console.error(
      '❌ Security Error: You must set strong production values for JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, and OTP_HMAC_SECRET.'
    );
    process.exit(1);
  }
  if (!env.MONGODB_URI.trim()) {
    console.error('❌ Configuration Error: MONGODB_URI is required in production.');
    process.exit(1);
  }
}
