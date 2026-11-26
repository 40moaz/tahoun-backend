# Tahoun — All in One Backend API

الخادم الخلفي الرسمي لمتجر **Tahoun — All in One** ولوحة التحكم الخاصة به (`/admin`)، مبني بشكل مستقل عن الواجهة الأمامية باستخدام:

- **Node.js 20+ & Express.js**
- **MongoDB Atlas (Cloud)** عبر **Mongoose ODM**
- **JWT Authentication** (`Access Token` + `Refresh Token` مع تدوير آمن وحفظ في Cookie `HttpOnly` + JSON)
- **Email OTP Verification** (`HMAC-SHA256` عبر **Resend HTTPS API** أو **SMTP / Nodemailer**)
- **Zod Validation** + **Helmet** + **CORS** + **Rate Limiting** + **NoSQL Injection Sanitization**

---

## 1. المتطلبات وخطوات التشغيل

```bash
cd tahoun-backend
npm install
cp .env.example .env
```

### إعداد قاعدة البيانات السحابية (MongoDB Atlas)
1. أنشئ Cluster على [MongoDB Atlas](https://cloud.mongodb.com).
2. أنشئ مستخدم قاعدة بيانات واحصل على رابط `SRV` ثم ضعه في `.env`:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/tahoun_store?retryWrites=true&w=majority
   ```
3. لتهيئة قاعدة البيانات (٢٣ محافظة مصرية + عداد أرقام الطلبات + الكتالوج الأساسي عند تفعيل `SEED_CATALOG=true` + حساب المدير عند ضبط `SEED_ADMIN_EMAIL` و `SEED_ADMIN_PASSWORD`):
   ```bash
   npm run seed
   ```
4. تشغيل الخادم:
   ```bash
   # وضع التطوير
   npm run dev

   # وضع الإنتاج
   npm start
   ```

---

## 2. إعداد إرسال البريد الإلكتروني (Resend API أو SMTP)

### الخيار الموصى به للإنتاج (Resend HTTPS API — يعمل بسلاسة على Render Free Tier)
1. أنشئ حسابًا على [Resend](https://resend.com) واحصل على `RESEND_API_KEY`.
2. أضف القيم التالية في `.env`:
   ```env
   RESEND_API_KEY=re_xxxxxxxxx
   MAIL_FROM="Tahoun Store <onboarding@resend.dev>"
   ```

### الخيار البديل (SMTP / Gmail App Password / Brevo)
```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=your-store@gmail.com
SMTP_PASS=xxxx-xxxx-xxxx-xxxx
MAIL_FROM="Tahoun Store <your-store@gmail.com>"
```

> في بيئة الإنتاج (`NODE_ENV=production`) يجب ضبط مزود بريد فعلي (`RESEND_API_KEY` أو `SMTP_*`)؛ ولا يتم إرجاع أي `previewCode` في استجابات الـ API.

---

## 3. خريطة نقاط النهاية (REST API Endpoints — `/api/v1`)

### الحالة العامة (Health)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/health` | فحص حالة الخادم وقاعدة البيانات |

### المصادقة والـ OTP (`/api/v1/auth`)
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/auth/register/send-otp` | التحقق من البيانات وإرسال كود OTP للتسجيل |
| `POST` | `/api/v1/auth/register/verify` | تأكيد الكود وإنشاء الحساب وإصدار التوكنز |
| `POST` | `/api/v1/auth/login` | تسجيل الدخول بالبريد أو الهاتف |
| `POST` | `/api/v1/auth/refresh` | تجديد الجلسة وتدوير الـ Refresh Token |
| `POST` | `/api/v1/auth/logout` | إبطال جلسة الخروج |
| `POST` | `/api/v1/auth/forgot-password/send-otp` | إرسال كود استعادة كلمة المرور |
| `POST` | `/api/v1/auth/forgot-password/reset` | التحقق من الكود وتحديث كلمة المرور |

### الملف الشخصي (`/api/v1/profile`) — يتطلب JWT
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/profile` | بيانات الحساب + عدد الطلبات |
| `PATCH` | `/api/v1/profile` | تحديث الاسم، الهاتف، البريد، وعنوان التوصيل الافتراضي |
| `PATCH` | `/api/v1/profile/password` | تغيير كلمة المرور |

### الكتالوج والشحن (`/api/v1`)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/categories` | جميع الأقسام المفعلة |
| `GET` | `/api/v1/products` | تصفح المنتجات مع البحث العربي المطبّع والفلترة والترتيب |
| `GET` | `/api/v1/products/:idOrSlug` | تفاصيل منتج عبر `slug` أو `ObjectId` |
| `GET` | `/api/v1/shipping/governorates` | جدول المحافظات المفعلة ورسوم الشحن ومدة التوصيل |

### السلة المتزامنة (`/api/v1/cart`) — يتطلب JWT
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/cart` | جلب سلة العميل بالأسعار الحالية |
| `PUT` | `/api/v1/cart/sync` | مزامنة سلة المتصفح مع الحساب عند تسجيل الدخول |
| `PUT` | `/api/v1/cart/items` | إضافة أو تعديل كمية منتج |
| `DELETE` | `/api/v1/cart/items/:productId` | حذف منتج من السلة |
| `DELETE` | `/api/v1/cart` | تفريغ السلة |

### الطلبات وإتمام الشراء (`/api/v1/orders`) — يتطلب JWT
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/orders/checkout/send-otp` | حساب المجموع والشحن وإرسال كود تأكيد الطلب |
| `POST` | `/api/v1/orders` | تأكيد الـ OTP، خصم المخزون ذريًا (Transaction)، وإنشاء الطلب |
| `GET` | `/api/v1/orders/my` | سجل طلبات العميل مرتبًا من الأحدث |
| `GET` | `/api/v1/orders/my/:orderId` | تفاصيل طلب محدد للعميل |

### لوحة تحكم الإدارة (`/api/v1/admin`) — يتطلب `role: 'admin'`
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/v1/admin/login` | تسجيل دخول الإدارة |
| `GET` | `/api/v1/admin/overview` | إحصائيات المبيعات والمخزون وتوزيع الحالات والمحافظات |
| `GET` | `/api/v1/admin/orders` | جميع الطلبات مع فلترة وبحث وصفحات |
| `GET` | `/api/v1/admin/orders/:orderId` | تفاصيل طلب محدد |
| `PATCH` | `/api/v1/admin/orders/:orderId/status` | تحديث حالة الطلب مع استعادة المخزون تلقائيًا عند الإلغاء |
| `GET` | `/api/v1/admin/products` | كل المنتجات (المتوفرة وغير المتوفرة) |
| `POST` | `/api/v1/admin/products` | إضافة منتج جديد |
| `PATCH` | `/api/v1/admin/products/:id` | تعديل بيانات المنتج |
| `PATCH` | `/api/v1/admin/products/:id/toggle-stock` | تبديل حالة التوفر فورًا |
| `DELETE` | `/api/v1/admin/products/:id` | حذف منتج |
| `GET` | `/api/v1/admin/categories` | الأقسام مع عدد المنتجات بكل قسم |
| `POST` | `/api/v1/admin/categories` | إضافة قسم جديد |
| `PATCH` | `/api/v1/admin/categories/:id` | تعديل قسم ومزامنة المنتجات المرتبطة |
| `DELETE` | `/api/v1/admin/categories/:id` | حذف قسم (إذا كان فارغًا) |
| `GET` | `/api/v1/admin/shipping/governorates` | جميع المحافظات (المفعلة والمعطلة) |
| `POST` | `/api/v1/admin/shipping/governorates` | إضافة محافظة جديدة |
| `PATCH` | `/api/v1/admin/shipping/governorates/:id` | تعديل رسوم أو مدة التوصيل لمحافظة |
| `PATCH` | `/api/v1/admin/shipping/governorates/:id/toggle` | تفعيل أو إيقاف التوصيل لمحافظة |
| `GET` | `/api/v1/admin/customers` | قائمة العملاء مع إجمالي الطلبات والإنفاق |
| `GET` | `/api/v1/admin/customers/:id` | ملف العميل وسجل طلباته بالكامل |

---

## 4. تشغيل الاختبارات

```bash
npm test
```
