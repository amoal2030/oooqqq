import crypto from 'crypto';
import type { CurrencyCode, PaymentGatewayStatus } from '../src/types/store';
import { safeTimingEqual } from './security';

export interface CreateHostedCheckoutInput {
  invoiceNumber: string;
  amountMajor: number;
  currency: CurrencyCode;
  description: string;
  customerEmail: string;
  customerName: string;
  appUrl: string;
}

export interface HostedCheckoutResult {
  provider: 'moyasar' | 'stripe' | 'unconfigured';
  configured: boolean;
  sessionId: string | null;
  paymentUrl: string | null;
  noticeAr: string | null;
}

export function getPaymentGatewayStatus(): PaymentGatewayStatus {
  const preferred = (process.env.PAYMENT_PROVIDER || 'moyasar').toLowerCase();
  const hasMoyasar = Boolean(process.env.MOYASAR_SECRET_KEY?.trim());
  const hasStripe = Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  const emailConfigured = Boolean(
    process.env.RESEND_API_KEY?.trim() ||
      (process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim())
  );

  if (preferred === 'stripe' && hasStripe) {
    return {
      provider: 'stripe',
      configured: true,
      supportedMethods: ['Visa', 'Mastercard', 'Apple Pay'],
      emailConfigured,
    };
  }
  if (hasMoyasar) {
    return {
      provider: 'moyasar',
      configured: true,
      supportedMethods: ['مدى', 'Visa', 'Mastercard', 'Apple Pay'],
      emailConfigured,
    };
  }
  if (hasStripe) {
    return {
      provider: 'stripe',
      configured: true,
      supportedMethods: ['Visa', 'Mastercard', 'Apple Pay'],
      emailConfigured,
    };
  }

  return {
    provider: 'unconfigured',
    configured: false,
    supportedMethods: ['مدى', 'Visa', 'Mastercard', 'Apple Pay'],
    emailConfigured,
  };
}

