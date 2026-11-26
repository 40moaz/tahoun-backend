import mongoose from 'mongoose';
import { env } from './env.js';

const mongoCache =
  globalThis.__tahounMongoCache ||
  (globalThis.__tahounMongoCache = { conn: null, promise: null });

export async function connectDatabase(customUri) {
  const uri = (customUri || env.MONGODB_URI || '').trim();

  if (!uri || uri.includes('<db_user>') || uri.includes('<db_password>')) {
    throw new Error(
      'MONGODB_URI غير مهيأ. من فضلك انسخ .env.example إلى .env وأضف رابط MongoDB Atlas الحقيقي.'
    );
  }

  mongoose.set('strictQuery', true);

  if (mongoose.connection.readyState === 1) {
    mongoCache.conn = mongoose.connection;
    return mongoCache.conn;
  }

  if (!mongoCache.promise) {
    mongoCache.promise = mongoose
      .connect(uri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 45000,
      })
      .then(() => {
        mongoCache.conn = mongoose.connection;
        return mongoCache.conn;
      })
      .catch((error) => {
        mongoCache.conn = null;
        mongoCache.promise = null;
        throw error;
      });
  }

  return mongoCache.promise;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  mongoCache.conn = null;
  mongoCache.promise = null;
}

export function getDatabaseStatus() {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return states[mongoose.connection.readyState] || 'unknown';
}
