import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Mail,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { CurrencyConfig, CurrencyCode, OrderPublicStatus } from '../types/store';
import { formatMoney } from '../utils/pricing';

interface OrderTrackerModalProps {
  isOpen: boolean;
  initialOrder?: OrderPublicStatus | null;
  currencies: Record<CurrencyCode, CurrencyConfig>;
  onClose: () => void;
}

export const OrderTrackerModal: React.FC<OrderTrackerModalProps> = ({
  isOpen,
  initialOrder = null,
  currencies,
  onClose,
}) => {
  const [invoiceNumber, setInvoiceNumber] = useState(initialOrder?.invoiceNumber || '');
  const [customerEmail, setCustomerEmail] = useState(initialOrder?.customerEmail || '');
  const [order, setOrder] = useState<OrderPublicStatus | null>(initialOrder);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  useEffect(() => {
    if (initialOrder) {
      setOrder(initialOrder);
      setInvoiceNumber(initialOrder.invoiceNumber);
      setCustomerEmail(initialOrder.customerEmail);
    }
  }, [initialOrder]);

  if (!isOpen) return null;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const res = await fetch('/api/orders/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceNumber: invoiceNumber.trim(),
          customerEmail: customerEmail.trim(),
        }),
      });
      const data = (await res.json()) as { order?: OrderPublicStatus; error?: string };
      if (!res.ok || !data.order) {
        setOrder(null);
        setError(data.error || 'تعذر العثور على الطلب.');
        return;
      }
      setOrder(data.order);
    } catch {
      setError('حدث خطأ أثناء الاتصال بالخادم.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendLinks = async () => {
    if (!order) return;
    setError('');
    setInfoMessage('');
    setResending(true);
    try {
      const res = await fetch('/api/orders/resend-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceNumber: order.invoiceNumber,
          customerEmail: order.customerEmail,
        }),
      });
      const data = (await res.json()) as {
        order?: OrderPublicStatus;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.order) {
        setError(data.error || 'تعذر إعادة إرسال الرابط.');
        return;
      }
      setOrder(data.order);
      setInfoMessage(data.message || 'تم تجديد روابط التحميل بنجاح.');
    } catch {
      setError('حدث خطأ أثناء تجديد الروابط.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-tracker-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto"
    >
      <div className="glass-card relative w-full max-w-2xl rounded-2xl p-6 sm:p-8 my-auto border border-[#D4AF37]/25">
        <div className="flex items-start justify-between gap-4 border-b border-[#F5F0E6]/10 pb-4">
          <div>
            <h2 id="order-tracker-title" className="font-amiri text-2xl font-bold text-[#F5F0E6]">
              تتبع الطلب وتحميل الكتب الرقمية
            </h2>
            <p className="text-xs text-[#B8B0A0] mt-1">
              أدخل رقم الفاتورة والبريد الإلكتروني للتحقق من حالة الدفع أو إصدار رابط تحميل جديد.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة تتبع الطلب"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#F5F0E6]/15 text-[#B8B0A0] hover:text-[#F5F0E6] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleLookup} className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="track-invoice" className="block text-xs font-semibold text-[#F5F0E6] mb-1">
              رقم الفاتورة
            </label>
            <input
              id="track-invoice"
              type="text"
              required
              dir="ltr"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="MP-20261127-XXXXXX"
              className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2.5 text-sm text-[#F5F0E6] text-left font-montserrat"
            />
          </div>
          <div>
            <label htmlFor="track-email" className="block text-xs font-semibold text-[#F5F0E6] mb-1">
              البريد الإلكتروني
            </label>
            <input
              id="track-email"
              type="email"
              required
              dir="ltr"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2.5 text-sm text-[#F5F0E6] text-left"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-5 py-3 text-sm font-bold text-[#F5F0E6] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              {loading ? 'جاري البحث...' : 'استعلام عن حالة الطلب'}
            </button>
          </div>
        </form>

        {error && (
          <div role="alert" className="mt-4 rounded-xl bg-[#D94E28]/15 border border-[#D94E28]/50 p-3.5 flex items-center gap-2 text-xs text-[#F5A894]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {infoMessage && (
          <div role="status" className="mt-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 p-3.5 flex items-center gap-2 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {infoMessage}
          </div>
        )}

        {order && (
          <div className="mt-6 space-y-4 border-t border-[#F5F0E6]/10 pt-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
              <div className="rounded-lg bg-[#15181E] p-3 border border-[#F5F0E6]/10">
                <p className="text-[11px] text-[#B8B0A0]">الفاتورة</p>
                <p className="font-montserrat font-bold text-[#D4AF37] text-xs mt-1 tabular-nums">
                  {order.invoiceNumber}
                </p>
              </div>
              <div className="rounded-lg bg-[#15181E] p-3 border border-[#F5F0E6]/10">
                <p className="text-[11px] text-[#B8B0A0]">الحالة</p>
                <p
                  className={`font-bold text-xs mt-1 ${
                    order.status === 'paid' ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {order.statusLabelAr}
                </p>
              </div>
              <div className="rounded-lg bg-[#15181E] p-3 border border-[#F5F0E6]/10 col-span-2 sm:col-span-1">
                <p className="text-[11px] text-[#B8B0A0]">الإجمالي</p>
                <p className="font-montserrat font-bold text-[#F5F0E6] text-xs mt-1 tabular-nums">
                  {formatMoney(order.totalSar, order.currency, currencies)}
                </p>
              </div>
            </div>

            {order.status === 'pending_payment' && (
              <div className="rounded-xl bg-amber-950/30 border border-amber-500/35 p-4 text-xs text-[#F5F0E6]/90 space-y-3">
                <p>
                  {order.paymentNotice ||
                    'لم يتم تأكيد الدفع لهذا الطلب بعد. ستُتاح روابط التحميل تلقائيًا فور تأكيد العملية من مزود الدفع.'}
                </p>
                {order.paymentUrl && (
                  <a
                    href={order.paymentUrl}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#D94E28] px-4 py-2 font-bold text-[#F5F0E6]"
                  >
                    استكمال الدفع الآمن
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            )}

            {order.status === 'paid' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-[#D4AF37]">روابط التحميل المؤقتة والآمنة</h3>
                  <button
                    type="button"
                    onClick={handleResendLinks}
                    disabled={resending}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {resending ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                    إعادة إصدار وإرسال الرابط
                  </button>
                </div>

                {order.downloads.map((dl, idx) => (
                  <div
                    key={`${dl.bookId}-${dl.format}-${idx}`}
                    className="rounded-xl bg-[#15181E] border border-[#F5F0E6]/10 p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#F5F0E6]">
                        {dl.bookTitle} · <span className="font-montserrat">{dl.format.toUpperCase()}</span>
                      </p>
                      {dl.available ? (
                        <p className="text-[11px] text-[#B8B0A0] mt-0.5">
                          صالح حتى {dl.expiresAt ? new Date(dl.expiresAt).toLocaleString('ar-SA') : '—'} · المتبقي {dl.remainingDownloads ?? 0} تحميلات
                        </p>
                      ) : (
                        <p className="text-xs text-amber-300 mt-0.5">{dl.reason}</p>
                      )}
                    </div>
                    {dl.available && dl.downloadUrl && (
                      <a
                        href={dl.downloadUrl}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#D94E28] hover:bg-[#E55C36] px-4 py-2 text-xs font-bold text-[#F5F0E6] transition-colors"
                      >
                        <Download className="h-3.5 w-3.5" />
                        تحميل {dl.format.toUpperCase()}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
