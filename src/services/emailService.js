import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import {
  env,
  isProd,
  isBrevoConfigured,
  isResendConfigured,
  isSmtpConfigured,
  isTelegramConfigured,
  smtpCredentials,
} from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/apiError.js';
import { formatPriceAr } from '../utils/arabic.js';

let cachedTransporter = null;

function getTransporter() {
  if (!isSmtpConfigured) return null;
  if (cachedTransporter) return cachedTransporter;

  const secure =
    env.SMTP_SECURE !== undefined
      ? env.SMTP_SECURE
      : env.SMTP_PORT === 465 || env.SMTP_PORT === 2465;

  cachedTransporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure,
    auth: {
      user: smtpCredentials.user,
      pass: smtpCredentials.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
  });

  return cachedTransporter;
}

function buildOtpHtml({ heading, intro, code, highlightNote }) {
  return `
  <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; background:#f5f7fa; padding:28px 16px; color:#101b2e;">
    <div style="max-width:540px; margin:0 auto; background:#ffffff; border:1px solid #e5eaf0; border-radius:20px; overflow:hidden;">
      <div style="background:#101b2e; padding:22px 28px; text-align:right;">
        <span style="color:#ffffff; font-size:22px; font-weight:800; letter-spacing:0.5px;">Tahoun</span>
        <span style="color:#ff861d; font-size:12px; font-weight:700; margin-right:8px;">All in One</span>
      </div>
      <div style="padding:28px;">
        <h1 style="margin:0 0 10px; font-size:20px; color:#0f172a;">${heading}</h1>
        <p style="margin:0 0 18px; font-size:14px; line-height:1.8; color:#475569;">${intro}</p>
        ${
          highlightNote
            ? `<p style="margin:0 0 16px; font-size:13px; font-weight:700; color:#0866bc; background:#eef6ff; padding:10px 14px; border-radius:10px;">${highlightNote}</p>`
            : ''
        }
        <div style="background:#f6f8fb; border:2px dashed #1688f4; border-radius:14px; padding:18px; text-align:center; margin:18px 0;">
          <div style="font-size:12px; color:#64748b; margin-bottom:6px;">كود التحقق الخاص بك</div>
          <div dir="ltr" style="font-size:32px; font-weight:800; letter-spacing:8px; color:#0f172a; font-family:monospace;">${code}</div>
        </div>
        <p style="margin:16px 0 0; font-size:12px; color:#7a8799; line-height:1.7;">
          الكود صالح لمدة <strong>٥ دقائق</strong> فقط. لا تشارك هذا الكود مع أي شخص.
        </p>
      </div>
    </div>
  </div>`;
}

export async function deliverEmail({ to, subject, html }) {
  const from = env.MAIL_FROM || smtpCredentials.user || 'Tahoun Store <onboarding@resend.dev>';

  // 1. Prefer Resend HTTP API when configured (works on Vercel/clouds without SMTP port issues)
  if (isResendConfigured) {
    let response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          html,
        }),
      });
    } catch (networkErr) {
      console.error('❌ Resend Network Error:', networkErr?.message || networkErr);
      throw new AppError('تعذر الاتصال بخدمة إرسال البريد الإلكتروني (Resend).', 502);
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      console.error(`❌ Resend API Error (${response.status}):`, errBody);

      const lower = errBody.toLowerCase();
      let detail = 'تعذر إرسال البريد الإلكتروني عبر مزود الإرسال.';
      if (lower.includes('only send testing emails to your own email')) {
        detail =
          'حساب Resend بدون دومين مفعّل يرسل فقط إلى بريدك المسجل في Resend. استخدم بريدك نفسه أو وثّق دومينك، أو اترك RESEND_API_KEY فارغًا محليًا.';
      } else if (lower.includes('domain is not verified') || lower.includes('not verified')) {
        detail =
          'عنوان المرسل في MAIL_FROM غير موثّق في Resend. استخدم "Tahoun Store <onboarding@resend.dev>" أو وثّق دومينك.';
      } else if (lower.includes('api key is invalid') || response.status === 401) {
        detail = 'مفتاح RESEND_API_KEY غير صحيح.';
      }

      throw new AppError(detail, 502);
    }
    return { mode: 'resend' };
  }

  // 2. Use Brevo HTTP API when configured; it works without opening SMTP ports.
  if (isBrevoConfigured) {
    if (/@resend\.dev\b/i.test(from)) {
      throw new AppError(
        'MAIL_FROM uses @resend.dev, which is not valid for Brevo. Set MAIL_FROM to an email sender verified in Brevo.',
        503
      );
    }

    const senderMatch = from.match(/^\s*(.*?)\s*<([^<>]+)>\s*$/);
    const sender = senderMatch
      ? {
          name: senderMatch[1].replace(/^["']|["']$/g, '').trim(),
          email: senderMatch[2].trim(),
        }
      : { name: '', email: from.trim() };

    let response;
    try {
      response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender,
          to: [{ email: to }],
          subject,
          htmlContent: html,
        }),
      });
    } catch (networkErr) {
      console.error('❌ Brevo Network Error:', networkErr?.message || networkErr);
      throw new AppError('تعذر الاتصال بخدمة إرسال البريد الإلكتروني (Brevo).', 502);
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      console.error(`❌ Brevo API Error (${response.status}):`, errBody);
      const detail =
        response.status === 401 || response.status === 403
          ? 'مفتاح BREVO_API_KEY غير صحيح أو لا يملك صلاحية إرسال البريد.'
          : 'تعذر إرسال البريد الإلكتروني عبر Brevo. تحقق من بيانات المرسل وإعدادات الحساب.';
      throw new AppError(detail, 502);
    }
    return { mode: 'brevo' };
  }

  // 3. Fallback to Nodemailer SMTP when configured
  const transporter = getTransporter();
  if (transporter) {
    try {
      await transporter.sendMail({
        from,
        to,
        subject,
        html,
      });
      return { mode: 'smtp' };
    } catch (smtpErr) {
      console.error('❌ SMTP Error:', smtpErr?.message || smtpErr);
      throw new AppError(
        'تعذر إرسال البريد الإلكتروني عبر خادم SMTP. تأكد من بيانات SMTP_USER و SMTP_PASS.',
        502
      );
    }
  }

  // 4. In production, require an active email provider
  if (isProd) {
    throw new AppError(
      'خدمة إرسال البريد الإلكتروني غير مهيأة على الخادم. يرجى ضبط RESEND_API_KEY أو BREVO_API_KEY أو إعدادات SMTP.',
      503
    );
  }

  return null;
}

