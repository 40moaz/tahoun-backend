import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { Category } from '../models/Category.js';
import { Counter } from '../models/Counter.js';
import { GovernorateShipping } from '../models/GovernorateShipping.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { ensureDefaultPromotion } from '../models/Promotion.js';
import { User } from '../models/User.js';

const INITIAL_CATEGORIES = [
  {
    slug: 'laptops',
    name: 'أجهزة لابتوب',
    subtitle: 'اكتشف المنتجات',
    image: '/images/laptop.png',
    sortOrder: 1,
    isActive: true,
  },
  {
    slug: 'keyboards',
    name: 'لوحات مفاتيح',
    subtitle: 'اكتشف المنتجات',
    image: '/images/keyboard.png',
    sortOrder: 2,
    isActive: true,
  },
  {
    slug: 'headphones',
    name: 'سماعات',
    subtitle: 'اكتشف المنتجات',
    image: '/images/headphones.png',
    sortOrder: 3,
    isActive: true,
  },
  {
    slug: 'mice',
    name: 'ماوس وإكسسوارات',
    subtitle: 'اكتشف المنتجات',
    image: '/images/mouse.png',
    sortOrder: 4,
    isActive: true,
  },
];

const INITIAL_PRODUCTS = [
  {
    slug: 'laptop-pro-14',
    name: 'لابتوب برو ١٤',
    category: 'أجهزة لابتوب',
    categorySlug: 'laptops',
    price: 32999,
    stockQuantity: 18,
    inStock: true,
    cardImage: '/images/laptop.png',
    gallery: ['/images/laptop-large.png', '/images/laptop-detail2.png'],
    description:
      'أداء احترافي فائق في هيكل ألومنيوم أنيق وخفيف الوزن. شاشة عالية الدقة وبطارية تدوم طوال يوم العمل والإبداع.',
    detailDescription:
      'أداء احترافي فائق في هيكل ألومنيوم أنيق وخفيف الوزن. شاشة عالية الدقة وبطارية تدوم طوال يوم العمل والإبداع.',
    specs: [
      { label: 'الشاشة', value: '١٤ بوصة عالية الدقة' },
      { label: 'الذاكرة والتخزين', value: '١٦ جيجابايت / ٥١٢ جيجابايت SSD' },
      { label: 'التصميم', value: 'هيكل معدني فائق النحافة' },
    ],
    isFeatured: true,
    isActive: true,
  },
  {
    slug: 'mechanical-keyboard',
    name: 'لوحة مفاتيح ميكانيكية',
    category: 'لوحات مفاتيح',
    categorySlug: 'keyboards',
    price: 1899,
    stockQuantity: 35,
    inStock: true,
    cardImage: '/images/keyboard.png',
    gallery: ['/images/keyboard-large.png', '/images/keyboard-detail2.png'],
    description:
      'استجابة سريعة ودقة عالية في كل ضغطة مع تصميم مدمج يوفر مساحة على مكتبك وإضاءة هادئة مناسبة للعمل واللعب.',
    detailDescription:
      'استجابة سريعة ودقة عالية في كل ضغطة مع تصميم مدمج يوفر مساحة على مكتبك وإضاءة هادئة مناسبة للعمل واللعب.',
    specs: [
      { label: 'المفاتيح', value: 'ميكانيكية سريعة الاستجابة' },
      { label: 'التصميم', value: 'مدمج ٧٥٪ بإطار متين' },
      { label: 'التوصيل', value: 'كابل USB-C قابل للفصل' },
    ],
    isFeatured: true,
    isActive: true,
  },
  {
    slug: 'wireless-headphones-pro',
    name: 'سماعة لاسلكية برو',
    category: 'سماعات',
    categorySlug: 'headphones',
    price: 2499,
    stockQuantity: 28,
    inStock: true,
    cardImage: '/images/headphones.png',
    gallery: ['/images/headphones-large.png', '/images/headphones-detail2.png'],
    description:
      'انغمس في صوتك المفضل مع تصميم يغطي الأذن ووسائد مريحة. اتصال لاسلكي سهل وميكروفون مدمج لمكالماتك اليومية.',
    detailDescription:
      'انغمس في صوتك المفضل مع تصميم يغطي الأذن ووسائد مريحة. اتصال لاسلكي سهل وميكروفون مدمج لمكالماتك اليومية.',
    specs: [
      { label: 'الاتصال', value: 'بلوتوث لاسلكي' },
      { label: 'التصميم', value: 'فوق الأذن — قابل للتعديل' },
      { label: 'الميكروفون', value: 'مدمج للمكالمات' },
    ],
    isFeatured: true,
    isActive: true,
  },
  {
    slug: 'precision-wireless-mouse',
    name: 'ماوس لاسلكي دقيق',
    category: 'ماوس وإكسسوارات',
    categorySlug: 'mice',
    price: 799,
    stockQuantity: 45,
    inStock: true,
    cardImage: '/images/mouse.png',
    gallery: ['/images/mouse-large.png', '/images/mouse-detail2.png'],
    description:
      'تحكم سلس ومريح لليد لساعات طويلة، مع مستشعر عالي الدقة وعجلة تمرير انسيابية وأزرار جانبية عملية.',
    detailDescription:
      'تحكم سلس ومريح لليد لساعات طويلة، مع مستشعر عالي الدقة وعجلة تمرير انسيابية وأزرار جانبية عملية.',
    specs: [
      { label: 'الاتصال', value: 'لاسلكي مزدوج (بلوتوث / USB)' },
      { label: 'التصميم', value: 'مريح لليد — متعدد الأزرار' },
      { label: 'الدقة', value: 'مستشعر بصري عالي الاستجابة' },
    ],
    isFeatured: true,
    isActive: true,
  },
];

