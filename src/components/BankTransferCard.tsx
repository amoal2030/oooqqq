import React, { useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  FileImage,
  Upload,
  AlertCircle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import type { BankAccountSettings, OrderPublicStatus } from '../types/store';

interface BankDetailsBoxProps {
  bankAccount: BankAccountSettings;
  invoiceNumber: string;
  amountFormatted: string;
  amountSarFormatted?: string;
}

export const BankDetailsBox: React.FC<BankDetailsBoxProps> = ({
  bankAccount,
  invoiceNumber,
  amountFormatted,
  amountSarFormatted,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const rows: Array<{
    key: string;
    label: string;
    value: string;
    ltr?: boolean;
    copyable?: boolean;
    highlight?: boolean;
  }> = [
    { key: 'bank', label: 'اسم البنك', value: bankAccount.bankName },
    { key: 'holder', label: 'اسم المستفيد', value: bankAccount.accountHolder },
    {
      key: 'iban',
      label: 'رقم الآيبان (IBAN)',
      value: bankAccount.iban,
      ltr: true,
      copyable: true,
      highlight: true,
    },
    ...(bankAccount.accountNumber
      ? [
          {
            key: 'account',
            label: 'رقم الحساب',
            value: bankAccount.accountNumber,
            ltr: true,
            copyable: true,
          },
        ]
      : []),
    {
      key: 'amount',
      label: 'المبلغ المطلوب تحويله',
      value: amountSarFormatted ? `${amountFormatted} (${amountSarFormatted})` : amountFormatted,
      copyable: true,
      highlight: true,
    },
    {
      key: 'invoice',
      label: 'رقم الطلب (المرجع)',
      value: invoiceNumber,
      ltr: true,
      copyable: true,
    },
  ];

  return (
    <div className="rounded-xl bg-[#15181E] border border-[#D4AF37]/30 p-4 space-y-3">
      <div className="flex items-center gap-2 border-b border-[#F5F0E6]/10 pb-2.5">
        <Building2 className="h-4 w-4 text-[#D4AF37] shrink-0" />
        <h3 className="text-sm font-bold text-[#F5F0E6]">بيانات الحساب البنكي للتحويل</h3>
      </div>

      <dl className="space-y-2.5 text-xs">
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0D0F12]/80 border border-[#F5F0E6]/8 px-3 py-2"
          >
            <dt className="text-[#B8B0A0]">{row.label}</dt>
            <dd className="flex items-center gap-2 min-w-0">
              <span
                dir={row.ltr ? 'ltr' : undefined}
                className={`font-semibold break-all ${
                  row.ltr ? 'font-montserrat' : ''
                } ${row.highlight ? 'text-[#D4AF37]' : 'text-[#F5F0E6]'}`}
              >
                {row.value}
              </span>
              {row.copyable && (
                <button
                  type="button"
                  onClick={() => handleCopy(row.key, row.value)}
                  aria-label={`نسخ ${row.label}`}
                  className="inline-flex items-center gap-1 rounded border border-[#F5F0E6]/15 px-2 py-0.5 text-[11px] text-[#B8B0A0] hover:border-[#D4AF37]/50 hover:text-[#F5F0E6] transition-colors cursor-pointer shrink-0"
                >
                  {copiedKey === row.key ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      <span className="text-emerald-400">تم</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>نسخ</span>
                    </>
                  )}
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {bankAccount.transferNotes && (
        <p className="text-[11px] leading-relaxed text-[#B8B0A0] pt-1">
          {bankAccount.transferNotes}
        </p>
      )}
    </div>
  );
};

interface ReceiptUploadFormProps {
  order: OrderPublicStatus;
  onUploaded: (updatedOrder: OrderPublicStatus, message: string) => void;
  idPrefix?: string;
}

export const ReceiptUploadForm: React.FC<ReceiptUploadFormProps> = ({
  order,
  onUploaded,
  idPrefix = 'receipt',
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [receiptNote, setReceiptNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedFile) {
      setError('يرجى اختيار صورة إيصال التحويل البنكي أولًا.');
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('customerEmail', order.customerEmail);
      fd.append('receiptNote', receiptNote.trim());
      fd.append('receipt', selectedFile);

      const res = await fetch(`/api/orders/${encodeURIComponent(order.invoiceNumber)}/receipt`, {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json()) as {
        order?: OrderPublicStatus;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.order) {
        setError(data.error || 'تعذر رفع إيصال التحويل. يرجى التحقق من الملف والمحاولة مجددًا.');
        return;
      }

      setSelectedFile(null);
      setReceiptNote('');
      onUploaded(
        data.order,
        data.message ||
          'تم استلام صورة إيصال التحويل بنجاح وبانتظار مراجعة الإدارة والتحقق من وصول المبلغ.'
      );
    } catch {
      setError('حدث خطأ أثناء رفع الإيصال. يرجى المحاولة مرة أخرى.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl bg-[#181C24] border border-[#F5F0E6]/12 p-4 space-y-3.5"
    >
      <div className="flex items-center gap-2">
        <FileImage className="h-4 w-4 text-[#D94E28] shrink-0" />
        <h3 className="text-sm font-bold text-[#F5F0E6]">
          {order.hasReceipt ? 'إعادة رفع صورة إيصال التحويل' : 'رفع صورة إيصال التحويل البنكي'}
        </h3>
      </div>

      <p className="text-xs leading-relaxed text-[#B8B0A0]">
        بعد إتمام التحويل البنكي، ارفع صورة واضحة للإيصال (
        <bdi dir="ltr" className="font-montserrat text-[#F5F0E6]/85">
          JPG / PNG / WebP / PDF
        </bdi>
        ). <strong className="text-[#F5F0E6]">تنبيه:</strong> لا يُعدّ الطلب مدفوعًا بمجرد رفع
        الإيصال؛ إذ يتحقق مدير المتجر أولًا من وصول المبلغ فعليًا ثم يرسل لك رابط التحميل المؤقت.
      </p>

      <div>
        <label
          htmlFor={`${idPrefix}-file-input`}
          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#D4AF37]/40 bg-[#0D0F12]/80 px-4 py-4 text-center cursor-pointer hover:border-[#D4AF37] transition-colors"
        >
          <Upload className="h-5 w-5 text-[#D4AF37]" />
          <span className="text-xs font-semibold text-[#F5F0E6]">
            {selectedFile ? selectedFile.name : 'اضغط لاختيار صورة إيصال التحويل'}
          </span>
          <span className="text-[11px] text-[#B8B0A0]">
            الحد الأقصى <bdi dir="ltr">8 MB</bdi> · صيغ{' '}
            <bdi dir="ltr">JPG, PNG, WebP, PDF</bdi>
          </span>
          <input
            id={`${idPrefix}-file-input`}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="sr-only"
            onChange={(e) => {
              setSelectedFile(e.target.files?.[0] ?? null);
              setError('');
            }}
          />
        </label>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-note-input`}
          className="block text-xs font-medium text-[#B8B0A0] mb-1"
        >
          ملاحظة التحويل أو اسم صاحب الحساب المحوّل منه (اختياري)
        </label>
        <input
          id={`${idPrefix}-note-input`}
          type="text"
          value={receiptNote}
          onChange={(e) => setReceiptNote(e.target.value)}
          placeholder="مثال: تم التحويل من حساب باسم عبد الله العتيبي"
          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-xs text-[#F5F0E6] placeholder:text-[#B8B0A0]/45"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg bg-[#D94E28]/15 border border-[#D94E28]/50 p-2.5 flex items-center gap-2 text-xs text-[#F5A894]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={uploading || !selectedFile}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-4 py-3 text-xs sm:text-sm font-bold text-[#F5F0E6] transition-colors cursor-pointer disabled:opacity-50"
      >
        <Upload className="h-4 w-4" />
        {uploading ? 'جاري رفع الإيصال...' : 'إرسال إيصال التحويل للمراجعة'}
      </button>
    </form>
  );
};

export const ReceiptSubmittedNotice: React.FC<{ order: OrderPublicStatus }> = ({ order }) => (
  <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 p-4 space-y-2 text-xs leading-relaxed">
    <div className="flex items-center gap-2 font-bold text-amber-300 text-sm">
      <Clock className="h-4 w-4 shrink-0" />
      <span>تم استلام الإيصال — بانتظار التحقق البنكي من الإدارة</span>
    </div>
    <p className="text-[#F5F0E6]/90">
      استلمنا صورة إيصال التحويل لطلبك{' '}
      <strong className="font-montserrat text-[#D4AF37]" dir="ltr">
        {order.invoiceNumber}
      </strong>
      {order.receiptUploadedAt
        ? ` بتاريخ ${new Date(order.receiptUploadedAt).toLocaleString('ar-SA')}`
        : ''}
      .
    </p>
    <p className="text-[#B8B0A0]">
      لا يُعدّ الطلب مدفوعًا تلقائيًا بعد رفع الإيصال؛ سيراجع مدير المتجر وصول المبلغ فعليًا إلى
      الحساب البنكي ثم يعتمد الطلب ويصدر لك رابط التحميل المؤقت والآمن.
    </p>
  </div>
);

export const TransferRejectedNotice: React.FC<{ order: OrderPublicStatus }> = ({ order }) => (
  <div className="rounded-xl bg-[#D94E28]/15 border border-[#D94E28]/50 p-4 space-y-2 text-xs leading-relaxed">
    <div className="flex items-center gap-2 font-bold text-[#F5A894] text-sm">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span>تم رفض إيصال التحويل السابق</span>
    </div>
    {order.rejectionReason && (
      <p className="text-[#F5F0E6]">
        <strong className="text-[#F5A894]">سبب الرفض: </strong>
        {order.rejectionReason}
      </p>
    )}
    <p className="text-[#B8B0A0]">
      يرجى التحقق من المبلغ وبيانات الحساب البنكي ثم إعادة رفع صورة واضحة لإيصال التحويل أدناه.
    </p>
  </div>
);

export const TransferApprovedNotice: React.FC = () => (
  <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/40 p-4 flex items-center gap-2.5 text-sm text-emerald-300 font-semibold">
    <CheckCircle2 className="h-5 w-5 shrink-0" />
    <span>تم التحقق من وصول التحويل البنكي واعتماد الطلب! يمكنك تحميل نسخك الرقمية أدناه.</span>
  </div>
);
