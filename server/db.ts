import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import type {
  Book,
  BookChapter,
  BookFeature,
  BookFileMeta,
  CurrencyCode,
  CurrencyConfig,
  FaqItem,
  StoreSettings,
} from '../src/types/store';
import { DEFAULT_CURRENCIES } from '../src/utils/pricing';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const PRIVATE_BOOKS_DIR = path.resolve(process.cwd(), 'storage', 'private_books');
export const COVERS_DIR = path.resolve(process.cwd(), 'storage', 'covers');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_BOOKS_DIR, { recursive: true });
fs.mkdirSync(COVERS_DIR, { recursive: true });

export const db = new Database(path.join(DATA_DIR, 'matepage.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    author TEXT NOT NULL,
    translator TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL,
    price_sar REAL NOT NULL,
    compare_at_price_sar REAL,
    pages_count INTEGER NOT NULL DEFAULT 334,
    language TEXT NOT NULL DEFAULT 'العربية',
    edition TEXT NOT NULL DEFAULT 'طبعة رقمية منقّحة',
    featured INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    cover_filename TEXT,
    features_json TEXT NOT NULL DEFAULT '[]',
    chapters_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS book_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    format TEXT NOT NULL CHECK(format IN ('pdf', 'epub')),
    storage_filename TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(book_id, format)
  );

  CREATE TABLE IF NOT EXISTS faqs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS coupons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'fixed_sar')),
    discount_value REAL NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    max_uses INTEGER,
    uses_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL CHECK(currency IN ('SAR', 'USD', 'AED')),
    subtotal_sar REAL NOT NULL,
    discount_sar REAL NOT NULL DEFAULT 0,
    total_sar REAL NOT NULL,
    subtotal_currency REAL NOT NULL,
    discount_currency REAL NOT NULL DEFAULT 0,
    total_currency REAL NOT NULL,
    coupon_code TEXT,
    status TEXT NOT NULL CHECK(status IN ('pending_payment', 'paid', 'failed', 'refunded')) DEFAULT 'pending_payment',
    payment_provider TEXT NOT NULL DEFAULT 'unconfigured',
    provider_session_id TEXT,
    provider_payment_id TEXT,
    payment_url TEXT,
    payment_notice TEXT,
    email_status TEXT NOT NULL DEFAULT 'pending',
    resend_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    paid_at TEXT
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL REFERENCES books(id),
    book_title TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price_sar REAL NOT NULL,
    line_total_sar REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS download_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    raw_token_preview TEXT NOT NULL DEFAULT '',
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    customer_email TEXT NOT NULL,
    format TEXT NOT NULL CHECK(format IN ('pdf', 'epub')),
    expires_at TEXT NOT NULL,
    max_downloads INTEGER NOT NULL DEFAULT 5,
    download_count INTEGER NOT NULL DEFAULT 0,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS download_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_id INTEGER NOT NULL REFERENCES download_tokens(id) ON DELETE CASCADE,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    format TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    downloaded_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS admin_auth (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    password_hash TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );
