export type CurrencyCode = 'SAR' | 'USD' | 'AED';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  labelAr: string;
  rateFromSar: number;
  decimals: number;
}

export interface BankAccountSettings {
  bankName: string;
  accountHolder: string;
  iban: string;
  accountNumber: string;
  transferNotes: string;
}

export interface BookFeature {
  title: string;
  description: string;
}

export interface BookChapter {
  number: string;
  title: string;
  summary: string;
  pages?: string;
}

export interface BookFileMeta {
  format: 'pdf' | 'epub';
  originalName: string;
  sizeBytes: number;
  sha256: string;
  uploadedAt: string;
}

export interface Book {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  author: string;
  translator: string;
  description: string;
  priceSar: number;
  compareAtPriceSar: number | null;
  pagesCount: number;
  language: string;
  edition: string;
  featured: boolean;
  active: boolean;
  coverImageUrl: string | null;
  features: BookFeature[];
  chapters: BookChapter[];
  availableFormats: Array<'pdf' | 'epub'>;
  filesMeta?: BookFileMeta[];
  createdAt?: string;
  updatedAt?: string;
}

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
  sortOrder: number;
}

export interface StoreSettings {
  storeName: string;
  contactEmail: string;
  contactPhone: string;
  twitterHandle: string;
  supportHours: string;
  downloadLinkExpiryHours: number;
  maxDownloadsPerToken: number;
  maxResendsPerOrder: number;
  bankAccount: BankAccountSettings;
  currencies: Record<CurrencyCode, CurrencyConfig>;
}

export interface PaymentMethodInfo {
  provider: 'bank_transfer';
  labelAr: string;
  emailConfigured: boolean;
}

export interface StorefrontPayload {
  books: Book[];
  faqs: FaqItem[];
  settings: StoreSettings;
  payment: PaymentMethodInfo;
}

export interface CartItem {
  bookId: number;
  quantity: number;
}

export interface CouponValidationResult {
  valid: boolean;
  code?: string;
  discountType?: 'percent' | 'fixed_sar';
  discountValue?: number;
  message: string;
}

export interface DownloadGrant {
  format: 'pdf' | 'epub';
  bookId: number;
  bookTitle: string;
  available: boolean;
  downloadUrl?: string;
  expiresAt?: string;
  remainingDownloads?: number;
  reason?: string;
}

export interface OrderItemRecord {
  bookId: number;
  bookTitle: string;
  quantity: number;
  unitPriceSar: number;
  lineTotalSar: number;
}

export type OrderStatus =
  | 'awaiting_transfer'
  | 'receipt_submitted'
  | 'paid'
  | 'rejected'
  | 'refunded';

export interface OrderPublicStatus {
  invoiceNumber: string;
  status: OrderStatus;
  statusLabelAr: string;
  customerName: string;
  customerEmail: string;
  currency: CurrencyCode;
  subtotal: number;
  discount: number;
  total: number;
  subtotalSar: number;
  discountSar: number;
  totalSar: number;
  couponCode: string | null;
  paymentProvider: 'bank_transfer';
  hasReceipt: boolean;
  receiptUploadedAt: string | null;
  receiptNote: string | null;
  rejectionReason: string | null;
  emailStatus: string;
  createdAt: string;
  paidAt: string | null;
  items: OrderItemRecord[];
  downloads: DownloadGrant[];
}

export interface AdminOrderRecord extends OrderPublicStatus {
  id: number;
  customerPhone: string;
  receiptOriginalName: string | null;
  receiptMimeType: string | null;
  verificationReference: string | null;
  resendCount: number;
  downloadEventsCount: number;
}

export interface AdminCoupon {
  id: number;
  code: string;
  discountType: 'percent' | 'fixed_sar';
  discountValue: number;
  active: boolean;
  maxUses: number | null;
  usesCount: number;
  createdAt: string;
}

export interface AdminDownloadLog {
  id: number;
  invoiceNumber: string;
  customerEmail: string;
  bookTitle: string;
  format: string;
  ipAddress: string;
  downloadedAt: string;
}

export interface AdminAnalytics {
  totalRevenueSar: number;
  paidOrdersCount: number;
  awaitingTransferCount: number;
  pendingReviewCount: number;
  rejectedOrdersCount: number;
  totalDownloads: number;
  activeBooksCount: number;
  totalCustomers: number;
}
