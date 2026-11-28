import type { StorefrontPayload } from '../types/store';
import { DEFAULT_CURRENCIES } from './pricing';

/**
 * Fallback storefront catalog used only when the frontend is deployed on static
 * hosting (such as GitHub Pages) without the Node.js/Express backend server.
 * Note: Bank transfer order creation, receipt upload, and Admin Panel require
 * the live backend server (`server.ts`) and will never be faked client-side.
 */
export const STATIC_STOREFRONT_FALLBACK: StorefrontPayload = {
  books: [
    {
      id: 1,
      slug: 'fischer-teaches-chess',
      title: 'فيشر يعلمك الشطرنج',
      subtitle: 'الدليل الكلاسيكي الأشهر لإتقان التكتيك وكش الملك خطوة بخطوة',
      author: 'بوبي فيشر',
      translator: 'عبد الرحمن بعلبكي',
      description:
        'أحد أعظم كتب الشطرنج مبيعًا وتأثيرًا في التاريخ، كتبه بطل العالم الأسطوري بوبي فيشر بأسلوب التعليم المبرمج الذي يدرّب عينك على رؤية الكشّات الحاسمة والخطط الهجومية فورًا. مناسب للمبتدئ الطموح واللاعب المتوسط الباحث عن قفزة حقيقية في التفكير التكتيكي.',
      priceSar: 49,
      compareAtPriceSar: 85,
      pagesCount: 334,
      language: 'العربية',
      edition: 'الإصدار الرقمي الفاخر',
      featured: true,
      active: true,
      coverImageUrl: null,
      features: [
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
      ],
      chapters: [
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
      ],
      availableFormats: ['pdf', 'epub'],
      createdAt: '',
      updatedAt: '',
    },
  ],
  faqs: [
    {
      id: 1,
      question: 'كيف تتم عملية الشراء والدفع في متجر MATE PAGE؟',
      answer:
        'الدفع المعتمد حاليًا هو التحويل البنكي اليدوي المباشر عبر خادم المتجر. بعد إنشاء طلبك تظهر لك بيانات الحساب البنكي والمبلغ ورقم الطلب الفريد، ثم ترفع صورة إيصال التحويل ليقوم مدير المتجر بالتحقق من وصول المبلغ فعليًا وإرسال رابط التحميل الآمن.',
      sortOrder: 1,
    },
    {
      id: 2,
      question: 'متى أحصل على رابط تحميل الكتاب الإلكتروني؟',
      answer:
        'لا يُعتبر الطلب مدفوعًا بمجرد رفع صورة الإيصال؛ بل تراجع الإدارة الحوالة وتتأكد من وصول المبلغ إلى الحساب البنكي، وفور اعتماد الدفع تُفعّل لك روابط تحميل مؤقتة وآمنة بصيغتي PDF وEPUB وتُرسل إلى بريدك الإلكتروني.',
      sortOrder: 2,
    },
    {
      id: 3,
      question: 'هل يعمل الكتاب على الجوال والآيباد والكمبيوتر وأجهزة Kindle؟',
      answer:
        'نعم، تتوفر النسخة الرقمية بصيغتي PDF عالية الدقة وEPUB المتجاوبة، لتتمكن من القراءة بسلاسة على هواتف iOS وAndroid وأجهزة iPad والكمبيوتر وقارئات الكتب الإلكترونية.',
      sortOrder: 3,
    },
    {
      id: 4,
      question: 'ماذا لو انتهت صلاحية رابط التحميل أو أردت تنزيل الكتاب على جهاز آخر؟',
      answer:
        'يمكنك الدخول إلى صفحة «تتبع الطلب وإعادة التحميل» وإدخال رقم الطلب وبريدك الإلكتروني لإصدار رابط تحميل مؤقت جديد وإعادة إرساله إلى بريدك وفق سياسة المتجر.',
      sortOrder: 4,
    },
  ],
  settings: {
    storeName: 'MATE PAGE | ميت بيج',
    contactEmail: 'support@matepage.com',
    contactPhone: '+966 50 000 0000',
    twitterHandle: '@matepage_chess',
    supportHours: 'يوميًا من 9 صباحًا حتى 10 مساءً (توقيت الرياض)',
    downloadLinkExpiryHours: 72,
    maxDownloadsPerToken: 5,
    maxResendsPerOrder: 3,
    bankAccount: {
      bankName: 'يتطلب خادم المتجر المستقل (أعد من لوحة الإدارة)',
      accountHolder: 'MATE PAGE | ميت بيج',
      iban: 'يتوفر عند الاتصال بالخادم المستقل',
      accountNumber: '',
      transferNotes:
        'هذه النسخة تعمل بوضع العرض الساكن على GitHub Pages؛ لإنشاء طلبات التحويل البنكي ورفع الإيصالات يلزم تشغيل خادم Express المستقل.',
    },
    currencies: DEFAULT_CURRENCIES,
  },
  payment: {
    provider: 'bank_transfer',
    labelAr: 'تحويل بنكي يدوي مباشر',
    emailConfigured: false,
  },
};

export async function safeParseJson<T>(res: Response): Promise<T | null> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.toLowerCase().includes('application/json')) {
    return null;
  }
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
