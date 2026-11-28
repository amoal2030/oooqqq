import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Lock,
  Mail,
  Phone,
  Play,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { Book3DCover } from './components/Book3DCover';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { ChessPreviewModal } from './components/ChessPreviewModal';
import { MatePageLogo } from './components/MatePageLogo';
import { OrderTrackerModal } from './components/OrderTrackerModal';
import type {
  Book,
  CartItem,
  CurrencyCode,
  OrderPublicStatus,
  StorefrontPayload,
} from './types/store';
import { FISCHER_SAMPLE_PUZZLES } from './utils/chessEngine';
import {
  DEFAULT_CURRENCIES,
  calculateSavingsPercent,
  formatMoney,
} from './utils/pricing';
import { STATIC_STOREFRONT_FALLBACK, safeParseJson } from './utils/staticFallback';

const CART_STORAGE_KEY = 'matepage_cart_v1';

const BASE_PREFIX = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

function isAdminRoutePath(pathname: string): boolean {
  const normalized =
    BASE_PREFIX && pathname.startsWith(BASE_PREFIX)
      ? pathname.slice(BASE_PREFIX.length) || '/'
      : pathname;
  return normalized.startsWith('/admin');
}

export default function App() {
  const [view, setView] = useState<'storefront' | 'admin'>(() =>
    isAdminRoutePath(window.location.pathname) ? 'admin' : 'storefront'
  );

  const [storefront, setStorefront] = useState<StorefrontPayload | null>(null);
  const [staticDemoMode, setStaticDemoMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedBookId, setSelectedBookId] = useState<number | null>(null);
  const [currency, setCurrency] = useState<CurrencyCode>('SAR');
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = window.localStorage.getItem(CART_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as CartItem[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return [];
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewPuzzleIndex, setPreviewPuzzleIndex] = useState(0);
  const [isTrackerOpen, setIsTrackerOpen] = useState(false);
  const [trackedOrder, setTrackedOrder] = useState<OrderPublicStatus | null>(null);

  const [openChapterIdx, setOpenChapterIdx] = useState<number | null>(0);
  const [openFaqId, setOpenFaqId] = useState<number | null>(null);

  const fetchStorefront = useCallback(async () => {
    try {
      const res = await fetch('/api/storefront');
      const data = res.ok ? await safeParseJson<StorefrontPayload>(res) : null;
      if (!data || !Array.isArray(data.books)) {
        throw new Error('Storefront backend unavailable');
      }
      setStorefront(data);
      setStaticDemoMode(false);
      setLoadError('');
      if (data.books.length > 0) {
        setSelectedBookId((prev) =>
          prev && data.books.some((b) => b.id === prev) ? prev : data.books[0].id
        );
      }
      if (data.faqs.length > 0) {
        setOpenFaqId((prev) => prev ?? data.faqs[0].id);
      }
    } catch {
      // On static hosting (e.g. GitHub Pages) without the Express backend,
      // render the public catalog & interactive chess puzzles instead of a blank error screen.
      setStorefront(STATIC_STOREFRONT_FALLBACK);
      setStaticDemoMode(true);
      setLoadError('');
      setSelectedBookId((prev) => prev ?? STATIC_STOREFRONT_FALLBACK.books[0]?.id ?? null);
      setOpenFaqId((prev) => prev ?? STATIC_STOREFRONT_FALLBACK.faqs[0]?.id ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStorefront();
  }, [fetchStorefront]);

  // Persist cart items locally for shopper convenience
  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage write errors
    }
  }, [cart]);

  // Sync SPA browser history for /admin (respecting subpath base such as /moyasar/)
  useEffect(() => {
    const onPopState = () => {
      setView(isAdminRoutePath(window.location.pathname) ? 'admin' : 'storefront');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = (target: 'storefront' | 'admin') => {
    const nextPath =
      target === 'admin' ? `${BASE_PREFIX}/admin` : `${BASE_PREFIX || ''}/`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setView(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const addBookToCart = (book: Book, openDrawer = true) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.bookId === book.id);
      if (existing) {
        return prev.map((i) => (i.bookId === book.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { bookId: book.id, quantity: 1 }];
    });
    if (openDrawer) setIsCartOpen(true);
  };

  const updateCartQty = (bookId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.bookId === bookId ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const removeCartItem = (bookId: number) => {
    setCart((prev) => prev.filter((item) => item.bookId !== bookId));
  };

  const openPuzzlePreview = (puzzleIdx = 0) => {
    setPreviewPuzzleIndex(puzzleIdx);
    setIsPreviewOpen(true);
  };

  if (view === 'admin') {
    return (
      <AdminPanel
        onExitAdmin={() => navigateTo('storefront')}
        onStorefrontUpdated={fetchStorefront}
      />
    );
  }

  const currencies = storefront?.settings.currencies ?? DEFAULT_CURRENCIES;
  const books = storefront?.books ?? [];
  const activeBook = books.find((b) => b.id === selectedBookId) ?? books[0] ?? null;
  const cartTotalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const savingsPercent = activeBook
    ? calculateSavingsPercent(activeBook.priceSar, activeBook.compareAtPriceSar)
    : 0;

  return (
    <div className="min-h-screen chessboard-bg text-[#F5F0E6] relative overflow-x-clip">
      {/* Subtle architectural warm lighting layers */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-[-140px] right-[-120px] h-[480px] w-[480px] rounded-full ambient-glow-orange opacity-70"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-[-160px] left-[-120px] h-[520px] w-[520px] rounded-full ambient-glow-gold opacity-60"
      />

      {/* =====================================================================
          SECTION 1: NAVIGATION BAR
      ===================================================================== */}
      <header className="sticky top-0 z-40 border-b border-[#D4AF37]/15 bg-[#0D0F12]/88 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 sm:gap-8">
          <a href="#featured-book" className="focus-visible:outline-[#D4AF37] rounded-lg shrink-0">
            <MatePageLogo compact />
          </a>

          <nav
            aria-label="التنقل الرئيسي"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#B8B0A0]"
          >
            <a
              href="#featured-book"
              className="hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0"
            >
              الكتاب
            </a>
            <a
              href="#features"
              className="hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0"
            >
              المميزات
            </a>
            <a
              href="#contents-preview"
              className="hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0"
            >
              المحتويات والمعاينة
            </a>
            <a
              href="#faq"
              className="hover:text-[#F5F0E6] transition-colors whitespace-nowrap shrink-0"
            >
              الأسئلة الشائعة
            </a>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Currency Switcher */}
            <div
              role="group"
              aria-label="اختيار العملة"
              className="inline-flex items-center rounded-lg border border-[#F5F0E6]/12 bg-[#15181E] p-0.5"
            >
              {(['SAR', 'USD', 'AED'] as CurrencyCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCurrency(code)}
                  aria-pressed={currency === code}
                  className={`px-2 sm:px-2.5 py-1.5 rounded-md font-montserrat text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    currency === code
                      ? 'bg-[#D94E28] text-[#F5F0E6]'
                      : 'text-[#B8B0A0] hover:text-[#F5F0E6]'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            {/* Cart Button */}
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              aria-label={`فتح سلة المشتريات (${cartTotalItems} عناصر)`}
              className="relative inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/35 bg-[#15181E] hover:border-[#D4AF37] px-3 sm:px-3.5 py-2 text-xs font-bold text-[#F5F0E6] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="h-4 w-4 text-[#D4AF37]" />
              <span className="hidden sm:inline">السلة</span>
              <span
                data-testid="cart-count"
                className="font-montserrat text-xs font-bold text-[#D4AF37] tabular-nums"
              >
                {cartTotalItems}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {loading && (
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-28 text-center text-sm text-[#B8B0A0]">
            جاري تجهيز مكتبة MATE PAGE...
          </div>
        )}

        {!loading && loadError && (
          <div className="mx-auto max-w-2xl px-4 py-24 text-center space-y-4">
            <p className="text-base text-[#F5A894]">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                fetchStorefront();
              }}
              className="rounded-xl bg-[#D94E28] px-5 py-2.5 text-sm font-bold text-[#F5F0E6] cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {!loading && activeBook && (
          <>
            {/* =================================================================
                SECTION 2: FEATURED BOOK HERO
            ================================================================= */}
            <section
              id="featured-book"
              className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 pb-16 sm:pt-20 sm:pb-24"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
                {/* Text & Purchase Column */}
                <div className="lg:col-span-7 order-2 lg:order-1 space-y-6">
                  {/* Quiet editorial metadata kicker (no pill boxes) */}
                  <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#D4AF37] font-medium">
                    <span>{activeBook.edition.replace(/\s*·\s*PDF\s*&\s*EPUB/i, '')}</span>
                    <span aria-hidden="true" className="text-[#F5F0E6]/30">·</span>
                    <span className="text-[#B8B0A0]">{activeBook.pagesCount} صفحة</span>
                    <span aria-hidden="true" className="text-[#F5F0E6]/30">·</span>
                    <span className="text-[#B8B0A0]">
                      صيغتا <bdi dir="ltr" className="font-montserrat text-[#F5F0E6]/90">PDF</bdi> و{' '}
                      <bdi dir="ltr" className="font-montserrat text-[#F5F0E6]/90">EPUB</bdi>
                    </span>
                  </div>

                  <div>
                    <h1
                      className="font-amiri text-4xl sm:text-5xl lg:text-[56px] font-bold leading-[1.18] text-[#F5F0E6]"
                      style={{ textWrap: 'balance' }}
                    >
                      {activeBook.title}
                    </h1>
                    {activeBook.subtitle && (
                      <p className="mt-3 text-base sm:text-lg text-[#D4AF37]/90 font-medium leading-relaxed">
                        {activeBook.subtitle}
                      </p>
                    )}
                  </div>

                  {/* Author & Translator Credits */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#B8B0A0] border-y border-[#F5F0E6]/10 py-3">
                    <span>
                      المؤلف: <strong className="text-[#F5F0E6] font-semibold">{activeBook.author}</strong>
                    </span>
                    {activeBook.translator && (
                      <>
                        <span aria-hidden="true" className="text-[#F5F0E6]/25">·</span>
                        <span>
                          الترجمة:{' '}
                          <strong className="text-[#F5F0E6] font-semibold">
                            {activeBook.translator}
                          </strong>
                        </span>
                      </>
                    )}
                  </div>

                  <p className="text-[15px] sm:text-base leading-[1.85] text-[#F5F0E6]/82 max-w-2xl">
                    {activeBook.description}
                  </p>

                  {/* Contiguous Purchase Block */}
                  <div className="pt-2 space-y-5">
                    <div className="flex flex-wrap items-baseline gap-4">
                      <span
                        data-testid="hero-price"
                        className="font-montserrat text-3xl sm:text-4xl font-bold text-[#F5F0E6] tabular-nums"
                      >
                        {formatMoney(activeBook.priceSar, currency, currencies)}
                      </span>
                      {activeBook.compareAtPriceSar &&
                        activeBook.compareAtPriceSar > activeBook.priceSar && (
                          <span className="font-montserrat text-lg text-[#B8B0A0]/65 line-through tabular-nums">
                            {formatMoney(activeBook.compareAtPriceSar, currency, currencies)}
                          </span>
                        )}
                      {savingsPercent > 0 && (
                        <span className="text-xs font-semibold text-[#D4AF37]">
                          وفّر {savingsPercent}% · إصدار رقمي فوري
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => addBookToCart(activeBook, true)}
                        className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-7 py-3.5 text-sm sm:text-base font-bold text-[#F5F0E6] shadow-[0_14px_32px_-12px_rgba(217,78,40,0.65)] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <ShoppingBag className="h-4 w-4" />
                        شراء الكتاب الإلكتروني
                      </button>

                      <button
                        type="button"
                        onClick={() => openPuzzlePreview(0)}
                        className="inline-flex items-center justify-center gap-2.5 rounded-xl border border-[#D4AF37]/45 bg-[#15181E]/85 hover:bg-[#1D212A] hover:border-[#D4AF37] px-6 py-3.5 text-sm sm:text-base font-semibold text-[#F5F0E6] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Play className="h-4 w-4 text-[#D4AF37]" />
                        معاينة مجانية (ألغاز تفاعلية)
                      </button>
                    </div>

                    <p className="text-xs text-[#B8B0A0] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" />
                        <span>الدفع عبر التحويل البنكي المباشر مع رفع إيصال التحويل</span>
                      </span>
                      <span aria-hidden="true" className="text-[#F5F0E6]/25">·</span>
                      <span>رابط تحميل مؤقت وآمن بعد تأكيد وصول المبلغ</span>
                    </p>
                  </div>

                  {/* Minimal selector ONLY when Admin has published additional active books */}
                  {books.length > 1 && (
                    <div className="pt-4 border-t border-[#F5F0E6]/10 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-[#B8B0A0] ml-2">إصدارات المكتبة:</span>
                      {books.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedBookId(b.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            b.id === activeBook.id
                              ? 'bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/45'
                              : 'bg-[#15181E] text-[#B8B0A0] border border-[#F5F0E6]/10 hover:text-[#F5F0E6]'
                          }`}
                        >
                          {b.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3D Book Visual Focal Anchor */}
                <div className="lg:col-span-5 order-1 lg:order-2 flex justify-center">
                  <Book3DCover book={activeBook} onOpenPreview={() => openPuzzlePreview(0)} />
                </div>
              </div>
            </section>

            {/* =================================================================
                SECTION 3: BOOK FEATURES
            ================================================================= */}
            <section
              id="features"
              className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20 border-t border-[#F5F0E6]/8"
            >
              <div className="max-w-2xl mb-10">
                <p className="text-xs font-semibold text-[#D4AF37] tracking-wide">لماذا هذا الكتاب؟</p>
                <h2 className="font-amiri text-3xl sm:text-4xl font-bold text-[#F5F0E6] mt-1.5">
                  مميزات النسخة الرقمية من كتاب بوبي فيشر
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {activeBook.features.map((feat, index) => (
                  <article
                    key={feat.title}
                    className="glass-card rounded-2xl p-6 flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <div>
                      <span className="font-montserrat text-xs font-semibold text-[#D4AF37]/90 tabular-nums">
                        {String(index + 1).padStart(2, '0')}.
                      </span>
                      <h3 className="font-amiri text-xl font-bold text-[#F5F0E6] mt-2 leading-snug">
                        {feat.title}
                      </h3>
                      <p className="mt-3 text-sm leading-relaxed text-[#B8B0A0]">
                        {feat.description}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* =================================================================
                SECTION 4: TABLE OF CONTENTS & INTERACTIVE PREVIEW
            ================================================================= */}
            <section
              id="contents-preview"
              className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20 border-t border-[#F5F0E6]/8"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
                {/* Collapsible Table of Contents */}
                <div className="lg:col-span-7 space-y-6">
                  <div>
                    <p className="text-xs font-semibold text-[#D4AF37] tracking-wide">فهرس الفصول</p>
                    <h2 className="font-amiri text-3xl sm:text-4xl font-bold text-[#F5F0E6] mt-1.5">
                      محتويات الكتاب
                    </h2>
                  </div>

                  <div className="divide-y divide-[#F5F0E6]/10 rounded-2xl glass-card overflow-hidden">
                    {activeBook.chapters.map((chapter, idx) => {
                      const isOpen = openChapterIdx === idx;
                      return (
                        <div key={`${chapter.number}-${chapter.title}`}>
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            onClick={() => setOpenChapterIdx(isOpen ? null : idx)}
                            className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-right hover:bg-[#F5F0E6]/[0.03] transition-colors cursor-pointer"
                          >
                            <div className="flex items-baseline gap-3 min-w-0">
                              <span className="font-montserrat text-xs font-bold text-[#D4AF37] tabular-nums shrink-0">
                                {chapter.number}
                              </span>
                              <span className="text-sm sm:text-base font-semibold text-[#F5F0E6]">
                                {chapter.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              {chapter.pages && (
                                <span className="hidden sm:inline text-xs text-[#B8B0A0]">
                                  {chapter.pages}
                                </span>
                              )}
                              <ChevronDown
                                className={`h-4 w-4 text-[#D4AF37] transition-transform duration-200 ${
                                  isOpen ? 'rotate-180' : ''
                                }`}
                              />
                            </div>
                          </button>
                          {isOpen && (
                            <div className="px-5 sm:px-6 pb-5 pt-1 text-sm text-[#B8B0A0] leading-relaxed">
                              {chapter.summary}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Interactive Preview Showcase Card */}
                <div className="lg:col-span-5">
                  <div className="glass-card rounded-2xl p-6 sm:p-7 border border-[#D4AF37]/25 space-y-5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#D4AF37]">
                      <Sparkles className="h-4 w-4" />
                      جرّب منهج فيشر قبل الشراء
                    </div>

                    <div>
                      <h3 className="font-amiri text-2xl sm:text-3xl font-bold text-[#F5F0E6] leading-snug">
                        معاينة تفاعلية: اختبر رؤيتك التكتيكية
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-[#B8B0A0]">
                        حرّك القطع مباشرة على رقعة الشطرنج وحلّ {FISCHER_SAMPLE_PUZZLES.length} ألغاز مختارة بأسلوب كتاب بوبي فيشر مع تقييم فوري لكل نقلة.
                      </p>
                    </div>

                    <ul className="space-y-2 border-y border-[#F5F0E6]/10 py-4">
                      {FISCHER_SAMPLE_PUZZLES.map((p, idx) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            onClick={() => openPuzzlePreview(idx)}
                            className="w-full rounded-lg px-3 py-2 text-right flex items-center justify-between gap-2 text-xs sm:text-sm text-[#F5F0E6]/90 hover:bg-[#D94E28]/12 hover:text-[#F5F0E6] transition-colors cursor-pointer"
                          >
                            <span>
                              <span className="font-montserrat text-[#D4AF37] font-semibold ml-2">
                                0{idx + 1}.
                              </span>
                              {p.titleAr}
                            </span>
                            <span className="text-[11px] text-[#D4AF37] shrink-0">جرّب الآن</span>
                          </button>
                        </li>
                      ))}
                    </ul>

                    <button
                      type="button"
                      onClick={() => openPuzzlePreview(0)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D94E28] hover:bg-[#E55C36] px-5 py-3.5 text-sm font-bold text-[#F5F0E6] transition-colors cursor-pointer"
                    >
                      <BookOpen className="h-4 w-4" />
                      فتح الرقعة التفاعلية مجانًا
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* =================================================================
                SECTION 5: FREQUENTLY ASKED QUESTIONS
            ================================================================= */}
            <section
              id="faq"
              className="mx-auto max-w-4xl px-4 sm:px-6 py-16 sm:py-20 border-t border-[#F5F0E6]/8"
            >
              <div className="text-center mb-10">
                <p className="text-xs font-semibold text-[#D4AF37] tracking-wide">إجابات واضحة</p>
                <h2 className="font-amiri text-3xl sm:text-4xl font-bold text-[#F5F0E6] mt-1.5">
                  الأسئلة الشائعة
                </h2>
              </div>

              <div className="space-y-3">
                {(storefront?.faqs ?? []).map((item) => {
                  const isOpen = openFaqId === item.id;
                  return (
                    <div key={item.id} className="glass-card-subtle rounded-xl overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                        className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-right hover:bg-[#F5F0E6]/[0.02] transition-colors cursor-pointer"
                      >
                        <span className="text-sm sm:text-base font-semibold text-[#F5F0E6]">
                          {item.question}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-[#D4AF37] shrink-0 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-5 sm:px-6 pb-5 pt-1 text-sm leading-relaxed text-[#B8B0A0]">
                          {item.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </main>

      {/* =====================================================================
          SECTION 6: FOOTER
      ===================================================================== */}
      <footer className="relative z-10 border-t border-[#D4AF37]/15 bg-[#0A0C0F]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
            {/* Brand */}
            <div className="space-y-3">
              <MatePageLogo />
              <p className="text-xs leading-relaxed text-[#B8B0A0] max-w-xs">
                دار رقمية متخصصة في إتاحة أمهات كتب الشطرنج العالمية باللغة العربية بنسخ إلكترونية فاخرة وتسليم آمن.
              </p>
            </div>

            {/* Contact & Quick Utility Links */}
            <div className="space-y-2.5 text-xs text-[#B8B0A0]">
              <p className="text-sm font-bold text-[#F5F0E6] mb-3">التواصل والطلبات</p>
              <p className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span className="font-montserrat" dir="ltr">
                  {storefront?.settings.contactEmail || 'support@matepage.com'}
                </span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-[#D4AF37]" />
                <span className="font-montserrat" dir="ltr">
                  {storefront?.settings.contactPhone || '+966 50 000 0000'}
                </span>
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => setIsTrackerOpen(true)}
                  className="text-[#D4AF37] hover:underline font-semibold cursor-pointer"
                >
                  تتبع الطلب وإعادة التحميل
                </button>
                <span aria-hidden="true" className="text-[#F5F0E6]/25">·</span>
                <button
                  type="button"
                  onClick={() => navigateTo('admin')}
                  className="inline-flex items-center gap-1 text-[#B8B0A0] hover:text-[#F5F0E6] cursor-pointer"
                >
                  <Lock className="h-3 w-3" />
                  لوحة الإدارة
                </button>
              </div>
            </div>

            {/* Payment Method */}
            <div className="space-y-3">
              <p className="text-sm font-bold text-[#F5F0E6]">طريقة الدفع المعتمدة</p>
              <div className="text-xs font-semibold text-[#D4AF37]">
                التحويل البنكي المباشر
              </div>
              <p className="text-[11px] text-[#B8B0A0] leading-relaxed">
                عند إتمام الطلب تظهر بيانات الحساب البنكي لرفع صورة إيصال التحويل، ويُصدر رابط التحميل المؤقت والآمن فور التحقق الفعلي من وصول المبلغ.
                {staticDemoMode && (
                  <span className="block mt-1.5 text-[#D4AF37]/85">
                    ملاحظة: هذه المعاينة الساكنة لا تتصل بخادم حاليًا؛ يتطلب إتمام الطلبات ولوحة الإدارة تشغيل الخادم المستقل.
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="mt-10 border-t border-[#F5F0E6]/8 pt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#B8B0A0]/80">
            <p>© {new Date().getFullYear()} MATE PAGE | ميت بيج. جميع الحقوق محفوظة.</p>
            <p className="font-cinzel tracking-[0.14em] text-[11px] text-[#D4AF37]/80">
              MATE PAGE DIGITAL CHESS LIBRARY
            </p>
          </div>
        </div>
      </footer>

      {/* =====================================================================
          INTERACTIVE MODALS & DRAWERS
      ===================================================================== */}
      {activeBook && (
        <ChessPreviewModal
          isOpen={isPreviewOpen}
          initialPuzzleIndex={previewPuzzleIndex}
          book={activeBook}
          currency={currency}
          currencies={currencies}
          onClose={() => setIsPreviewOpen(false)}
          onBuyBook={(book) => addBookToCart(book, true)}
        />
      )}

      <CartCheckoutDrawer
        isOpen={isCartOpen}
        books={books}
        cart={cart}
        currency={currency}
        currencies={currencies}
        bankAccount={
          storefront?.settings.bankAccount ?? {
            bankName: 'مصرف الراجحي',
            accountHolder: 'MATE PAGE للكتب الرقمية',
            iban: 'SA00 0000 0000 0000 0000 0000',
            accountNumber: '',
            transferNotes: '',
          }
        }
        payment={
          storefront?.payment ?? {
            provider: 'bank_transfer',
            labelAr: 'التحويل البنكي المباشر',
            emailConfigured: false,
          }
        }
        onClose={() => setIsCartOpen(false)}
        onUpdateQty={updateCartQty}
        onRemoveItem={removeCartItem}
        onClearCart={() => setCart([])}
        onOrderCreated={(order) => setTrackedOrder(order)}
      />

      <OrderTrackerModal
        isOpen={isTrackerOpen}
        initialOrder={trackedOrder}
        currencies={currencies}
        bankAccount={
          storefront?.settings.bankAccount ?? {
            bankName: 'مصرف الراجحي',
            accountHolder: 'MATE PAGE للكتب الرقمية',
            iban: 'SA00 0000 0000 0000 0000 0000',
            accountNumber: '',
            transferNotes: '',
          }
        }
        onClose={() => setIsTrackerOpen(false)}
      />
    </div>
  );
}