export async function sendOtpEmail({ to, purpose, code, customerName, orderTotalText }) {
  let subject = 'كود التحقق من Tahoun';
  let heading = 'تحقق من بريدك الإلكتروني';
  let intro = `مرحبًا${customerName ? ` ${customerName}` : ''}، استخدم الكود التالي لإتمام العملية:`;
  let highlightNote = '';

  if (purpose === 'register') {
    subject = `كود تفعيل حسابك في Tahoun: ${code}`;
    heading = 'مرحبًا بك في Tahoun!';
    intro = `أهلاً ${customerName || 'بك'}، أدخل كود التحقق التالي لتفعيل بريدك الإلكتروني وإنشاء حسابك:`;
  } else if (purpose === 'checkout') {
    subject = `كود تأكيد طلبك من Tahoun: ${code}`;
    heading = 'تأكيد إتمام طلبك';
    intro = `أهلاً ${customerName || 'بك'}، أدخل الكود التالي لإتمام طلبك وتأكيده:`;
    if (orderTotalText) {
      highlightNote = `إجمالي الطلب المطلوب (الدفع عند الاستلام): ${orderTotalText}`;
    }
  } else if (purpose === 'reset_password') {
    subject = `كود استعادة كلمة المرور — Tahoun: ${code}`;
    heading = 'استعادة كلمة المرور';
    intro = 'استخدم الكود التالي لتأكيد تعيين كلمة مرور جديدة لحسابك في Tahoun:';
  }

  const delivered = await deliverEmail({
    to,
    subject,
    html: buildOtpHtml({ heading, intro, code, highlightNote }),
  });

  if (delivered) {
    return delivered;
  }

  // Local dev / test console fallback only when no mail provider is configured
  if (env.NODE_ENV !== 'test') {
    console.log(
      `\n========================================\n📧 [OTP] (${purpose}) -> ${to}\n🔑 CODE: ${code}\n========================================\n`
    );
  }
  return {
    mode: 'console',
    ...(env.NODE_ENV === 'test' ? { previewCode: code } : {}),
  };
}

