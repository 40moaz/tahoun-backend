import app from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import {
  env,
  isCloudinaryConfigured,
  isProd,
  isBrevoConfigured,
  isResendConfigured,
  isSmtpConfigured,
  isTelegramConfigured,
} from './config/env.js';
import { seedDatabase } from './seed/seedDatabase.js';

let server;

async function start() {
  try {
    await connectDatabase();

    if (env.AUTO_SEED) {
      const summary = await seedDatabase();
      console.log('🌱 Auto-seed verified:', summary);
    }

    const mailMode = isResendConfigured
      ? 'Resend API'
      : isBrevoConfigured
        ? 'Brevo HTTP API'
        : isSmtpConfigured
          ? `SMTP (${env.SMTP_HOST})`
          : isProd
            ? 'NOT CONFIGURED'
            : 'Local Terminal (OTP codes printed here)';

    const uploadMode = isCloudinaryConfigured
      ? 'Cloudinary'
      : 'Compressed Embedded';
    const alertMode = isTelegramConfigured ? 'Email + Telegram' : 'Email';

    server = app.listen(env.PORT, '0.0.0.0', () => {
      console.log(
        `🚀 Tahoun API running on http://0.0.0.0:${env.PORT} (${env.NODE_ENV}) | Mail: ${mailMode} | Uploads: ${uploadMode} | Alerts: ${alertMode}`
      );
    });
  } catch (err) {
    console.error('❌ Failed to start Tahoun API:', err);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
