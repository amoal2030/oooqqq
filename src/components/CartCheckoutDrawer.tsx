import React, { useState } from 'react';
import {
  Building2,
  Download,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BankAccountSettings,
  Book,
  CartItem,
  CouponValidationResult,
  CurrencyCode,
  CurrencyConfig,
  OrderPublicStatus,
  PaymentMethodInfo,
} from '../types/store';
import { calculateOrderTotalsSar, formatMoney } from '../utils/pricing';
import { safeParseJson } from '../utils/staticFallback';
import {
  BankDetailsBox,
  ReceiptSubmittedNotice,
  ReceiptUploadForm,
  TransferApprovedNotice,
} from './BankTransferCard';

interface CartCheckoutDrawerProps {
  isOpen: boolean;
  books: Book[];
  cart: CartItem[];
  currency: CurrencyCode;
  currencies: Record<CurrencyCode, CurrencyConfig>;
  bankAccount: BankAccountSettings;
  payment: PaymentMethodInfo;
  onClose: () => void;
  onUpdateQty: (bookId: number, delta: number) => void;
  onRemoveItem: (bookId: number) => void;
  onClearCart: () => void;
  onOrderCreated: (order: OrderPublicStatus) => void;
}

export const CartCheckoutDrawer: React.FC<CartCheckoutDrawerProps> = ({
  isOpen,
  books,
  cart,
  currency,
  currencies,
  bankAccount,
  payment,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderCreated,
}) => {
  const [step, setStep] = useState<'cart' | 'checkout' | 'result'>('cart');
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [couponError, setCouponError] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdOrder, setCreatedOrder] = useState<OrderPublicStatus | null>(null);
  const [activeBankAccount, setActiveBankAccount] = useState<BankAccountSettings>(bankAccount);
  const [receiptSuccessMessage, setReceiptSuccessMessage] = useState('');

  if (!isOpen) return null;

  const cartLines = cart
    .map((item) => {
      const book = books.find((b) => b.id === item.bookId);
      if (!book) return null;
      return { book, quantity: item.quantity };
    })
    .filter((x): x is { book: Book; quantity: number } => Boolean(x));

  const totalsSar = calculateOrderTotalsSar(
    cartLines.map((l) => ({ unitPriceSar: l.book.priceSar, quantity: l.quantity })),
    appliedCoupon?.valid && appliedCoupon.discountType && appliedCoupon.discountValue !== undefined
      ? {
          discountType: appliedCoupon.discountType,
          discountValue: appliedCoupon.discountValue,
        }
      : null
  );

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    if (!couponCode.trim()) return;
    setCouponLoading(true);
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode.trim() }),
      });
      const data = await safeParseJson<CouponValidationResult>(res);
      if (!data) {
        setAppliedCoupon(null);
        setCouponError('خدمة التحقق من رموز الخصم تتطلب تشغيل خادم المتجر المستقل.');
        return;
      }
      if (data.valid) {
        setAppliedCoupon(data);
      } else {
        setAppliedCoupon(null);
        setCouponError(data.message || 'رمز الخصم غير صالح.');
      }
    } catch {
      setCouponError('تعذر التحقق من رمز الخصم حاليًا.');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (customerName.trim().length < 2) {
      setFormError('يرجى إدخال اسمك الكامل.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(customerEmail.trim())) {
      setFormError('يرجى إدخال بريد إلكتروني صحيح لاستلام تفاصيل الطلب ورابط التحميل بعد التأكيد.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          currency,
          couponCode: appliedCoupon?.valid ? appliedCoupon.code : undefined,
          items: cartLines.map((l) => ({ bookId: l.book.id, quantity: l.quantity })),
        }),
      });
      const data = await safeParseJson<{
        order?: OrderPublicStatus;
        bankAccount?: BankAccountSettings;
        error?: string;
      }>(res);
      if (!data) {
        setFormError(
          'تعذر إتمام الطلب لأن هذه الواجهة تعمل على استضافة ساكنة (GitHub Pages) دون خادم خلفي. يتطلب إنشاء الطلبات والتحويل البنكي تشغيل خادم المتجر المستقل.'
        );
        return;
      }
      if (!res.ok || !data.order) {
        setFormError(data.error || 'تعذر إنشاء الطلب.');
        return;
      }

      setCreatedOrder(data.order);
      if (data.bankAccount) {
        setActiveBankAccount(data.bankAccount);
      } else {
        setActiveBankAccount(bankAccount);
      }
      setReceiptSuccessMessage('');
      onOrderCreated(data.order);
      onClearCart();
      setStep('result');
    } catch {
      setFormError('حدث خطأ في الاتصال بالخادم. يرجى المحاولة مجددًا.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    if (step === 'result') {
      setStep('cart');
      setCreatedOrder(null);
      setReceiptSuccessMessage('');
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
    >
      <div className="relative flex h-full w-full max-w-lg flex-col bg-[#12151B] border-r border-[#D4AF37]/20 shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-[#F5F0E6]/10 px-6 py-5">
          <div className="flex items-center gap-3">
            <ShoppingBag className="h-5 w-5 text-[#D4AF37]" />
            <h2 id="cart-drawer-title" className="font-amiri text-2xl font-bold text-[#F5F0E6]">
              {step === 'cart' && 'سلة المشتريات'}
              {step === 'checkout' && 'بيانات الطلب والتحويل البنكي'}
              {step === 'result' && 'تفاصيل الطلب والتحويل البنكي'}
            </h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="إغلاق السلة"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#F5F0E6]/15 text-[#B8B0A0] hover:text-[#F5F0E6] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {step === 'cart' && (
            <>
              {cartLines.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <ShoppingBag className="h-12 w-12 text-[#B8B0A0]/40 mb-4" />
                  <p className="text-lg font-semibold text-[#F5F0E6]">سلة المشتريات فارغة</p>
                  <p className="mt-2 text-sm text-[#B8B0A0] max-w-xs">
                    أضف كتاب «فيشر يعلمك الشطرنج» للبدء في رحلتك التكتيكية.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  <ul className="space-y-3">
                    {cartLines.map(({ book, quantity }) => (
                      <li
                        key={book.id}
                        className="rounded-xl bg-[#181C24] border border-[#F5F0E6]/10 p-4 flex items-start justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <h3 className="font-amiri text-lg font-bold text-[#F5F0E6] leading-snug">
                            {book.title}
                          </h3>
                          <p className="text-xs text-[#B8B0A0] mt-0.5">
                            {book.author} · <bdi dir="ltr">PDF &amp; EPUB</bdi>
                          </p>
                          <p className="mt-2 font-montserrat text-sm font-bold text-[#D4AF37] tabular-nums">
                            {formatMoney(book.priceSar * quantity, currency, currencies)}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onRemoveItem(book.id)}
                            aria-label={`حذف ${book.title} من السلة`}
                            className="text-[#B8B0A0] hover:text-[#E55C36] transition-colors p-1 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                          <div className="flex items-center gap-2 rounded-lg border border-[#F5F0E6]/15 bg-[#0D0F12] px-1.5 py-1">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(book.id, -1)}
                              aria-label={`تقليل كمية ${book.title}`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#F5F0E6] hover:bg-[#1D212A] cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-6 text-center font-montserrat text-xs font-semibold tabular-nums">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(book.id, 1)}
                              aria-label={`زيادة كمية ${book.title}`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#F5F0E6] hover:bg-[#1D212A] cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Coupon Form */}
                  <form onSubmit={handleApplyCoupon} className="space-y-2">
                    <label htmlFor="coupon-input" className="block text-xs font-medium text-[#B8B0A0]">
                      هل لديك رمز خصم؟
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Tag className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#B8B0A0]" />
                        <input
                          id="coupon-input"
                          type="text"
                          value={couponCode}
                          onChange={(e) => setCouponCode(e.target.value)}
                          placeholder="أدخل رمز الخصم (مثل MATE10)"
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 pr-9 pl-3 py-2.5 text-sm text-[#F5F0E6] placeholder:text-[#B8B0A0]/50 focus:border-[#D4AF37]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={couponLoading}
                        className="rounded-lg border border-[#D4AF37]/40 px-4 py-2.5 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        تطبيق
                      </button>
                    </div>
                    {appliedCoupon?.valid && (
                      <p className="text-xs text-emerald-400">{appliedCoupon.message}</p>
                    )}
                    {couponError && <p className="text-xs text-[#E55C36]">{couponError}</p>}
                  </form>

                  {/* Pricing Breakdown */}
                  <div className="rounded-xl bg-[#0D0F12]/80 border border-[#F5F0E6]/10 p-4 space-y-2.5 text-sm">
                    <div className="flex justify-between text-[#B8B0A0]">
                      <span>المجموع الفرعي</span>
                      <span className="font-montserrat tabular-nums">
                        {formatMoney(totalsSar.subtotalSar, currency, currencies)}
                      </span>
                    </div>
                    {totalsSar.discountSar > 0 && (
                      <div className="flex justify-between text-emerald-400">
                        <span>الخصم ({appliedCoupon?.code})</span>
                        <span className="font-montserrat tabular-nums">
                          - {formatMoney(totalsSar.discountSar, currency, currencies)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-[#F5F0E6]/10 pt-2.5 text-base font-bold text-[#F5F0E6]">
                      <span>الإجمالي المستحق</span>
                      <span className="font-montserrat text-[#D4AF37] tabular-nums">
                        {formatMoney(totalsSar.totalSar, currency, currencies)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {step === 'checkout' && (
            <form id="checkout-form" onSubmit={handleSubmitOrder} className="space-y-5">
              <div className="rounded-xl bg-[#181C24] border border-[#D4AF37]/25 p-4 flex items-start gap-3">
                <Building2 className="h-5 w-5 text-[#D4AF37] shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed text-[#B8B0A0] space-y-1">
                  <p className="font-bold text-[#F5F0E6]">{payment.labelAr}</p>
                  <p>
                    بعد إنشاء الطلب سيظهر لك رقم طلب فريد وبيانات الحساب البنكي ({bankAccount.bankName})
                    لإتمام التحويل ثم رفع صورة الإيصال. بعد تحقق الإدارة من وصول المبلغ فعليًا،
                    يُرسل إليك رابط تحميل مؤقت وآمن للكتاب.
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label htmlFor="customer-name" className="block text-xs font-semibold text-[#F5F0E6] mb-1.5">
                    الاسم الكامل <span className="text-[#D94E28]">*</span>
                  </label>
                  <input
                    id="customer-name"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="مثال: عبد الله العتيبي"
                    className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3.5 py-2.5 text-sm text-[#F5F0E6] placeholder:text-[#B8B0A0]/45"
                  />
                </div>

                <div>
                  <label htmlFor="customer-email" className="block text-xs font-semibold text-[#F5F0E6] mb-1.5">
                    البريد الإلكتروني (لاستلام رابط التحميل بعد التأكيد) <span className="text-[#D94E28]">*</span>
                  </label>
                  <input
                    id="customer-email"
                    type="email"
                    required
                    dir="ltr"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3.5 py-2.5 text-sm text-[#F5F0E6] text-left placeholder:text-[#B8B0A0]/45"
                  />
                </div>

                <div>
                  <label htmlFor="customer-phone" className="block text-xs font-semibold text-[#F5F0E6] mb-1.5">
                    رقم الجوال (اختياري)
                  </label>
                  <input
                    id="customer-phone"
                    type="tel"
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+966 5X XXX XXXX"
                    className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3.5 py-2.5 text-sm text-[#F5F0E6] text-left placeholder:text-[#B8B0A0]/45"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#0D0F12]/80 border border-[#F5F0E6]/10 p-4 space-y-2 text-sm">
                <div className="flex justify-between text-[#B8B0A0]">
                  <span>عدد الكتب</span>
                  <span className="tabular-nums">{cartLines.reduce((s, l) => s + l.quantity, 0)}</span>
                </div>
                <div className="flex justify-between font-bold text-[#F5F0E6]">
                  <span>الإجمالي المستحق ({currency})</span>
                  <span className="font-montserrat text-[#D4AF37] tabular-nums">
                    {formatMoney(totalsSar.totalSar, currency, currencies)}
                  </span>
                </div>
                <p className="text-[11px] text-[#B8B0A0] pt-1">
                  طريقة الدفع المعتمدة: <strong className="text-[#F5F0E6]">التحويل البنكي المباشر</strong>
                </p>
              </div>

              {formError && (
                <div role="alert" className="rounded-lg bg-[#D94E28]/15 border border-[#D94E28]/50 p-3 text-xs text-[#F5A894]">
                  {formError}
                </div>
              )}
            </form>
          )}

          {step === 'result' && createdOrder && (
            <div className="space-y-5">
              {/* Order Summary Header */}
              <div className="rounded-xl bg-[#181C24] border border-[#D4AF37]/30 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#B8B0A0]">رقم الطلب الفريد</span>
                  <span
                    data-testid="created-order-number"
                    dir="ltr"
                    className="font-montserrat text-sm font-bold text-[#D4AF37] tabular-nums"
                  >
                    {createdOrder.invoiceNumber}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#B8B0A0]">حالة الطلب</span>
                  <span
                    data-testid="created-order-status"
                    className={`text-xs font-bold ${
                      createdOrder.status === 'paid'
                        ? 'text-emerald-400'
                        : createdOrder.status === 'rejected'
                        ? 'text-[#F5A894]'
                        : 'text-amber-300'
                    }`}
                  >
                    {createdOrder.statusLabelAr}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#B8B0A0]">المبلغ المطلوب</span>
                  <span className="font-montserrat text-sm font-bold text-[#F5F0E6] tabular-nums">
                    {formatMoney(createdOrder.totalSar, createdOrder.currency, currencies)}
                  </span>
                </div>
              </div>

              {receiptSuccessMessage && (
                <div
                  role="status"
                  className="rounded-xl bg-emerald-950/35 border border-emerald-500/35 p-3.5 text-xs text-emerald-300 leading-relaxed"
                >
                  {receiptSuccessMessage}
                </div>
              )}

              {/* Bank Account Details */}
              {createdOrder.status !== 'paid' && (
                <BankDetailsBox
                  bankAccount={activeBankAccount}
                  invoiceNumber={createdOrder.invoiceNumber}
                  amountFormatted={formatMoney(createdOrder.totalSar, createdOrder.currency, currencies)}
                  amountSarFormatted={
                    createdOrder.currency !== 'SAR'
                      ? formatMoney(createdOrder.totalSar, 'SAR', currencies)
                      : undefined
                  }
                />
              )}

              {/* Status-Specific Actions */}
              {createdOrder.status === 'awaiting_transfer' && (
                <ReceiptUploadForm
                  order={createdOrder}
                  idPrefix="checkout-receipt"
                  onUploaded={(updated, msg) => {
                    setCreatedOrder(updated);
                    onOrderCreated(updated);
                    setReceiptSuccessMessage(msg);
                  }}
                />
              )}

              {createdOrder.status === 'receipt_submitted' && (
                <div className="space-y-4">
                  <ReceiptSubmittedNotice order={createdOrder} />
                  <p className="text-xs text-[#B8B0A0] leading-relaxed">
                    احتفظ برقم الطلب{' '}
                    <strong className="font-montserrat text-[#F5F0E6]" dir="ltr">
                      {createdOrder.invoiceNumber}
                    </strong>{' '}
                    لمتابعة حالة المراجعة وتحميل الكتاب فور اعتماد التحويل من نافذة «تتبع الطلب».
                  </p>
                </div>
              )}

              {createdOrder.status === 'paid' && (
                <div className="space-y-3">
                  <TransferApprovedNotice />
                  {createdOrder.downloads.map((d, idx) => (
                    <div
                      key={`${d.bookId}-${d.format}-${idx}`}
                      className="rounded-xl bg-[#181C24] border border-[#F5F0E6]/10 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#F5F0E6]">
                          {d.bookTitle} (<bdi dir="ltr">{d.format.toUpperCase()}</bdi>)
                        </p>
                        {!d.available && <p className="text-xs text-amber-300 mt-0.5">{d.reason}</p>}
                      </div>
                      {d.available && d.downloadUrl && (
                        <a
                          href={d.downloadUrl}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D94E28] px-3.5 py-2 text-xs font-bold text-[#F5F0E6]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          تحميل
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="border-t border-[#F5F0E6]/10 px-6 py-4 bg-[#0D0F12]/90">
          {step === 'cart' && cartLines.length > 0 && (
            <button
              type="button"
              onClick={() => setStep('checkout')}
              className="w-full rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-5 py-3.5 text-sm font-bold text-[#F5F0E6] transition-colors cursor-pointer"
            >
              المتابعة لإدخال بيانات الطلب
            </button>
          )}
          {step === 'checkout' && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setStep('cart')}
                className="rounded-xl border border-[#F5F0E6]/15 px-4 py-3 text-sm font-semibold text-[#B8B0A0] hover:text-[#F5F0E6] cursor-pointer"
              >
                رجوع
              </button>
              <button
                type="submit"
                form="checkout-form"
                disabled={submitting}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-5 py-3 text-sm font-bold text-[#F5F0E6] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Building2 className="h-4 w-4" />
                {submitting ? 'جاري إنشاء الطلب...' : 'إنشاء الطلب وعرض بيانات التحويل البنكي'}
              </button>
            </div>
          )}
          {step === 'result' && (
            <button
              type="button"
              onClick={resetAndClose}
              className="w-full rounded-xl border border-[#F5F0E6]/20 px-5 py-3 text-sm font-semibold text-[#F5F0E6] hover:border-[#D4AF37]/50 transition-colors cursor-pointer"
            >
              إغلاق والعودة للمتجر
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
