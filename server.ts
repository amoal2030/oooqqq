import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  COVERS_DIR,
  PRIVATE_BOOKS_DIR,
  PRIVATE_RECEIPTS_DIR,
  db,
  getStoreSettings,
  hydrateBook,
  listBooks,
  listFaqs,
  saveStoreSettings,
} from './server/db';
import { sendOrderConfirmationEmail } from './server/mailer';
import {
  createRateLimiter,
  detectSafeImageType,
  detectSafeReceiptType,
  generateInvoiceNumber,
  generateSecureToken,
  hashPassword,
  isBlockedPrivatePath,
  isValidEmail,
  resolveConfinedPath,
  safeTimingEqual,
  sanitizeSlug,
  sha256Hex,
  verifyPasswordHash,
} from './server/security';
import type {
  AdminAnalytics,
  AdminCoupon,
  AdminDownloadLog,
  AdminOrderRecord,
  CurrencyCode,
  DownloadGrant,
  OrderItemRecord,
  OrderPublicStatus,
  OrderStatus,
  PaymentMethodInfo,
  StoreSettings,
} from './src/types/store';
import {
  calculateOrderTotalsSar,
  convertFromSar,
  formatMoney,
} from './src/utils/pricing';

const PORT = Number(process.env.PORT || 3000);
const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Global guard blocking direct access to private books, receipts, SQLite DB, server files, and dotfiles
app.use((req, res, next) => {
  if (isBlockedPrivatePath(req.path) || isBlockedPrivatePath(req.originalUrl.split('?')[0] || '')) {
    res.status(403).json({ error: 'الوصول المباشر إلى هذا المسار محظور.' });
    return;
  }
  next();
});

const authRateLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, maxRequests: 15 });
const customerActionLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, maxRequests: 40 });

