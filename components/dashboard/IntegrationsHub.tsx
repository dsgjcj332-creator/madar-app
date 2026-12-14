import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Eye, Globe, Loader2, Save, Send, Webhook } from 'lucide-react';
import type { CurrencyCode, DisplayMode, PlatformType, Shop, StoreIntegrationConfig } from '../../types';
import { dispatchWebhookSync } from '../../services/geminiService';
import { saveIntegrationConfig, updateStoreMeta } from '../../services/storeService';

interface IntegrationsHubProps {
  shop: Shop;
  config: StoreIntegrationConfig;
  onShopUpdated: (updated: Shop) => void;
  onConfigUpdated: (updated: StoreIntegrationConfig) => void;
}

const PLATFORM_LABELS: Record<PlatformType, string> = {
  shopify: 'Shopify (شوبيفاي)',
  salla: 'سلة (Salla)',
  zid: 'زد (Zid)',
  woocommerce: 'WooCommerce',
  custom: 'موقع مخصص (HTML / React / Next.js)',
};

export const IntegrationsHub: React.FC<IntegrationsHubProps> = ({
  shop,
  config,
  onShopUpdated,
  onConfigUpdated,
}) => {
  const [platform, setPlatform] = useState<PlatformType>(shop.platform);
  const [storeDomain, setStoreDomain] = useState(shop.storeDomain);
  const [currency, setCurrency] = useState<CurrencyCode>(shop.currency);
  const [accentColor, setAccentColor] = useState(shop.accentColor || '#111111');
  const [displayMode, setDisplayMode] = useState<DisplayMode>(shop.displayMode || 'masonry');
  const [bundleDiscountPct, setBundleDiscountPct] = useState<number>(
    Math.max(0, Math.min(80, Number(shop.bundleDiscountPct || 0)))
  );
  const [columns, setColumns] = useState<number>(3);
  const [themeMode, setThemeMode] = useState<'auto' | 'light' | 'dark'>('auto');
  const [showBreakdown, setShowBreakdown] = useState<boolean>(true);
  const [isPublished, setIsPublished] = useState(shop.isPublished);

  const [webhookUrl, setWebhookUrl] = useState(config.webhookUrl);
  const [webhookSecret, setWebhookSecret] = useState(config.webhookSecret);
  const [platformStoreId, setPlatformStoreId] = useState(config.platformStoreId);
  const [autoSyncOnSave, setAutoSyncOnSave] = useState(config.autoSyncOnSave);

  const [isSaving, setIsSaving] = useState(false);
  const [isTestingWebhook, setIsTestingWebhook] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [apiPreviewJson, setApiPreviewJson] = useState<string | null>(null);
  const [isLoadingApi, setIsLoadingApi] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const publicApiUrl = `${origin}/api/v1/public/stores/${shop.id}`;
  const embedIframeUrl = `${origin}/?embed=${encodeURIComponent(shop.id)}&layout=${displayMode}`;

  const cleanDiscount = Math.max(0, Math.min(80, Math.round(Number(bundleDiscountPct || 0))));
  const discountAttr = cleanDiscount > 0 ? ` data-bundle-discount="${cleanDiscount}"` : '';
  const dataAttrs =
    displayMode === 'spotlight' || displayMode === 'slider'
      ? `data-madar-store="${shop.id}" data-layout="${displayMode}" data-theme="${themeMode}" data-breakdown="${showBreakdown ? 'true' : 'false'}"${discountAttr}`
      : `data-madar-store="${shop.id}" data-layout="${displayMode}" data-columns="${columns}" data-theme="${themeMode}" data-breakdown="${showBreakdown ? 'true' : 'false'}"${discountAttr}`;

  const universalSnippet = `<div ${dataAttrs}></div>\n<script src="${origin}/widget.js" async></script>`;

  const getPlatformSnippet = (): string => {
    if (platform === 'shopify') {
      return `{% comment %} ضعه داخل Custom Liquid Section في ثيم Shopify {% endcomment %}\n<div ${dataAttrs}></div>\n<script src="${origin}/widget.js" async></script>\n<!-- يتطابق تلقائياً مع خط ولون ثيم Shopify ويُرسل القطع أو المجموعة كاملة إلى /cart/add.js مع تحديث درج السلة -->`;
    }
    if (platform === 'salla') {
      return `<!-- ضع الكود في إعدادات متجر سلة > الأكواد المخصصة أو داخل صفحة المنتج/المعرض -->\n<div ${dataAttrs}></div>\n<script src="${origin}/widget.js" async></script>\n<!-- يتكامل تلقائياً مع salla.cart.addItem ويُحدّث عداد وسلة سلة مباشرة -->`;
    }
    if (platform === 'zid') {
      return `<!-- ضع الكود في تخصيص القالب > أكواد HTML مخصصة في زد -->\n<div ${dataAttrs}></div>\n<script src="${origin}/widget.js" async></script>\n<!-- يتكامل مباشرة مع zid.store.cart.addProduct -->`;
    }
    if (platform === 'woocommerce') {
      return `<!-- أضفه في Custom HTML Block داخل ووردبريس / ووكومرس -->\n<div ${dataAttrs}></div>\n<script src="${origin}/widget.js" async></script>\n<!-- يدعم WC Store API و Ajax Cart مع تحديث السلة المصغّرة تلقائياً -->`;
    }
    return universalSnippet;
  };

  const iframeSnippet = `<iframe\n  src="${embedIframeUrl}"\n  title="${shop.name}"\n  style="width:100%;height:680px;border:0;border-radius:12px;overflow:hidden;"\n  loading="lazy"\n  allowfullscreen\n></iframe>`;

  const customCartBridgeSnippet = `<script>\n  // 1) استقبال إضافة منتج واحد بالمقاس واللون المختارين\n  window.addEventListener('madar:add-to-cart', async (event) => {\n    const { product } = event.detail;\n    await fetch('/api/cart/add', {\n      method: 'POST',\n      headers: { 'Content-Type': 'application/json' },\n      body: JSON.stringify({\n        productId: product.externalProductId || product.id,\n        sku: product.sku,\n        size: product.selectedSize,\n        color: product.selectedColor?.name,\n        price: product.price,\n        quantity: product.quantity || 1,\n      }),\n    });\n  });\n\n  // 2) استقبال زر «أضف المجموعة كاملة للسلة» دفعة واحدة\n  window.addEventListener('madar:add-bundle', async (event) => {\n    const { products, total } = event.detail;\n    console.log('Bundle items:', products, 'Total:', total);\n  });\n</script>`;

  const copyCode = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setStatusMessage('');
    try {
      await updateStoreMeta(shop.id, {
        name: shop.name,
        type: shop.type,
        platform,
        storeDomain,
        currency,
        accentColor,
        displayMode,
        bundleDiscountPct: cleanDiscount,
        coverImageUrl: shop.coverImage,
        isPublished,
        sceneCount: shop.sections.length,
        productCount: shop.sections.reduce((acc, s) => acc + s.products.length, 0),
      });

      await saveIntegrationConfig(shop.id, shop.ownerId, {
        webhookUrl,
        webhookSecret,
        autoSyncOnSave,
        platformStoreId,
        lastSyncAt: config.lastSyncAt,
        lastSyncStatus: config.lastSyncStatus,
      });

      onShopUpdated({
        ...shop,
        platform,
        storeDomain,
        currency,
        accentColor,
        displayMode,
        bundleDiscountPct: cleanDiscount,
        isPublished,
      });
      onConfigUpdated({
        ...config,
        webhookUrl,
        webhookSecret,
        autoSyncOnSave,
        platformStoreId,
      });
      setStatusMessage('تم حفظ إعدادات الربط والمزامنة بنجاح.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    setIsTestingWebhook(true);
    setStatusMessage('');
    try {
      const result = await dispatchWebhookSync({
        storeId: shop.id,
        webhookUrl,
        webhookSecret,
        event: 'store.synced',
        payload: {
          storeId: shop.id,
          name: shop.name,
          platform,
          scenes: shop.sections,
        },
      });
      const summary = result.delivered
        ? `نجاح (${result.statusCode}) · ${result.latencyMs}ms`
        : `استجابة (${result.statusCode}) · ${result.latencyMs}ms`;

      await saveIntegrationConfig(shop.id, shop.ownerId, {
        webhookUrl,
        webhookSecret,
        autoSyncOnSave,
        platformStoreId,
        lastSyncAt: result.timestamp,
        lastSyncStatus: summary,
      });

      onConfigUpdated({
        ...config,
        webhookUrl,
        webhookSecret,
        autoSyncOnSave,
        platformStoreId,
        lastSyncAt: result.timestamp,
        lastSyncStatus: summary,
      });
      setStatusMessage(`تم إرسال حدث المزامنة: ${summary}`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'فشل إرسال اختبار المزامنة.');
    } finally {
      setIsTestingWebhook(false);
    }
  };

  const handlePreviewPublicApi = async () => {
    setIsLoadingApi(true);
    setApiPreviewJson(null);
    try {
      const resp = await fetch(publicApiUrl);
      const data = await resp.json();
      setApiPreviewJson(JSON.stringify(data, null, 2));
    } catch {
      setApiPreviewJson('تعذر قراءة الاستجابة حالياً.');
    } finally {
      setIsLoadingApi(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">التكامل والربط مع المواقع والمنصات</h2>
          <p className="text-xs text-slate-500 mt-1">
            انسخ كود التضمين لمرة واحدة، وأي منتج أو سعر تعدّله هنا يتزامن تلقائياً مع متجرك الخارجي.
          </p>
        </div>

        <a
          href={embedIframeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="px-4 py-2 border border-slate-300 hover:bg-white rounded-lg text-xs font-bold text-slate-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <ExternalLink size={14} />
          <span>فتح صفحة التضمين</span>
        </a>
      </div>

      {statusMessage && (
        <div className="p-3.5 bg-surface border border-line-strong rounded-xl text-xs font-semibold text-ink">
          {statusMessage}
        </div>
      )}

      {/* Platform & Publishing Form */}
      <form onSubmit={handleSaveAll} className="bg-white border border-line rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-line pb-4">
          <div className="flex items-center gap-2 font-bold text-sm text-ink">
            <Globe size={16} className="text-ink" />
            <span>إعدادات المنصة المرتبطة</span>
          </div>
          <label className="inline-flex items-center gap-2.5 cursor-pointer text-xs font-bold text-ink-soft">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="w-4 h-4 accent-ink rounded"
            />
            <span>نشر المتجر للتضمين العام (مفعّل للمواقع الخارجية)</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">المنصة المستهدفة</label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as PlatformType)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 bg-white focus:border-ink outline-none"
            >
              {Object.entries(PLATFORM_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">نطاق الموقع / المتجر</label>
            <input
              type="text"
              dir="ltr"
              value={storeDomain}
              onChange={(e) => setStoreDomain(e.target.value)}
              placeholder="mystore.salla.sa"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono-code text-slate-900 focus:border-ink outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">العملة</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 bg-white focus:border-ink outline-none"
            >
              <option value="EGP">جنيه مصري (EGP)</option>
              <option value="SAR">ريال سعودي (SAR)</option>
              <option value="AED">درهم إماراتي (AED)</option>
              <option value="KWD">دينار كويتي (KWD)</option>
              <option value="USD">دولار أمريكي (USD)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">لون الأزرار والهوية</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="w-10 h-9 border border-slate-300 rounded-lg cursor-pointer p-0.5 bg-white"
              />
              <input
                type="text"
                dir="ltr"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value)}
                className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono-code text-slate-900"
              />
            </div>
          </div>
        </div>

        {/* Lookbook Layout, Host Theme Matching, Bundle Discount & Scene Breakdown Controls */}
        <div className="border-t border-line pt-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              نمط عرض الصور في موقع العميل
            </label>
            <select
              value={displayMode}
              onChange={(e) => setDisplayMode(e.target.value as DisplayMode)}
              className="w-full border border-line-strong rounded-lg px-3 py-2 text-xs text-ink bg-white focus:border-ink outline-none"
            >
              <option value="masonry">معرض متدرج مثل إيكيا (Masonry Lookbook — جميع المشاهد متجاورة)</option>
              <option value="grid">شبكة صور متساوية (Grid Gallery)</option>
              <option value="slider">سلايدر أفقي لصفحات المنتجات (Horizontal Slider Carousel)</option>
              <option value="spotlight">مشهد واحد عريض + قائمة مكونات جانبية (Hotspot Split View)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              عدد الأعمدة في سطح المكتب
            </label>
            <select
              value={columns}
              disabled={displayMode === 'spotlight' || displayMode === 'slider'}
              onChange={(e) => setColumns(Number(e.target.value))}
              className="w-full border border-line-strong rounded-lg px-3 py-2 text-xs text-ink bg-white focus:border-ink outline-none disabled:bg-surface"
            >
              <option value={2}>عمودان (2 أعمدة)</option>
              <option value={3}>3 أعمدة (موصى به)</option>
              <option value={4}>4 أعمدة (مثل معرض إيكيا)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              مطابقة ألوان الموقع المستضيف
            </label>
            <select
              value={themeMode}
              onChange={(e) => setThemeMode(e.target.value as 'auto' | 'light' | 'dark')}
              className="w-full border border-line-strong rounded-lg px-3 py-2 text-xs text-ink bg-white focus:border-ink outline-none"
            >
              <option value="auto">تلقائي (يتكيّف مع خط وخلفية الموقع)</option>
              <option value="light">كلاسيكي أبيض (Light)</option>
              <option value="dark">داكن (Dark)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-soft cursor-pointer">
            <input
              type="checkbox"
              checked={showBreakdown}
              onChange={(e) => setShowBreakdown(e.target.checked)}
              className="w-4 h-4 accent-ink rounded"
            />
            <span>إظهار قائمة «مكونات المشهد» مع اختيار المقاس وزر «أضف المجموعة كاملة للسلة»</span>
          </label>

          <div className="flex items-center gap-2">
            <label htmlFor="bundle-discount-pct" className="text-xs font-semibold text-ink-soft whitespace-nowrap">
              حافز خصم الباقة الكاملة (%):
            </label>
            <input
              id="bundle-discount-pct"
              type="number"
              min={0}
              max={80}
              value={bundleDiscountPct}
              onChange={(e) =>
                setBundleDiscountPct(Math.max(0, Math.min(80, Math.round(Number(e.target.value || 0)))))
              }
              className="w-20 border border-line-strong rounded-lg px-2.5 py-1.5 text-xs font-bold text-ink tabular-nums bg-white focus:border-ink outline-none"
            />
          </div>
        </div>

        {/* Webhook Settings */}
        <div className="border-t border-line pt-5 space-y-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2 font-bold text-sm text-ink">
              <Webhook size={16} className="text-ink" />
              <span>المزامنة الفورية عبر Webhook</span>
            </div>
            {config.lastSyncAt && (
              <span className="text-xs text-ink-muted tabular-nums">
                آخر مزامنة: {config.lastSyncStatus}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">رابط Webhook</label>
              <input
                type="url"
                dir="ltr"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://api.yourstore.com/webhooks/madar"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono-code text-slate-900 focus:border-ink outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                مفتاح التوقيع (HMAC Secret)
              </label>
              <input
                type="text"
                dir="ltr"
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                placeholder="whsec_..."
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono-code text-slate-900 focus:border-ink outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                معرّف المتجر بالمنصة (اختياري)
              </label>
              <input
                type="text"
                dir="ltr"
                value={platformStoreId}
                onChange={(e) => setPlatformStoreId(e.target.value)}
                placeholder="store_ext_123"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono-code text-slate-900 focus:border-ink outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSyncOnSave}
                onChange={(e) => setAutoSyncOnSave(e.target.checked)}
                className="w-4 h-4 accent-blue-700 rounded"
              />
              <span>إرسال إشعار Webhook تلقائياً عند كل حفظ للمشاهد</span>
            </label>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={isTestingWebhook || !webhookUrl.trim()}
                onClick={handleTestWebhook}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                {isTestingWebhook ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                <span>اختبار المزامنة الآن</span>
              </button>

              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 bg-ink hover:bg-ink-soft text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>حفظ الإعدادات</span>
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Code Snippets Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200">
              كود التضمين الذكي لـ {PLATFORM_LABELS[platform]}
            </span>
            <button
              type="button"
              onClick={() => copyCode('platform', getPlatformSnippet())}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 rounded text-xs text-slate-200 inline-flex items-center gap-1.5"
            >
              {copiedKey === 'platform' ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedKey === 'platform' ? 'تم النسخ' : 'نسخ الكود'}</span>
            </button>
          </div>
          <pre dir="ltr" className="p-4 text-xs font-mono-code leading-relaxed overflow-x-auto text-slate-300">
            {getPlatformSnippet()}
          </pre>
        </div>

        <div className="bg-slate-900 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200">كود التضمين المباشر (Iframe)</span>
            <button
              type="button"
              onClick={() => copyCode('iframe', iframeSnippet)}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 rounded text-xs text-slate-200 inline-flex items-center gap-1.5"
            >
              {copiedKey === 'iframe' ? <Check size={13} /> : <Copy size={13} />}
              <span>{copiedKey === 'iframe' ? 'تم النسخ' : 'نسخ الكود'}</span>
            </button>
          </div>
          <pre dir="ltr" className="p-4 text-xs font-mono-code leading-relaxed overflow-x-auto text-slate-300">
            {iframeSnippet}
          </pre>
        </div>
      </div>

      {/* Step-by-step Guide for IKEA Lookbook Wall on Client Sites */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-slate-900">
          كيف تجعل المعرض يظهر متدرجاً بنقاط الأسعار مثل إيكيا في موقع العميل؟
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-600 leading-relaxed">
          <div>
            <div className="font-bold text-slate-900 mb-1">1. ارفع عدة صور بمقاسات مختلفة</div>
            من تبويب «المشاهد والنقاط» أضف من 3 إلى 6 صور (طولية وعرضية لغرف أو إطلالات مختلفة) وسيُنشئ النظام النقاط التفاعلية لكل صورة تلقائياً.
          </div>
          <div>
            <div className="font-bold text-slate-900 mb-1">2. اختر نمط Masonry وعدد الأعمدة</div>
            اختر بالأعلى «معرض متدرج مثل إيكيا (Masonry)» وحدد 3 أو 4 أعمدة ثم اضغط «حفظ الإعدادات» ليتم التحديث فوراً في الكود.
          </div>
          <div>
            <div className="font-bold text-slate-900 mb-1">3. الصق الكود داخل أي صفحة</div>
            ضع كود التضمين داخل Custom Liquid في Shopify أو الأكواد المخصصة في سلة/زد أو أي بلوك HTML في ووردبريس/موقع خاص، ويعمل داخل Shadow DOM دون التأثير على تصميم الموقع.
          </div>
        </div>
      </div>

      {/* Custom Site Cart Bridge & Live Sync Notice */}
      <div className="bg-slate-900 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-xs font-bold text-slate-100">
              ربط السلة مع موقعك الخاص (Cart Bridge — HTML / React / PHP / Laravel)
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              أضف هذا المستمع في موقعك ليستقبل كل منتج يضغط عليه العميل داخل الصورة ويضيفه إلى سلتك الخاصة مباشرة
            </div>
          </div>
          <button
            type="button"
            onClick={() => copyCode('bridge', customCartBridgeSnippet)}
            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 rounded text-xs text-slate-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {copiedKey === 'bridge' ? <Check size={13} /> : <Copy size={13} />}
            <span>{copiedKey === 'bridge' ? 'تم النسخ' : 'نسخ الكود'}</span>
          </button>
        </div>
        <pre dir="ltr" className="p-4 text-xs font-mono-code leading-relaxed overflow-x-auto text-slate-300">
          {customCartBridgeSnippet}
        </pre>
      </div>

      {!isPublished && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-semibold">
          تنبيه: المتجر حالياً في وضع «مسودة خاصة». فعّل خيار «نشر المتجر للتضمين العام» بالأعلى ثم اضغط حفظ حتى يتمكن موقعك الخارجي من قراءة الصور والأسعار.
        </div>
      )}

      {/* Live Public REST API */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-slate-900">نقطة مزامنة البيانات العامة (REST API)</div>
            <div className="text-xs text-slate-500 font-mono-code mt-1 break-all" dir="ltr">
              GET {publicApiUrl}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copyCode('api', publicApiUrl)}
              className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              {copiedKey === 'api' ? <Check size={13} /> : <Copy size={13} />}
              <span>نسخ الرابط</span>
            </button>
            <button
              type="button"
              disabled={isLoadingApi}
              onClick={handlePreviewPublicApi}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {isLoadingApi ? <Loader2 size={13} className="animate-spin" /> : <Eye size={13} />}
              <span>معاينة JSON الحي</span>
            </button>
          </div>
        </div>

        {apiPreviewJson && (
          <pre
            dir="ltr"
            className="bg-slate-950 text-slate-200 rounded-lg p-4 text-xs font-mono-code max-h-64 overflow-auto"
          >
            {apiPreviewJson}
          </pre>
        )}
      </div>
    </div>
  );
};
