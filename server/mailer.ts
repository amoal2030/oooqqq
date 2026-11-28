import nodemailer from 'nodemailer';
import type { DownloadGrant } from '../src/types/store';

export interface OrderEmailPayload {
  to: string;
  customerName: string;
  invoiceNumber: string;
  totalFormatted: string;
  downloads: DownloadGrant[];
  appUrl: string;
}

export interface EmailSendResult {
  sent: boolean;
  status: 'sent' | 'not_configured' | 'failed';
  detail?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOrderEmailHtml(payload: OrderEmailPayload): string {
  const baseUrl = payload.appUrl.replace(/\/+$/, '');
  const linksHtml = payload.downloads
    .filter((d) => d.available && d.downloadUrl)
    .map(
      (d) => `
      <li style="margin-bottom:10px;">
        <strong>${escapeHtml(d.bookTitle)} (${d.format.toUpperCase()})</strong> —
        <a href="${escapeHtml(baseUrl + d.downloadUrl)}" style="color:#D94E28;text-decoration:underline;">
          تحميل النسخة الرقمية الآمنة
        </a>
      </li>`
    )
    .join('');

  return `
    <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#0D0F12;color:#F5F0E6;padding:32px;border-radius:12px;">
      <h1 style="color:#D4AF37;margin:0 0 12px 0;font-size:22px;">MATE PAGE | ميت بيج</h1>
      <p style="font-size:15px;line-height:1.8;">مرحبًا ${escapeHtml(payload.customerName)}،</p>
      <p style="font-size:15px;line-height:1.8;">
        تم التحقق من وصول الحوالة البنكية واعتماد طلبك بنجاح برقم الطلب <strong>${escapeHtml(payload.invoiceNumber)}</strong>
        بإجمالي <strong>${escapeHtml(payload.totalFormatted)}</strong>.
      </p>
      ${
        linksHtml
          ? `<h2 style="color:#D4AF37;font-size:16px;margin-top:24px;">روابط التحميل المؤقتة والآمنة:</h2><ul style="padding-right:18px;line-height:1.8;">${linksHtml}</ul>`
          : `<p style="color:#B8B0A0;">روابط التحميل ستظهر في صفحة تتبع الطلب بمجرد رفع الملفات الرقمية المرخصة من الإدارة.</p>`
      }
      <p style="font-size:13px;color:#B8B0A0;margin-top:24px;">
        للاستعلام عن طلبك أو طلب رابط تحميل جديد في أي وقت، استخدم رقم الفاتورة وبريدك الإلكتروني في صفحة تتبع الطلب على ${escapeHtml(baseUrl)}.
      </p>
    </div>
  `;
}

export async function sendOrderConfirmationEmail(
  payload: OrderEmailPayload
): Promise<EmailSendResult> {
  const from = process.env.SMTP_FROM?.trim() || 'MATE PAGE <orders@matepage.com>';
  const subject = `تأكيد طلبك من MATE PAGE — فاتورة ${payload.invoiceNumber}`;
  const html = buildOrderEmailHtml(payload);

  if (process.env.RESEND_API_KEY?.trim()) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [payload.to],
          subject,
          html,
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        return { sent: false, status: 'failed', detail: text.slice(0, 160) };
      }
      return { sent: true, status: 'sent' };
    } catch (error) {
      return {
        sent: false,
        status: 'failed',
        detail: error instanceof Error ? error.message : 'Resend error',
      };
    }
  }

  if (process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST.trim(),
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER.trim(),
          pass: process.env.SMTP_PASS.trim(),
        },
      });
      await transporter.sendMail({
        from,
        to: payload.to,
        subject,
        html,
      });
      return { sent: true, status: 'sent' };
    } catch (error) {
      return {
        sent: false,
        status: 'failed',
        detail: error instanceof Error ? error.message : 'SMTP error',
      };
    }
  }

  return {
    sent: false,
    status: 'not_configured',
    detail: 'Email provider credentials (RESEND_API_KEY or SMTP_*) are not configured.',
  };
}