function getAppBaseUrl(req: Request): string {
  if (process.env.APP_URL?.trim()) {
    return process.env.APP_URL.trim().replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function getPaymentMethodInfo(): PaymentMethodInfo {
  const emailConfigured = Boolean(
    process.env.RESEND_API_KEY?.trim() ||
      (process.env.SMTP_HOST?.trim() &&
        process.env.SMTP_USER?.trim() &&
        process.env.SMTP_PASS?.trim())
  );
  return {
    provider: 'bank_transfer',
    labelAr: 'تحويل بنكي يدوي مباشر',
    emailConfigured,
  };
}

function getStatusLabelAr(status: OrderStatus): string {
  switch (status) {
    case 'awaiting_transfer':
      return 'بانتظار التحويل';
    case 'receipt_submitted':
      return 'بانتظار مراجعة الإيصال من الإدارة';
    case 'paid':
      return 'مؤكد ومدفوع — جاهز للتحميل';
    case 'rejected':
      return 'تم رفض الإيصال — يرجى إعادة الرفع';
    case 'refunded':
      return 'تم الاسترداد';
    default:
      return status;
  }
}

interface RawOrderRow {
  id: number;
  invoice_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  currency: CurrencyCode;
  subtotal_sar: number;
  discount_sar: number;
  total_sar: number;
  subtotal_currency: number;
  discount_currency: number;
  total_currency: number;
  coupon_code: string | null;
  status: OrderStatus;
  payment_provider: string;
  receipt_filename: string | null;
  receipt_original_name: string | null;
  receipt_mime_type: string | null;
  receipt_uploaded_at: string | null;
  receipt_note: string | null;
  rejection_reason: string | null;
  verification_reference: string | null;
  email_status: string;
  resend_count: number;
  created_at: string;
  paid_at: string | null;
}

function getOrderItems(orderId: number): OrderItemRecord[] {
  const rows = db
    .prepare(
      'SELECT book_id, book_title, quantity, unit_price_sar, line_total_sar FROM order_items WHERE order_id = ?'
    )
    .all(orderId) as Array<{
    book_id: number;
    book_title: string;
    quantity: number;
    unit_price_sar: number;
    line_total_sar: number;
  }>;
  return rows.map((r) => ({
    bookId: r.book_id,
    bookTitle: r.book_title,
    quantity: r.quantity,
    unitPriceSar: r.unit_price_sar,
    lineTotalSar: r.line_total_sar,
  }));
}

/**
 * Generates fresh signed download tokens STRICTLY for Admin-approved PAID orders.
 * Never creates tokens for awaiting_transfer, receipt_submitted, or rejected orders.
 */
function issueDownloadGrantsForPaidOrder(
  order: RawOrderRow,
  revokePrevious = false,
  enforceLookupTokenCap = false
): DownloadGrant[] {
  if (order.status !== 'paid') {
    return [];
  }

  if (revokePrevious) {
    db.prepare('UPDATE download_tokens SET revoked = 1 WHERE order_id = ?').run(order.id);
  }

  const settings = getStoreSettings();
  const expiryHours = Math.max(1, Number(settings.downloadLinkExpiryHours || 72));
  const maxDownloads = Math.max(1, Number(settings.maxDownloadsPerToken || 5));
  const maxResends = Math.max(1, Number(settings.maxResendsPerOrder || 3));
  const maxOrderDownloadsPerFormat = maxDownloads * (maxResends + 1);
  const expiresAt = new Date(Date.now() + expiryHours * 3600 * 1000).toISOString();

  const items = getOrderItems(order.id);
  const grants: DownloadGrant[] = [];
  const formats: Array<'pdf' | 'epub'> = ['pdf', 'epub'];

  const findFileStmt = db.prepare(
    'SELECT storage_filename FROM book_files WHERE book_id = ? AND format = ?'
  );
  const activeTokensCountStmt = db.prepare(
    'SELECT COUNT(*) as count FROM download_tokens WHERE order_id = ? AND book_id = ? AND format = ? AND revoked = 0'
  );
  const totalDownloadsCountStmt = db.prepare(
    'SELECT COUNT(*) as count FROM download_logs WHERE order_id = ? AND book_id = ? AND format = ?'
  );
  const insertTokenStmt = db.prepare(
    `INSERT INTO download_tokens (
      token_hash, raw_token_preview, order_id, book_id, customer_email, format, expires_at, max_downloads
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const item of items) {
    for (const format of formats) {
      const fileRow = findFileStmt.get(item.bookId, format) as
        | { storage_filename: string }
        | undefined;
      const confined = fileRow ? resolveConfinedPath(PRIVATE_BOOKS_DIR, fileRow.storage_filename) : null;
      const fileExists = Boolean(confined && fs.existsSync(confined));

      if (!fileExists) {
        grants.push({
          format,
          bookId: item.bookId,
          bookTitle: item.bookTitle,
          available: false,
          reason: `نسخة ${format.toUpperCase()} المرخصة غير مرفوعة في الخادم بعد.`,
        });
        continue;
      }

      const usedTotal = (
        totalDownloadsCountStmt.get(order.id, item.bookId, format) as { count: number }
      ).count;
      if (usedTotal >= maxOrderDownloadsPerFormat) {
        grants.push({
          format,
          bookId: item.bookId,
          bookTitle: item.bookTitle,
          available: false,
          reason: 'تم استنفاد الحد الأقصى الإجمالي لمرات التحميل لهذا الطلب.',
        });
        continue;
      }

      if (enforceLookupTokenCap) {
        const activeCount = (
          activeTokensCountStmt.get(order.id, item.bookId, format) as { count: number }
        ).count;
        if (activeCount >= maxResends + 2) {
          grants.push({
            format,
            bookId: item.bookId,
            bookTitle: item.bookTitle,
            available: false,
            reason:
              'تم بلوغ الحد الأقصى لإصدار الروابط عبر الاستعلام. استخدم زر «إعادة إصدار وإرسال الرابط» لتجديد الصلاحية وإبطال الروابط السابقة.',
          });
          continue;
        }
      }

      const rawToken = generateSecureToken(32);
      const tokenHash = sha256Hex(rawToken);
      insertTokenStmt.run(
        tokenHash,
        rawToken.slice(0, 8),
        order.id,
        item.bookId,
        order.customer_email,
        format,
        expiresAt,
        maxDownloads
      );

      grants.push({
        format,
        bookId: item.bookId,
        bookTitle: item.bookTitle,
        available: true,
        downloadUrl: `/api/downloads/${rawToken}`,
        expiresAt,
        remainingDownloads: Math.min(maxDownloads, maxOrderDownloadsPerFormat - usedTotal),
      });
    }
  }

  return grants;
}

function buildPublicOrderStatus(
  order: RawOrderRow,
  freshGrants?: DownloadGrant[]
): OrderPublicStatus {
  const items = getOrderItems(order.id);
  const downloads: DownloadGrant[] = order.status === 'paid' && freshGrants ? freshGrants : [];

  return {
    invoiceNumber: order.invoice_number,
    status: order.status,
    statusLabelAr: getStatusLabelAr(order.status),
    customerName: order.customer_name,
    customerEmail: order.customer_email,
    currency: order.currency,
    subtotal: order.subtotal_currency,
    discount: order.discount_currency,
    total: order.total_currency,
    subtotalSar: order.subtotal_sar,
    discountSar: order.discount_sar,
    totalSar: order.total_sar,
    couponCode: order.coupon_code,
    paymentProvider: 'bank_transfer',
    hasReceipt: Boolean(order.receipt_filename),
    receiptUploadedAt: order.receipt_uploaded_at,
    receiptNote: order.receipt_note,
    rejectionReason: order.rejection_reason,
    emailStatus: order.email_status,
    createdAt: order.created_at,
    paidAt: order.paid_at,
    items,
    downloads,
  };
}

// ============================================================================
// ADMIN AUTHENTICATION HELPERS
// ============================================================================
function getAdminAuthState() {
  const envConfigured = Boolean(process.env.ADMIN_PASSWORD?.trim());
  const row = db.prepare('SELECT password_hash FROM admin_auth WHERE id = 1').get() as
    | { password_hash: string }
    | undefined;
  const hasClaimedPassword = Boolean(row?.password_hash);
  return {
    envConfigured,
    hasClaimedPassword,
    canClaim: !envConfigured && !hasClaimedPassword,
  };
}

function createAdminSession(): string {
  db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(new Date().toISOString());
  const rawToken = generateSecureToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)').run(
    tokenHash,
    expiresAt
  );
  return rawToken;
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    res.status(401).json({ error: 'يتطلب تسجيل الدخول إلى لوحة الإدارة.' });
    return;
  }
  const rawToken = auth.slice(7).trim();
  if (!/^[a-f0-9]{64}$/i.test(rawToken)) {
    res.status(401).json({ error: 'رمز الجلسة غير صالح.' });
    return;
  }
  const tokenHash = sha256Hex(rawToken);
  const session = db
    .prepare('SELECT token_hash, expires_at FROM admin_sessions WHERE token_hash = ?')
    .get(tokenHash) as { token_hash: string; expires_at: string } | undefined;

  if (!session || new Date(session.expires_at).getTime() <= Date.now()) {
    if (session) {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'انتهت صلاحية جلسة الإدارة. يرجى تسجيل الدخول مجددًا.' });
    return;
  }

  next();
}

// ============================================================================
// PUBLIC STOREFRONT & COVER ROUTES
// ============================================================================
app.get('/api/storefront', (_req, res) => {
  res.json({
    books: listBooks(true, false),
    faqs: listFaqs(),
    settings: getStoreSettings(),
    payment: getPaymentMethodInfo(),
  });
});

app.get('/api/covers/:filename', (req, res) => {
  const filename = req.params.filename;
  const ext = path.extname(filename).toLowerCase();
  if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
    res.status(400).json({ error: 'نوع ملف غير مدعوم.' });
    return;
  }
  const confined = resolveConfinedPath(COVERS_DIR, filename);
  if (!confined || !fs.existsSync(confined)) {
    res.status(404).json({ error: 'صورة الغلاف غير موجودة.' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(confined);
});

app.post('/api/coupons/validate', (req, res) => {
  const code = String(req.body?.code || '')
    .trim()
    .toUpperCase();
  if (!code) {
    res.status(400).json({ valid: false, message: 'يرجى إدخال رمز الخصم.' });
    return;
  }
  const coupon = db
    .prepare(
      'SELECT code, discount_type, discount_value, active, max_uses, uses_count FROM coupons WHERE code = ?'
    )
    .get(code) as
    | {
        code: string;
        discount_type: 'percent' | 'fixed_sar';
        discount_value: number;
        active: number;
        max_uses: number | null;
        uses_count: number;
      }
    | undefined;

  if (!coupon || !coupon.active) {
    res.json({ valid: false, message: 'رمز الخصم غير صالح أو غير مفعّل.' });
    return;
  }
  if (coupon.max_uses !== null && coupon.uses_count >= coupon.max_uses) {
    res.json({ valid: false, message: 'تم استنفاد الحد الأقصى لاستخدام هذا الرمز.' });
    return;
  }

  res.json({
    valid: true,
    code: coupon.code,
    discountType: coupon.discount_type,
    discountValue: coupon.discount_value,
    message:
      coupon.discount_type === 'percent'
        ? `تم تطبيق خصم بنسبة ${coupon.discount_value}% بنجاح.`
        : `تم تطبيق خصم بقيمة ${coupon.discount_value} ر.س بنجاح.`,
  });
});

// ============================================================================
// MANUAL BANK TRANSFER ORDERS & RECEIPT UPLOAD
// ============================================================================
const receiptUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

app.post('/api/orders', (req, res) => {
  try {
    const customerName = String(req.body?.customerName || '').trim();
    const customerEmail = String(req.body?.customerEmail || '')
      .trim()
      .toLowerCase();
    const customerPhone = String(req.body?.customerPhone || '').trim();
    const currencyRaw = String(req.body?.currency || 'SAR').toUpperCase();
    const currency: CurrencyCode =
      currencyRaw === 'USD' || currencyRaw === 'AED' ? currencyRaw : 'SAR';
    const couponCodeRaw = String(req.body?.couponCode || '')
      .trim()
      .toUpperCase();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (customerName.length < 2 || customerName.length > 120) {
      res.status(400).json({ error: 'يرجى إدخال الاسم الكامل بشكل صحيح.' });
      return;
    }
    if (!isValidEmail(customerEmail)) {
      res.status(400).json({ error: 'يرجى إدخال بريد إلكتروني صحيح لاستلام رقم الطلب وروابط التحميل.' });
      return;
    }
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'سلة المشتريات فارغة.' });
      return;
    }

    const bookStmt = db.prepare('SELECT id, title, price_sar, active FROM books WHERE id = ?');
    const resolvedItems: Array<{
      bookId: number;
      bookTitle: string;
      quantity: number;
      unitPriceSar: number;
      lineTotalSar: number;
    }> = [];

    for (const item of rawItems) {
      const bookId = Number(item?.bookId);
      const qty = Math.min(20, Math.max(1, Math.floor(Number(item?.quantity || 1))));
      if (!Number.isInteger(bookId) || bookId <= 0) {
        res.status(400).json({ error: 'معرّف الكتاب غير صالح.' });
        return;
      }
      const book = bookStmt.get(bookId) as
        | { id: number; title: string; price_sar: number; active: number }
        | undefined;
      if (!book || !book.active) {
        res.status(400).json({ error: 'أحد الكتب المختارة غير متاح حاليًا.' });
        return;
      }
      resolvedItems.push({
        bookId: book.id,
        bookTitle: book.title,
        quantity: qty,
        unitPriceSar: book.price_sar,
        lineTotalSar: Math.round(book.price_sar * qty * 100) / 100,
      });
    }

    let appliedCoupon: {
      code: string;
      discountType: 'percent' | 'fixed_sar';
      discountValue: number;
    } | null = null;

    if (couponCodeRaw) {
      const coupon = db
        .prepare(
          'SELECT code, discount_type, discount_value, active, max_uses, uses_count FROM coupons WHERE code = ?'
        )
        .get(couponCodeRaw) as
        | {
            code: string;
            discount_type: 'percent' | 'fixed_sar';
            discount_value: number;
            active: number;
            max_uses: number | null;
            uses_count: number;
          }
        | undefined;

      if (
        coupon &&
        coupon.active &&
        (coupon.max_uses === null || coupon.uses_count < coupon.max_uses)
      ) {
        appliedCoupon = {
          code: coupon.code,
          discountType: coupon.discount_type,
          discountValue: coupon.discount_value,
        };
      }
    }

    const totalsSar = calculateOrderTotalsSar(
      resolvedItems.map((i) => ({ unitPriceSar: i.unitPriceSar, quantity: i.quantity })),
      appliedCoupon
    );
    const settings = getStoreSettings();
    const subtotalCurrency = convertFromSar(totalsSar.subtotalSar, currency, settings.currencies);
    const discountCurrency = convertFromSar(totalsSar.discountSar, currency, settings.currencies);
    const totalCurrency = convertFromSar(totalsSar.totalSar, currency, settings.currencies);
    const invoiceNumber = generateInvoiceNumber();

    const orderId = db.transaction(() => {
      const orderInfo = db
        .prepare(
          `INSERT INTO orders (
            invoice_number, customer_name, customer_email, customer_phone, currency,
            subtotal_sar, discount_sar, total_sar,
            subtotal_currency, discount_currency, total_currency,
            coupon_code, status, payment_provider
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_transfer', 'bank_transfer')`
        )
        .run(
          invoiceNumber,
          customerName,
          customerEmail,
          customerPhone,
          currency,
          totalsSar.subtotalSar,
          totalsSar.discountSar,
          totalsSar.totalSar,
          subtotalCurrency,
          discountCurrency,
          totalCurrency,
          appliedCoupon?.code ?? null
        );

      const id = Number(orderInfo.lastInsertRowid);
      const itemStmt = db.prepare(
        `INSERT INTO order_items (order_id, book_id, book_title, quantity, unit_price_sar, line_total_sar)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const item of resolvedItems) {
        itemStmt.run(
          id,
          item.bookId,
          item.bookTitle,
          item.quantity,
          item.unitPriceSar,
          item.lineTotalSar
        );
      }
      return id;
    })();

    const orderRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as RawOrderRow;
    res.status(201).json({
      order: buildPublicOrderStatus(orderRow),
      bankAccount: settings.bankAccount,
    });
  } catch (error) {
    console.error('Order creation error:', error);
    res.status(500).json({ error: 'حدث خطأ أثناء إنشاء الطلب. يرجى المحاولة لاحقًا.' });
  }
});

/**
 * Customer uploads bank transfer receipt image (JPG/PNG/WebP/PDF).
 * IMPORTANT: Uploading a receipt NEVER marks the order as paid and NEVER unlocks downloads.
 */
app.post(
  '/api/orders/:invoiceNumber/receipt',
  receiptUpload.single('receipt'),
  (req, res) => {
    const rate = customerActionLimiter(`receipt:${req.ip || 'unknown'}`);
    if (!rate.allowed) {
      res.status(429).json({ error: 'تم تجاوز الحد المسموح للطلبات مؤقتًا. يرجى الانتظار قليلًا.' });
      return;
    }

    const invoiceNumber = String(req.params.invoiceNumber || '')
      .trim()
      .toUpperCase();
    const customerEmail = String(req.body?.customerEmail || '')
      .trim()
      .toLowerCase();
    const receiptNote = String(req.body?.receiptNote || '').trim().slice(0, 300);

    if (!invoiceNumber || !isValidEmail(customerEmail)) {
      res.status(400).json({ error: 'يرجى التحقق من رقم الطلب والبريد الإلكتروني.' });
      return;
    }

    const order = db
      .prepare('SELECT * FROM orders WHERE UPPER(invoice_number) = ? AND LOWER(customer_email) = ?')
      .get(invoiceNumber, customerEmail) as RawOrderRow | undefined;

    if (!order) {
      res.status(404).json({ error: 'لم يتم العثور على طلب مطابق لرقم الطلب والبريد الإلكتروني.' });
      return;
    }

    if (order.status === 'paid' || order.status === 'refunded') {
      res.status(400).json({ error: 'هذا الطلب مكتمل بالفعل ولا يحتاج إلى رفع إيصال جديد.' });
      return;
    }

    const file = req.file;
    if (!file || file.buffer.length < 12) {
      res.status(400).json({ error: 'يرجى اختيار صورة إيصال التحويل (JPG أو PNG أو WebP أو PDF).' });
      return;
    }

    const detected = detectSafeReceiptType(file.buffer);
    if (!detected) {
      res.status(400).json({
        error: 'ملف الإيصال غير صالح أو غير آمن. يرجى رفع صورة JPG أو PNG أو WebP أو ملف PDF سليم وخالٍ من النصوص البرمجية.',
      });
      return;
    }

    const storageFilename = `receipt-${order.id}-${generateSecureToken(12)}${detected.ext}`;
    const dest = resolveConfinedPath(PRIVATE_RECEIPTS_DIR, storageFilename);
    if (!dest) {
      res.status(400).json({ error: 'مسار حفظ غير صالح.' });
      return;
    }

    fs.writeFileSync(dest, file.buffer);
    if (order.receipt_filename) {
      const oldPath = resolveConfinedPath(PRIVATE_RECEIPTS_DIR, order.receipt_filename);
      if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    const originalName = path.basename(file.originalname || `receipt-${order.invoice_number}${detected.ext}`);

    db.prepare(
      `UPDATE orders
       SET status = 'receipt_submitted',
           receipt_filename = ?,
           receipt_original_name = ?,
           receipt_mime_type = ?,
           receipt_uploaded_at = datetime('now'),
           receipt_note = ?,
           rejection_reason = NULL
       WHERE id = ?`
    ).run(storageFilename, originalName, detected.mime, receiptNote || null, order.id);

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as RawOrderRow;
    res.json({
      order: buildPublicOrderStatus(updated),
      message:
        'تم استلام صورة إيصال التحويل بنجاح. سيقوم مدير المتجر بالتحقق من وصول المبلغ إلى الحساب البنكي ثم اعتماد الطلب وإرسال رابط التحميل المؤقت.',
    });
  }
);

app.post('/api/orders/lookup', (req, res) => {
  const rate = customerActionLimiter(`lookup:${req.ip || 'unknown'}`);
  if (!rate.allowed) {
    res.status(429).json({ error: 'تم تجاوز الحد المسموح للاستعلام مؤقتًا. يرجى الانتظار قليلًا.' });
    return;
  }

  const invoiceNumber = String(req.body?.invoiceNumber || '')
    .trim()
    .toUpperCase();
  const customerEmail = String(req.body?.customerEmail || '')
    .trim()
    .toLowerCase();

  if (!invoiceNumber || !isValidEmail(customerEmail)) {
    res.status(400).json({ error: 'يرجى إدخال رقم الطلب والبريد الإلكتروني المستخدم في الطلب.' });
    return;
  }

  const order = db
    .prepare('SELECT * FROM orders WHERE UPPER(invoice_number) = ? AND LOWER(customer_email) = ?')
    .get(invoiceNumber, customerEmail) as RawOrderRow | undefined;

  if (!order) {
    res.status(404).json({ error: 'لم يتم العثور على طلب مطابق لرقم الطلب والبريد الإلكتروني.' });
    return;
  }

  // Strictly only mint download grants when Admin has approved and marked order as PAID,
  // with active-token cap to prevent bypassing maxDownloadsPerToken via repeated lookups.
  const grants = order.status === 'paid' ? issueDownloadGrantsForPaidOrder(order, false, true) : [];
  res.json({
    order: buildPublicOrderStatus(order, grants),
    bankAccount: getStoreSettings().bankAccount,
  });
});

app.post('/api/orders/resend-link', async (req, res) => {
  try {
    const rate = customerActionLimiter(`resend:${req.ip || 'unknown'}`);
    if (!rate.allowed) {
      res.status(429).json({ error: 'تم تجاوز الحد المسموح للطلبات مؤقتًا. يرجى الانتظار قليلًا.' });
      return;
    }

    const invoiceNumber = String(req.body?.invoiceNumber || '')
      .trim()
      .toUpperCase();
    const customerEmail = String(req.body?.customerEmail || '')
      .trim()
      .toLowerCase();

    if (!invoiceNumber || !isValidEmail(customerEmail)) {
      res.status(400).json({ error: 'يرجى إدخال رقم الطلب والبريد الإلكتروني.' });
      return;
    }

    const order = db
      .prepare('SELECT * FROM orders WHERE UPPER(invoice_number) = ? AND LOWER(customer_email) = ?')
      .get(invoiceNumber, customerEmail) as RawOrderRow | undefined;

    if (!order) {
      res.status(404).json({ error: 'لم يتم العثور على طلب مطابق.' });
      return;
    }
    if (order.status !== 'paid') {
      res.status(403).json({
        error: 'لا يمكن إصدار رابط تحميل قبل مراجعة الإيصال واعتماد وصول المبلغ من إدارة المتجر.',
      });
      return;
    }

    const settings = getStoreSettings();
    if (order.resend_count >= settings.maxResendsPerOrder) {
      res.status(429).json({
        error: `تجاوز هذا الطلب الحد الأقصى لإعادة إرسال الروابط (${settings.maxResendsPerOrder} مرات). يرجى التواصل مع الدعم.`,
      });
      return;
    }

    const grants = issueDownloadGrantsForPaidOrder(order, true);
    db.prepare('UPDATE orders SET resend_count = resend_count + 1 WHERE id = ?').run(order.id);

    const emailResult = await sendOrderConfirmationEmail({
      to: order.customer_email,
      customerName: order.customer_name,
      invoiceNumber: order.invoice_number,
      totalFormatted: formatMoney(order.total_sar, order.currency, settings.currencies),
      downloads: grants,
      appUrl: getAppBaseUrl(req),
    });

    db.prepare('UPDATE orders SET email_status = ? WHERE id = ?').run(emailResult.status, order.id);
    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as RawOrderRow;

    res.json({
      order: buildPublicOrderStatus(updated, grants),
      emailSent: emailResult.sent,
      message: emailResult.sent
        ? 'تم إصدار روابط تحميل مؤقتة جديدة وإرسالها إلى بريدك الإلكتروني.'
        : 'تم إصدار روابط تحميل مؤقتة جديدة ويمكنك التحميل مباشرة أدناه.',
    });
  } catch (error) {
    console.error('Resend link error:', error);
    res.status(500).json({ error: 'تعذر إعادة إرسال رابط التحميل حاليًا.' });
  }
});

// ============================================================================
// SECURE PRIVATE DIGITAL BOOK DELIVERY
// ============================================================================
app.get('/api/downloads/:token', (req, res) => {
  const rawToken = String(req.params.token || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(rawToken)) {
    res.status(400).json({ error: 'رابط التحميل غير صالح.' });
    return;
  }

  const tokenHash = sha256Hex(rawToken);
  const tokenRow = db
    .prepare(
      `SELECT dt.*, o.status as order_status, b.title as book_title,
              bf.storage_filename, bf.original_name, bf.mime_type
       FROM download_tokens dt
       JOIN orders o ON o.id = dt.order_id
       JOIN books b ON b.id = dt.book_id
       LEFT JOIN book_files bf ON bf.book_id = dt.book_id AND bf.format = dt.format
       WHERE dt.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: number;
        order_id: number;
        book_id: number;
        customer_email: string;
        format: 'pdf' | 'epub';
        expires_at: string;
        max_downloads: number;
        download_count: number;
        revoked: number;
        order_status: string;
        book_title: string;
        storage_filename: string | null;
        original_name: string | null;
        mime_type: string | null;
      }
    | undefined;

  if (!tokenRow) {
    res.status(404).json({ error: 'رابط التحميل غير موجود أو غير مصرح به.' });
    return;
  }
  if (tokenRow.revoked) {
    res.status(403).json({ error: 'تم إلغاء صلاحية هذا الرابط.' });
    return;
  }
  if (tokenRow.order_status !== 'paid') {
    res.status(403).json({ error: 'لا يُسمح بالتحميل قبل اعتماد وصول التحويل البنكي.' });
    return;
  }
  if (new Date(tokenRow.expires_at).getTime() <= Date.now()) {
    res.status(410).json({ error: 'انتهت صلاحية رابط التحميل المؤقت. يمكنك طلب رابط جديد من صفحة تتبع الطلب.' });
    return;
  }
  if (tokenRow.download_count >= tokenRow.max_downloads) {
    res.status(429).json({ error: 'تم استنفاد الحد الأقصى لمرات التحميل لهذا الرابط.' });
    return;
  }
  const settings = getStoreSettings();
  const maxOrderDownloadsPerFormat =
    Math.max(1, Number(settings.maxDownloadsPerToken || 5)) *
    (Math.max(1, Number(settings.maxResendsPerOrder || 3)) + 1);
  const totalOrderDownloads = (
    db
      .prepare('SELECT COUNT(*) as count FROM download_logs WHERE order_id = ? AND book_id = ? AND format = ?')
      .get(tokenRow.order_id, tokenRow.book_id, tokenRow.format) as { count: number }
  ).count;
  if (totalOrderDownloads >= maxOrderDownloadsPerFormat) {
    res.status(429).json({ error: 'تم استنفاد الحد الأقصى الإجمالي لمرات التحميل لهذا الطلب.' });
    return;
  }
  if (!tokenRow.storage_filename) {
    res.status(404).json({ error: 'ملف الكتاب المرخص غير متوفر على الخادم حاليًا.' });
    return;
  }

  const confinedPath = resolveConfinedPath(PRIVATE_BOOKS_DIR, tokenRow.storage_filename);
  if (!confinedPath || !fs.existsSync(confinedPath)) {
    res.status(404).json({ error: 'ملف الكتاب المرخص غير موجود في وحدة التخزين الخاصة.' });
    return;
  }

  db.transaction(() => {
    db.prepare('UPDATE download_tokens SET download_count = download_count + 1 WHERE id = ?').run(
      tokenRow.id
    );
    db.prepare(
      `INSERT INTO download_logs (token_id, order_id, book_id, format, customer_email, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      tokenRow.id,
      tokenRow.order_id,
      tokenRow.book_id,
      tokenRow.format,
      tokenRow.customer_email,
      req.ip || '',
      String(req.headers['user-agent'] || '').slice(0, 240)
    );
  })();

  const safeDownloadName =
    tokenRow.original_name?.replace(/["\r\n]/g, '') ||
    `MATE-PAGE-Book-${tokenRow.book_id}.${tokenRow.format}`;

  res.setHeader('Content-Type', tokenRow.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeDownloadName)}`);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(confinedPath);
});

// ============================================================================
// ADMIN AUTH ROUTES
// ============================================================================
app.get('/api/admin/auth/status', (_req, res) => {
  res.json(getAdminAuthState());
});

app.post('/api/admin/auth/claim', (req, res) => {
  const rate = authRateLimiter(`claim:${req.ip || 'unknown'}`);
  if (!rate.allowed) {
    res.status(429).json({ error: 'تم تجاوز عدد المحاولات المسموحة مؤقتًا. يرجى الانتظار قليلًا.' });
    return;
  }
  const state = getAdminAuthState();
  if (!state.canClaim) {
    res.status(403).json({ error: 'تم إعداد كلمة مرور الإدارة مسبقًا.' });
    return;
  }
  const password = String(req.body?.password || '');
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.' });
    return;
  }

  const hash = hashPassword(password);
  try {
    db.prepare('INSERT INTO admin_auth (id, password_hash) VALUES (1, ?)').run(hash);
  } catch {
    res.status(409).json({ error: 'تم إعداد كلمة مرور الإدارة بالفعل.' });
    return;
  }

  const token = createAdminSession();
  res.status(201).json({ token });
});

app.post('/api/admin/auth/login', (req, res) => {
  const rate = authRateLimiter(`login:${req.ip || 'unknown'}`);
  if (!rate.allowed) {
    res.status(429).json({ error: 'تم تجاوز عدد محاولات تسجيل الدخول مؤقتًا. يرجى المحاولة بعد دقائق.' });
    return;
  }
  const password = String(req.body?.password || '');
  if (!password) {
    res.status(400).json({ error: 'يرجى إدخال كلمة مرور الإدارة.' });
    return;
  }

  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  let valid = false;

  if (envPassword) {
    valid = safeTimingEqual(password, envPassword);
  } else {
    const row = db.prepare('SELECT password_hash FROM admin_auth WHERE id = 1').get() as
      | { password_hash: string }
      | undefined;
    if (row?.password_hash) {
      valid = verifyPasswordHash(password, row.password_hash);
    }
  }

  if (!valid) {
    res.status(401).json({ error: 'كلمة مرور الإدارة غير صحيحة.' });
    return;
  }

  const token = createAdminSession();
  res.json({ token });
});

app.post('/api/admin/auth/logout', requireAdmin, (req, res) => {
  const rawToken = (req.headers.authorization || '').slice(7).trim();
  if (rawToken) {
    db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(sha256Hex(rawToken));
  }
  res.json({ ok: true });
});

// ============================================================================
// PROTECTED ADMIN ROUTES
// ============================================================================
const coverUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const bookFileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
});

app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  const books = listBooks(false, true);
  const faqs = listFaqs();
  const settings = getStoreSettings();
  const payment = getPaymentMethodInfo();

  const orderRows = db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 200').all() as RawOrderRow[];
  const dlCountStmt = db.prepare('SELECT COUNT(*) as count FROM download_logs WHERE order_id = ?');

  const orders: AdminOrderRecord[] = orderRows.map((o) => {
    const dl = dlCountStmt.get(o.id) as { count: number };
    return {
      ...buildPublicOrderStatus(o),
      id: o.id,
      customerPhone: o.customer_phone,
      receiptOriginalName: o.receipt_original_name,
      receiptMimeType: o.receipt_mime_type,
      verificationReference: o.verification_reference,
      resendCount: o.resend_count,
      downloadEventsCount: dl.count,
    };
  });

  const coupons = (
    db
      .prepare(
        'SELECT id, code, discount_type, discount_value, active, max_uses, uses_count, created_at FROM coupons ORDER BY id DESC'
      )
      .all() as Array<{
      id: number;
      code: string;
      discount_type: 'percent' | 'fixed_sar';
      discount_value: number;
      active: number;
      max_uses: number | null;
      uses_count: number;
      created_at: string;
    }>
  ).map<AdminCoupon>((c) => ({
    id: c.id,
    code: c.code,
    discountType: c.discount_type,
    discountValue: c.discount_value,
    active: Boolean(c.active),
    maxUses: c.max_uses,
    usesCount: c.uses_count,
    createdAt: c.created_at,
  }));

  const downloadLogs = (
    db
      .prepare(
        `SELECT dl.id, o.invoice_number, dl.customer_email, b.title as book_title,
                dl.format, dl.ip_address, dl.downloaded_at
         FROM download_logs dl
         JOIN orders o ON o.id = dl.order_id
         JOIN books b ON b.id = dl.book_id
         ORDER BY dl.id DESC LIMIT 100`
      )
      .all() as Array<{
      id: number;
      invoice_number: string;
      customer_email: string;
      book_title: string;
      format: string;
      ip_address: string;
      downloaded_at: string;
    }>
  ).map<AdminDownloadLog>((l) => ({
    id: l.id,
    invoiceNumber: l.invoice_number,
    customerEmail: l.customer_email,
    bookTitle: l.book_title,
    format: l.format,
    ipAddress: l.ip_address,
    downloadedAt: l.downloaded_at,
  }));

  const revRow = db
    .prepare("SELECT COALESCE(SUM(total_sar), 0) as total, COUNT(*) as count FROM orders WHERE status = 'paid'")
    .get() as { total: number; count: number };
  const awaitingRow = db
    .prepare("SELECT COUNT(*) as count FROM orders WHERE status = 'awaiting_transfer'")
    .get() as { count: number };
  const reviewRow = db
    .prepare("SELECT COUNT(*) as count FROM orders WHERE status = 'receipt_submitted'")
    .get() as { count: number };
  const rejectedRow = db
    .prepare("SELECT COUNT(*) as count FROM orders WHERE status = 'rejected'")
    .get() as { count: number };
  const dlTotalRow = db.prepare('SELECT COUNT(*) as count FROM download_logs').get() as {
    count: number;
  };
  const customersRow = db
    .prepare('SELECT COUNT(DISTINCT LOWER(customer_email)) as count FROM orders')
    .get() as { count: number };

  const analytics: AdminAnalytics = {
    totalRevenueSar: Math.round(revRow.total * 100) / 100,
    paidOrdersCount: revRow.count,
    awaitingTransferCount: awaitingRow.count,
    pendingReviewCount: reviewRow.count,
    rejectedOrdersCount: rejectedRow.count,
    totalDownloads: dlTotalRow.count,
    activeBooksCount: books.filter((b) => b.active).length,
    totalCustomers: customersRow.count,
  };

  res.json({
    analytics,
    books,
    orders,
    faqs,
    coupons,
    downloadLogs,
    settings,
    payment,
  });
});

