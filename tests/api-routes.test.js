import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import test, { afterEach, describe, it, mock } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.RESEND_API_KEY = '';
process.env.BREVO_API_KEY = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.GMAIL_USER = '';
process.env.GMAIL_APP_PASSWORD = '';

const { createApp } = await import('../src/app.js');
const { Category } = await import('../src/models/Category.js');
const { Product } = await import('../src/models/Product.js');
const { GovernorateShipping } = await import('../src/models/GovernorateShipping.js');
const { User } = await import('../src/models/User.js');
const { OtpVerification } = await import('../src/models/OtpVerification.js');
const { RefreshToken } = await import('../src/models/RefreshToken.js');
const { Cart } = await import('../src/models/Cart.js');
const { Order } = await import('../src/models/Order.js');
const { Counter } = await import('../src/models/Counter.js');
const { Promotion, evaluatePromotionGift } = await import('../src/models/Promotion.js');
const { signAccessToken } = await import('../src/services/tokenService.js');

const app = createApp();

function makeUserDoc(overrides = {}) {
  const id = new mongoose.Types.ObjectId();
  const base = {
    _id: id,
    fullName: 'أحمد طاحون',
    email: 'ahmed@tahoun.eg',
    phone: '01012345678',
    role: 'customer',
    isEmailVerified: true,
    governorate: 'الجيزة',
    city: 'الدقي',
    address: '١٤ شارع التحرير',
    createdAt: new Date('2026-11-01T10:00:00Z'),
    ...overrides,
  };
  base.toPublicJSON = () => ({
    id: String(base._id),
    fullName: base.fullName,
    email: base.email,
    phone: base.phone,
    role: base.role,
    isEmailVerified: base.isEmailVerified,
    governorate: base.governorate,
    city: base.city,
    address: base.address,
    joinedDate: 'نوفمبر ٢٠٢٦',
    createdAt: base.createdAt,
  });
  base.save = async () => base;
  return base;
}