`);

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'MATE PAGE | ميت بيج',
  contactEmail: 'support@matepage.com',
  contactPhone: '+966 50 000 0000',
  twitterHandle: '@matepage_chess',
  supportHours: 'يوميًا من 9 صباحًا حتى 10 مساءً (توقيت الرياض)',
  downloadLinkExpiryHours: 72,
  maxDownloadsPerToken: 5,
  maxResendsPerOrder: 3,
  currencies: DEFAULT_CURRENCIES,
};

function seedInitialData() {
  const existingBooks = db.prepare('SELECT COUNT(*) as count FROM books').get() as { count: number };
  if (existingBooks.count === 0) {
    const initialFeatures: BookFeature[] = [
      {
        title: 'منهج التعليم المبرمج لبوبي فيشر',
        description:
          'أسلوب تدريبي تفاعلي متدرّج يأخذك من المبادئ الأساسية إلى كش الملك المعقّد خطوة بخطوة دون الحاجة لرقعة جانبية.',
      },
      {
        title: 'أكثر من 275 تمرينًا ولغزًا تكتيكيًا',
        description:
          'تطبيق عملي مباشر في كل صفحة يرسّخ الأنماط الحاسمة مثل كش الصف الخلفي والتضحيات وإزالة المدافع.',
      },
      {
        title: 'ترجمة عربية أدبية دقيقة',
        description:
          'بترجمة الأستاذ عبد الرحمن بعلبكي مع تنسيق عربي منقّح يجمع بين سلاسة الشرح ودقة المصطلحات الشطرنجية.',
      },
      {
        title: 'نسخة رقمية متكاملة (PDF وEPUB)',
        description:
          'ملفات رقمية عالية الدقة متوافقة مع الهواتف والأجهزة اللوحية وقارئات الكتب الإلكترونية بوضوح تام للرسوم التوضيحية.',
      },
    ];

    const initialChapters: BookChapter[] = [
      {
        number: '01',
        title: 'مدخل إلى الرقعة وعناصر الشطرنج',
        summary: 'قواعد الحركة والالتقاط والتبييت والهدف الجوهري من الدور بأسلوب ميسّر وواضح.',
        pages: 'ص 1 – 48',
      },
      {
        number: '02',
        title: 'أساسيات كش الملك وكش الصف الخلفي',
        summary: 'قراءة نقاط الضعف حول الملك المحاصر وبناء الهجمات المباشرة على الصف الأخير.',
        pages: 'ص 49 – 116',
      },
      {
        number: '03',
        title: 'الدفاع ضد الهجمات وتأمين الملك',
        summary: 'كيف تكتشف تهديدات الخصم مسبقًا وتصنع منافذ الأمان وتدافع عن القطع الحساسة.',
        pages: 'ص 117 – 178',
      },
      {
        number: '04',
        title: 'التضحيات التكتيكية وإزالة المدافع',
        summary: 'استدراج القطع المدافعة والتضحية بالوزير أو الرخ لفرض كش ملك إجباري في نقلتين أو ثلاث.',
        pages: 'ص 179 – 254',
      },
      {
        number: '05',
        title: 'مختبرات الكش المركّب والنهايات الحاسمة',
        summary: 'سلسلة تمارين متقدمة تجمع تنسيق الحصان والفيل والوزير والرخ لحسم الأدوار بدقة أستاذ كبير.',
        pages: 'ص 255 – 334',
      },
    ];

    db.prepare(
      `INSERT INTO books (
        slug, title, subtitle, author, translator, description,
        price_sar, compare_at_price_sar, pages_count, language, edition,
        featured, active, features_json, chapters_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'fischer-teaches-chess',
      'فيشر يعلمك الشطرنج',
      'الدليل الكلاسيكي الأشهر لإتقان التكتيك وكش الملك خطوة بخطوة',
      'بوبي فيشر',
      'عبد الرحمن بعلبكي',
      'أحد أعظم كتب الشطرنج مبيعًا وتأثيرًا في التاريخ، كتبه بطل العالم الأسطوري بوبي فيشر بأسلوب التعليم المبرمج الذي يدرّب عينك على رؤية الكشّات الحاسمة والخطط الهجومية فورًا. مناسب للمبتدئ الطموح واللاعب المتوسط الباحث عن قفزة حقيقية في التفكير التكتيكي.',
      49,
      85,
      334,
      'العربية',
      'الإصدار الرقمي الفاخر · PDF & EPUB',
      1,
      1,
      JSON.stringify(initialFeatures),
      JSON.stringify(initialChapters)
    );
  }

  const existingFaqs = db.prepare('SELECT COUNT(*) as count FROM faqs').get() as { count: number };
  if (existingFaqs.count === 0) {
    const insertFaq = db.prepare('INSERT INTO faqs (question, answer, sort_order) VALUES (?, ?, ?)');
    const defaultFaqs: Array<[string, string, number]> = [
      [
        'كيف أستلم الكتاب الإلكتروني بعد إتمام الدفع؟',
        'بمجرد تأكيد عملية الدفع من بوابة الدفع المعتمدة، تصلك رسالة تأكيد فورية على بريدك الإلكتروني وتُفتح لك روابط تحميل آمنة ومؤقتة للكتاب بصيغتي PDF وEPUB مباشرة من صفحة حالة الطلب.',
        1,
      ],
      [
        'ما وسائل الدفع المتاحة وهل بيانات بطاقتي آمنة؟',
        'ندعم مدى وVisa وMastercard وApple Pay عبر صفحة الدفع الآمنة والمشفّرة لدى مزوّد الدفع المعتمد. لا يطلب متجر MATE PAGE ولا يخزّن أي بيانات بطاقة بنكية أو رمز أمان CVV داخل الموقع إطلاقًا.',
        2,
      ],
      [
        'هل يعمل الكتاب على الجوال والآيباد والكمبيوتر وأجهزة Kindle؟',
        'نعم، تتوفر النسخة الرقمية بصيغتي PDF عالية الدقة وEPUB المتجاوبة، لتتمكن من القراءة بسلاسة على هواتف iOS وAndroid وأجهزة iPad والكمبيوتر وقارئات الكتب الإلكترونية.',
        3,
      ],
      [
        'ماذا لو انتهت صلاحية رابط التحميل أو أردت تنزيل الكتاب على جهاز آخر؟',
        'يمكنك الدخول إلى صفحة «تتبع الطلب وإعادة التحميل» وإدخال رقم الفاتورة وبريدك الإلكتروني لإصدار رابط تحميل مؤقت جديد وإعادة إرساله إلى بريدك وفق سياسة المتجر.',
        4,
      ],
    ];
    for (const [q, a, order] of defaultFaqs) {
      insertFaq.run(q, a, order);
    }
  }

  const existingSettings = db
    .prepare('SELECT value_json FROM settings WHERE key = ?')
    .get('store_settings') as { value_json: string } | undefined;
  if (!existingSettings) {
    db.prepare('INSERT INTO settings (key, value_json) VALUES (?, ?)').run(
      'store_settings',
      JSON.stringify(DEFAULT_SETTINGS)
    );
  }

  const existingCoupons = db.prepare('SELECT COUNT(*) as count FROM coupons').get() as { count: number };
  if (existingCoupons.count === 0) {
    db.prepare(
      'INSERT INTO coupons (code, discount_type, discount_value, active, max_uses) VALUES (?, ?, ?, 1, NULL)'
    ).run('MATE10', 'percent', 10);
  }
}