// Admin-only Receipt Preview / Download from Private Storage
app.get('/api/admin/orders/:id/receipt', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const order = db
    .prepare('SELECT receipt_filename, receipt_mime_type, receipt_original_name FROM orders WHERE id = ?')
    .get(id) as
    | {
        receipt_filename: string | null;
        receipt_mime_type: string | null;
        receipt_original_name: string | null;
      }
    | undefined;

  if (!order || !order.receipt_filename) {
    res.status(404).json({ error: 'لا يوجد إيصال مرفوع لهذا الطلب.' });
    return;
  }

  const confined = resolveConfinedPath(PRIVATE_RECEIPTS_DIR, order.receipt_filename);
  if (!confined || !fs.existsSync(confined)) {
    res.status(404).json({ error: 'ملف الإيصال غير موجود على الخادم.' });
    return;
  }

  res.setHeader('Content-Type', order.receipt_mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(confined);
});

// Admin Approves Bank Transfer AFTER verifying funds actually arrived in bank account
app.post('/api/admin/orders/:id/approve-transfer', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const verificationReference = String(req.body?.verificationReference || '').trim().slice(0, 160);
    const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
      | RawOrderRow
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'الطلب غير موجود.' });
      return;
    }

    if (existing.status !== 'paid') {
      db.prepare(
        `UPDATE orders
         SET status = 'paid',
             verification_reference = ?,
             rejection_reason = NULL,
             paid_at = datetime('now')
         WHERE id = ?`
      ).run(verificationReference || 'تم التحقق من وصول الحوالة البنكية', id);

      if (existing.coupon_code) {
        db.prepare('UPDATE coupons SET uses_count = uses_count + 1 WHERE code = ?').run(
          existing.coupon_code
        );
      }
    }

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as RawOrderRow;
    const grants = issueDownloadGrantsForPaidOrder(updated, false);
    const settings = getStoreSettings();

    const emailResult = await sendOrderConfirmationEmail({
      to: updated.customer_email,
      customerName: updated.customer_name,
      invoiceNumber: updated.invoice_number,
      totalFormatted: formatMoney(updated.total_sar, updated.currency, settings.currencies),
      downloads: grants,
      appUrl: getAppBaseUrl(req),
    });

    db.prepare('UPDATE orders SET email_status = ? WHERE id = ?').run(emailResult.status, id);
    const finalOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as RawOrderRow;

    res.json({
      order: buildPublicOrderStatus(finalOrder, grants),
      emailSent: emailResult.sent,
      message: emailResult.sent
        ? 'تم اعتماد التحويل البنكي وإرسال رابط التحميل المؤقت إلى بريد العميل.'
        : 'تم اعتماد التحويل البنكي وتفعيل رابط التحميل المؤقت للعميل في صفحة تتبع الطلب.',
    });
  } catch (error) {
    console.error('Approve transfer error:', error);
    res.status(500).json({ error: 'تعذر اعتماد التحويل لهذا الطلب.' });
  }
});