export async function sendOrderConfirmationEmail({
  to,
  orderNumber,
  customerName,
  totalText,
  deliverySummary,
  giftSummary = '',
}) {
  const html = `
    <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; background:#f5f7fa; padding:28px 16px; color:#101b2e;">
      <div style="max-width:540px; margin:0 auto; background:#ffffff; border:1px solid #e5eaf0; border-radius:20px; overflow:hidden;">
        <div style="background:#101b2e; padding:22px 28px;">
          <span style="color:#ffffff; font-size:22px; font-weight:800;">Tahoun</span>
          <span style="color:#ff861d; font-size:12px; font-weight:700; margin-right:8px;">All in One</span>
        </div>
        <div style="padding:28px;">
          <h1 style="margin:0 0 10px; font-size:20px; color:#0d8a53;">تم تأكيد طلبك بنجاح!</h1>
          <p style="font-size:14px; color:#475569; line-height:1.8;">
            شكرًا لك يا <strong>${customerName}</strong>. تم استلام طلبك رقم <strong>${orderNumber}</strong> وجارٍ تجهيزه.
          </p>
          <div style="background:#f6f8fb; border:1px solid #e8edf3; border-radius:14px; padding:16px; margin:16px 0; font-size:13px; line-height:1.8;">
            <div><strong>الإجمالي (الدفع عند الاستلام):</strong> ${totalText}</div>
            <div><strong>عنوان التوصيل:</strong> ${deliverySummary}</div>
            ${giftSummary ? `<div style="margin-top:6px; color:#0d8a53;"><strong>🎁 هدية العرض المرفقة:</strong> ${giftSummary}</div>` : ''}
          </div>
          <p style="font-size:12px; color:#7a8799;">يمكنك متابعة حالة الطلب خطوة بخطوة من صفحة حسابك في المتجر.</p>
        </div>
      </div>
    </div>`;

  try {
    const delivered = await deliverEmail({
      to,
      subject: `تم تأكيد طلبك ${orderNumber} — Tahoun`,
      html,
    });
    if (delivered) return delivered;
  } catch (err) {
    console.warn('Order confirmation email warning:', err?.message);
    return { mode: 'skipped' };
  }

  return { mode: 'console' };
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function resolveAdminAlertEmail() {
  const explicit = env.ADMIN_ALERT_EMAIL.trim().toLowerCase();
  if (explicit) return explicit;

  if (mongoose.connection.readyState === 1) {
    const adminDoc = await User.findOne({ role: 'admin' })
      .sort({ createdAt: 1 })
      .select('email')
      .lean();
    if (adminDoc?.email) return String(adminDoc.email).toLowerCase();
  }

  return (env.SEED_ADMIN_EMAIL || '').trim().toLowerCase();
}

export async function sendAdminNewOrderAlert({ order, customerEmail = '' }) {
  const results = { emailMode: 'skipped', telegramSent: false };
  const items = Array.isArray(order?.items) ? order.items : [];
  const delivery = order?.delivery || {};

  const itemsTextLines = items
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.name} × ${item.quantity} (${formatPriceAr(item.lineTotal)})`
    )
    .join('\n');

  // 1) Optional instant Telegram Bot alert
  if (isTelegramConfigured) {
    try {
      const telegramText = [
        `🛒 طلب جديد في متجر Tahoun: ${order.orderNumber}`,
        `👤 العميل: ${delivery.fullName || 'عميل'}`,
        `📱 الهاتف: ${delivery.phone || '-'}`,
        customerEmail ? `📧 البريد: ${customerEmail}` : null,
        `📍 العنوان: ${delivery.governorate || ''} - ${delivery.city || ''} - ${delivery.address || ''}`,
        '',
        '📦 المنتجات:',
        itemsTextLines,
        order.giftSummary ? `\n🎁 الهدية المرفقة: ${order.giftSummary}` : null,
        `\n🚚 الشحن: ${formatPriceAr(order.shippingFee || 0)}`,
        `💰 الإجمالي (عند الاستلام): ${formatPriceAr(order.total || 0)}`,
        delivery.notes ? `📝 ملاحظات: ${delivery.notes}` : null,
        env.STORE_ADMIN_URL
          ? `\n🔗 لوحة الإدارة: ${env.STORE_ADMIN_URL}`
          : null,
      ]
        .filter(Boolean)
        .join('\n');

      const tgRes = await fetch(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN.trim()}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: env.TELEGRAM_CHAT_ID.trim(),
            text: telegramText,
          }),
        }
      );
      if (tgRes.ok) {
        results.telegramSent = true;
      } else {
        const tgErr = await tgRes.text().catch(() => '');
        console.warn('Telegram alert warning:', tgErr);
      }
    } catch (tgEx) {
      console.warn('Telegram alert error:', tgEx?.message);
    }
  }

  // 2) Email alert to Store Admin
  const adminEmail = await resolveAdminAlertEmail();
  if (!adminEmail) return results;

  const itemsRowsHtml = items
    .map(
      (item) => `
      <tr>
        <td style="padding:8px 10px; border-bottom:1px solid #eef2f6;">${escapeHtml(item.name)}</td>
        <td style="padding:8px 10px; border-bottom:1px solid #eef2f6; text-align:center;">${item.quantity}</td>
        <td style="padding:8px 10px; border-bottom:1px solid #eef2f6; text-align:left; font-weight:700;">${escapeHtml(
          formatPriceAr(item.lineTotal)
        )}</td>
      </tr>`
    )
    .join('');

  const adminLinkHtml = env.STORE_ADMIN_URL.trim()
    ? `<div style="margin-top:20px; text-align:center;">
         <a href="${escapeHtml(env.STORE_ADMIN_URL.trim())}" style="display:inline-block; background:#1688f4; color:#ffffff; text-decoration:none; padding:12px 24px; border-radius:10px; font-weight:800; font-size:14px;">
           فتح الطلب في لوحة الإدارة
         </a>
       </div>`
    : '';

  const html = `
    <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; background:#f5f7fa; padding:28px 16px; color:#101b2e;">
      <div style="max-width:600px; margin:0 auto; background:#ffffff; border:1px solid #e5eaf0; border-radius:20px; overflow:hidden;">
        <div style="background:#101b2e; padding:22px 28px; display:flex; justify-content:space-between; align-items:center;">
          <span style="color:#ffffff; font-size:20px; font-weight:800;">Tahoun <span style="color:#ff861d; font-size:12px;">إشعار الإدارة</span></span>
        </div>
        <div style="padding:26px;">
          <div style="display:inline-block; background:#e7f7ef; color:#0d8a53; font-size:12px; font-weight:800; padding:6px 12px; border-radius:999px; margin-bottom:10px;">
            🛒 طلب جديد وارد الآن
          </div>
          <h1 style="margin:4px 0 8px; font-size:22px; color:#0f172a;">طلب رقم ${escapeHtml(order.orderNumber)}</h1>
          <p style="margin:0 0 18px; font-size:14px; color:#475569;">
            بقيمة إجمالية <strong>${escapeHtml(formatPriceAr(order.total || 0))}</strong> (الدفع عند الاستلام).
          </p>

          <div style="background:#f6f8fb; border:1px solid #e8edf3; border-radius:14px; padding:14px 16px; margin-bottom:18px; font-size:13px; line-height:1.85;">
            <div><strong>العميل:</strong> ${escapeHtml(delivery.fullName)}</div>
            <div><strong>الهاتف:</strong> <span dir="ltr">${escapeHtml(delivery.phone)}</span></div>
            ${customerEmail ? `<div><strong>البريد:</strong> ${escapeHtml(customerEmail)}</div>` : ''}
            <div><strong>العنوان:</strong> ${escapeHtml(delivery.governorate)} — ${escapeHtml(delivery.city)} — ${escapeHtml(delivery.address)}</div>
            ${delivery.notes ? `<div><strong>ملاحظات العميل:</strong> ${escapeHtml(delivery.notes)}</div>` : ''}
          </div>

          <table style="width:100%; border-collapse:collapse; font-size:13px; margin-bottom:16px;">
            <thead>
              <tr style="background:#f1f5f9; color:#475569;">
                <th style="padding:8px 10px; text-align:right;">المنتج</th>
                <th style="padding:8px 10px; text-align:center;">الكمية</th>
                <th style="padding:8px 10px; text-align:left;">السعر</th>
              </tr>
            </thead>
            <tbody>${itemsRowsHtml}</tbody>
          </table>

          ${
            order.giftSummary
              ? `<div style="background:#e7f7ef; border:1px solid #bce8d2; color:#0d8a53; border-radius:12px; padding:10px 14px; font-size:13px; font-weight:700; margin-bottom:14px;">
                  🎁 هدية مرفقة مع الطلب: ${escapeHtml(order.giftSummary)}
                 </div>`
              : ''
          }

          <div style="border-top:1px solid #e5eaf0; padding-top:12px; font-size:13.5px; line-height:1.8;">
            <div>سعر المنتجات: <strong>${escapeHtml(formatPriceAr(order.subtotal || 0))}</strong></div>
            <div>رسوم التوصيل (${escapeHtml(delivery.governorate)}): <strong>${escapeHtml(formatPriceAr(order.shippingFee || 0))}</strong></div>
            <div style="font-size:16px; color:#0f172a; margin-top:4px;">الإجمالي المطلوب تحصيله: <strong>${escapeHtml(formatPriceAr(order.total || 0))}</strong></div>
          </div>

          ${adminLinkHtml}
        </div>
      </div>
    </div>`;

  try {
    const delivered = await deliverEmail({
      to: adminEmail,
      subject: `🛒 طلب جديد ${order.orderNumber} (${formatPriceAr(order.total || 0)}) — Tahoun`,
      html,
    });
    if (delivered) {
      results.emailMode = delivered.mode;
      return results;
    }
  } catch (err) {
    console.warn('Admin order alert email warning:', err?.message);
    return results;
  }

  if (env.NODE_ENV !== 'test') {
    console.log(
      `\n========================================\n🔔 [NEW ORDER ALERT] -> ${adminEmail}\n🧾 Order: ${order.orderNumber} | Customer: ${delivery.fullName} (${delivery.phone})\n💰 Total: ${formatPriceAr(order.total || 0)}${order.giftSummary ? ` | 🎁 Gift: ${order.giftSummary}` : ''}\n========================================\n`
    );
  }
  results.emailMode = 'console';
  return results;
}
