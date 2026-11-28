import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Settings,
  ShoppingCart,
  Tag,
  Trash2,
  Upload,
  AlertCircle,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AdminAnalytics,
  AdminCoupon,
  AdminDownloadLog,
  AdminOrderRecord,
  Book,
  BookChapter,
  BookFeature,
  FaqItem,
  OrderStatus,
  PaymentMethodInfo,
  StoreSettings,
} from '../types/store';
import { safeParseJson } from '../utils/staticFallback';
import { MatePageLogo } from './MatePageLogo';

interface AdminPanelProps {
  onExitAdmin: () => void;
  onStorefrontUpdated: () => void;
}

interface AdminDashboardData {
  analytics: AdminAnalytics;
  books: Book[];
  orders: AdminOrderRecord[];
  faqs: FaqItem[];
  coupons: AdminCoupon[];
  downloadLogs: AdminDownloadLog[];
  settings: StoreSettings;
  payment: PaymentMethodInfo;
}

interface BookFormState {
  id: number | null;
  title: string;
  subtitle: string;
  author: string;
  translator: string;
  description: string;
  priceSar: string;
  compareAtPriceSar: string;
  pagesCount: string;
  language: string;
  edition: string;
  featured: boolean;
  active: boolean;
  features: BookFeature[];
  chapters: BookChapter[];
}

const EMPTY_BOOK_FORM: BookFormState = {
  id: null,
  title: '',
  subtitle: '',
  author: '',
  translator: '',
  description: '',
  priceSar: '49',
  compareAtPriceSar: '85',
  pagesCount: '250',
  language: 'العربية',
  edition: 'إصدار رقمي · PDF & EPUB',
  featured: false,
  active: true,
  features: [{ title: '', description: '' }],
  chapters: [{ number: '01', title: '', summary: '', pages: '' }],
};