// Admin Rejects Bank Transfer Receipt (never unlocks download)
app.post('/api/admin/orders/:id/reject-transfer', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const rejectionReason = String(req.body?.rejectionReason || '').trim().slice(0, 300);

  if (rejectionReason.length < 3) {
    res.status(400).json({ error: 'يرجى كتابة سبب الرفض بوضوح ليتمكن العميل من تصحيح التحويل أو إعادة رفع الإيصال.' });
    return;
  }

  const existing = db.prepare('SELECT id, status FROM orders WHERE id = ?').get(id) as
    | { id: number; status: OrderStatus }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الطلب غير موجود.' });
    return;
  }
  if (existing.status === 'paid') {
    res.status(400).json({ error: 'لا يمكن رفض طلب تم اعتماده كمدفوع مسبقًا.' });
    return;
  }

  db.transaction(() => {
    db.prepare('UPDATE download_tokens SET revoked = 1 WHERE order_id = ?').run(id);
    db.prepare(
      `UPDATE orders
       SET status = 'rejected',
           rejection_reason = ?
       WHERE id = ?`
    ).run(rejectionReason, id);
  })();

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as RawOrderRow;
  res.json({
    order: buildPublicOrderStatus(updated),
    message: 'تم رفض الإيصال وإشعار العميل بسبب الرفض في صفحة تتبع الطلب.',
  });
});

