import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    ok: false,
    error: `المسار غير موجود: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'حدث خطأ غير متوقع في الخادم.';
  let details = err.details;

  // Mongoose duplicate key error (e.g. email or phone already registered)
  if (err?.code === 11000) {
    statusCode = 409;
    const keys = Object.keys(err.keyValue || {});
    if (keys.includes('email')) {
      message = 'هذا البريد الإلكتروني مسجل بالفعل.';
    } else if (keys.includes('phone')) {
      message = 'رقم الهاتف هذا مسجل بالفعل.';
    } else if (keys.includes('slug')) {
      message = 'هذا المعرف (slug) مستخدم بالفعل.';
    } else if (keys.includes('name')) {
      message = 'هذا الاسم مسجل بالفعل.';
    } else {
      message = 'توجد قيمة مسجلة مسبقًا.';
    }
  }

  // Mongoose validation error
  if (err?.name === 'ValidationError') {
    statusCode = 400;
    const first = Object.values(err.errors || {})[0];
    message = first?.message || 'بيانات غير صالحة.';
  }

  // Multer file upload errors
  if (err?.name === 'MulterError') {
    statusCode = 400;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'حجم الصورة يتجاوز الحد الأقصى المسموح (٥ ميجابايت).';
    } else {
      message = 'حدث خطأ أثناء استلام ملف الصورة المرفوع.';
    }
  }

  // Mongoose invalid ObjectId
  if (err?.name === 'CastError') {
    statusCode = 400;
    message = 'المعرّف المرسل غير صالح.';
  }

  if (statusCode === 500 && env.NODE_ENV === 'production') {
    message = 'حدث خطأ داخلي في الخادم. حاول مرة أخرى لاحقًا.';
  }

  if (statusCode === 500 && env.NODE_ENV !== 'test') {
    console.error('Unhandled server error:', err);
  }

  res.status(statusCode).json({
    ok: false,
    error: message,
    ...(details ? { details } : {}),
  });
}
