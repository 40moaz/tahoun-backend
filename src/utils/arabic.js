const EASTERN_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicDigits(input) {
  return String(input).replace(/\d/g, (d) => EASTERN_DIGITS[Number(d)]);
}

export function toWesternDigits(input) {
  return String(input ?? '').replace(/[٠-٩]/g, (d) =>
    String(EASTERN_DIGITS.indexOf(d))
  );
}

export function normalizePhone(input) {
  return toWesternDigits(String(input ?? ''))
    .replace(/[\s\-()]/g, '')
    .trim();
}

export function isValidEgyptianPhone(input) {
  const clean = normalizePhone(input);
  return /^01[0125]\d{8}$/.test(clean) || /^0\d{9,10}$/.test(clean);
}

export function normalizeArabicSearch(input) {
  return toWesternDigits(String(input ?? ''))
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

export function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function formatPriceAr(amount) {
  const formatted = Number(amount || 0).toLocaleString('en-US');
  return `${toArabicDigits(formatted)} ج.م`;
}

export function formatArabicDate(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return 'اليوم';
  }
}

export function formatArabicMonthYear(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return '٢٠٢٦';
  }
}

export function slugifyArabicSafe(input, prefix = 'item') {
  const ascii = String(input ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (ascii.length >= 2) return ascii;
  return `${prefix}-${Date.now().toString(36)}`;
}