app.post('/api/admin/orders/:id/reissue-tokens', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
      | RawOrderRow
      | undefined;
    if (!order || order.status !== 'paid') {
      res.status(400).json({ error: 'الطلب غير موجود أو لم يُعتمد دفعه بعد.' });
      return;
    }
    const grants = issueDownloadGrantsForPaidOrder(order, true);
    const settings = getStoreSettings();
    const emailResult = await sendOrderConfirmationEmail({
      to: order.customer_email,
      customerName: order.customer_name,
      invoiceNumber: order.invoice_number,
      totalFormatted: formatMoney(order.total_sar, order.currency, settings.currencies),
      downloads: grants,
      appUrl: getAppBaseUrl(req),
    });
    db.prepare('UPDATE orders SET email_status = ? WHERE id = ?').run(emailResult.status, id);
    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as RawOrderRow;
    res.json({ order: buildPublicOrderStatus(updated, grants), emailSent: emailResult.sent });
  } catch {
    res.status(500).json({ error: 'تعذر إعادة إصدار الروابط.' });
  }
});

app.post('/api/admin/orders/:id/revoke-tokens', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('UPDATE download_tokens SET revoked = 1 WHERE order_id = ?').run(id);
  res.json({ ok: true });
});

// Book CRUD
app.post('/api/admin/books', requireAdmin, (req, res) => {
  const title = String(req.body?.title || '').trim();
  const subtitle = String(req.body?.subtitle || '').trim();
  const author = String(req.body?.author || '').trim();
  const translator = String(req.body?.translator || '').trim();
  const description = String(req.body?.description || '').trim();
  const priceSar = Number(req.body?.priceSar);
  const compareAtPriceSar =
    req.body?.compareAtPriceSar === null || req.body?.compareAtPriceSar === ''
      ? null
      : Number(req.body?.compareAtPriceSar);
  const pagesCount = Math.max(1, Math.floor(Number(req.body?.pagesCount || 200)));
  const language = String(req.body?.language || 'العربية').trim();
  const edition = String(req.body?.edition || 'الإصدار الرقمي الفاخر').trim();
  const featured = req.body?.featured ? 1 : 0;
  const active = req.body?.active === false ? 0 : 1;
  const features = Array.isArray(req.body?.features) ? req.body.features : [];
  const chapters = Array.isArray(req.body?.chapters) ? req.body.chapters : [];

  if (!title || !author || !description || Number.isNaN(priceSar) || priceSar < 0) {
    res.status(400).json({ error: 'يرجى تعبئة العنوان والمؤلف والوصف والسعر بشكل صحيح.' });
    return;
  }

  const slug = sanitizeSlug(String(req.body?.slug || title)) + '-' + Date.now().toString(36);

  const createdId = db.transaction(() => {
    if (featured) {
      db.prepare('UPDATE books SET featured = 0').run();
    }
    const info = db
      .prepare(
        `INSERT INTO books (
          slug, title, subtitle, author, translator, description,
          price_sar, compare_at_price_sar, pages_count, language, edition,
          featured, active, features_json, chapters_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug,
        title,
        subtitle,
        author,
        translator,
        description,
        priceSar,
        compareAtPriceSar !== null && !Number.isNaN(compareAtPriceSar) ? compareAtPriceSar : null,
        pagesCount,
        language,
        edition,
        featured,
        active,
        JSON.stringify(features),
        JSON.stringify(chapters)
      );
    return Number(info.lastInsertRowid);
  })();

  const row = db.prepare('SELECT * FROM books WHERE id = ?').get(createdId) as never;
  res.status(201).json({ book: hydrateBook(row, true) });
});

app.put('/api/admin/books/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM books WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'الكتاب غير موجود.' });
    return;
  }

  const title = String(req.body?.title || '').trim();
  const subtitle = String(req.body?.subtitle || '').trim();
  const author = String(req.body?.author || '').trim();
  const translator = String(req.body?.translator || '').trim();
  const description = String(req.body?.description || '').trim();
  const priceSar = Number(req.body?.priceSar);
  const compareAtPriceSar =
    req.body?.compareAtPriceSar === null || req.body?.compareAtPriceSar === ''
      ? null
      : Number(req.body?.compareAtPriceSar);
  const pagesCount = Math.max(1, Math.floor(Number(req.body?.pagesCount || 200)));
  const language = String(req.body?.language || 'العربية').trim();
  const edition = String(req.body?.edition || '').trim();
  const featured = req.body?.featured ? 1 : 0;
  const active = req.body?.active === false ? 0 : 1;
  const features = Array.isArray(req.body?.features) ? req.body.features : [];
  const chapters = Array.isArray(req.body?.chapters) ? req.body.chapters : [];

  if (!title || !author || !description || Number.isNaN(priceSar) || priceSar < 0) {
    res.status(400).json({ error: 'بيانات الكتاب غير مكتملة أو غير صالحة.' });
    return;
  }

  db.transaction(() => {
    if (featured) {
      db.prepare('UPDATE books SET featured = 0 WHERE id != ?').run(id);
    }
    db.prepare(
      `UPDATE books
       SET title = ?, subtitle = ?, author = ?, translator = ?, description = ?,
           price_sar = ?, compare_at_price_sar = ?, pages_count = ?, language = ?, edition = ?,
           featured = ?, active = ?, features_json = ?, chapters_json = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      title,
      subtitle,
      author,
      translator,
      description,
      priceSar,
      compareAtPriceSar !== null && !Number.isNaN(compareAtPriceSar) ? compareAtPriceSar : null,
      pagesCount,
      language,
      edition,
      featured,
      active,
      JSON.stringify(features),
      JSON.stringify(chapters),
      id
    );
  })();

  const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(id) as never;
  res.json({ book: hydrateBook(updated, true) });
});