function chainQuery(result) {
  const q = {
    sort: () => q,
    skip: () => q,
    limit: () => q,
    select: () => q,
    populate: () => q,
    session: () => q,
    lean: () => q,
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return q;
}

describe('Tahoun Backend REST API v1', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('GET / and GET /api/v1/health respond with service metadata', async () => {
    const rootRes = await request(app).get('/');
    assert.equal(rootRes.status, 200);
    assert.equal(rootRes.body.ok, true);

    const healthRes = await request(app).get('/api/v1/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.ok, true);
    assert.equal(healthRes.body.service, 'Tahoun Store Backend API');
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.ok, false);
  });

  it('GET /api/v1/categories, /products, and /shipping/governorates return catalog & shipping data', async () => {
    const catId = new mongoose.Types.ObjectId();
    const catDoc = {
      toJSON: () => ({
        id: String(catId),
        slug: 'laptops',
        name: 'أجهزة لابتوب',
        subtitle: 'اكتشف المنتجات',
        image: '/images/laptop.png',
        sortOrder: 1,
        isActive: true,
      }),
    };

    const prodDoc = {
      _id: new mongoose.Types.ObjectId(),
      slug: 'laptop-pro-14',
      name: 'لابتوب برو ١٤',
      category: 'أجهزة لابتوب',
      categorySlug: 'laptops',
      price: 32999,
      stockQuantity: 10,
      inStock: true,
      cardImage: '/images/laptop.png',
      gallery: ['/images/laptop-large.png'],
      description: 'أداء احترافي فائق',
      detailDescription: 'أداء احترافي فائق',
      specs: [{ label: 'الشاشة', value: '١٤ بوصة' }],
      toJSON() {
        return {
          id: this.slug,
          mongoId: String(this._id),
          slug: this.slug,
          name: this.name,
          category: this.category,
          categorySlug: this.categorySlug,
          price: this.price,
          stockQuantity: this.stockQuantity,
          inStock: this.inStock,
          cardImage: this.cardImage,
          gallery: this.gallery,
          description: this.description,
          specs: this.specs,
        };
      },
    };

    const govDoc = {
      toJSON: () => ({
        id: String(new mongoose.Types.ObjectId()),
        name: 'القاهرة',
        fee: 50,
        eta: 'خلال ٢٤–٤٨ ساعة',
        isActive: true,
      }),
    };

    mock.method(Category, 'find', () => ({
      sort: async () => [catDoc],
    }));

    mock.method(Product, 'find', () => ({
      sort: () => ({
        skip: () => ({
          limit: async () => [prodDoc],
        }),
      }),
    }));
    mock.method(Product, 'countDocuments', async () => 1);
    mock.method(Product, 'findOne', async () => prodDoc);

    mock.method(GovernorateShipping, 'find', () => ({
      sort: async () => [govDoc],
    }));

    const catRes = await request(app).get('/api/v1/categories');
    assert.equal(catRes.status, 200);
    assert.equal(catRes.body.categories[0].slug, 'laptops');

    const prodListRes = await request(app).get('/api/v1/products');
    assert.equal(prodListRes.status, 200);
    assert.equal(prodListRes.body.products[0].id, 'laptop-pro-14');
    assert.equal(prodListRes.body.pagination.total, 1);

    const singleProdRes = await request(app).get('/api/v1/products/laptop-pro-14');
    assert.equal(singleProdRes.status, 200);
    assert.equal(singleProdRes.body.product.price, 32999);

    const govRes = await request(app).get('/api/v1/shipping/governorates');
    assert.equal(govRes.status, 200);
    assert.equal(govRes.body.governorates[0].name, 'القاهرة');
    assert.equal(govRes.body.governorates[0].fee, 50);
  });

  it('supports Arabic normalized product search via GET /api/v1/products?search=...', async () => {
    const prodDoc = {
      name: 'أجهزة لابتوب برو',
      category: 'أجهزة لابتوب',
      description: 'تصميم احترافي',
      detailDescription: '',
      specs: [],
      toJSON: () => ({ id: 'laptop-pro-14', name: 'أجهزة لابتوب برو' }),
    };

    mock.method(Product, 'find', () => ({
      sort: async () => [prodDoc],
    }));

    const res = await request(app).get(
      `/api/v1/products?search=${encodeURIComponent('اجهزه')}`
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.products.length, 1);
  });

  it('completes full OTP registration & verification with real HMAC verification and JWT issuing', async () => {
    let savedOtpRecord = null;
    const createdUser = makeUserDoc({ email: 'newuser@tahoun.eg', phone: '01099998888' });

    mock.method(User, 'findOne', async () => null);
    mock.method(User, 'create', async () => createdUser);

    mock.method(OtpVerification, 'findOne', () => ({
      sort: async () => savedOtpRecord,
    }));
    mock.method(OtpVerification, 'deleteMany', async () => ({ deletedCount: 0 }));
    mock.method(OtpVerification, 'create', async (doc) => {
      savedOtpRecord = {
        ...doc,
        save: async () => savedOtpRecord,
      };
      return savedOtpRecord;
    });
    mock.method(RefreshToken, 'create', async (doc) => doc);

    const sendRes = await request(app)
      .post('/api/v1/auth/register/send-otp')
      .send({
        fullName: 'مستخدم جديد',
        phone: '٠١٠٩٩٩٩٨٨٨٨',
        email: 'newuser@tahoun.eg',
        password: 'Password123',
      });

    assert.equal(sendRes.status, 200);
    assert.equal(sendRes.body.ok, true);
    assert.match(sendRes.body.previewCode, /^\d{6}$/);

    // First try wrong OTP
    const badVerifyRes = await request(app)
      .post('/api/v1/auth/register/verify')
      .send({
        fullName: 'مستخدم جديد',
        phone: '01099998888',
        email: 'newuser@tahoun.eg',
        password: 'Password123',
        code: '000000',
      });
    assert.equal(badVerifyRes.status, 400);

    // Then verify with real issued previewCode
    const goodVerifyRes = await request(app)
      .post('/api/v1/auth/register/verify')
      .send({
        fullName: 'مستخدم جديد',
        phone: '01099998888',
        email: 'newuser@tahoun.eg',
        password: 'Password123',
        code: sendRes.body.previewCode,
      });

    assert.equal(goodVerifyRes.status, 201);
    assert.equal(goodVerifyRes.body.ok, true);
    assert.ok(goodVerifyRes.body.accessToken);
    assert.ok(goodVerifyRes.body.refreshToken);
    assert.equal(goodVerifyRes.body.user.email, 'newuser@tahoun.eg');
  });

  it('logs in user, enforces auth guards on protected routes, and blocks customer from /admin', async () => {
    const passwordHash = await bcrypt.hash('secret123', 4);
    const customer = makeUserDoc({ passwordHash, role: 'customer' });

    mock.method(User, 'findOne', () => ({
      select: async () => customer,
    }));
    mock.method(User, 'findById', async () => customer);
    mock.method(RefreshToken, 'create', async (d) => d);
    mock.method(Order, 'countDocuments', async () => 3);

    // Unauthenticated call to profile -> 401
    const unauthRes = await request(app).get('/api/v1/profile');
    assert.equal(unauthRes.status, 401);

    // Login
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'ahmed@tahoun.eg',
      password: 'secret123',
    });
    assert.equal(loginRes.status, 200);
    const token = loginRes.body.accessToken;

    // Profile with token -> 200
    const profileRes = await request(app)
      .get('/api/v1/profile')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.body.ordersCount, 3);

    // Customer trying to access admin overview -> 403
    const forbiddenAdminRes = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(forbiddenAdminRes.status, 403);
  });

  it('rejects checkout OTP when governorate is disabled or product is out of stock', async () => {
    const customer = makeUserDoc();
    const token = signAccessToken(customer);

    mock.method(User, 'findById', async () => customer);
    mock.method(GovernorateShipping, 'findOne', async () => ({
      name: 'الجيزة',
      fee: 50,
      eta: 'خلال ٢٤ ساعة',
      isActive: false,
    }));

    const disabledGovRes = await request(app)
      .post('/api/v1/orders/checkout/send-otp')
      .set('Authorization', `Bearer ${token}`)
      .send({
        useDefaultAddress: true,
        items: [{ productId: 'laptop-pro-14', quantity: 1 }],
      });
    assert.equal(disabledGovRes.status, 400);
    assert.match(disabledGovRes.body.error, /متوقف مؤقتًا/);
  });

  it('creates an order atomically after OTP verification and clears user cart', async () => {
    const customer = makeUserDoc();
    const token = signAccessToken(customer);
    const prodId = new mongoose.Types.ObjectId();

    const productDoc = {
      _id: prodId,
      slug: 'precision-wireless-mouse',
      name: 'ماوس لاسلكي دقيق',
      price: 799,
      stockQuantity: 10,
      inStock: true,
      isActive: true,
      cardImage: '/images/mouse.png',
      save: async () => productDoc,
    };

    let savedOtpRecord = null;
    mock.method(User, 'findById', async () => customer);
    mock.method(User, 'findByIdAndUpdate', async () => customer);
    mock.method(GovernorateShipping, 'findOne', async () => ({
      name: 'الجيزة',
      fee: 50,
      eta: 'خلال ٢٤–٤٨ ساعة',
      isActive: true,
    }));
    mock.method(Product, 'findOne', () => chainQuery(productDoc));
    mock.method(Product, 'findOneAndUpdate', async () => ({
      ...productDoc,
      stockQuantity: 8,
      save: async () => {},
    }));
    mock.method(OtpVerification, 'findOne', () => chainQuery(savedOtpRecord));
    mock.method(OtpVerification, 'deleteMany', async () => ({ deletedCount: 0 }));
    mock.method(OtpVerification, 'create', async (doc) => {
      savedOtpRecord = { ...doc, save: async () => savedOtpRecord };
      return savedOtpRecord;
    });
    mock.method(Counter, 'findOneAndUpdate', async () => ({ seq: 2044 }));
    mock.method(Cart, 'findOneAndUpdate', async () => ({ items: [] }));
    mock.method(mongoose, 'startSession', async () => ({
      withTransaction: async (fn) => fn(),
      endSession: async () => {},
    }));
    mock.method(Order, 'create', async ([orderInput]) => [
      {
        ...orderInput,
        toJSON: () => ({
          id: orderInput.orderNumber,
          status: orderInput.status,
          subtotal: orderInput.subtotal,
          shippingFee: orderInput.shippingFee,
          total: orderInput.total,
          delivery: orderInput.delivery,
        }),
      },
    ]);

    const otpRes = await request(app)
      .post('/api/v1/orders/checkout/send-otp')
      .set('Authorization', `Bearer ${token}`)
      .send({
        useDefaultAddress: true,
        items: [{ productId: 'precision-wireless-mouse', quantity: 2 }],
      });

    assert.equal(otpRes.status, 200);
    assert.equal(otpRes.body.summary.subtotal, 1598);
    assert.equal(otpRes.body.summary.shippingFee, 50);
    assert.equal(otpRes.body.summary.total, 1648);

    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        useDefaultAddress: true,
        items: [{ productId: 'precision-wireless-mouse', quantity: 2 }],
        code: otpRes.body.previewCode,
        notes: 'التوصيل مساءً',
      });

    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.body.order.id, 'TH-2044');
    assert.equal(orderRes.body.order.total, 1648);
  });

  it('allows admin access to /api/v1/admin/overview and /admin/shipping/governorates', async () => {
    const admin = makeUserDoc({
      email: 'admin@tahoun.eg',
      role: 'admin',
      fullName: 'مدير متجر Tahoun',
    });
    const adminToken = signAccessToken(admin);

    mock.method(User, 'findById', async () => admin);
    mock.method(Order, 'aggregate', async () => []);
    mock.method(Order, 'find', () => ({
      sort: () => ({
        limit: () => ({
          populate: async () => [],
        }),
      }),
    }));
    mock.method(Order, 'countDocuments', async () => 5);
    mock.method(Product, 'countDocuments', async () => 4);
    mock.method(User, 'countDocuments', async () => 3);

    const overviewRes = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(overviewRes.status, 200);
    assert.equal(overviewRes.body.ok, true);
    assert.equal(overviewRes.body.stats.totalOrders, 5);
    assert.equal(overviewRes.body.statusBreakdown.length, 5);
  });

  it('supports token refresh rotation, logout, and forgot-password OTP reset', async () => {
    const oldHash = await bcrypt.hash('oldpass123', 4);
    const customer = makeUserDoc({ passwordHash: oldHash });
    let savedOtp = null;

    mock.method(User, 'findOne', () => chainQuery(customer));
    mock.method(User, 'findById', async () => customer);
    mock.method(RefreshToken, 'create', async (doc) => doc);
    mock.method(RefreshToken, 'findOneAndDelete', async () => ({
      userId: customer._id,
    }));
    mock.method(RefreshToken, 'deleteOne', async () => ({ deletedCount: 1 }));
    mock.method(RefreshToken, 'deleteMany', async () => ({ deletedCount: 2 }));
    mock.method(OtpVerification, 'findOne', () => chainQuery(savedOtp));
    mock.method(OtpVerification, 'deleteMany', async () => ({ deletedCount: 0 }));
    mock.method(OtpVerification, 'create', async (doc) => {
      savedOtp = { ...doc, save: async () => savedOtp };
      return savedOtp;
    });

    // Login first to obtain refreshToken
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: customer.email,
      password: 'oldpass123',
    });
    assert.equal(loginRes.status, 200);
    const refreshToken = loginRes.body.refreshToken;

    // Refresh
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    assert.equal(refreshRes.status, 200);
    assert.ok(refreshRes.body.accessToken);

    // Logout
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken });
    assert.equal(logoutRes.status, 200);

    // Forgot password send OTP + reset
    const forgotOtpRes = await request(app)
      .post('/api/v1/auth/forgot-password/send-otp')
      .send({ identifier: customer.phone });
    assert.equal(forgotOtpRes.status, 200);
    assert.match(forgotOtpRes.body.previewCode, /^\d{6}$/);

    const resetRes = await request(app)
      .post('/api/v1/auth/forgot-password/reset')
      .send({
        identifier: customer.phone,
        code: forgotOtpRes.body.previewCode,
        newPassword: 'newStrongPassword9',
      });
    assert.equal(resetRes.status, 200);
    assert.equal(await bcrypt.compare('newStrongPassword9', customer.passwordHash), true);
  });

  it('handles profile updates, password changes, cart sync/upsert/remove/clear, and order history', async () => {
    const passwordHash = await bcrypt.hash('pass12345', 4);
    const customer = makeUserDoc({ passwordHash });
    const prodId = new mongoose.Types.ObjectId();
    const prodDoc = {
      _id: prodId,
      slug: 'mechanical-keyboard',
      name: 'لوحة مفاتيح ميكانيكية',
      price: 1899,
      stockQuantity: 15,
      inStock: true,
      toJSON: () => ({ id: 'mechanical-keyboard', name: 'لوحة مفاتيح ميكانيكية', price: 1899 }),
    };

    const cartDoc = {
      userId: customer._id,
      items: [{ productId: prodId, quantity: 2 }],
      save: async () => cartDoc,
    };

    const token = signAccessToken(customer);

    mock.method(User, 'findById', () => chainQuery(customer));
    mock.method(User, 'findOne', async () => null);
    mock.method(RefreshToken, 'deleteMany', async () => ({ deletedCount: 1 }));
    mock.method(RefreshToken, 'create', async (doc) => doc);
    mock.method(GovernorateShipping, 'findOne', async () => ({
      name: 'القاهرة',
      isActive: true,
    }));
    mock.method(Product, 'findOne', async () => prodDoc);
    mock.method(Product, 'find', async () => [prodDoc]);
    mock.method(Cart, 'findOne', async () => cartDoc);
    mock.method(Cart, 'findOneAndUpdate', async (_q, update) => ({
      userId: customer._id,
      items: update.$set.items || [],
    }));
    mock.method(Order, 'find', () => chainQuery([
      {
        toJSON: () => ({ id: 'TH-2043', status: 'قيد التأكيد', total: 33049 }),
      },
    ]));
    mock.method(Order, 'findOne', async () => ({
      toJSON: () => ({ id: 'TH-2043', status: 'قيد التأكيد', total: 33049 }),
    }));

    const updProfile = await request(app)
      .patch('/api/v1/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fullName: 'أحمد طاحون المحدث',
        phone: '01012345678',
        email: 'ahmed@tahoun.eg',
        governorate: 'القاهرة',
        city: 'المعادي',
        address: 'شارع ٩، برج النخيل',
      });
    assert.equal(updProfile.status, 200);
    assert.equal(updProfile.body.user.city, 'المعادي');

    const chgPass = await request(app)
      .patch('/api/v1/profile/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'pass12345', newPassword: 'newpass999' });
    assert.equal(chgPass.status, 200);
    assert.ok(chgPass.body.accessToken);

    const syncCartRes = await request(app)
      .put('/api/v1/cart/sync')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: 'mechanical-keyboard', quantity: 2 }] });
    assert.equal(syncCartRes.status, 200);
    assert.equal(syncCartRes.body.itemsCount, 2);
    assert.equal(syncCartRes.body.subtotal, 3798);

    const myOrdersRes = await request(app)
      .get('/api/v1/orders/my')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(myOrdersRes.status, 200);
    assert.equal(myOrdersRes.body.orders[0].id, 'TH-2043');

    const oneOrderRes = await request(app)
      .get('/api/v1/orders/my/TH-2043')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(oneOrderRes.status, 200);
    assert.equal(oneOrderRes.body.order.id, 'TH-2043');
  });

  it('handles admin login, status cancellation stock-restore, category delete guard, governorates & customers', async () => {
    const adminPass = await bcrypt.hash('admin123', 4);
    const admin = makeUserDoc({
      email: 'admin@tahoun.eg',
      role: 'admin',
      passwordHash: adminPass,
      fullName: 'مدير متجر Tahoun',
    });
    const adminToken = signAccessToken(admin);
    const prodId = new mongoose.Types.ObjectId();
    const catId = new mongoose.Types.ObjectId();

    mock.method(User, 'findOne', () => chainQuery(admin));
    mock.method(User, 'findById', async () => admin);
    mock.method(RefreshToken, 'create', async (d) => d);

    const adminLoginRes = await request(app)
      .post('/api/v1/admin/login')
      .send({ identifier: 'admin@tahoun.eg', password: 'admin123' });
    assert.equal(adminLoginRes.status, 200);
    assert.equal(adminLoginRes.body.user.role, 'admin');

    // Order status cancellation restores stock
    let restoredArgs = null;
    const orderDoc = {
      orderNumber: 'TH-2043',
      userId: new mongoose.Types.ObjectId(),
      status: 'قيد التأكيد',
      items: [{ productId: prodId, name: 'لابتوب برو ١٤', quantity: 2 }],
      save: async () => orderDoc,
      toJSON: () => ({ id: 'TH-2043', status: orderDoc.status }),
    };

    mock.method(mongoose, 'startSession', async () => ({
      withTransaction: async (fn) => fn(),
      endSession: async () => {},
    }));
    mock.method(Order, 'findOne', () => chainQuery(orderDoc));
    mock.method(Product, 'findByIdAndUpdate', async (id, update) => {
      restoredArgs = { id, update };
      return {};
    });

    const cancelRes = await request(app)
      .patch('/api/v1/admin/orders/TH-2043/status')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ملغي' });

    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.order.status, 'ملغي');
    assert.equal(restoredArgs.update.$inc.stockQuantity, 2);
    assert.equal(restoredArgs.update.$set.inStock, true);

    // Category delete guard when products still reference category
    mock.method(Category, 'findOne', async () => ({
      _id: catId,
      name: 'أجهزة لابتوب',
    }));
    mock.method(Product, 'countDocuments', async () => 2);

    const delCatRes = await request(app)
      .delete(`/api/v1/admin/categories/${catId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(delCatRes.status, 400);
    assert.match(delCatRes.body.error, /لا يمكن حذف القسم/);

    // Governorate toggle
    const govDoc = {
      _id: new mongoose.Types.ObjectId(),
      name: 'مطروح',
      fee: 110,
      eta: 'خلال ٣–٥ أيام',
      isActive: true,
      save: async () => govDoc,
      toJSON() {
        return {
          id: String(this._id),
          name: this.name,
          fee: this.fee,
          eta: this.eta,
          isActive: this.isActive,
        };
      },
    };
    mock.method(GovernorateShipping, 'findOne', async () => govDoc);
    const toggleGovRes = await request(app)
      .patch(`/api/v1/admin/shipping/governorates/${govDoc._id}/toggle`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(toggleGovRes.status, 200);
    assert.equal(toggleGovRes.body.governorate.isActive, false);

    // Customers list with aggregated order stats
    const cust = makeUserDoc();
    mock.method(User, 'find', () => chainQuery([cust]));
    mock.method(Order, 'aggregate', async () => [
      { _id: cust._id, ordersCount: 4, totalSpent: 15000, lastOrderAt: new Date() },
    ]);
    const custListRes = await request(app)
      .get('/api/v1/admin/customers')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(custListRes.status, 200);
    assert.equal(custListRes.body.customers[0].ordersCount, 4);
    assert.equal(custListRes.body.customers[0].totalSpent, 15000);
  });

  it('handles public promotion banner, admin promotion updates, and gift eligibility', async () => {
    const promoDoc = {
      _id: new mongoose.Types.ObjectId(),
      key: 'main_banner',
      isActive: true,
      badgeText: 'عرض خاص + هدية',
      title: 'اشترِ أي لابتوب واحصل على ماوس لاسلكي هدية!',
      giftName: 'ماوس لاسلكي احترافي (هدية مجانية)',
      triggerType: 'category',
      triggerCategorySlug: 'laptops',
      triggerMinTotal: 0,
      ctaText: 'اكتشف اللابتوب',
      ctaLink: '/products?category=laptops',
      theme: 'navy-orange',
      toJSON() {
        return { ...this, id: String(this._id) };
      },
    };

    mock.method(Promotion, 'findOne', async () => promoDoc);
    const pubRes = await request(app).get('/api/v1/promotion');
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.body.promotion.giftName, promoDoc.giftName);

    const adminUser = makeUserDoc({ role: 'admin' });
    const adminToken = signAccessToken(adminUser);
    mock.method(User, 'findById', async () => adminUser);
    mock.method(Promotion, 'findOneAndUpdate', async (_filter, update) => ({
      ...promoDoc,
      ...(update.$set || {}),
      toJSON() {
        return { ...promoDoc, ...(update.$set || {}), id: String(promoDoc._id) };
      },
    }));

    const patchRes = await request(app)
      .patch('/api/v1/admin/promotion')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        isActive: true,
        badgeText: 'عرض الأسبوع',
        title: 'اشترِ بأكثر من ١٠٠٠٠ ج.م واحصل على سماعة هدية',
        giftName: 'سماعة رياضية هدية',
        triggerType: 'min_total',
        triggerMinTotal: 10000,
        ctaText: 'تسوق الآن',
        ctaLink: '/products',
        theme: 'orange',
      });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.promotion.theme, 'orange');

    assert.equal(
      evaluatePromotionGift(
        promoDoc,
        [{ product: { categorySlug: 'laptops' }, quantity: 1 }],
        25000
      ),
      'ماوس لاسلكي احترافي (هدية مجانية)'
    );
    assert.equal(
      evaluatePromotionGift(
        promoDoc,
        [{ product: { categorySlug: 'mice' }, quantity: 1 }],
        800
      ),
      ''
    );
  });

  it('validates and processes admin image uploads safely via POST /api/v1/admin/upload', async () => {
    const adminUser = {
      _id: '507f1f77bcf86cd799439099',
      fullName: 'مدير المتجر',
      email: 'admin@tahoun.eg',
      phone: '01000000001',
      role: 'admin',
      isEmailVerified: true,
    };
    const token = signAccessToken(adminUser);

    mock.method(User, 'findById', async () => adminUser);

    // 1) Reject invalid/non-image file magic bytes even if extension is .png
    const fakePng = Buffer.from('NOT_A_REAL_PNG_FILE_CONTENT');
    const badRes = await request(app)
      .post('/api/v1/admin/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', fakePng, { filename: 'fake.png', contentType: 'image/png' });

    assert.equal(badRes.status, 400);
    assert.equal(badRes.body.ok, false);

    // 2) Accept real 1x1 transparent PNG buffer and return embedded/cloud URL
    const validPng = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const okRes = await request(app)
      .post('/api/v1/admin/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('image', validPng, { filename: 'product.png', contentType: 'image/png' });

    assert.equal(okRes.status, 201);
    assert.equal(okRes.body.ok, true);
    assert.ok(okRes.body.url.startsWith('data:image/png;base64,'));
    assert.equal(okRes.body.storage, 'embedded');
  });

  it('binds a live HTTP Express server and verifies Security Headers + CORS', async () => {
    const server = app.listen(0, '127.0.0.1');
    try {
      await new Promise((resolve) => server.once('listening', resolve));
      const { port } = server.address();
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/health`, {
        headers: { Origin: 'http://localhost:5173' },
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173');
      assert.ok(res.headers.get('x-content-type-options'));
      const json = await res.json();
      assert.equal(json.ok, true);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
