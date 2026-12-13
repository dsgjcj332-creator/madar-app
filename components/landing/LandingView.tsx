import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  Check,
  Code2,
  Copy,
  EyeOff,
  Loader2,
  Menu,
  Shield,
  ShoppingBag,
  Smartphone,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { DEMO_SHOWCASE_ITEMS } from '../../data/demoScenes';
import type { CartItem, PlatformConfig, Product } from '../../types';
import { getProductCartKey } from '../../utils/productVariants';
import type { AuthMode } from '../auth/AuthModal';
import { BrandMark } from '../common/BrandMark';
import { StoreViewer } from '../viewer/StoreViewer';
import { DemoShowcase } from './DemoShowcase';
import { PricingSection } from './PricingSection';
import { LandingFooter } from './LandingFooter';

interface LandingViewProps {
  user: User | null;
  isAdmin: boolean;
  authLoading: boolean;
  platformConfig: PlatformConfig;
  onOpenAuth: (mode: AuthMode) => void;
  onOpenDashboard: () => void;
  onOpenAdminPanel: () => void;
}

const NAV_LINKS = [
  { href: '#how', label: 'كيف يعمل' },
  { href: '#demo', label: 'العرض التفاعلي' },
  { href: '#industries', label: 'القطاعات' },
  { href: '#integrations', label: 'التكاملات' },
  { href: '#pricing', label: 'الباقات' },
  { href: '#faq', label: 'الأسئلة الشائعة' },
];

