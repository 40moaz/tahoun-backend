import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDatabase(customUri) {
  const uri = (customUri || env.MONGODB_URI || '').trim();

  if (!uri || uri.includes('<db_user>') || uri.includes('<db_password>')) {
    throw new Error(
      'MONGODB_URI غير مهيأ. من فضلك انسخ .env.example إلى .env وأضف رابط MongoDB Atlas الحقيقي.'
    );
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 8000,
    socketTimeoutMS: 45000,
  });

  return mongoose.connection;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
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