seedInitialData();

export function getStoreSettings(): StoreSettings {
  const row = db
    .prepare('SELECT value_json FROM settings WHERE key = ?')
    .get('store_settings') as { value_json: string } | undefined;
  if (!row) return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(row.value_json) as Partial<StoreSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      currencies: {
        ...DEFAULT_CURRENCIES,
        ...(parsed.currencies || {}),
      } as Record<CurrencyCode, CurrencyConfig>,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveStoreSettings(settings: StoreSettings): StoreSettings {
  db.prepare(
    `INSERT INTO settings (key, value_json) VALUES ('store_settings', ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
  ).run(JSON.stringify(settings));
  return getStoreSettings();
}

interface BookRow {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  author: string;
  translator: string;
  description: string;
  price_sar: number;
  compare_at_price_sar: number | null;
  pages_count: number;
  language: string;
  edition: string;
  featured: number;
  active: number;
  cover_filename: string | null;
  features_json: string;
  chapters_json: string;
  created_at: string;
  updated_at: string;
}

interface BookFileRow {
  format: 'pdf' | 'epub';
  original_name: string;
  size_bytes: number;
  sha256: string;
  uploaded_at: string;
  storage_filename: string;
}

export function hydrateBook(row: BookRow, includeAdminFileMeta = false): Book {
  const fileRows = db
    .prepare(
      'SELECT format, original_name, size_bytes, sha256, uploaded_at, storage_filename FROM book_files WHERE book_id = ?'
    )
    .all(row.id) as BookFileRow[];

  const validFiles = fileRows.filter((f) => {
    const fullPath = path.resolve(PRIVATE_BOOKS_DIR, f.storage_filename);
    return fullPath.startsWith(PRIVATE_BOOKS_DIR + path.sep) && fs.existsSync(fullPath);
  });

  let features: BookFeature[] = [];
  let chapters: BookChapter[] = [];
  try {
    features = JSON.parse(row.features_json) as BookFeature[];
  } catch {
    features = [];
  }
  try {
    chapters = JSON.parse(row.chapters_json) as BookChapter[];
  } catch {
    chapters = [];
  }

  const filesMeta: BookFileMeta[] | undefined = includeAdminFileMeta
    ? validFiles.map((f) => ({
        format: f.format,
        originalName: f.original_name,
        sizeBytes: f.size_bytes,
        sha256: f.sha256,
        uploadedAt: f.uploaded_at,
      }))
    : undefined;

  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle,
    author: row.author,
    translator: row.translator,
    description: row.description,
    priceSar: row.price_sar,
    compareAtPriceSar: row.compare_at_price_sar,
    pagesCount: row.pages_count,
    language: row.language,
    edition: row.edition,
    featured: Boolean(row.featured),
    active: Boolean(row.active),
    coverImageUrl: row.cover_filename ? `/api/covers/${encodeURIComponent(row.cover_filename)}` : null,
    features,
    chapters,
    availableFormats: validFiles.map((f) => f.format),
    ...(includeAdminFileMeta ? { filesMeta } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listBooks(onlyActive = true, includeAdminFileMeta = false): Book[] {
  const sql = onlyActive
    ? 'SELECT * FROM books WHERE active = 1 ORDER BY featured DESC, id ASC'
    : 'SELECT * FROM books ORDER BY featured DESC, id ASC';
  const rows = db.prepare(sql).all() as BookRow[];
  return rows.map((r) => hydrateBook(r, includeAdminFileMeta));
}

export function listFaqs(): FaqItem[] {
  const rows = db
    .prepare('SELECT id, question, answer, sort_order FROM faqs ORDER BY sort_order ASC, id ASC')
    .all() as Array<{ id: number; question: string; answer: string; sort_order: number }>;
  return rows.map((r) => ({
    id: r.id,
    question: r.question,
    answer: r.answer,
    sortOrder: r.sort_order,
  }));
}
