import assert from 'node:assert/strict';
import test from 'node:test';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { sanitizeRequest } from '../src/middlewares/sanitize.js';
import { AppError } from '../src/utils/apiError.js';
import {
  formatPriceAr,
  isValidEgyptianPhone,
  normalizeArabicSearch,
  normalizePhone,
  slugifyArabicSafe,
  toArabicDigits,
  toWesternDigits,
} from '../src/utils/arabic.js';
import {
  createCategorySchema,
  createGovernorateSchema,
  createProductSchema,
  updateOrderStatusSchema,
} from '../src/validators/adminValidators.js';
import {
  forgotPasswordResetSchema,
  loginSchema,
  registerSendOtpSchema,
  registerVerifySchema,
} from '../src/validators/authValidators.js';
import { syncCartSchema } from '../src/validators/cartValidators.js';
import {
  createOrderSchema,
  sendCheckoutOtpSchema,
} from '../src/validators/orderValidators.js';
import {
  changePasswordSchema,
  updateProfileSchema,
} from '../src/validators/profileValidators.js';

test('Arabic helpers normalize digits, Egyptian phones, and search text properly', () => {
  assert.equal(toArabicDigits('2026-01'), '٢٠٢٦-٠١');
  assert.equal(toWesternDigits('٠١٠١٢٣٤٥٦٧٨'), '01012345678');
  assert.equal(normalizePhone(' ٠١٠-١٢٣٤ ٥٦٧٨ '), '01012345678');

  assert.equal(isValidEgyptianPhone('٠١٠١٢٣٤٥٦٧٨'), true);
  assert.equal(isValidEgyptianPhone('01598765432'), true);
  assert.equal(isValidEgyptianPhone('12345'), false);

  assert.equal(normalizeArabicSearch('أجهزة لابتوب إحترافية'), 'اجهزه لابتوب احترافيه');
  assert.equal(formatPriceAr(32999), '٣٢,٩٩٩ ج.م');
  assert.equal(slugifyArabicSafe('Laptop Pro 14'), 'laptop-pro-14');
  assert.match(slugifyArabicSafe('أجهزة جديدة'), /^item-/);
});

test('Auth & Profile Zod validators enforce rules and normalize Arabic OTP digits', () => {
  const regValid = registerVerifySchema.safeParse({
    fullName: 'أحمد طاحون',
    phone: '٠١٠١٢٣٤٥٦٧٨',
    email: 'Ahmed@Tahoun.eg',
    password: 'password123',
    code: '١٢٣٤٥٦',
  });
  assert.equal(regValid.success, true);
  assert.equal(regValid.data.code, '123456');

  const shortName = registerSendOtpSchema.safeParse({
    fullName: 'أح',
    phone: '01012345678',
    email: 'a@b.com',
    password: 'password123',
  });
  assert.equal(shortName.success, false);

  assert.equal(
    loginSchema.safeParse({ identifier: 'ahmed@tahoun.eg', password: '123' }).success,
    true
  );

  assert.equal(
    forgotPasswordResetSchema.safeParse({
      identifier: '01012345678',
      code: '٦٥٤٣٢١',
      newPassword: 'newpassword123',
    }).success,
    true
  );

  assert.equal(
    updateProfileSchema.safeParse({
      fullName: 'سارة محمود',
      phone: '01123456789',
      email: 'sara@example.com',
      governorate: 'القاهرة',
      city: 'مدينة نصر',
      address: '٣٢ شارع عباس العقاد',
    }).success,
    true
  );

  assert.equal(
    changePasswordSchema.safeParse({
      currentPassword: 'old',
      newPassword: '123',
    }).success,
    false
  );
});

test('Cart, Order, and Admin Zod validators validate constraints accurately', () => {
  assert.equal(
    syncCartSchema.safeParse({
      items: [{ productId: 'laptop-pro-14', quantity: 2 }],
    }).success,
    true
  );

  assert.equal(
    syncCartSchema.safeParse({
      items: [{ productId: 'laptop-pro-14', quantity: 0 }],
    }).success,
    false
  );

  assert.equal(
    sendCheckoutOtpSchema.safeParse({ useDefaultAddress: true }).success,
    true
  );

  const orderParsed = createOrderSchema.safeParse({
    useDefaultAddress: false,
    shippingAddress: {
      governorate: 'الجيزة',
      city: 'الدقي',
      address: '١٤ شارع التحرير',
    },
    code: '١١٢٢٣٣',
    saveAsDefaultAddress: true,
  });
  assert.equal(orderParsed.success, true);
  assert.equal(orderParsed.data.code, '112233');

  assert.equal(
    updateOrderStatusSchema.safeParse({ status: 'تم الشحن' }).success,
    true
  );
  assert.equal(
    updateOrderStatusSchema.safeParse({ status: 'حالة غير معروفة' }).success,
    false
  );

  assert.equal(
    createProductSchema.safeParse({
      name: 'شاشة ٤كي احترافية',
      category: 'شاشات',
      price: 12500,
      cardImage: '/images/laptop.png',
      description: 'شاشة احترافية بدقة عالية للأعمال والتصميم',
    }).success,
    true
  );

  assert.equal(
    createCategorySchema.safeParse({ name: 'شاشات' }).success,
    true
  );
  assert.equal(
    createGovernorateSchema.safeParse({ name: 'الوادي الجديد', fee: 130 }).success,
    true
  );
});

test('sanitizeRequest strips dangerous MongoDB $ and dotted keys from body, query, and params', () => {
  const req = {
    body: {
      email: 'ahmed@tahoun.eg',
      $where: 'malicious()',
      nested: { $gt: '', 'user.role': 'admin', safe: 'ok' },
    },
    query: { search: 'لابتوب', $ne: '1' },
    params: { id: 'laptop-pro-14', 'bad.key': 'x' },
  };
  let nextCalled = false;
  sanitizeRequest(req, {}, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal('$where' in req.body, false);
  assert.equal('$gt' in req.body.nested, false);
  assert.equal('user.role' in req.body.nested, false);
  assert.equal(req.body.nested.safe, 'ok');
  assert.equal('$ne' in req.query, false);
  assert.equal('bad.key' in req.params, false);
});

test('errorHandler maps AppError, duplicate keys (11000), and CastError properly', () => {
  function runError(err) {
    let statusCode;
    let payload;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(body) {
        payload = body;
        return this;
      },
    };
    errorHandler(err, {}, res, () => {});
    return { statusCode, payload };
  }

  const appErrRes = runError(new AppError('غير مصرح', 403));
  assert.equal(appErrRes.statusCode, 403);
  assert.equal(appErrRes.payload.ok, false);

  const dupEmailRes = runError({ code: 11000, keyValue: { email: 'a@b.com' } });
  assert.equal(dupEmailRes.statusCode, 409);
  assert.match(dupEmailRes.payload.error, /البريد الإلكتروني/);

  const castRes = runError({ name: 'CastError' });
  assert.equal(castRes.statusCode, 400);
});