app.delete('/api/admin/books/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, cover_filename FROM books WHERE id = ?').get(id) as
    | { id: number; cover_filename: string | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الكتاب غير موجود.' });
    return;
  }

  const usedInOrders = db
    .prepare('SELECT COUNT(*) as count FROM order_items WHERE book_id = ?')
    .get(id) as { count: number };
  if (usedInOrders.count > 0) {
    db.prepare("UPDATE books SET active = 0, featured = 0, updated_at = datetime('now') WHERE id = ?").run(id);
    res.json({ archived: true, message: 'تمت أرشفة الكتاب لإبقاء سجل الطلبات السابقة سليمًا.' });
    return;
  }

  const files = db
    .prepare('SELECT storage_filename FROM book_files WHERE book_id = ?')
    .all(id) as Array<{ storage_filename: string }>;
  for (const f of files) {
    const p = resolveConfinedPath(PRIVATE_BOOKS_DIR, f.storage_filename);
    if (p && fs.existsSync(p)) fs.unlinkSync(p);
  }
  if (existing.cover_filename) {
    const cp = resolveConfinedPath(COVERS_DIR, existing.cover_filename);
    if (cp && fs.existsSync(cp)) fs.unlinkSync(cp);
  }

  db.prepare('DELETE FROM books WHERE id = ?').run(id);
  res.json({ deleted: true });
});