const EGYPT_GOVERNORATES = [
  { name: 'القاهرة', fee: 50, eta: 'خلال ٢٤–٤٨ ساعة', isActive: true },
  { name: 'الجيزة', fee: 50, eta: 'خلال ٢٤–٤٨ ساعة', isActive: true },
  { name: 'القليوبية', fee: 60, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'الإسكندرية', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'الدقهلية', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'الشرقية', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'المنوفية', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'الغربية', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'البحيرة', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'بورسعيد', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'الإسماعيلية', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'السويس', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'دمياط', fee: 75, eta: 'خلال ٢–٣ أيام', isActive: true },
  { name: 'الفيوم', fee: 85, eta: 'خلال ٢–٤ أيام', isActive: true },
  { name: 'بني سويف', fee: 85, eta: 'خلال ٢–٤ أيام', isActive: true },
  { name: 'المنيا', fee: 95, eta: 'خلال ٣–٤ أيام', isActive: true },
  { name: 'أسيوط', fee: 95, eta: 'خلال ٣–٤ أيام', isActive: true },
  { name: 'سوهاج', fee: 95, eta: 'خلال ٣–٤ أيام', isActive: true },
  { name: 'قنا', fee: 110, eta: 'خلال ٣–٥ أيام', isActive: true },
  { name: 'الأقصر', fee: 110, eta: 'خلال ٣–٥ أيام', isActive: true },
  { name: 'أسوان', fee: 110, eta: 'خلال ٣–٥ أيام', isActive: true },
  { name: 'البحر الأحمر', fee: 110, eta: 'خلال ٣–٥ أيام', isActive: true },
  { name: 'مطروح', fee: 110, eta: 'خلال ٣–٥ أيام', isActive: true },
];

export async function seedDatabase() {
  // 1. Seed 23 Egyptian governorates (reference shipping table)
  for (const gov of EGYPT_GOVERNORATES) {
    await GovernorateShipping.findOneAndUpdate(
      { name: gov.name },
      { $setOnInsert: gov },
      { upsert: true }
    );
  }

  // 2. Seed store categories & initial products only when catalog is empty
  if (env.SEED_CATALOG) {
    const existingCatsCount = await Category.countDocuments();
    if (existingCatsCount === 0) {
      const categoryMap = new Map();
      for (const cat of INITIAL_CATEGORIES) {
        const doc = await Category.create(cat);
        categoryMap.set(cat.slug, doc);
      }

      const existingProdsCount = await Product.countDocuments();
      if (existingProdsCount === 0) {
        for (const prod of INITIAL_PRODUCTS) {
          const catDoc = categoryMap.get(prod.categorySlug);
          await Product.create({
            ...prod,
            categoryId: catDoc._id,
            category: catDoc.name,
          });
        }
      }
    }
  }

  // 3. Ensure production admin user exists using configured credentials
  const adminEmail = env.SEED_ADMIN_EMAIL.toLowerCase();
  const existingAdmin = await User.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const adminPassword = env.SEED_ADMIN_PASSWORD?.trim();
    if (!adminPassword || adminPassword.length < 8) {
      throw new Error(
        'SEED_ADMIN_PASSWORD غير محدد أو أقصر من ٨ أحرف في ملف .env. يرجى تعيين كلمة مرور قوية لحساب الإدارة قبل تشغيل البذر.'
      );
    }
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await User.create({
      fullName: env.SEED_ADMIN_NAME,
      email: adminEmail,
      phone: env.SEED_ADMIN_PHONE,
      passwordHash,
      isEmailVerified: true,
      role: 'admin',
    });
  }

  // 4. Initialize clean order number sequence (TH-1001...)
  await Counter.findOneAndUpdate(
    { _id: 'order_seq' },
    { $setOnInsert: { seq: 1000 } },
    { upsert: true }
  );

  // 5. Ensure promotional banner configuration exists when catalog seeding is enabled
  if (env.SEED_CATALOG) {
    await ensureDefaultPromotion();
  }

  return {
    categoriesCount: await Category.countDocuments(),
    productsCount: await Product.countDocuments(),
    governoratesCount: await GovernorateShipping.countDocuments(),
    adminUsersCount: await User.countDocuments({ role: 'admin' }),
    ordersCount: await Order.countDocuments(),
  };
}