export const LandingView: React.FC<LandingViewProps> = ({
  user,
  isAdmin,
  authLoading,
  platformConfig,
  onOpenAuth,
  onOpenDashboard,
  onOpenAdminPanel,
}) => {
  const [selectedDemoId, setSelectedDemoId] = useState(DEMO_SHOWCASE_ITEMS[0].id);
  const [demoCart, setDemoCart] = useState<CartItem[]>([]);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (logoTapTimerRef.current !== null) window.clearTimeout(logoTapTimerRef.current);
    };
  }, []);

  const handleBrandLogoClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current !== null) window.clearTimeout(logoTapTimerRef.current);
    if (logoTapCountRef.current >= 5) {
      e.preventDefault();
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
      onOpenAdminPanel();
      return;
    }
    if (logoTapCountRef.current > 1) {
      e.preventDefault();
    }
    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
    }, 2500);
  };

  const brandName = platformConfig.platformName || 'مدار';
  const whatsappDigits = platformConfig.supportWhatsapp.replace(/\D/g, '');

  const faqs = [
    {
      q: `هل السلة والدفع يكونان على موقعي الرئيسي أم على منصة ${brandName}؟`,
      a: `السلة والدفع يبقيان بالكامل على موقعك الرئيسي. دور ${brandName} هو عرض الصور بنقاط شراء احترافية، وعندما يضغط العميل على أي منتج يتم توجيه الإضافة مباشرة إلى سلة متجرك (Shopify / سلة / زد / ووكومرس) أو إرسال بيانات المنتج لحدث JavaScript في موقعك الخاص.`,
    },
    {
      q: 'ماذا يحدث عندما أغيّر سعراً أو أضيف صورة جديدة من لوحة التحكم؟',
      a: 'لا تحتاج لتغيير كود التضمين مرة أخرى أبداً. بمجرد الحفظ تتحدّث الصور والأسعار والنقاط وحالة التوفر تلقائياً ولحظياً على موقعك عبر الـ API العام، مع إمكانية إرسال Webhook فوري لخادمك.',
    },
    {
      q: 'كيف تظهر الصور العريضة على شاشة الموبايل؟',
      a: 'بدون أي قصّ أو تحرّك في أماكن النقاط. تُعرض الصورة العريضة على الموبايل بملء الارتفاع كجزء واضح يسهل تصفحه، مع إمكانية السحب يميناً ويساراً والتكبير بإصبعين، وحماية تمنع فتح أي نقطة بالخطأ أثناء السحب.',
    },
    {
      q: 'هل النقاط تشوّه شكل الصور في موقعي؟',
      a: 'لا، الصور تبقى نظيفة وهادئة تماماً بدون نقاط بارزة أو وميض مزعج؛ تظهر النقاط الأنيقة فقط عند تمرير المؤشر بالماوس على الكمبيوتر أو عند النقر المقصود على الصورة من الموبايل.',
    },
    {
      q: 'ما طرق تسجيل الدخول وإنشاء الحساب المتاحة؟',
      a: 'يمكنك تسجيل الدخول أو إنشاء حساب جديد باستخدام البريد الإلكتروني وكلمة المرور مع إمكانية استعادة كلمة المرور في أي وقت، أو المتابعة مباشرة بحساب Google بنقرة واحدة.',
    },
    {
      q: `ما هي القطاعات المسموحة وسياسة المحتوى في ${brandName}؟`,
      a: `نلتزم بالتجارة النظيفة والمحتوى الملتزم: نخدم متاجر الأثاث والديكور، الإلكترونيات وتجهيز المكاتب، العطور والعناية، القهوة والمطبخ، الساعات والمستلزمات الرجالية. ويتم فحص كل صورة بالذكاء الاصطناعي لمنع الملابس النسائية أو الصور غير المحتشمة أو السلع المحظورة قبل الحفظ.`,
    },
  ];

  const [addedToast, setAddedToast] = useState<string>('');
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleAddDemoItem = (product: Product) => {
    const qty = Math.max(1, Number(product.selectedQuantity || 1));
    const cartKey = getProductCartKey(product);
    setDemoCart((prev) => {
      const existing = prev.find((i) => (i.cartKey || i.id) === cartKey);
      if (existing) {
        return prev.map((i) =>
          (i.cartKey || i.id) === cartKey
            ? {
                ...i,
                price: product.price,
                compareAtPrice: product.compareAtPrice,
                sku: product.sku,
                quantity: Math.min(99, i.quantity + qty),
              }
            : i
        );
      }
      return [...prev, { ...product, quantity: qty, cartKey }];
    });

    const parts = [product.selectedColor?.name, product.selectedSize].filter(Boolean).join(' · ');
    const summary = parts ? `${product.name} (${parts}) ×${qty}` : `${product.name} ×${qty}`;
    setAddedToast(summary);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setAddedToast(''), 2800);
  };

  const handleAddDemoBundle = (products: Product[]) => {
    const valid = products.filter((p) => p.stockStatus !== 'OUT_OF_STOCK');
    if (valid.length === 0) return;

    const pct = valid.length >= 2 ? 15 : 0;

    setDemoCart((prev) => {
      const next = [...prev];
      for (const product of valid) {
        const qty = Math.max(1, Number(product.selectedQuantity || 1));
        const effectivePrice =
          pct > 0 ? Math.round(product.price * (1 - pct / 100) * 100) / 100 : product.price;
        const compareAt = pct > 0 ? product.price : product.compareAtPrice;
        const cartKey = getProductCartKey(product);
        const idx = next.findIndex((i) => (i.cartKey || i.id) === cartKey);
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            price: effectivePrice,
            compareAtPrice: compareAt,
            sku: product.sku,
            quantity: Math.min(99, next[idx].quantity + qty),
          };
        } else {
          next.push({
            ...product,
            price: effectivePrice,
            compareAtPrice: compareAt,
            quantity: qty,
            cartKey,
          });
        }
      }
      return next;
    });

    setAddedToast(`المجموعة كاملة (${valid.length} منتجات بخصم ${pct}%)`);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setAddedToast(''), 3000);
  };

  const handleUpdateDemoQty = (key: string, delta: number) => {
    setDemoCart((prev) =>
      prev
        .map((item) =>
          (item.cartKey || item.id) === key
            ? { ...item, quantity: Math.min(99, item.quantity + delta) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleCtaAction = (mode: AuthMode = 'register') => {
    setMobileNavOpen(false);
    if (user) {
      onOpenDashboard();
      return;
    }
    onOpenAuth(mode === 'register' && !platformConfig.allowRegistrations ? 'login' : mode);
  };

  const handleSelectIndustry = (demoId: string) => {
    setSelectedDemoId(demoId);
    const el = document.getElementById('demo');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const embedSnippet = `<!-- ضع هذا الكود في أي صفحة منتج أو مقالة في متجرك -->
<div data-madar-store="YOUR_STORE_ID"></div>
<script src="${typeof window !== 'undefined' ? window.location.origin : ''}/widget.js" async></script>

<!-- الاستماع لأحداث إضافة السلة برمجياً (اختياري) -->
<script>
  window.addEventListener('madar:add-to-cart', (e) => {
    console.log('Synced product:', e.detail.product);
  });
</script>`;

  const handleCopyEmbed = async () => {
    try {
      await navigator.clipboard.writeText(embedSnippet);
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 2200);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  const demoTotal = demoCart.reduce((s, item) => s + item.price * item.quantity, 0);
  const demoCount = demoCart.reduce((s, item) => s + item.quantity, 0);
  const demoSavings = demoCart.reduce((s, item) => {
    const cap = Number(item.compareAtPrice || 0);
    return cap > item.price ? s + (cap - item.price) * item.quantity : s;
  }, 0);

  return (
    <div className="min-h-screen bg-white text-ink">
      {/* Optional Dynamic Announcement Banner */}
      {platformConfig.announcementEnabled && platformConfig.announcementText && (
        <div className="bg-surface text-ink text-xs font-medium text-center px-4 py-2.5 border-b border-line">
          {platformConfig.announcementText}
        </div>
      )}

      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-line">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
              className="p-2 -mr-2 text-ink-muted hover:text-ink hover:bg-surface rounded-lg md:hidden cursor-pointer"
            >
              {mobileNavOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
            <a
              href="#top"
              onClick={handleBrandLogoClick}
              className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none"
            >
              <BrandMark size={30} variant="dark" />
              <span className="font-display text-xl font-bold tracking-tight text-ink">
                {brandName}
              </span>
            </a>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-ink-muted">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="hover:text-ink transition-colors whitespace-nowrap shrink-0"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {user ? (
              <>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={onOpenAdminPanel}
                    className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-ink bg-white border border-line hover:border-ink rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Shield size={13} />
                    <span>الإدارة العامة</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  className="px-4 py-2 text-xs font-semibold text-white bg-ink hover:bg-ink-soft rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  لوحة متجري
                </button>
              </>
            ) : (
              <>
                {platformConfig.allowRegistrations && (
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => handleCtaAction('register')}
                    className="hidden sm:inline-flex px-3.5 py-2 text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    تسجيل جديد
                  </button>
                )}
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => handleCtaAction('login')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-ink hover:bg-ink-soft rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {authLoading && <Loader2 size={14} className="animate-spin" />}
                  <span>تسجيل دخول</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileNavOpen && (
          <div className="md:hidden border-t border-line bg-white px-6 py-4 space-y-3">
            <nav className="flex flex-col gap-2 text-sm font-medium text-ink-soft">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileNavOpen(false)}
                  className="py-2 hover:text-ink transition-colors"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <div className="pt-3 border-t border-line flex flex-col gap-2">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileNavOpen(false);
                      onOpenDashboard();
                    }}
                    className="w-full py-2.5 text-xs font-semibold text-white bg-ink hover:bg-ink-soft rounded-xl cursor-pointer"
                  >
                    لوحة متجري
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileNavOpen(false);
                        onOpenAdminPanel();
                      }}
                      className="w-full py-2.5 text-xs font-semibold text-ink bg-surface border border-line rounded-xl cursor-pointer"
                    >
                      لوحة الإدارة العامة
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleCtaAction('login')}
                    className="w-full py-2.5 text-xs font-semibold text-white bg-ink hover:bg-ink-soft rounded-xl cursor-pointer"
                  >
                    تسجيل دخول
                  </button>
                  {platformConfig.allowRegistrations && (
                    <button
                      type="button"
                      onClick={() => handleCtaAction('register')}
                      className="w-full py-2.5 text-xs font-semibold text-ink border border-line-strong rounded-xl cursor-pointer"
                    >
                      تسجيل جديد
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Hero Section — Pure Classic White Editorial */}
      <section id="top" className="bg-white">
        <div className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center space-y-6">
              <div className="inline-flex items-center gap-3 text-xs font-medium text-ink-muted">
                <span className="w-6 h-px bg-ink-subtle" aria-hidden="true" />
                <span>منصة التجارة التفاعلية · شوبيفاي وسلة وزد والمواقع الخاصة</span>
              </div>

              <h1
                className="font-display font-bold text-ink leading-[1.2] tracking-tight"
                style={{ fontSize: 'clamp(2.15rem, 3.85vw, 3.25rem)', textWrap: 'balance' }}
              >
                صورة واحدة تبيع المجموعة كاملة على أي موقع
              </h1>

              <p className="text-base text-ink-muted leading-relaxed max-w-xl">
                بدلاً من رفع عشرات الصور المنفصلة لكل قطعة في الغرفة أو المكتب أو رف المتجر، ارفع صورة واحدة ودع الذكاء الاصطناعي يضع نقاط شراء تفاعلية وقائمة مكونات مربوطة مباشرة بسلة متجرك ومحدّثة لحظياً عبر كود تضمين واحد.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => handleCtaAction('register')}
                  className="px-7 py-3.5 bg-ink hover:bg-ink-soft text-white rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <span>{user ? 'افتح لوحة متجري' : 'ابدأ مجاناً الآن'}</span>
                  <ArrowUpLeft size={16} />
                </button>

                <a
                  href="#demo"
                  className="px-6 py-3.5 bg-white border border-line-strong hover:border-ink text-ink rounded-xl text-sm font-medium transition-colors whitespace-nowrap"
                >
                  جرّب العرض التفاعلي
                </a>
              </div>

              <div className="pt-6 border-t border-line grid grid-cols-3 gap-5 text-right">
                <div>
                  <div className="font-display text-base sm:text-lg font-bold text-ink tabular-nums">1 سطر كود</div>
                  <div className="text-xs text-ink-subtle mt-0.5">للتضمين في أي متجر</div>
                </div>
                <div>
                  <div className="font-display text-base sm:text-lg font-bold text-ink tabular-nums">Shadow DOM</div>
                  <div className="text-xs text-ink-subtle mt-0.5">معزول عن القالب</div>
                </div>
                <div>
                  <div className="font-display text-base sm:text-lg font-bold text-ink tabular-nums">مزامنة حية</div>
                  <div className="text-xs text-ink-subtle mt-0.5">عبر REST API</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="h-[380px] sm:h-[460px] lg:h-full min-h-[450px] p-2 bg-white border border-line rounded-2xl">
                <div className="w-full h-full rounded-xl overflow-hidden bg-surface relative">
                  <StoreViewer
                    sections={[DEMO_SHOWCASE_ITEMS[0].section]}
                    currency="EGP"
                    accentColor="#111111"
                    onAddToCart={handleAddDemoItem}
                    compact
                  />
                  <div className="absolute top-3.5 right-3.5 bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-lg border border-line text-xs font-medium text-ink pointer-events-none">
                    مرّر المؤشر أو انقر على الصورة لإظهار النقاط
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Bundle Showcase */}
      <DemoShowcase
        items={DEMO_SHOWCASE_ITEMS}
        selectedDemoId={selectedDemoId}
        onSelectDemo={setSelectedDemoId}
        demoCart={demoCart}
        demoCount={demoCount}
        demoTotal={demoTotal}
        demoSavings={demoSavings}
        onAddDemoItem={handleAddDemoItem}
        onAddDemoBundle={handleAddDemoBundle}
        onUpdateDemoQty={handleUpdateDemoQty}
        onRemoveDemoItem={(key) => setDemoCart((prev) => prev.filter((p) => (p.cartKey || p.id) !== key))}
        onClearDemoCart={() => setDemoCart([])}
        onCtaAction={handleCtaAction}
      />

      {/* How It Works — Architectural White Hairline Grid */}
      <section id="how" className="bg-white max-w-7xl mx-auto px-6 py-20 lg:py-24 space-y-10">
        <div className="max-w-2xl space-y-2.5">
          <div className="text-xs font-medium text-ink-subtle">سير عمل مباشر</div>
          <h2
            className="font-display text-2xl lg:text-3xl font-bold text-ink leading-tight"
            style={{ textWrap: 'balance' }}
          >
            من صورة عادية إلى قناة مبيعات متزامنة في ثلاث خطوات
          </h2>
          <p className="text-sm text-ink-muted leading-relaxed">
            مصمم للتجار وفرق التسويق دون الحاجة لمطورين لإضافة كل منتج أو تعديل كل سعر يدوياً.
          </p>
        </div>

        <div className="border border-line rounded-2xl overflow-hidden bg-white grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-line">
          <div className="md:col-span-5 bg-surface p-8 lg:p-10 flex flex-col justify-between gap-10">
            <div className="font-display text-5xl font-light text-ink-subtle tabular-nums leading-none">
              01
            </div>
            <div className="space-y-3">
              <div className="text-xs font-medium text-ink-subtle">المسح واستخراج النقاط</div>
              <h3 className="font-display text-xl lg:text-2xl font-bold text-ink leading-snug">
                تحليل ذكي بالرؤية الحاسوبية
              </h3>
              <p className="text-sm text-ink-muted leading-relaxed">
                ارفع صورة الرف أو ركن المكتب أو الغرفة، ويستخرج النموذج أسماء المنتجات والأسعار التقديرية والأحجام والألوان والإحداثيات الدقيقة لكل قطعة تلقائياً بعد التحقق من مطابقة ميثاق المحتوى الملتزم.
              </p>
            </div>
          </div>

          <div className="md:col-span-7 flex flex-col divide-y divide-line">
            <div className="p-8 flex flex-col sm:flex-row sm:items-start gap-5 flex-1">
              <div className="font-display text-3xl font-light text-ink-subtle tabular-nums leading-none shrink-0 sm:w-14">
                02
              </div>
              <div className="space-y-2">
                <div className="text-xs font-medium text-ink-subtle">الربط بكتالوج متجرك</div>
                <h3 className="font-display text-lg font-bold text-ink">
                  مطابقة الـ SKU ومعرّف المنتج والمتغيرات
                </h3>
                <p className="text-sm text-ink-muted leading-relaxed">
                  استورد منتجاتك من موقعك الخاص أو شوبيفاي أو سلة أو زد بصيغة CSV/JSON واربط كل نقطة على الصورة برقم المنتج الحقيقي والمقاسات والألوان ورابط الشراء المباشر.
                </p>
              </div>
            </div>

            <div className="p-8 flex flex-col sm:flex-row sm:items-start gap-5 flex-1">
              <div className="font-display text-3xl font-light text-ink-subtle tabular-nums leading-none shrink-0 sm:w-14">
                03
              </div>
              <div className="space-y-2">
                <div className="text-xs font-medium text-ink-subtle">التضمين والمزامنة الفورية</div>
                <h3 className="font-display text-lg font-bold text-ink">
                  تحديث لحظي في موقعك دون لمس الكود
                </h3>
                <p className="text-sm text-ink-muted leading-relaxed">
                  انسخ كود التضمين لمرة واحدة فقط. أي تعديل في الأسعار أو الخصومات أو التوفر أو النقاط من لوحة التحكم يظهر فوراً في موقعك عبر الـ API و Webhooks.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Editorial Industries Gallery — Pure White Frame + Clean Typography */}
      <section id="industries" className="bg-white max-w-7xl mx-auto px-6 pb-20 lg:pb-24 space-y-8">
        <div className="space-y-2">
          <div className="text-xs font-medium text-ink-subtle">نماذج قطاعات جاهزة</div>
          <h2 className="font-display text-2xl lg:text-3xl font-bold text-ink">
            مناسب لمختلف القطاعات
          </h2>
          <p className="text-sm text-ink-muted">
            اضغط على أي قطاع لاستعراض مثال تفاعلي حي لنقاط الشراء والاختيارات داخله.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {DEMO_SHOWCASE_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectIndustry(item.id)}
              className="group text-right cursor-pointer flex flex-col gap-3.5"
            >
              <div className="aspect-[4/3] w-full rounded-xl overflow-hidden bg-surface border border-line">
                <img
                  src={item.section.image}
                  alt={item.vertical}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                />
              </div>
              <div className="space-y-1 px-0.5">
                <div className="text-[11px] font-medium text-ink-subtle tabular-nums">
                  {item.label} · {item.section.products.length} منتجات
                </div>
                <div className="font-display text-sm font-bold text-ink flex items-center justify-between gap-2 group-hover:text-ink-soft transition-colors">
                  <span>{item.vertical}</span>
                  <ArrowUpLeft
                    size={14}
                    className="text-ink-subtle group-hover:text-ink shrink-0 transition-transform group-hover:-translate-x-0.5 group-hover:-translate-y-0.5"
                  />
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Integrations & Connectors */}
      <section id="integrations" className="bg-white border-y border-line py-20 lg:py-24">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="text-xs font-medium text-ink-subtle">بنية ربط مرنة وموثّقة</div>
            <h2
              className="font-display text-2xl lg:text-3xl font-bold text-ink leading-tight"
              style={{ textWrap: 'balance' }}
            >
              تكامل مباشر مع منصات التجارة العالمية والعربية
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              يعمل محرك التضمين داخل Shadow DOM معزول تماماً ليحافظ على سرعة وتنسيق قالبك، ويتصل بواجهة السلة البرمجية لكل منصة عند ضغط العميل على «أضف للسلة».
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 border border-line rounded-2xl overflow-hidden bg-white divide-y sm:divide-y-0 divide-line">
              <div className="p-5 space-y-1 sm:border-b sm:border-l border-line">
                <div className="font-display font-bold text-sm text-ink">Shopify</div>
                <div className="text-xs text-ink-muted leading-relaxed">
                  ربط مباشر مع <span className="font-mono-code text-ink">/cart/add.js</span> ومعرّفات الـ Variant والخصائص
                </div>
              </div>
              <div className="p-5 space-y-1 sm:border-b border-line">
                <div className="font-display font-bold text-sm text-ink">سلة (Salla)</div>
                <div className="text-xs text-ink-muted leading-relaxed">
                  تضمين في الأكواد المخصصة وربط عبر <span className="font-mono-code text-ink">salla.cart</span>
                </div>
              </div>
              <div className="p-5 space-y-1 sm:border-l border-line">
                <div className="font-display font-bold text-sm text-ink">زد (Zid)</div>
                <div className="text-xs text-ink-muted leading-relaxed">
                  سكربت متوافق مع قوالب زد لإضافة القطع أو فتح صفحات المنتجات
                </div>
              </div>
              <div className="p-5 space-y-1">
                <div className="font-display font-bold text-sm text-ink">REST API & Webhooks</div>
                <div className="text-xs text-ink-muted leading-relaxed">
                  مزامنة JSON عامة وإشعارات HTTP موقّعة بتوقيع HMAC-SHA256
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="bg-surface text-ink rounded-2xl border border-line overflow-hidden">
              <div className="px-5 py-3.5 bg-white border-b border-line flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-2 font-semibold text-ink">
                  <Code2 size={14} className="text-ink-subtle" />
                  <span>مثال كود التضمين الموحد</span>
                  <span className="text-ink-subtle font-mono-code">· widget.js</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyEmbed()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-semibold bg-white border border-line hover:border-ink text-ink transition-colors cursor-pointer"
                >
                  {copiedSnippet ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedSnippet ? 'تم النسخ' : 'نسخ الكود'}</span>
                </button>
              </div>
              <pre
                dir="ltr"
                className="p-5 text-xs font-mono-code leading-relaxed overflow-x-auto text-ink-soft"
              >
                {embedSnippet}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* Built for Real Mobile Shopping — Unified Classic White Strip */}
      <section className="bg-white max-w-7xl mx-auto px-6 pt-20 lg:pt-24">
        <div className="bg-white border border-line rounded-2xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-line">
          <div className="p-8 space-y-3">
            <EyeOff size={20} strokeWidth={1.5} className="text-ink" />
            <h3 className="font-display text-base font-bold text-ink">صور هادئة بدون تشويش</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              تبقى صور منتجاتك نظيفة تماماً للزائر؛ ولا تظهر النقاط الأنيقة إلا عند تمرير الماوس على الكمبيوتر أو النقر المقصود على الموبايل.
            </p>
          </div>

          <div className="p-8 space-y-3">
            <Smartphone size={20} strokeWidth={1.5} className="text-ink" />
            <h3 className="font-display text-base font-bold text-ink">تصفح بانورامي وتكبير للموبايل</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              الصور العريضة تُعرض بوضوح كامل مع سحب سلس يميناً ويساراً وتكبير بإصبعين، وبثبات تام لإحداثيات كل نقطة دون لمسات خاطئة أثناء التمرير.
            </p>
          </div>

          <div className="p-8 space-y-3">
            <ShoppingBag size={20} strokeWidth={1.5} className="text-ink" />
            <h3 className="font-display text-base font-bold text-ink">سلتك تبقى على موقعك</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              كل منتج يختاره العميل من داخل الصورة يُضاف مباشرة إلى سلة متجرك الرئيسي أو يفتح صفحته فوراً دون تشتيت مسار الدفع.
            </p>
          </div>
        </div>
      </section>

      <PricingSection
        billingCycle={billingCycle}
        onBillingCycleChange={setBillingCycle}
        onCtaAction={handleCtaAction}
      />

      <LandingFooter
        brandName={brandName}
        user={user}
        platformConfig={platformConfig}
        whatsappDigits={whatsappDigits}
        faqs={faqs}
        onCtaAction={handleCtaAction}
      />

      {addedToast && (
        <div
          dir="rtl"
          className="fixed bottom-5 left-5 z-[75] max-w-[calc(100vw-2.5rem)] bg-white text-ink border border-line-strong rounded-xl shadow-lg px-4 py-3 flex items-center gap-3 text-xs"
        >
          <span className="w-6 h-6 rounded-full bg-ink text-white flex items-center justify-center shrink-0">
            <Check size={13} />
          </span>
          <span className="font-semibold truncate">تمت الإضافة: {addedToast}</span>
          <a
            href="#demo"
            className="text-ink hover:underline font-bold whitespace-nowrap shrink-0 underline-offset-4"
          >
            عرض السلة ({demoCount})
          </a>
        </div>
      )}
    </div>
  );
};