app.post('/api/admin/books/:id/cover', requireAdmin, coverUpload.single('cover'), (req, res) => {
  const id = Number(req.params.id);
  const book = db.prepare('SELECT id, cover_filename FROM books WHERE id = ?').get(id) as
    | { id: number; cover_filename: string | null }
    | undefined;
  if (!book) {
    res.status(404).json({ error: 'الكتاب غير موجود.' });
    return;
  }
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'يرجى اختيار صورة للغلاف.' });
    return;
  }

  const detected = detectSafeImageType(file.buffer);
  if (!detected) {
    res.status(400).json({ error: 'صورة الغلاف غير صالحة. يجب رفع ملف JPG أو PNG أو WebP حقيقي.' });
    return;
  }

  const newFilename = `cover-${id}-${generateSecureToken(8)}${detected.ext}`;
  const dest = resolveConfinedPath(COVERS_DIR, newFilename);
  if (!dest) {
    res.status(400).json({ error: 'اسم ملف غير صالح.' });
    return;
  }

  fs.writeFileSync(dest, file.buffer);
  if (book.cover_filename) {
    const oldPath = resolveConfinedPath(COVERS_DIR, book.cover_filename);
    if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }

  db.prepare("UPDATE books SET cover_filename = ?, updated_at = datetime('now') WHERE id = ?").run(
    newFilename,
    id
  );
  const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(id) as never;
  res.json({ book: hydrateBook(updated, true) });
});

app.post(
  '/api/admin/books/:id/files/:format',
  requireAdmin,
  bookFileUpload.single('file'),
  (req, res) => {
    const id = Number(req.params.id);
    const format = String(req.params.format || '').toLowerCase();
    if (format !== 'pdf' && format !== 'epub') {
      res.status(400).json({ error: 'الصيغة المسموحة هي PDF أو EPUB فقط.' });
      return;
    }

    const book = db.prepare('SELECT id FROM books WHERE id = ?').get(id);
    if (!book) {
      res.status(404).json({ error: 'الكتاب غير موجود.' });
      return;
    }

    const file = req.file;
    if (!file || file.buffer.length < 4) {
      res.status(400).json({ error: 'يرجى اختيار ملف الكتاب المرخص.' });
      return;
    }

    if (format === 'pdf') {
      const header = file.buffer.subarray(0, 5).toString('ascii');
      if (header !== '%PDF-') {
        res.status(400).json({ error: 'الملف المرفوع ليس ملف PDF حقيقيًا.' });
        return;
      }
    } else if (format === 'epub') {
      if (file.buffer[0] !== 0x50 || file.buffer[1] !== 0x4b) {
        res.status(400).json({ error: 'الملف المرفوع ليس ملف EPUB حقيقيًا.' });
        return;
      }
    }

    const storageFilename = `book-${id}-${format}-${generateSecureToken(12)}.${format}`;
    const dest = resolveConfinedPath(PRIVATE_BOOKS_DIR, storageFilename);
    if (!dest) {
      res.status(400).json({ error: 'مسار تخزين غير صالح.' });
      return;
    }

    const existingFile = db
      .prepare('SELECT storage_filename FROM book_files WHERE book_id = ? AND format = ?')
      .get(id, format) as { storage_filename: string } | undefined;

    fs.writeFileSync(dest, file.buffer);
    if (existingFile) {
      const oldPath = resolveConfinedPath(PRIVATE_BOOKS_DIR, existingFile.storage_filename);
      if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    const checksum = sha256Hex(file.buffer);
    const mimeType = format === 'pdf' ? 'application/pdf' : 'application/epub+zip';
    const originalName = path.basename(file.originalname || `book-${id}.${format}`);

    db.prepare(
      `INSERT INTO book_files (book_id, format, storage_filename, original_name, mime_type, size_bytes, sha256)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(book_id, format) DO UPDATE SET
         storage_filename = excluded.storage_filename,
         original_name = excluded.original_name,
         mime_type = excluded.mime_type,
         size_bytes = excluded.size_bytes,
         sha256 = excluded.sha256,
         uploaded_at = datetime('now')`
    ).run(id, format, storageFilename, originalName, mimeType, file.buffer.length, checksum);

    const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(id) as never;
    res.json({ book: hydrateBook(updated, true) });
  }
);

app.delete('/api/admin/books/:id/files/:format', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const format = String(req.params.format || '').toLowerCase();
  if (format !== 'pdf' && format !== 'epub') {
    res.status(400).json({ error: 'صيغة غير صالحة.' });
    return;
  }
  const existing = db
    .prepare('SELECT storage_filename FROM book_files WHERE book_id = ? AND format = ?')
    .get(id, format) as { storage_filename: string } | undefined;
  if (existing) {
    const p = resolveConfinedPath(PRIVATE_BOOKS_DIR, existing.storage_filename);
    if (p && fs.existsSync(p)) fs.unlinkSync(p);
    db.prepare('DELETE FROM book_files WHERE book_id = ? AND format = ?').run(id, format);
  }
  const updated = db.prepare('SELECT * FROM books WHERE id = ?').get(id) as never;
  res.json({ book: hydrateBook(updated, true) });
});