function bookToForm(book: Book): BookFormState {
  return {
    id: book.id,
    title: book.title,
    subtitle: book.subtitle,
    author: book.author,
    translator: book.translator,
    description: book.description,
    priceSar: String(book.priceSar),
    compareAtPriceSar: book.compareAtPriceSar !== null ? String(book.compareAtPriceSar) : '',
    pagesCount: String(book.pagesCount),
    language: book.language,
    edition: book.edition,
    featured: book.featured,
    active: book.active,
    features: book.features.length > 0 ? book.features : [{ title: '', description: '' }],
    chapters:
      book.chapters.length > 0
        ? book.chapters
        : [{ number: '01', title: '', summary: '', pages: '' }],
  };
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onExitAdmin, onStorefrontUpdated }) => {
  const [authStatus, setAuthStatus] = useState<{
    loaded: boolean;
    envConfigured: boolean;
    hasClaimedPassword: boolean;
    canClaim: boolean;
  }>({ loaded: false, envConfigured: false, hasClaimedPassword: false, canClaim: false });

  // Token held strictly in React memory (never persisted to localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [tab, setTab] = useState<'overview' | 'books' | 'orders' | 'settings'>('overview');
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Book editor state
  const [editingBook, setEditingBook] = useState<BookFormState | null>(null);
  const [savingBook, setSavingBook] = useState(false);

  // Bank transfer receipt review & moderation state
  const [orderFilter, setOrderFilter] = useState<'all' | OrderStatus>('all');
  const [approveOrderId, setApproveOrderId] = useState<number | null>(null);
  const [verificationRef, setVerificationRef] = useState('');
  const [rejectOrderId, setRejectOrderId] = useState<number | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [moderatingOrderId, setModeratingOrderId] = useState<number | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<{
    order: AdminOrderRecord;
    objectUrl: string;
    mimeType: string;
  } | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<number | null>(null);

  // New coupon state
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponType, setNewCouponType] = useState<'percent' | 'fixed_sar'>('percent');
  const [newCouponValue, setNewCouponValue] = useState('15');

  // FAQ form state
  const [newFaqQuestion, setNewFaqQuestion] = useState('');
  const [newFaqAnswer, setNewFaqAnswer] = useState('');

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<StoreSettings | null>(null);

  const closeReceiptPreview = useCallback(() => {
    setPreviewReceipt((prev) => {
      if (prev) URL.revokeObjectURL(prev.objectUrl);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      if (previewReceipt) {
        URL.revokeObjectURL(previewReceipt.objectUrl);
      }
    };
  }, [previewReceipt]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  useEffect(() => {
    fetch('/api/admin/auth/status')
      .then(async (r) => {
        const data = r.ok
          ? await safeParseJson<{
              envConfigured?: boolean;
              hasClaimedPassword?: boolean;
              canClaim?: boolean;
            }>(r)
          : null;
        if (!data) {
          setAuthError(
            'لوحة الإدارة غير متاحة على الاستضافة الساكنة (GitHub Pages)؛ يجب تشغيل خادم Node.js/Express المستقل لإدارة المتجر واعتماد الحوالات.'
          );
          setAuthStatus((prev) => ({ ...prev, loaded: true }));
          return;
        }
        setAuthStatus({
          loaded: true,
          envConfigured: Boolean(data.envConfigured),
          hasClaimedPassword: Boolean(data.hasClaimedPassword),
          canClaim: Boolean(data.canClaim),
        });
      })
      .catch(() => {
        setAuthError('تعذر الاتصال بخادم الإدارة.');
        setAuthStatus((prev) => ({ ...prev, loaded: true }));
      });
  }, []);

  const fetchDashboard = useCallback(async (token: string) => {
    setLoadingDash(true);
    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setAdminToken(null);
        setDashboard(null);
        return;
      }
      const data = await safeParseJson<AdminDashboardData>(res);
      if (!data) {
        showToast('error', 'تعذر تحميل بيانات لوحة الإدارة من الخادم.');
        return;
      }
      setDashboard(data);
      setSettingsForm(data.settings);
    } catch {
      showToast('error', 'تعذر تحميل بيانات لوحة الإدارة.');
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    if (adminToken) {
      fetchDashboard(adminToken);
    }
  }, [adminToken, fetchDashboard]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (authStatus.canClaim) {
      if (passwordInput.length < 8) {
        setAuthError('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError('كلمتا المرور غير متطابقتين.');
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      const endpoint = authStatus.canClaim ? '/api/admin/auth/claim' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await safeParseJson<{ token?: string; error?: string }>(res);
      if (!data) {
        setAuthError('لوحة الإدارة تتطلب تشغيل الخادم المستقل ولا تعمل على الاستضافة الساكنة.');
        return;
      }
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'تعذر تسجيل الدخول.');
        return;
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
      setAuthStatus((prev) => ({ ...prev, canClaim: false, hasClaimedPassword: true }));
      setAdminToken(data.token);
    } catch {
      setAuthError('حدث خطأ في الاتصال بالخادم.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    setAdminToken(null);
    setDashboard(null);
  };

  const adminFetch = async (url: string, options: RequestInit = {}) => {
    const headers = new Headers(options.headers || {});
    if (adminToken) headers.set('Authorization', `Bearer ${adminToken}`);
    return fetch(url, { ...options, headers });
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBook || !adminToken) return;
    setSavingBook(true);
    try {
      const payload = {
        title: editingBook.title,
        subtitle: editingBook.subtitle,
        author: editingBook.author,
        translator: editingBook.translator,
        description: editingBook.description,
        priceSar: Number(editingBook.priceSar),
        compareAtPriceSar: editingBook.compareAtPriceSar ? Number(editingBook.compareAtPriceSar) : null,
        pagesCount: Number(editingBook.pagesCount || 200),
        language: editingBook.language,
        edition: editingBook.edition,
        featured: editingBook.featured,
        active: editingBook.active,
        features: editingBook.features.filter((f) => f.title.trim() && f.description.trim()),
        chapters: editingBook.chapters.filter((c) => c.title.trim()),
      };
      const isEdit = editingBook.id !== null;
      const res = await adminFetch(isEdit ? `/api/admin/books/${editingBook.id}` : '/api/admin/books', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'تعذر حفظ الكتاب.');
        return;
      }
      showToast('success', isEdit ? 'تم تحديث بيانات الكتاب بنجاح.' : 'تمت إضافة الكتاب بنجاح.');
      setEditingBook(null);
      await fetchDashboard(adminToken);
      onStorefrontUpdated();
    } catch {
      showToast('error', 'حدث خطأ أثناء حفظ بيانات الكتاب.');
    } finally {
      setSavingBook(false);
    }
  };

  const handleDeleteBook = async (bookId: number) => {
    if (!adminToken) return;
    const res = await adminFetch(`/api/admin/books/${bookId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data.error || 'تعذر حذف الكتاب.');
      return;
    }
    showToast('success', data.message || 'تم حذف الكتاب.');
    await fetchDashboard(adminToken);
    onStorefrontUpdated();
  };

  const handleUploadCover = async (bookId: number, file: File) => {
    if (!adminToken) return;
    const fd = new FormData();
    fd.append('cover', file);
    const res = await adminFetch(`/api/admin/books/${bookId}/cover`, {
      method: 'POST',
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data.error || 'تعذر رفع صورة الغلاف.');
      return;
    }
    showToast('success', 'تم تحديث صورة الغلاف بنجاح.');
    await fetchDashboard(adminToken);
    onStorefrontUpdated();
  };

  const handleUploadBookFile = async (bookId: number, format: 'pdf' | 'epub', file: File) => {
    if (!adminToken) return;
    const fd = new FormData();
    fd.append('file', file);
    const res = await adminFetch(`/api/admin/books/${bookId}/files/${format}`, {
      method: 'POST',
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data.error || `تعذر رفع ملف ${format.toUpperCase()}.`);
      return;
    }
    showToast('success', `تم رفع وحفظ ملف ${format.toUpperCase()} في وحدة التخزين الخاصة.`);
    await fetchDashboard(adminToken);
    onStorefrontUpdated();
  };

  const handleDeleteBookFile = async (bookId: number, format: 'pdf' | 'epub') => {
    if (!adminToken) return;
    const res = await adminFetch(`/api/admin/books/${bookId}/files/${format}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast('success', `تم حذف ملف ${format.toUpperCase()}.`);
      await fetchDashboard(adminToken);
      onStorefrontUpdated();
    }
  };

  const handlePreviewReceipt = async (order: AdminOrderRecord) => {
    if (!adminToken) return;
    setLoadingReceiptId(order.id);
    try {
      const res = await adminFetch(`/api/admin/orders/${order.id}/receipt`);
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        showToast('error', errData.error || 'تعذر فتح صورة الإيصال.');
        return;
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      setPreviewReceipt((prev) => {
        if (prev) URL.revokeObjectURL(prev.objectUrl);
        return {
          order,
          objectUrl,
          mimeType: order.receiptMimeType || blob.type || 'image/png',
        };
      });
    } catch {
      showToast('error', 'حدث خطأ أثناء تحميل الإيصال من وحدة التخزين الخاصة.');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  const handleApproveTransfer = async (orderId: number) => {
    if (!adminToken) return;
    setModeratingOrderId(orderId);
    try {
      const res = await adminFetch(`/api/admin/orders/${orderId}/approve-transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verificationReference: verificationRef.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'تعذر اعتماد التحويل البنكي.');
        return;
      }
      setApproveOrderId(null);
      setVerificationRef('');
      closeReceiptPreview();
      showToast(
        'success',
        data.message || 'تم اعتماد التحويل البنكي وإصدار رابط التحميل المؤقت للعميل.'
      );
      await fetchDashboard(adminToken);
    } finally {
      setModeratingOrderId(null);
    }
  };

  const handleRejectTransfer = async (orderId: number) => {
    if (!adminToken) return;
    if (rejectionReason.trim().length < 3) {
      showToast('error', 'يرجى كتابة سبب واضح لرفض الإيصال (3 أحرف على الأقل).');
      return;
    }
    setModeratingOrderId(orderId);
    try {
      const res = await adminFetch(`/api/admin/orders/${orderId}/reject-transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rejectionReason: rejectionReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data.error || 'تعذر رفض الإيصال.');
        return;
      }
      setRejectOrderId(null);
      setRejectionReason('');
      closeReceiptPreview();
      showToast('success', data.message || 'تم رفض الإيصال وحفظ سبب الرفض للعميل.');
      await fetchDashboard(adminToken);
    } finally {
      setModeratingOrderId(null);
    }
  };

  const handleReissueTokens = async (orderId: number) => {
    if (!adminToken) return;
    const res = await adminFetch(`/api/admin/orders/${orderId}/reissue-tokens`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data.error || 'تعذر إعادة إصدار الروابط.');
      return;
    }
    showToast(
      'success',
      data.emailSent
        ? 'تم تجديد روابط التحميل وإرسالها لبريد العميل.'
        : 'تم تجديد روابط التحميل بنجاح (يمكن للعميل التحميل من صفحة تتبع الطلب).'
    );
    await fetchDashboard(adminToken);
  };

  const handleRevokeTokens = async (orderId: number) => {
    if (!adminToken) return;
    const res = await adminFetch(`/api/admin/orders/${orderId}/revoke-tokens`, { method: 'POST' });
    if (res.ok) {
      showToast('success', 'تم إلغاء روابط التحميل النشطة لهذا الطلب.');
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const res = await adminFetch('/api/admin/coupons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: newCouponCode.trim(),
        discountType: newCouponType,
        discountValue: Number(newCouponValue),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data.error || 'تعذر إضافة رمز الخصم.');
      return;
    }
    setNewCouponCode('');
    showToast('success', 'تم إنشاء رمز الخصم بنجاح.');
    await fetchDashboard(adminToken);
  };

  const handleToggleCoupon = async (coupon: AdminCoupon) => {
    if (!adminToken) return;
    await adminFetch(`/api/admin/coupons/${coupon.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !coupon.active }),
    });
    await fetchDashboard(adminToken);
  };

  const handleDeleteCoupon = async (id: number) => {
    if (!adminToken) return;
    await adminFetch(`/api/admin/coupons/${id}`, { method: 'DELETE' });
    await fetchDashboard(adminToken);
  };

  const handleAddFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const res = await adminFetch('/api/admin/faqs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: newFaqQuestion.trim(),
        answer: newFaqAnswer.trim(),
        sortOrder: (dashboard?.faqs.length || 0) + 1,
      }),
    });
    if (res.ok) {
      setNewFaqQuestion('');
      setNewFaqAnswer('');
      showToast('success', 'تمت إضافة السؤال الشائع.');
      await fetchDashboard(adminToken);
      onStorefrontUpdated();
    }
  };

  const handleDeleteFaq = async (id: number) => {
    if (!adminToken) return;
    await adminFetch(`/api/admin/faqs/${id}`, { method: 'DELETE' });
    showToast('success', 'تم حذف السؤال.');
    await fetchDashboard(adminToken);
    onStorefrontUpdated();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !settingsForm) return;
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settingsForm),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data.error || 'تعذر حفظ الإعدادات.');
      return;
    }
    showToast('success', 'تم حفظ إعدادات المتجر والعملات بنجاح.');
    await fetchDashboard(adminToken);
    onStorefrontUpdated();
  };

  // ============================================================================
  // UNAUTHENTICATED VIEW (Login or One-Time First-Run Setup)
  // ============================================================================
  if (!adminToken) {
    return (
      <div className="min-h-screen chessboard-bg flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md glass-card rounded-2xl p-6 sm:p-8 border border-[#D4AF37]/25">
          <div className="flex items-center justify-between mb-6">
            <MatePageLogo compact />
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex items-center gap-1.5 text-xs text-[#B8B0A0] hover:text-[#F5F0E6] cursor-pointer"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              العودة للمتجر
            </button>
          </div>

          {!authStatus.loaded ? (
            <p className="text-sm text-[#B8B0A0] text-center py-8">جاري التحقق من حالة الحماية...</p>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-[#D94E28]/15 border border-[#D94E28]/35 flex items-center justify-center text-[#D94E28]">
                  {authStatus.canClaim ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
                </div>
                <div>
                  <h1 className="font-amiri text-2xl font-bold text-[#F5F0E6]">
                    {authStatus.canClaim ? 'إعداد كلمة مرور الإدارة الأولى' : 'تسجيل دخول لوحة الإدارة'}
                  </h1>
                  <p className="text-xs text-[#B8B0A0]">
                    {authStatus.canClaim
                      ? 'عيّن كلمة مرور قوية لمرة واحدة لتأمين لوحة إدارة متجر MATE PAGE.'
                      : 'هذه المساحة محمية ومخصصة لإدارة المتجر فقط.'}
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="admin-password" className="block text-xs font-semibold text-[#F5F0E6] mb-1.5">
                  {authStatus.canClaim ? 'كلمة المرور الجديدة (8 أحرف على الأقل)' : 'كلمة مرور الإدارة'}
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3.5 py-2.5 text-sm text-[#F5F0E6]"
                />
              </div>

              {authStatus.canClaim && (
                <div>
                  <label
                    htmlFor="admin-password-confirm"
                    className="block text-xs font-semibold text-[#F5F0E6] mb-1.5"
                  >
                    تأكيد كلمة المرور
                  </label>
                  <input
                    id="admin-password-confirm"
                    type="password"
                    required
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3.5 py-2.5 text-sm text-[#F5F0E6]"
                  />
                </div>
              )}

              {authError && (
                <div role="alert" className="rounded-lg bg-[#D94E28]/15 border border-[#D94E28]/50 p-3 text-xs text-[#F5A894]">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-5 py-3 text-sm font-bold text-[#F5F0E6] transition-colors cursor-pointer disabled:opacity-50"
              >
                {authSubmitting
                  ? 'جاري التحقق...'
                  : authStatus.canClaim
                  ? 'حفظ كلمة المرور والدخول'
                  : 'دخول لوحة الإدارة'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // AUTHENTICATED ADMIN WORKSPACE
  // ============================================================================
  return (
    <div className="min-h-screen bg-[#0D0F12] text-[#F5F0E6]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#D4AF37]/15 bg-[#0D0F12]/92 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <MatePageLogo compact />
            <span className="hidden sm:inline text-xs text-[#D4AF37] font-semibold">لوحة الإدارة المحمية</span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5F0E6]/15 px-3 py-2 text-xs font-semibold text-[#F5F0E6] hover:border-[#D4AF37]/40 cursor-pointer whitespace-nowrap"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              عرض المتجر
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D94E28]/40 px-3 py-2 text-xs font-semibold text-[#F5A894] hover:bg-[#D94E28]/15 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              تسجيل الخروج
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-8">
        {toast && (
          <div
            role="status"
            className={`mb-6 rounded-xl p-4 flex items-center gap-2.5 text-sm font-medium border ${
              toast.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                : 'bg-[#D94E28]/15 border-[#D94E28]/50 text-[#F5A894]'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {toast.text}
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#F5F0E6]/10 pb-4 mb-8">
          {[
            { id: 'overview', label: 'الإحصائيات والجاهزية', icon: BarChart3, badge: 0 },
            {
              id: 'orders',
              label: 'مراجعة التحويلات والإيصالات',
              icon: ShoppingCart,
              badge: dashboard?.analytics.pendingReviewCount ?? 0,
            },
            { id: 'books', label: 'الكتب والملفات المرخصة', icon: BookOpen, badge: 0 },
            { id: 'settings', label: 'الحساب البنكي والإعدادات', icon: Settings, badge: 0 },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#D94E28] text-[#F5F0E6]'
                    : 'bg-[#15181E] text-[#B8B0A0] border border-[#F5F0E6]/10 hover:text-[#F5F0E6]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
                {item.badge > 0 && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-montserrat text-[11px] font-bold tabular-nums ${
                      active ? 'bg-[#0D0F12]/40 text-[#F5F0E6]' : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => adminToken && fetchDashboard(adminToken)}
            aria-label="تحديث البيانات"
            className="mr-auto inline-flex items-center gap-1.5 rounded-lg border border-[#F5F0E6]/15 px-3 py-2 text-xs text-[#B8B0A0] hover:text-[#F5F0E6] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingDash ? 'animate-spin' : ''}`} />
            تحديث
          </button>
        </div>

        {!dashboard ? (
          <p className="text-sm text-[#B8B0A0] py-12 text-center">جاري تحميل بيانات المتجر...</p>
        ) : (
          <>
            {/* TAB 1: ANALYTICS & OVERVIEW */}
            {tab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                  {[
                    {
                      label: 'إجمالي المبيعات المعتمدة',
                      value: `${dashboard.analytics.totalRevenueSar.toLocaleString('en-US')} ر.س`,
                      accent: 'text-[#D4AF37]',
                    },
                    {
                      label: 'إيصالات بانتظار المراجعة',
                      value: String(dashboard.analytics.pendingReviewCount),
                      accent: 'text-amber-300',
                    },
                    {
                      label: 'بانتظار التحويل',
                      value: String(dashboard.analytics.awaitingTransferCount),
                      accent: 'text-[#F5F0E6]',
                    },
                    {
                      label: 'الطلبات المعتمدة',
                      value: String(dashboard.analytics.paidOrdersCount),
                      accent: 'text-emerald-400',
                    },
                    {
                      label: 'التحميلات الرقمية',
                      value: String(dashboard.analytics.totalDownloads),
                      accent: 'text-[#F5F0E6]',
                    },
                  ].map((stat) => (
                    <div key={stat.label} className="glass-card rounded-xl p-5">
                      <p className="text-xs text-[#B8B0A0]">{stat.label}</p>
                      <p className={`mt-2 font-montserrat text-2xl font-bold tabular-nums ${stat.accent}`}>
                        {stat.value}
                      </p>
                    </div>
                  ))}
                </div>

                {dashboard.analytics.pendingReviewCount > 0 && (
                  <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="text-sm text-amber-200">
                      يوجد{' '}
                      <strong className="font-montserrat text-amber-300">
                        {dashboard.analytics.pendingReviewCount}
                      </strong>{' '}
                      إيصال تحويل بنكي بانتظار المراجعة والتحقق من وصول المبلغ.
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderFilter('receipt_submitted');
                        setTab('orders');
                      }}
                      className="rounded-lg bg-[#D94E28] hover:bg-[#E55C36] px-4 py-2 text-xs font-bold text-[#F5F0E6] cursor-pointer"
                    >
                      مراجعة الإيصالات الآن
                    </button>
                  </div>
                )}

                {/* Bank Transfer & Email Configuration Summary */}
                <div className="glass-card rounded-xl p-6 space-y-3">
                  <h2 className="font-amiri text-xl font-bold text-[#F5F0E6]">
                    إعداد طريقة الدفع والتسليم الرقمي
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div className="rounded-lg bg-[#0D0F12]/80 border border-[#F5F0E6]/10 p-4 space-y-1.5">
                      <p className="font-semibold text-[#F5F0E6] flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-[#D4AF37]" />
                        {dashboard.payment.labelAr}
                      </p>
                      <p className="text-xs text-[#B8B0A0]">
                        الإعداد المعتمد: <bdi dir="ltr" className="font-montserrat text-[#D4AF37]">PAYMENT_PROVIDER=bank_transfer</bdi>
                      </p>
                      <p className="text-xs text-[#B8B0A0]">
                        الحساب المعروض للعملاء: <strong className="text-[#F5F0E6]">{dashboard.settings.bankAccount.bankName}</strong> ·{' '}
                        <bdi dir="ltr" className="font-montserrat">{dashboard.settings.bankAccount.iban}</bdi>
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab('settings')}
                        className="text-xs text-[#D4AF37] hover:underline cursor-pointer pt-1"
                      >
                        تعديل بيانات الحساب البنكي
                      </button>
                    </div>
                    <div className="rounded-lg bg-[#0D0F12]/80 border border-[#F5F0E6]/10 p-4 space-y-1.5">
                      <p className="font-semibold text-[#F5F0E6]">إرسال رابط التحميل بالبريد الإلكتروني</p>
                      <p className="text-xs text-[#B8B0A0]">
                        {dashboard.payment.emailConfigured
                          ? 'مُفعّلة — يُرسل رابط التحميل المؤقت تلقائيًا لبريد العميل فور اعتمادك للتحويل.'
                          : 'اختيارية (غير مربوطة بـ RESEND_API_KEY / SMTP بعد) — عند اعتماد التحويل يظهر رابط التحميل المؤقت فورًا للعميل في نافذة «تتبع الطلب».'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: BOOKS & LICENSED FILES */}
            {tab === 'books' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="font-amiri text-2xl font-bold text-[#F5F0E6]">
                    الكتب الإلكترونية ({dashboard.books.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setEditingBook({ ...EMPTY_BOOK_FORM })}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-4 py-2.5 text-xs font-bold text-[#F5F0E6] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    إضافة كتاب جديد
                  </button>
                </div>

                {editingBook && (
                  <form
                    onSubmit={handleSaveBook}
                    className="glass-card rounded-2xl p-6 space-y-5 border border-[#D4AF37]/30"
                  >
                    <div className="flex items-center justify-between border-b border-[#F5F0E6]/10 pb-3">
                      <h3 className="font-amiri text-xl font-bold text-[#D4AF37]">
                        {editingBook.id ? `تعديل: ${editingBook.title}` : 'إضافة كتاب إلكتروني جديد'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setEditingBook(null)}
                        className="text-xs text-[#B8B0A0] hover:text-[#F5F0E6] cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold mb-1">عنوان الكتاب *</label>
                        <input
                          required
                          value={editingBook.title}
                          onChange={(e) => setEditingBook({ ...editingBook, title: e.target.value })}
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">العنوان الفرعي</label>
                        <input
                          value={editingBook.subtitle}
                          onChange={(e) => setEditingBook({ ...editingBook, subtitle: e.target.value })}
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">المؤلف *</label>
                        <input
                          required
                          value={editingBook.author}
                          onChange={(e) => setEditingBook({ ...editingBook, author: e.target.value })}
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">المترجم</label>
                        <input
                          value={editingBook.translator}
                          onChange={(e) => setEditingBook({ ...editingBook, translator: e.target.value })}
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">السعر الحالي (ر.س) *</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={editingBook.priceSar}
                          onChange={(e) => setEditingBook({ ...editingBook, priceSar: e.target.value })}
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm font-montserrat"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">السعر السابق (ر.س — اختياري)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={editingBook.compareAtPriceSar}
                          onChange={(e) =>
                            setEditingBook({ ...editingBook, compareAtPriceSar: e.target.value })
                          }
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm font-montserrat"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">عدد الصفحات</label>
                        <input
                          type="number"
                          min="1"
                          value={editingBook.pagesCount}
                          onChange={(e) => setEditingBook({ ...editingBook, pagesCount: e.target.value })}
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm font-montserrat"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">الإصدار</label>
                        <input
                          value={editingBook.edition}
                          onChange={(e) => setEditingBook({ ...editingBook, edition: e.target.value })}
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">وصف الكتاب *</label>
                      <textarea
                        rows={3}
                        required
                        value={editingBook.description}
                        onChange={(e) => setEditingBook({ ...editingBook, description: e.target.value })}
                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-6 text-sm">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingBook.featured}
                          onChange={(e) => setEditingBook({ ...editingBook, featured: e.target.checked })}
                          className="accent-[#D94E28]"
                        />
                        عرض ككتاب مميز رئيسي
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingBook.active}
                          onChange={(e) => setEditingBook({ ...editingBook, active: e.target.checked })}
                          className="accent-[#D94E28]"
                        />
                        نشط ومتاح للبيع في المتجر
                      </label>
                    </div>

                    <div className="flex justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setEditingBook(null)}
                        className="rounded-lg border border-[#F5F0E6]/15 px-4 py-2 text-xs font-semibold text-[#B8B0A0] cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        disabled={savingBook}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#D94E28] hover:bg-[#E55C36] px-5 py-2 text-xs font-bold text-[#F5F0E6] cursor-pointer disabled:opacity-50"
                      >
                        <Save className="h-4 w-4" />
                        {savingBook ? 'جاري الحفظ...' : 'حفظ بيانات الكتاب'}
                      </button>
                    </div>
                  </form>
                )}

                <div className="space-y-4">
                  {dashboard.books.map((book) => {
                    const pdfMeta = book.filesMeta?.find((f) => f.format === 'pdf');
                    const epubMeta = book.filesMeta?.find((f) => f.format === 'epub');
                    return (
                      <div key={book.id} className="glass-card rounded-2xl p-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2 text-xs text-[#D4AF37]">
                              {book.featured && <span>الكتاب المميز الرئيسي</span>}
                              {!book.active && <span className="text-amber-400">مؤرشف</span>}
                            </div>
                            <h3 className="font-amiri text-xl font-bold text-[#F5F0E6] mt-0.5">
                              {book.title}
                            </h3>
                            <p className="text-xs text-[#B8B0A0] mt-1">
                              {book.author} {book.translator ? `· ترجمة ${book.translator}` : ''} · السعر:{' '}
                              <strong className="font-montserrat text-[#D4AF37] tabular-nums">
                                {book.priceSar} ر.س
                              </strong>
                              {book.compareAtPriceSar ? (
                                <span className="line-through text-[#B8B0A0]/60 mr-2 font-montserrat">
                                  {book.compareAtPriceSar} ر.س
                                </span>
                              ) : null}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingBook(bookToForm(book))}
                              className="rounded-lg border border-[#D4AF37]/40 px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 cursor-pointer"
                            >
                              تعديل البيانات والسعر
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBook(book.id)}
                              aria-label={`حذف ${book.title}`}
                              className="rounded-lg border border-[#D94E28]/40 px-3 py-2 text-xs text-[#F5A894] hover:bg-[#D94E28]/15 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Cover & Licensed Private Files Upload Grid */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border-t border-[#F5F0E6]/10 pt-4 text-xs">
                          {/* Cover Image Upload */}
                          <div className="rounded-xl bg-[#0D0F12]/80 border border-[#F5F0E6]/10 p-3.5 space-y-2">
                            <p className="font-semibold text-[#F5F0E6]">غلاف الكتاب (اختياري)</p>
                            <p className="text-[11px] text-[#B8B0A0]">
                              {book.coverImageUrl
                                ? 'يُعرض الغلاف المرفوع داخل الإطار ثلاثي الأبعاد.'
                                : 'يُعرض الغلاف البرتقالي الكلاسيكي ثلاثي الأبعاد الافتراضي.'}
                            </p>
                            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5F0E6]/15 px-3 py-1.5 text-[#F5F0E6] hover:border-[#D4AF37]/50 cursor-pointer">
                              <Upload className="h-3.5 w-3.5" />
                              رفع صورة غلاف
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleUploadCover(book.id, f);
                                }}
                              />
                            </label>
                          </div>

                          {/* PDF Licensed File Upload */}
                          <div className="rounded-xl bg-[#0D0F12]/80 border border-[#F5F0E6]/10 p-3.5 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-[#F5F0E6] flex items-center gap-1.5">
                                <FileText className="h-3.5 w-3.5 text-[#D94E28]" />
                                ملف PDF المرخص (تخزين خاص)
                              </span>
                              {pdfMeta && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBookFile(book.id, 'pdf')}
                                  className="text-[#F5A894] hover:underline cursor-pointer"
                                >
                                  حذف
                                </button>
                              )}
                            </div>
                            {pdfMeta ? (
                              <p className="text-[11px] text-emerald-400 truncate">
                                مرفوع: {pdfMeta.originalName} ({Math.round(pdfMeta.sizeBytes / 1024)} KB)
                              </p>
                            ) : (
                              <p className="text-[11px] text-amber-300">لم يُرفع ملف PDF بعد</p>
                            )}
                            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5F0E6]/15 px-3 py-1.5 text-[#F5F0E6] hover:border-[#D4AF37]/50 cursor-pointer">
                              <Upload className="h-3.5 w-3.5" />
                              {pdfMeta ? 'استبدال PDF' : 'رفع ملف PDF'}
                              <input
                                type="file"
                                accept=".pdf,application/pdf"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleUploadBookFile(book.id, 'pdf', f);
                                }}
                              />
                            </label>
                          </div>

                          {/* EPUB Licensed File Upload */}
                          <div className="rounded-xl bg-[#0D0F12]/80 border border-[#F5F0E6]/10 p-3.5 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-[#F5F0E6] flex items-center gap-1.5">
                                <FileText className="h-3.5 w-3.5 text-[#D4AF37]" />
                                ملف EPUB المرخص (تخزين خاص)
                              </span>
                              {epubMeta && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBookFile(book.id, 'epub')}
                                  className="text-[#F5A894] hover:underline cursor-pointer"
                                >
                                  حذف
                                </button>
                              )}
                            </div>
                            {epubMeta ? (
                              <p className="text-[11px] text-emerald-400 truncate">
                                مرفوع: {epubMeta.originalName} ({Math.round(epubMeta.sizeBytes / 1024)} KB)
                              </p>
                            ) : (
                              <p className="text-[11px] text-amber-300">لم يُرفع ملف EPUB بعد</p>
                            )}
                            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5F0E6]/15 px-3 py-1.5 text-[#F5F0E6] hover:border-[#D4AF37]/50 cursor-pointer">
                              <Upload className="h-3.5 w-3.5" />
                              {epubMeta ? 'استبدال EPUB' : 'رفع ملف EPUB'}
                              <input
                                type="file"
                                accept=".epub,application/epub+zip"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) handleUploadBookFile(book.id, 'epub', f);
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: BANK TRANSFER RECEIPTS REVIEW, ORDERS, COUPONS & DOWNLOAD LOGS */}
            {tab === 'orders' && (
              <div className="space-y-8">
                {/* Bank Transfers & Receipts Review Section */}
                <div className="glass-card rounded-2xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-amiri text-2xl font-bold text-[#F5F0E6]">
                        مراجعة إيصالات التحويل البنكي والطلبات ({dashboard.orders.length})
                      </h2>
                      <p className="text-xs text-[#B8B0A0] mt-1">
                        تحقّق دائمًا من وصول المبلغ الفعلي إلى حسابك البنكي قبل اعتماد الطلب وإصدار رابط التحميل المؤقت.
                      </p>
                    </div>

                    {/* Filter buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {(
                        [
                          { id: 'all', label: 'الكل' },
                          {
                            id: 'receipt_submitted',
                            label: `بانتظار المراجعة (${dashboard.analytics.pendingReviewCount})`,
                          },
                          {
                            id: 'awaiting_transfer',
                            label: `بانتظار التحويل (${dashboard.analytics.awaitingTransferCount})`,
                          },
                          { id: 'paid', label: `معتمد (${dashboard.analytics.paidOrdersCount})` },
                          {
                            id: 'rejected',
                            label: `مرفوض (${dashboard.analytics.rejectedOrdersCount})`,
                          },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setOrderFilter(f.id)}
                          className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                            orderFilter === f.id
                              ? 'bg-[#D94E28] text-[#F5F0E6]'
                              : 'bg-[#0D0F12] text-[#B8B0A0] border border-[#F5F0E6]/10 hover:text-[#F5F0E6]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const filteredOrders =
                      orderFilter === 'all'
                        ? dashboard.orders
                        : dashboard.orders.filter((o) => o.status === orderFilter);

                    if (filteredOrders.length === 0) {
                      return (
                        <p className="text-sm text-[#B8B0A0] py-8 text-center">
                          لا توجد طلبات ضمن هذا التصنيف حاليًا.
                        </p>
                      );
                    }

                    return (
                      <div className="space-y-4">
                        {filteredOrders.map((ord) => (
                          <div
                            key={ord.id}
                            className="rounded-xl bg-[#0D0F12]/85 border border-[#F5F0E6]/10 p-4 sm:p-5 space-y-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-4">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2.5">
                                  <span
                                    dir="ltr"
                                    className="font-montserrat text-sm font-bold text-[#D4AF37] tabular-nums"
                                  >
                                    {ord.invoiceNumber}
                                  </span>
                                  <span
                                    className={`text-xs font-bold ${
                                      ord.status === 'paid'
                                        ? 'text-emerald-400'
                                        : ord.status === 'rejected'
                                        ? 'text-[#F5A894]'
                                        : 'text-amber-300'
                                    }`}
                                  >
                                    · {ord.statusLabelAr}
                                  </span>
                                </div>
                                <p className="text-sm font-semibold text-[#F5F0E6]">
                                  {ord.customerName}{' '}
                                  <span className="text-xs font-normal text-[#B8B0A0] font-montserrat" dir="ltr">
                                    ({ord.customerEmail})
                                  </span>
                                  {ord.customerPhone && (
                                    <span className="text-xs font-normal text-[#B8B0A0] font-montserrat mr-2" dir="ltr">
                                      {ord.customerPhone}
                                    </span>
                                  )}
                                </p>
                                <p className="text-xs text-[#B8B0A0]">
                                  {ord.items.map((i) => `${i.bookTitle} × ${i.quantity}`).join('، ')} ·{' '}
                                  {new Date(ord.createdAt).toLocaleString('ar-SA')}
                                </p>
                              </div>

                              <div className="text-left shrink-0">
                                <p className="font-montserrat text-base font-bold text-[#F5F0E6] tabular-nums">
                                  {ord.totalSar} ر.س
                                </p>
                                <p className="text-[11px] text-[#B8B0A0]">
                                  العملة المعروضة: <bdi dir="ltr">{ord.currency}</bdi> · التحميلات:{' '}
                                  <span className="font-montserrat">{ord.downloadEventsCount}</span>
                                </p>
                              </div>
                            </div>

                            {/* Receipt info / notes / rejection reason */}
                            {(ord.hasReceipt || ord.rejectionReason || ord.verificationReference) && (
                              <div className="rounded-lg bg-[#15181E] border border-[#F5F0E6]/8 p-3 text-xs space-y-1.5">
                                {ord.hasReceipt && (
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[#F5F0E6]">
                                      إيصال مرفوع:{' '}
                                      <strong className="font-montserrat text-[#D4AF37]">
                                        {ord.receiptOriginalName || 'إيصال تحويل'}
                                      </strong>
                                      {ord.receiptUploadedAt && (
                                        <span className="text-[#B8B0A0] mr-2">
                                          ({new Date(ord.receiptUploadedAt).toLocaleString('ar-SA')})
                                        </span>
                                      )}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handlePreviewReceipt(ord)}
                                      disabled={loadingReceiptId === ord.id}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer disabled:opacity-50"
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                      {loadingReceiptId === ord.id ? 'جاري التحميل...' : 'معاينة الإيصال'}
                                    </button>
                                  </div>
                                )}
                                {ord.receiptNote && (
                                  <p className="text-[#B8B0A0]">
                                    <strong className="text-[#F5F0E6]">ملاحظة العميل: </strong>
                                    {ord.receiptNote}
                                  </p>
                                )}
                                {ord.rejectionReason && (
                                  <p className="text-[#F5A894]">
                                    <strong>سبب الرفض المسجّل: </strong>
                                    {ord.rejectionReason}
                                  </p>
                                )}
                                {ord.verificationReference && (
                                  <p className="text-emerald-300">
                                    <strong>مرجع التحقق البنكي: </strong>
                                    {ord.verificationReference}
                                  </p>
                                )}
                              </div>
                            )}

                            {/* Action Controls */}
                            <div className="flex flex-wrap items-center gap-2.5 pt-1">
                              {ord.status !== 'paid' && ord.status !== 'refunded' && (
                                <>
                                  {approveOrderId === ord.id ? (
                                    <div className="w-full rounded-xl bg-emerald-950/30 border border-emerald-500/35 p-3.5 space-y-2.5">
                                      <p className="text-xs font-semibold text-emerald-300">
                                        تأكيد استلام المبلغ الفعلي ({ord.totalSar} ر.س) في الحساب البنكي واعتماد الطلب:
                                      </p>
                                      <input
                                        type="text"
                                        value={verificationRef}
                                        onChange={(e) => setVerificationRef(e.target.value)}
                                        placeholder="رقم المرجع البنكي أو ملاحظة التحقق (اختياري)"
                                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/20 px-3 py-2 text-xs text-[#F5F0E6]"
                                      />
                                      <div className="flex flex-wrap gap-2">
                                        <button
                                          type="button"
                                          disabled={moderatingOrderId === ord.id}
                                          onClick={() => handleApproveTransfer(ord.id)}
                                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                                        >
                                          <CheckCircle2 className="h-3.5 w-3.5" />
                                          تأكيد وصول المبلغ وإصدار رابط التحميل
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setApproveOrderId(null);
                                            setVerificationRef('');
                                          }}
                                          className="rounded-lg border border-[#F5F0E6]/15 px-3 py-2 text-xs text-[#B8B0A0] cursor-pointer"
                                        >
                                          إلغاء
                                        </button>
                                      </div>
                                    </div>
                                  ) : rejectOrderId === ord.id ? (
                                    <div className="w-full rounded-xl bg-[#D94E28]/12 border border-[#D94E28]/45 p-3.5 space-y-2.5">
                                      <p className="text-xs font-semibold text-[#F5A894]">
                                        اكتب سبب رفض الإيصال (سيظهر للعميل ليعيد التحويل أو يرفع إيصالًا واضحًا):
                                      </p>
                                      <input
                                        type="text"
                                        value={rejectionReason}
                                        onChange={(e) => setRejectionReason(e.target.value)}
                                        placeholder="مثال: المبلغ المحوّل أقل من قيمة الطلب أو الإيصال غير واضح"
                                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/20 px-3 py-2 text-xs text-[#F5F0E6]"
                                      />
                                      <div className="flex flex-wrap gap-2">
                                        <button
                                          type="button"
                                          disabled={moderatingOrderId === ord.id}
                                          onClick={() => handleRejectTransfer(ord.id)}
                                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D94E28] hover:bg-[#E55C36] px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                                        >
                                          <XCircle className="h-3.5 w-3.5" />
                                          تأكيد رفض الإيصال
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setRejectOrderId(null);
                                            setRejectionReason('');
                                          }}
                                          className="rounded-lg border border-[#F5F0E6]/15 px-3 py-2 text-xs text-[#B8B0A0] cursor-pointer"
                                        >
                                          إلغاء
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRejectOrderId(null);
                                          setApproveOrderId(ord.id);
                                          setVerificationRef('');
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700/90 hover:bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        اعتماد التحويل وإصدار الرابط
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setApproveOrderId(null);
                                          setRejectOrderId(ord.id);
                                          setRejectionReason('');
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D94E28]/50 px-3.5 py-2 text-xs font-semibold text-[#F5A894] hover:bg-[#D94E28]/15 cursor-pointer"
                                      >
                                        <XCircle className="h-3.5 w-3.5" />
                                        رفض الإيصال
                                      </button>
                                    </>
                                  )}
                                </>
                              )}

                              {ord.status === 'paid' && (
                                <div className="flex flex-wrap gap-3 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => handleReissueTokens(ord.id)}
                                    className="font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                                  >
                                    تجديد وإرسال رابط التحميل
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeTokens(ord.id)}
                                    className="font-semibold text-[#F5A894] hover:underline cursor-pointer"
                                  >
                                    إلغاء الروابط النشطة
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Discount Coupons */}
                <div className="glass-card rounded-2xl p-6 space-y-4">
                  <h2 className="font-amiri text-xl font-bold text-[#F5F0E6] flex items-center gap-2">
                    <Tag className="h-4 w-4 text-[#D4AF37]" />
                    أكواد الخصم
                  </h2>
                  <form onSubmit={handleCreateCoupon} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <input
                      required
                      value={newCouponCode}
                      onChange={(e) => setNewCouponCode(e.target.value)}
                      placeholder="الكود (مثل CHESS20)"
                      className="rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-xs font-montserrat"
                    />
                    <select
                      value={newCouponType}
                      onChange={(e) => setNewCouponType(e.target.value as 'percent' | 'fixed_sar')}
                      className="rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-xs"
                    >
                      <option value="percent">نسبة مئوية (%)</option>
                      <option value="fixed_sar">مبلغ ثابت (ر.س)</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      required
                      value={newCouponValue}
                      onChange={(e) => setNewCouponValue(e.target.value)}
                      className="rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-xs font-montserrat"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-[#D94E28] hover:bg-[#E55C36] px-4 py-2 text-xs font-bold text-[#F5F0E6] cursor-pointer"
                    >
                      إضافة الكوبون
                    </button>
                  </form>

                  <div className="divide-y divide-[#F5F0E6]/10 text-xs">
                    {dashboard.coupons.map((c) => (
                      <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <span className="font-montserrat font-bold text-[#D4AF37]">{c.code}</span>
                          <span className="text-[#B8B0A0] mr-2">
                            {c.discountType === 'percent'
                              ? `خصم ${c.discountValue}%`
                              : `خصم ${c.discountValue} ر.س`}{' '}
                            · استُخدم {c.usesCount} مرة
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleToggleCoupon(c)}
                            className={`font-semibold cursor-pointer ${
                              c.active ? 'text-emerald-400' : 'text-[#B8B0A0]'
                            }`}
                          >
                            {c.active ? 'مفعّل' : 'متوقف'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCoupon(c.id)}
                            className="text-[#F5A894] hover:underline cursor-pointer"
                          >
                            حذف
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Download Audit Logs */}
                <div className="glass-card rounded-2xl p-6 space-y-4">
                  <h2 className="font-amiri text-xl font-bold text-[#F5F0E6] flex items-center gap-2">
                    <Download className="h-4 w-4 text-[#D4AF37]" />
                    سجل عمليات التحميل الرقمي
                  </h2>
                  {dashboard.downloadLogs.length === 0 ? (
                    <p className="text-xs text-[#B8B0A0]">لم تُسجّل عمليات تحميل بعد.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs">
                        <thead>
                          <tr className="border-b border-[#F5F0E6]/10 text-[#B8B0A0]">
                            <th className="py-2 px-2">الفاتورة</th>
                            <th className="py-2 px-2">البريد</th>
                            <th className="py-2 px-2">الكتاب</th>
                            <th className="py-2 px-2">الصيغة</th>
                            <th className="py-2 px-2">الوقت</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F5F0E6]/5">
                          {dashboard.downloadLogs.map((log) => (
                            <tr key={log.id}>
                              <td className="py-2 px-2 font-montserrat text-[#D4AF37]">{log.invoiceNumber}</td>
                              <td className="py-2 px-2 font-montserrat">{log.customerEmail}</td>
                              <td className="py-2 px-2">{log.bookTitle}</td>
                              <td className="py-2 px-2 font-montserrat uppercase">{log.format}</td>
                              <td className="py-2 px-2 text-[#B8B0A0]">
                                {new Date(log.downloadedAt).toLocaleString('ar-SA')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: BANK ACCOUNT, SETTINGS, CURRENCIES & FAQS */}
            {tab === 'settings' && settingsForm && (
              <div className="space-y-8">
                <form onSubmit={handleSaveSettings} className="glass-card rounded-2xl p-6 space-y-6">
                  {/* Bank Account Details Section */}
                  <div className="space-y-4 border-b border-[#F5F0E6]/10 pb-6">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-5 w-5 text-[#D4AF37]" />
                      <h2 className="font-amiri text-2xl font-bold text-[#F5F0E6]">
                        بيانات الحساب البنكي للتحويل المباشر
                      </h2>
                    </div>
                    <p className="text-xs text-[#B8B0A0]">
                      تُعرض هذه البيانات مباشرة للعميل عند إنشاء الطلب وفي صفحة تتبع الطلب، ويمكنك تعديلها في أي وقت دون تعديل الكود.
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <label htmlFor="bank-name" className="block text-xs font-semibold mb-1">
                          اسم البنك *
                        </label>
                        <input
                          id="bank-name"
                          required
                          value={settingsForm.bankAccount.bankName}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              bankAccount: { ...settingsForm.bankAccount, bankName: e.target.value },
                            })
                          }
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label htmlFor="bank-holder" className="block text-xs font-semibold mb-1">
                          اسم صاحب الحساب / المستفيد *
                        </label>
                        <input
                          id="bank-holder"
                          required
                          value={settingsForm.bankAccount.accountHolder}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              bankAccount: {
                                ...settingsForm.bankAccount,
                                accountHolder: e.target.value,
                              },
                            })
                          }
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label htmlFor="bank-iban" className="block text-xs font-semibold mb-1">
                          رقم الآيبان (IBAN) *
                        </label>
                        <input
                          id="bank-iban"
                          required
                          dir="ltr"
                          value={settingsForm.bankAccount.iban}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              bankAccount: { ...settingsForm.bankAccount, iban: e.target.value },
                            })
                          }
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-left font-montserrat"
                        />
                      </div>
                      <div>
                        <label htmlFor="bank-account-number" className="block text-xs font-semibold mb-1">
                          رقم الحساب البنكي (اختياري)
                        </label>
                        <input
                          id="bank-account-number"
                          dir="ltr"
                          value={settingsForm.bankAccount.accountNumber}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              bankAccount: {
                                ...settingsForm.bankAccount,
                                accountNumber: e.target.value,
                              },
                            })
                          }
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-left font-montserrat"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label htmlFor="bank-notes" className="block text-xs font-semibold mb-1">
                          تعليمات وملاحظات التحويل للعميل
                        </label>
                        <textarea
                          id="bank-notes"
                          rows={2}
                          value={settingsForm.bankAccount.transferNotes}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              bankAccount: {
                                ...settingsForm.bankAccount,
                                transferNotes: e.target.value,
                              },
                            })
                          }
                          className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  <h2 className="font-amiri text-xl font-bold text-[#F5F0E6]">
                    إعدادات المتجر والعملات وسياسة التحميل
                  </h2>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div>
                      <label className="block text-xs font-semibold mb-1">البريد الإلكتروني للتواصل</label>
                      <input
                        dir="ltr"
                        value={settingsForm.contactEmail}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, contactEmail: e.target.value })
                        }
                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-left"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">رقم التواصل / واتساب</label>
                      <input
                        dir="ltr"
                        value={settingsForm.contactPhone}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, contactPhone: e.target.value })
                        }
                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-left"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">حساب X / تويتر</label>
                      <input
                        dir="ltr"
                        value={settingsForm.twitterHandle}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, twitterHandle: e.target.value })
                        }
                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 text-left"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">ساعات الدعم</label>
                      <input
                        value={settingsForm.supportHours}
                        onChange={(e) =>
                          setSettingsForm({ ...settingsForm, supportHours: e.target.value })
                        }
                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        سعر صرف USD لكل 1 ريال سعودي
                      </label>
                      <input
                        type="number"
                        step="0.0001"
                        value={settingsForm.currencies.USD.rateFromSar}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            currencies: {
                              ...settingsForm.currencies,
                              USD: {
                                ...settingsForm.currencies.USD,
                                rateFromSar: Number(e.target.value),
                              },
                            },
                          })
                        }
                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 font-montserrat"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        سعر صرف AED لكل 1 ريال سعودي
                      </label>
                      <input
                        type="number"
                        step="0.0001"
                        value={settingsForm.currencies.AED.rateFromSar}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            currencies: {
                              ...settingsForm.currencies,
                              AED: {
                                ...settingsForm.currencies.AED,
                                rateFromSar: Number(e.target.value),
                              },
                            },
                          })
                        }
                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 font-montserrat"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">صلاحية رابط التحميل (ساعة)</label>
                      <input
                        type="number"
                        min="1"
                        value={settingsForm.downloadLinkExpiryHours}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            downloadLinkExpiryHours: Number(e.target.value),
                          })
                        }
                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 font-montserrat"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">الحد الأقصى للتحميل لكل رابط</label>
                      <input
                        type="number"
                        min="1"
                        value={settingsForm.maxDownloadsPerToken}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            maxDownloadsPerToken: Number(e.target.value),
                          })
                        }
                        className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3 py-2 font-montserrat"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-5 py-2.5 text-xs font-bold text-[#F5F0E6] cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    حفظ الإعدادات
                  </button>
                </form>

                {/* FAQs CRUD */}
                <div className="glass-card rounded-2xl p-6 space-y-5">
                  <h2 className="font-amiri text-2xl font-bold text-[#F5F0E6]">إدارة الأسئلة الشائعة</h2>
                  <form onSubmit={handleAddFaq} className="space-y-3">
                    <input
                      required
                      value={newFaqQuestion}
                      onChange={(e) => setNewFaqQuestion(e.target.value)}
                      placeholder="السؤال الجديد..."
                      className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3.5 py-2.5 text-sm"
                    />
                    <textarea
                      required
                      rows={2}
                      value={newFaqAnswer}
                      onChange={(e) => setNewFaqAnswer(e.target.value)}
                      placeholder="الإجابة المختصرة والواضحة..."
                      className="w-full rounded-lg bg-[#0D0F12] border border-[#F5F0E6]/15 px-3.5 py-2.5 text-sm"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 rounded-lg bg-[#D94E28] hover:bg-[#E55C36] px-4 py-2 text-xs font-bold text-[#F5F0E6] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      إضافة سؤال
                    </button>
                  </form>

                  <div className="divide-y divide-[#F5F0E6]/10">
                    {dashboard.faqs.map((f) => (
                      <div key={f.id} className="py-3 flex items-start justify-between gap-4">
                        <div>
                          <p className="text-sm font-bold text-[#F5F0E6]">{f.question}</p>
                          <p className="text-xs text-[#B8B0A0] mt-1 leading-relaxed">{f.answer}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteFaq(f.id)}
                          aria-label={`حذف السؤال ${f.question}`}
                          className="text-[#F5A894] hover:text-[#D94E28] p-1 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Receipt Preview Lightbox Modal (Authenticated Blob Stream) */}
      {previewReceipt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
        >
          <div className="glass-card relative w-full max-w-2xl rounded-2xl border border-[#D4AF37]/30 p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-[#F5F0E6]/10 pb-3">
              <div>
                <h3 id="receipt-preview-title" className="font-amiri text-2xl font-bold text-[#F5F0E6]">
                  معاينة إيصال التحويل البنكي
                </h3>
                <p className="text-xs text-[#B8B0A0] mt-0.5">
                  الطلب <bdi dir="ltr" className="font-montserrat text-[#D4AF37]">{previewReceipt.order.invoiceNumber}</bdi> ·{' '}
                  {previewReceipt.order.customerName} ·{' '}
                  <strong className="font-montserrat text-[#F5F0E6]">{previewReceipt.order.totalSar} ر.س</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={closeReceiptPreview}
                aria-label="إغلاق معاينة الإيصال"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#F5F0E6]/15 text-[#B8B0A0] hover:text-[#F5F0E6] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#0D0F12] border border-[#F5F0E6]/10 p-3 flex items-center justify-center min-h-[260px]">
              {previewReceipt.mimeType === 'application/pdf' ? (
                <iframe
                  title="معاينة إيصال PDF"
                  src={previewReceipt.objectUrl}
                  className="w-full h-[60vh] rounded-lg bg-white"
                />
              ) : (
                <img
                  src={previewReceipt.objectUrl}
                  alt={`إيصال التحويل للطلب ${previewReceipt.order.invoiceNumber}`}
                  className="max-h-[60vh] max-w-full rounded-lg object-contain"
                />
              )}
            </div>

            {previewReceipt.order.receiptNote && (
              <p className="text-xs text-[#B8B0A0]">
                <strong className="text-[#F5F0E6]">ملاحظة العميل: </strong>
                {previewReceipt.order.receiptNote}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F5F0E6]/10">
              <a
                href={previewReceipt.objectUrl}
                download={previewReceipt.order.receiptOriginalName || `receipt-${previewReceipt.order.invoiceNumber}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37] hover:underline"
              >
                <Download className="h-3.5 w-3.5" />
                تنزيل نسخة من الإيصال
              </a>
              <button
                type="button"
                onClick={closeReceiptPreview}
                className="rounded-lg border border-[#F5F0E6]/20 px-4 py-2 text-xs font-semibold text-[#F5F0E6] hover:border-[#D4AF37]/50 cursor-pointer"
              >
                إغلاق المعاينة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