export async function createHostedPaymentSession(
  input: CreateHostedCheckoutInput
): Promise<HostedCheckoutResult> {
  const status = getPaymentGatewayStatus();
  const baseUrl = (input.appUrl || 'http://localhost:3000').replace(/\/+$/, '');
  const amountMinor = Math.round(input.amountMajor * 100);

  if (status.provider === 'moyasar' && process.env.MOYASAR_SECRET_KEY) {
    const authHeader =
      'Basic ' + Buffer.from(`${process.env.MOYASAR_SECRET_KEY.trim()}:`).toString('base64');

    const response = await fetch('https://api.moyasar.com/v1/invoices', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountMinor,
        currency: input.currency,
        description: `${input.description} — ${input.invoiceNumber}`,
        callback_url: `${baseUrl}/?payment_return=1&invoice=${encodeURIComponent(input.invoiceNumber)}`,
        success_url: `${baseUrl}/?payment_return=1&invoice=${encodeURIComponent(input.invoiceNumber)}`,
        back_url: `${baseUrl}/?payment_cancelled=1&invoice=${encodeURIComponent(input.invoiceNumber)}`,
        metadata: {
          invoice_number: input.invoiceNumber,
          customer_email: input.customerEmail,
          customer_name: input.customerName,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Moyasar invoice creation failed (${response.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await response.json()) as { id?: string; url?: string };
    if (!data.url) {
      throw new Error('Moyasar did not return a hosted payment URL.');
    }

    return {
      provider: 'moyasar',
      configured: true,
      sessionId: data.id || null,
      paymentUrl: data.url,
      noticeAr: null,
    };
  }

  if (status.provider === 'stripe' && process.env.STRIPE_SECRET_KEY) {
    const params = new URLSearchParams();
    params.set('mode', 'payment');
    params.set('customer_email', input.customerEmail);
    params.set(
      'success_url',
      `${baseUrl}/?payment_return=1&invoice=${encodeURIComponent(input.invoiceNumber)}&session_id={CHECKOUT_SESSION_ID}`
    );
    params.set(
      'cancel_url',
      `${baseUrl}/?payment_cancelled=1&invoice=${encodeURIComponent(input.invoiceNumber)}`
    );
    params.set('client_reference_id', input.invoiceNumber);
    params.set('metadata[invoice_number]', input.invoiceNumber);
    params.set('line_items[0][quantity]', '1');
    params.set('line_items[0][price_data][currency]', input.currency.toLowerCase());
    params.set('line_items[0][price_data][unit_amount]', String(amountMinor));
    params.set('line_items[0][price_data][product_data][name]', input.description);

    const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY.trim()}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Stripe checkout session failed (${response.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await response.json()) as { id?: string; url?: string };
    if (!data.url) {
      throw new Error('Stripe did not return a hosted checkout URL.');
    }

    return {
      provider: 'stripe',
      configured: true,
      sessionId: data.id || null,
      paymentUrl: data.url,
      noticeAr: null,
    };
  }

  return {
    provider: 'unconfigured',
    configured: false,
    sessionId: null,
    paymentUrl: null,
    noticeAr:
      'تم تسجيل طلبك ورقم الفاتورة بنجاح، لكن بوابة الدفع الإلكترونية (Moyasar أو Stripe) غير مُفعّلة بمفاتيح الخادم بعد. لن يُحتسب الطلب مدفوعًا ولن تُفتح روابط التحميل قبل تفعيل البوابة وتأكيد الدفع الحقيقي.',
  };
}

/**
 * Verifies Stripe webhook signature using HMAC-SHA256 on raw body.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string | undefined
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const parts = Object.fromEntries(
    signatureHeader.split(',').map((pair) => {
      const [k, v] = pair.split('=');
      return [k?.trim(), v?.trim()];
    })
  );
  const timestamp = parts.t;
  const v1 = parts.v1;
  if (!timestamp || !v1) return false;

  const payload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', webhookSecret.trim()).update(payload).digest('hex');
  return safeTimingEqual(expected, v1);
}

/**
 * Verifies a Moyasar payment directly with Moyasar's API using server secret key.
 */
export async function verifyMoyasarPayment(paymentId: string): Promise<{
  verifiedPaid: boolean;
  invoiceNumber?: string;
  amountMinor?: number;
  currency?: string;
}> {
  const secret = process.env.MOYASAR_SECRET_KEY?.trim();
  if (!secret || !paymentId) return { verifiedPaid: false };

  const authHeader = 'Basic ' + Buffer.from(`${secret}:`).toString('base64');
  const res = await fetch(`https://api.moyasar.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: authHeader },
  });
  if (!res.ok) return { verifiedPaid: false };
  const data = (await res.json()) as {
    status?: string;
    amount?: number;
    currency?: string;
    metadata?: { invoice_number?: string };
  };
  return {
    verifiedPaid: data.status === 'paid',
    invoiceNumber: data.metadata?.invoice_number,
    amountMinor: data.amount,
    currency: data.currency,
  };
}

/**
 * Verifies a Stripe Checkout Session directly with Stripe's API.
 */
export async function verifyStripeSession(sessionId: string): Promise<{
  verifiedPaid: boolean;
  invoiceNumber?: string;
  paymentIntentId?: string;
}> {
  const secret = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secret || !sessionId) return { verifiedPaid: false };

  const res = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    {
      headers: { Authorization: `Bearer ${secret}` },
    }
  );
  if (!res.ok) return { verifiedPaid: false };
  const data = (await res.json()) as {
    payment_status?: string;
    client_reference_id?: string;
    payment_intent?: string;
    metadata?: { invoice_number?: string };
  };
  return {
    verifiedPaid: data.payment_status === 'paid',
    invoiceNumber: data.metadata?.invoice_number || data.client_reference_id,
    paymentIntentId: typeof data.payment_intent === 'string' ? data.payment_intent : undefined,
  };
}
