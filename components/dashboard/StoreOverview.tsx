import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Circle,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  ImageOff,
  Layers,
  MousePointerClick,
  Package,
  Plus,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  fetchStoreAnalytics,
  type StoreAnalyticsResponse,
} from '../../services/analyticsService';
import type {
  CatalogProduct,
  PlatformType,
  Shop,
  StoreIntegrationConfig,
  WorkspaceTab,
} from '../../types';

interface StoreOverviewProps {
  shop: Shop;
  catalog: CatalogProduct[];
  config: StoreIntegrationConfig;
  onNavigate: (tab: WorkspaceTab) => void;
}

const PLATFORM_NAMES: Record<PlatformType, string> = {
  shopify: 'Shopify',
  salla: 'سلة (Salla)',
  zid: 'زد (Zid)',
  woocommerce: 'WooCommerce',
  custom: 'موقع مخصص',
};

export const StoreOverview: React.FC<StoreOverviewProps> = ({
  shop,
  catalog,
  config,
  onNavigate,
}) => {
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [failedScenes, setFailedScenes] = useState<Record<string, boolean>>({});
  const [analytics, setAnalytics] = useState<StoreAnalyticsResponse | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6);

  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const data = await fetchStoreAnalytics(shop.id);
      setAnalytics(data);
    } catch {
      // Non-fatal; keep existing analytics state if unavailable
    } finally {
      setLoadingAnalytics(false);
    }
  }, [shop.id]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const layout = shop.displayMode || 'masonry';
  const bundlePct = Math.max(0, Math.min(80, Number(shop.bundleDiscountPct || 0)));
  const bundleAttr = bundlePct > 0 ? ` data-bundle-discount="${bundlePct}"` : '';
  const embedSnippet =
    layout === 'spotlight' || layout === 'slider'
      ? `<div data-madar-store="${shop.id}" data-layout="${layout}"${bundleAttr}></div>\n<script src="${origin}/widget.js" async></script>`
      : `<div data-madar-store="${shop.id}" data-layout="${layout}" data-columns="3"${bundleAttr}></div>\n<script src="${origin}/widget.js" async></script>`;
  const embedUrl = `${origin}/?embed=${encodeURIComponent(shop.id)}&layout=${layout}`;

  const totalHotspots = shop.sections.reduce((acc, s) => acc + s.products.length, 0);
  const linkedHotspots = shop.sections.reduce(
    (acc, s) => acc + s.products.filter((p) => Boolean(p.sku || p.externalProductId)).length,
    0
  );

  const hasScenes = shop.sections.length > 0;
  const hasCatalogOrSku = catalog.length > 0 || linkedHotspots > 0;
  const hasPublished = shop.isPublished;
  const completedSteps = [hasScenes, hasCatalogOrSku, hasPublished].filter(Boolean).length;

  const handleCopyEmbed = async () => {
    await navigator.clipboard.writeText(embedSnippet);
    setCopiedEmbed(true);
    setTimeout(() => setCopiedEmbed(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Store Identity & Primary Actions */}
      <div className="bg-white border border-line rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="text-xs text-ink-muted flex flex-wrap items-center gap-2">
            <span>{PLATFORM_NAMES[shop.platform]}</span>
            <span aria-hidden="true">·</span>
            <span>{shop.type}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{shop.currency}</span>
            {shop.storeDomain && (
              <>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="font-mono-code text-ink-soft">
                  {shop.storeDomain}
                </span>
              </>
            )}
          </div>
          <h1 className="font-display text-2xl font-bold text-ink truncate">{shop.name}</h1>
          <p className="text-xs text-ink-muted">
            حالة النشر:{' '}
            <span className={shop.isPublished ? 'font-bold text-ink' : 'font-bold text-gold-600'}>
              {shop.isPublished ? 'منشور ومتاح للمواقع الخارجية' : 'مسودة خاصة (غير منشور)'}
            </span>
            {config.lastSyncAt && (
              <>
                <span className="mx-2 text-line-strong" aria-hidden="true">·</span>
                <span className="text-ink-subtle tabular-nums">آخر مزامنة: {config.lastSyncStatus}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('scenes')}
            className="px-4 py-2.5 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Layers size={14} />
            <span>إدارة المشاهد</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('preview')}
            className="px-4 py-2.5 border border-line-strong hover:border-ink hover:bg-surface text-ink rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Eye size={14} />
            <span>معاينة العميل</span>
          </button>

          <a
            href={embedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2.5 border border-line hover:border-ink hover:bg-surface text-ink-soft rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <ExternalLink size={14} />
            <span>رابط التضمين</span>
          </a>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-line rounded-2xl p-5 space-y-1.5">
          <div className="text-xs font-medium text-ink-muted">المشاهد التفاعلية</div>
          <div className="font-display text-2xl font-bold text-ink tabular-nums">
            {shop.sections.length}
          </div>
          <div className="text-xs text-ink-subtle">صور وباقات مرفوعة</div>
        </div>

        <div className="bg-white border border-line rounded-2xl p-5 space-y-1.5">
          <div className="text-xs font-medium text-ink-muted">النقاط التفاعلية</div>
          <div className="font-display text-2xl font-bold text-ink tabular-nums">
            {totalHotspots}
          </div>
          <div className="text-xs text-ink-subtle tabular-nums">
            {linkedHotspots} نقطة مربوطة بـ SKU أو معرّف
          </div>
        </div>

        <div className="bg-white border border-line rounded-2xl p-5 space-y-1.5">
          <div className="text-xs font-medium text-ink-muted">كتالوج المنتجات</div>
          <div className="font-display text-2xl font-bold text-ink tabular-nums">
            {catalog.length}
          </div>
          <div className="text-xs text-ink-subtle">منتج مستورد للمطابقة</div>
        </div>

        <div className="bg-white border border-line rounded-2xl p-5 space-y-1.5">
          <div className="text-xs font-medium text-ink-muted">جاهزية الإطلاق</div>
          <div className="font-display text-2xl font-bold text-ink tabular-nums">
            {completedSteps} / 3
          </div>
          <div className="text-xs text-ink-subtle">
            {completedSteps === 3 ? 'مكتمل وجاهز للبيع' : 'خطوات الإعداد الموصى بها'}
          </div>
        </div>
      </div>

      {/* Live Storefront Analytics & Conversion Attribution */}
      <div className="bg-white border border-line rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-surface border border-line flex items-center justify-center text-ink">
              <BarChart3 size={16} />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-ink">
                أداء المشاهد ومعدل التحويل (Analytics)
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                تتبع حي للمشاهدات، نقرات النقاط، إضافات السلة، وطلبات الباقة الكاملة
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loadingAnalytics}
            onClick={() => void loadAnalytics()}
            className="px-3 py-1.5 border border-line hover:border-ink hover:bg-surface rounded-xl text-xs font-bold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
          >
            <RefreshCw size={13} className={loadingAnalytics ? 'animate-spin' : ''} />
            <span>تحديث الأرقام</span>
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-xl bg-surface border border-line space-y-1">
              <div className="text-[11px] font-medium text-ink-muted flex items-center gap-1.5">
                <Eye size={13} className="text-ink-subtle" />
                <span>مشاهدات الصور</span>
              </div>
              <div className="font-display text-xl font-bold text-ink tabular-nums">
                {analytics?.totals.views ?? 0}
              </div>
              <div className="text-[11px] text-ink-subtle">ظهور من التضمين والمعاينة</div>
            </div>

            <div className="p-4 rounded-xl bg-surface border border-line space-y-1">
              <div className="text-[11px] font-medium text-ink-muted flex items-center gap-1.5">
                <MousePointerClick size={13} className="text-ink-subtle" />
                <span>نقرات النقاط</span>
              </div>
              <div className="font-display text-xl font-bold text-ink tabular-nums">
                {analytics?.totals.pinClicks ?? 0}
              </div>
              <div className="text-[11px] text-ink-subtle tabular-nums">
                نسبة التفاعل: {analytics?.totals.pinCtr ?? 0}%
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface border border-line space-y-1">
              <div className="text-[11px] font-medium text-ink-muted flex items-center gap-1.5">
                <ShoppingBag size={13} className="text-ink-subtle" />
                <span>إضافات السلة</span>
              </div>
              <div className="font-display text-xl font-bold text-ink tabular-nums">
                {analytics?.totals.addToCarts ?? 0}
              </div>
              <div className="text-[11px] text-ink-subtle tabular-nums">
                منها {analytics?.totals.bundleAdds ?? 0} باقة كاملة · تحويل {analytics?.totals.conversionRate ?? 0}%
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface border border-line space-y-1">
              <div className="text-[11px] font-medium text-ink-muted flex items-center gap-1.5">
                <TrendingUp size={13} className="text-ink-subtle" />
                <span>الإيراد المنسوب للصور</span>
              </div>
              <div className="font-display text-xl font-bold text-ink tabular-nums">
                {analytics?.totals.attributedRevenue ?? 0} {shop.currency}
              </div>
              <div className="text-[11px] text-ink-subtle">إجمالي قيمة الإضافات للسلة</div>
            </div>
          </div>

          {analytics && analytics.totals.views > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Top Performing Scenes */}
              <div className="lg:col-span-6 border border-line rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-surface border-b border-line text-xs font-bold text-ink">
                  أكثر المشاهد تحويلاً
                </div>
                {analytics.topScenes.length === 0 ? (
                  <div className="p-4 text-xs text-ink-muted">لا توجد بيانات مشاهد بعد.</div>
                ) : (
                  <div className="divide-y divide-line">
                    {analytics.topScenes.slice(0, 5).map((sc) => (
                      <div key={sc.sceneId} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-ink truncate">{sc.name}</div>
                          <div className="text-[11px] text-ink-muted tabular-nums">
                            {sc.views} مشاهدة · {sc.pinClicks} نقرة · {sc.bundleAdds} باقة
                          </div>
                        </div>
                        <div className="text-left shrink-0 tabular-nums">
                          <div className="font-bold text-ink">{sc.addToCarts} للسلة</div>
                          <div className="text-[11px] text-ink-subtle">
                            {sc.revenue} {shop.currency}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top Performing Products */}
              <div className="lg:col-span-6 border border-line rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-surface border-b border-line text-xs font-bold text-ink">
                  أكثر المنتجات طلباً من النقاط
                </div>
                {analytics.topProducts.length === 0 ? (
                  <div className="p-4 text-xs text-ink-muted">
                    ستظهر المنتجات الأكثر نقراً وإضافة هنا فور تفاعل المتسوقين.
                  </div>
                ) : (
                  <div className="divide-y divide-line">
                    {analytics.topProducts.slice(0, 5).map((pr) => (
                      <div key={pr.productId} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-ink truncate">{pr.name}</div>
                          <div className="text-[11px] text-ink-muted tabular-nums">
                            {pr.pinClicks} نقرة{pr.sku ? ` · ${pr.sku}` : ''}
                          </div>
                        </div>
                        <div className="text-left shrink-0 tabular-nums">
                          <div className="font-bold text-ink">{pr.addToCarts} قطعة</div>
                          <div className="text-[11px] text-ink-subtle">
                            {pr.revenue} {shop.currency}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-surface border border-dashed border-line-strong flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-ink-muted">
              <span>
                لم تُسجّل تفاعلات زوار لهذا المتجر بعد. جرّب فتح «معاينة العميل» والنقر على نقاط المنتجات لإضافة للسلة وستظهر الأرقام هنا فوراً.
              </span>
              <button
                type="button"
                onClick={() => onNavigate('preview')}
                className="px-3.5 py-2 bg-ink hover:bg-ink-soft text-white rounded-xl font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                جرّب المعاينة الآن
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Checklist + Quick Embed Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Launch Checklist */}
        <div className="lg:col-span-7 bg-white border border-line rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">أساسيات تشغيل المتجر</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                أكمل هذه الخطوات لضمان عمل المزامنة وسلة الشراء على موقعك الخارجي
              </p>
            </div>
            <span className="text-xs font-bold text-ink tabular-nums whitespace-nowrap">
              {completedSteps} من 3
            </span>
          </div>

          <div className="divide-y divide-line">
            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                {hasScenes ? (
                  <CheckCircle2 size={18} className="text-ink shrink-0 mt-0.5" />
                ) : (
                  <Circle size={18} className="text-line-strong shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink">
                    1. إضافة مشهد وتحليل المنتجات بالذكاء الاصطناعي
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    ارفع صورة الرف أو الإطلالة لتوليد إحداثيات المنتجات والأسعار تلقائياً.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('scenes')}
                className="px-3 py-1.5 border border-line hover:border-ink hover:bg-surface rounded-xl text-xs font-bold text-ink inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <span>{hasScenes ? 'إدارة' : 'ابدأ الآن'}</span>
                <ArrowLeft size={13} />
              </button>
            </div>

            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                {hasCatalogOrSku ? (
                  <CheckCircle2 size={18} className="text-ink shrink-0 mt-0.5" />
                ) : (
                  <Circle size={18} className="text-line-strong shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink">
                    2. استيراد الكتالوج وربط رموز SKU ومعرّفات المنصة
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    أضف منتجات شوبيفاي أو سلة أو زد لتوجيه زر «أضف للسلة» لمتجرك مباشرة.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('catalog')}
                className="px-3 py-1.5 border border-line hover:border-ink hover:bg-surface rounded-xl text-xs font-bold text-ink inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Package size={13} />
                <span>الكتالوج</span>
              </button>
            </div>

            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                {hasPublished ? (
                  <CheckCircle2 size={18} className="text-ink shrink-0 mt-0.5" />
                ) : (
                  <Circle size={18} className="text-line-strong shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink">
                    3. تفعيل النشر ولصق كود التضمين في موقعك
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    فعّل النشر العام واضبط الـ Webhook إذا كنت ترغب في إشعارات المزامنة الفورية.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('integrations')}
                className="px-3 py-1.5 border border-line hover:border-ink hover:bg-surface rounded-xl text-xs font-bold text-ink inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Code2 size={13} />
                <span>التكامل</span>
              </button>
            </div>
          </div>
        </div>

        {/* Quick Embed Card */}
        <div className="lg:col-span-5 bg-white border border-line rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-ink">كود التضمين السريع</h2>
              <p className="text-xs text-ink-muted mt-0.5">يعمل داخل Shadow DOM معزول على أي موقع</p>
            </div>
            <button
              type="button"
              onClick={handleCopyEmbed}
              className="px-3 py-1.5 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {copiedEmbed ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedEmbed ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          </div>
          <div className="p-4 space-y-3">
            <pre
              dir="ltr"
              className="bg-ink text-white/90 rounded-xl p-3.5 text-xs font-mono-code overflow-x-auto leading-relaxed"
            >
              {embedSnippet}
            </pre>
            <div className="flex items-center justify-between text-xs text-ink-muted pt-1">
              <span>معرّف المتجر: <span dir="ltr" className="font-mono-code text-ink">{shop.id}</span></span>
              <button
                type="button"
                onClick={() => onNavigate('integrations')}
                className="text-ink font-bold hover:underline whitespace-nowrap cursor-pointer"
              >
                إعدادات المنصة و Webhook
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Scenes Overview Grid */}
      <div className="bg-white border border-line rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-bold text-ink">المشاهد التفاعلية الحالية</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              اضغط على أي مشهد لفتح المحرر وتعديل النقاط أو الأسعار
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('scenes')}
            className="px-3.5 py-2 border border-line-strong hover:border-ink hover:bg-surface text-ink rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Plus size={14} />
            <span>إضافة أو تعديل مشهد</span>
          </button>
        </div>

        {shop.sections.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-bold text-ink">لا توجد مشاهد مضافة في هذا المتجر بعد</p>
            <p className="text-xs text-ink-muted max-w-md mx-auto">
              انتقل إلى محرر المشاهد لرفع صورة متجرك ومسح المنتجات بالذكاء الاصطناعي أو اختيار قالب جاهز.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('scenes')}
              className="px-5 py-2.5 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus size={14} />
              <span>فتح محرر المشاهد</span>
            </button>
          </div>
        ) : (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {shop.sections.map((section, idx) => {
              const imgFailed = Boolean(failedScenes[section.id]);
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => onNavigate('scenes')}
                  className="text-right border border-line hover:border-ink rounded-2xl overflow-hidden bg-surface transition-colors group cursor-pointer"
                >
                  <div className="h-40 bg-ink overflow-hidden relative">
                    {imgFailed || !section.image ? (
                      <div className="w-full h-full flex flex-col items-center justify-center text-white/50 gap-2">
                        <ImageOff size={24} />
                        <span className="text-xs">{section.name}</span>
                      </div>
                    ) : (
                      <img
                        src={section.image}
                        alt={section.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedScenes((prev) => ({ ...prev, [section.id]: true }))
                        }
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    )}
                  </div>
                  <div className="p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink truncate">
                        {section.name}
                      </span>
                      <span className="text-[11px] font-semibold text-ink-subtle tabular-nums shrink-0">
                        #{idx + 1}
                      </span>
                    </div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      {section.products.length} نقطة منتج تفاعلية
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
