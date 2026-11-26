import crypto from 'node:crypto';
import { env, isCloudinaryConfigured } from '../config/env.js';
import { AppError } from '../utils/apiError.js';

function detectImageTypeFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    return { mime: 'image/gif', ext: 'gif' };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

export async function processAndStoreImage({ buffer, originalName = 'image' }) {
  const detected = detectImageTypeFromBuffer(buffer);
  if (!detected) {
    throw new AppError(
      'الملف المرفوع ليس صورة صالحة (يدعم JPG, PNG, WEBP, GIF فقط).',
      400
    );
  }

  // 1) Preferred: Upload to Cloudinary when credentials are configured
  if (isCloudinaryConfigured) {
    const cloudName = env.CLOUDINARY_CLOUD_NAME.trim();
    const apiKey = env.CLOUDINARY_API_KEY.trim();
    const apiSecret = env.CLOUDINARY_API_SECRET.trim();
    const folder = env.CLOUDINARY_UPLOAD_FOLDER.trim() || 'tahoun-store';
    const timestamp = Math.floor(Date.now() / 1000);

    const paramsToSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto
      .createHash('sha1')
      .update(paramsToSign)
      .digest('hex');

    const form = new FormData();
    const blob = new Blob([buffer], { type: detected.mime });
    form.append('file', blob, originalName || `upload.${detected.ext}`);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('folder', folder);
    form.append('signature', signature);

    let response;
    try {
      response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
        {
          method: 'POST',
          body: form,
        }
      );
    } catch (networkErr) {
      console.error('❌ Cloudinary Upload Network Error:', networkErr?.message);
      throw new AppError('تعذر الاتصال بخدمة رفع الصور (Cloudinary).', 502);
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.secure_url) {
      const detail =
        payload?.error?.message || 'فشل رفع الصورة إلى Cloudinary.';
      console.error('❌ Cloudinary Upload Error:', detail);
      throw new AppError(`تعذر رفع الصورة: ${detail}`, 502);
    }

    return {
      url: payload.secure_url,
      storage: 'cloudinary',
      mime: detected.mime,
      bytes: buffer.length,
    };
  }

  // 2) Safe fallback when Cloudinary isn't configured yet:
  // Embed compressed image as Data URI so it persists reliably inside MongoDB even on ephemeral hosts (e.g. Render free tier).
  if (buffer.length > 1.8 * 1024 * 1024) {
    throw new AppError(
      'الصورة كبيرة جدًا للتخزين بدون Cloudinary. يرجى ضغط الصورة لأقل من ١.٥ ميجابايت أو ضبط مفاتيح Cloudinary.',
      400
    );
  }

  const base64 = buffer.toString('base64');
  return {
    url: `data:${detected.mime};base64,${base64}`,
    storage: 'embedded',
    mime: detected.mime,
    bytes: buffer.length,
  };
}