// Admin Coupons CRUD
app.post('/api/admin/coupons', requireAdmin, (req, res) => {
  const code = String(req.body?.code || '')
    .trim()
    .toUpperCase();
  const discountType = req.body?.discountType === 'fixed_sar' ? 'fixed_sar' : 'percent';
  const discountValue = Number(req.body?.discountValue);
  const maxUses =
    req.body?.maxUses === null || req.body?.maxUses === '' ? null : Number(req.body?.maxUses);

  if (!/^[A-Z0-9_-]{3,24}$/.test(code) || Number.isNaN(discountValue) || discountValue <= 0) {
    res.status(400).json({ error: 'رمز الخصم أو قيمته غير صالحة.' });
    return;
  }

  try {
    db.prepare(
      'INSERT INTO coupons (code, discount_type, discount_value, active, max_uses) VALUES (?, ?, ?, 1, ?)'
    ).run(code, discountType, discountValue, maxUses);
    res.status(201).json({ ok: true });
  } catch {
    res.status(409).json({ error: 'رمز الخصم موجود مسبقًا.' });
  }
});

app.patch('/api/admin/coupons/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const active = req.body?.active ? 1 : 0;
  db.prepare('UPDATE coupons SET active = ? WHERE id = ?').run(active, id);
  res.json({ ok: true });
});

app.delete('/api/admin/coupons/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM coupons WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Admin FAQs CRUD
app.post('/api/admin/faqs', requireAdmin, (req, res) => {
  const question = String(req.body?.question || '').trim();
  const answer = String(req.body?.answer || '').trim();
  const sortOrder = Math.floor(Number(req.body?.sortOrder || 0));
  if (!question || !answer) {
    res.status(400).json({ error: 'يرجى إدخال السؤال والإجابة.' });
    return;
  }
  const info = db
    .prepare('INSERT INTO faqs (question, answer, sort_order) VALUES (?, ?, ?)')
    .run(question, answer, sortOrder);
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

app.put('/api/admin/faqs/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const question = String(req.body?.question || '').trim();
  const answer = String(req.body?.answer || '').trim();
  const sortOrder = Math.floor(Number(req.body?.sortOrder || 0));
  if (!question || !answer) {
    res.status(400).json({ error: 'يرجى إدخال السؤال والإجابة.' });
    return;
  }
  db.prepare('UPDATE faqs SET question = ?, answer = ?, sort_order = ? WHERE id = ?').run(
    question,
    answer,
    sortOrder,
    id
  );
  res.json({ ok: true });
});

app.delete('/api/admin/faqs/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM faqs WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Admin Settings Update (including editable Bank Account Details)
app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const current = getStoreSettings();
  const incoming = req.body as Partial<StoreSettings>;

  const usdRate = Number(incoming.currencies?.USD?.rateFromSar ?? current.currencies.USD.rateFromSar);
  const aedRate = Number(incoming.currencies?.AED?.rateFromSar ?? current.currencies.AED.rateFromSar);
  if (Number.isNaN(usdRate) || usdRate <= 0 || Number.isNaN(aedRate) || aedRate <= 0) {
    res.status(400).json({ error: 'أسعار الصرف يجب أن تكون أرقامًا موجبة.' });
    return;
  }

  const bankName = String(incoming.bankAccount?.bankName ?? current.bankAccount.bankName)
    .trim()
    .slice(0, 120);
  const accountHolder = String(
    incoming.bankAccount?.accountHolder ?? current.bankAccount.accountHolder
  )
    .trim()
    .slice(0, 140);
  const iban = String(incoming.bankAccount?.iban ?? current.bankAccount.iban)
    .trim()
    .slice(0, 60);
  const accountNumber = String(
    incoming.bankAccount?.accountNumber ?? current.bankAccount.accountNumber
  )
    .trim()
    .slice(0, 60);
  const transferNotes = String(
    incoming.bankAccount?.transferNotes ?? current.bankAccount.transferNotes
  )
    .trim()
    .slice(0, 500);
  const contactEmail = String(incoming.contactEmail || current.contactEmail).trim();

  if (!bankName || !accountHolder || !iban) {
    res.status(400).json({ error: 'يرجى تعبئة اسم البنك واسم المستفيد ورقم الآيبان (IBAN).' });
    return;
  }
  if (!isValidEmail(contactEmail)) {
    res.status(400).json({ error: 'البريد الإلكتروني للتواصل غير صالح.' });
    return;
  }

  const nextSettings: StoreSettings = {
    storeName: String(incoming.storeName || current.storeName).trim().slice(0, 120),
    contactEmail,
    contactPhone: String(incoming.contactPhone || current.contactPhone).trim().slice(0, 40),
    twitterHandle: String(incoming.twitterHandle || current.twitterHandle).trim().slice(0, 60),
    supportHours: String(incoming.supportHours || current.supportHours).trim().slice(0, 120),
    downloadLinkExpiryHours: Math.max(
      1,
      Math.min(720, Math.floor(Number(incoming.downloadLinkExpiryHours || current.downloadLinkExpiryHours)))
    ),
    maxDownloadsPerToken: Math.max(
      1,
      Math.min(50, Math.floor(Number(incoming.maxDownloadsPerToken || current.maxDownloadsPerToken)))
    ),
    maxResendsPerOrder: Math.max(
      1,
      Math.min(20, Math.floor(Number(incoming.maxResendsPerOrder || current.maxResendsPerOrder)))
    ),
    bankAccount: {
      bankName,
      accountHolder,
      iban,
      accountNumber,
      transferNotes,
    },
    currencies: {
      SAR: { ...current.currencies.SAR, rateFromSar: 1 },
      USD: { ...current.currencies.USD, rateFromSar: usdRate },
      AED: { ...current.currencies.AED, rateFromSar: aedRate },
    },
  };

  const saved = saveStoreSettings(nextSettings);
  res.json({ settings: saved });
});

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING + CLEAN ERROR HANDLER
// ============================================================================
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'حجم الملف يتجاوز الحد الأقصى المسموح به.' });
        return;
      }
      res.status(400).json({ error: 'تعذر معالجة الملف المرفوع.' });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'حدث خطأ غير متوقع في الخادم.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MATE PAGE server running on http://0.0.0.0:${PORT} (PAYMENT_PROVIDER=bank_transfer)`);
  });
}

startServer();
