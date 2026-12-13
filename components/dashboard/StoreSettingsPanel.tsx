import React, { useState } from 'react';
import { Check, Loader2, Save, Trash2 } from 'lucide-react';
import type { CurrencyCode, DisplayMode, PlatformType, Shop, UserPlan, UserProfile } from '../../types';
import { updateStoreMeta } from '../../services/storeService';

interface StoreSettingsPanelProps {
  shop: Shop;
  profile: UserProfile;
  storesCount: number;
  onShopUpdated: (updated: Shop) => void;
  onDeleteStore: (storeId: string) => Promise<void>;
}

const PLAN_DETAILS: Record<
  UserPlan,
  { label: string; audience: string; storeLimit: string; sceneLimit: string }
> = {
  starter: {
    label: 'Starter · مجانية (0 ج.م / شهرياً)',
    audience: 'للتجربة والانطلاق',
    storeLimit: '1 متجر مرتبط',
    sceneLimit: '3 مشاهد تفاعلية',
  },
  growth: {
    label: 'Growth · 990 ج.م / شهرياً',
    audience: 'للمتاجر النشطة',
    storeLimit: '5 متاجر مرتبطة',
    sceneLimit: '30 مشهداً تفاعلياً',
  },
  enterprise: {
    label: 'Enterprise · 2,990 ج.م / شهرياً',
    audience: 'للمعارض والشركات',
    storeLimit: 'متاجر غير محدودة',
    sceneLimit: 'مشاهد غير محدودة',
  },
};

export const StoreSettingsPanel: React.FC<StoreSettingsPanelProps> = ({
  shop,
  profile,
  storesCount,
  onShopUpdated,
  onDeleteStore,
}) => {
  const [name, setName] = useState(shop.name);
  const [type, setType] = useState(shop.type);
  const [platform, setPlatform] = useState<PlatformType>(shop.platform);
  const [storeDomain, setStoreDomain] = useState(shop.storeDomain);
  const [currency, setCurrency] = useState<CurrencyCode>(shop.currency);
  const [accentColor, setAccentColor] = useState(shop.accentColor || '#111111');
  const [displayMode, setDisplayMode] = useState<DisplayMode>(shop.displayMode || 'masonry');
  const [bundleDiscountPct, setBundleDiscountPct] = useState<number>(
    Math.max(0, Math.min(80, Number(shop.bundleDiscountPct || 0)))
  );
  const [isPublished, setIsPublished] = useState(shop.isPublished);

  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const planInfo = PLAN_DETAILS[profile.plan] || PLAN_DETAILS.starter;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    setMessage('');
    setError('');
    try {
      const cleanName = name.trim();
      const cleanType = type.trim() || 'عام';
      const cleanDiscount = Math.max(0, Math.min(80, Math.round(Number(bundleDiscountPct || 0))));
      const sceneCount = shop.sections.length;
      const productCount = shop.sections.reduce((acc, s) => acc + s.products.length, 0);

      await updateStoreMeta(shop.id, {
        name: cleanName,
        type: cleanType,
        platform,
        storeDomain,
        currency,
        accentColor,
        displayMode,
        bundleDiscountPct: cleanDiscount,
        coverImageUrl: shop.coverImage,
        isPublished,
        sceneCount,
        productCount,
      });

      onShopUpdated({
        ...shop,
        name: cleanName,
        type: cleanType,
        platform,
        storeDomain: storeDomain.trim(),
        currency,
        accentColor,
        displayMode,
        bundleDiscountPct: cleanDiscount,
        isPublished,
        sceneCount,
        productCount,
      });
      setMessage('تم حفظ إعدادات المتجر بنجاح.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await onDeleteStore(shop.id);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-extrabold text-ink">إعدادات المتجر والحساب</h2>
        <p className="text-xs text-ink-muted mt-1">
          إدارة الهوية التجارية، نطاق المتجر المرتبط، حافز خصم الباقة، وتفاصيل خطة الحساب.
        </p>
      </div>

      {message && (
        <div className="p-3.5 bg-surface border border-line-strong rounded-xl text-xs font-semibold text-ink flex items-center gap-2">
          <Check size={14} />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-800">
          {error}
        </div>
      )}

      {/* Store Metadata Form */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-line rounded-2xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-line pb-4 flex-wrap gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-ink">بيانات المتجر الأساسية</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              تُستخدم هذه الإعدادات في صفحة المعاينة وعرض النقاط داخل موقعك
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-ink-soft cursor-pointer">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="w-4 h-4 accent-ink rounded"
            />
            <span>نشر المتجر للتضمين العام</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">اسم المتجر</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-ink outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">القطاع / النشاط</label>
            <input
              type="text"
              required
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:border-ink outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">المنصة</label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as PlatformType)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white text-slate-900 focus:border-ink outline-none"
            >
              <option value="salla">سلة (Salla)</option>
              <option value="shopify">Shopify</option>
              <option value="zid">زد (Zid)</option>
              <option value="woocommerce">WooCommerce</option>
              <option value="custom">موقع مخصص</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">العملة</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white text-slate-900 focus:border-ink outline-none"
            >
              <option value="SAR">SAR</option>
              <option value="EGP">EGP</option>
              <option value="AED">AED</option>
              <option value="KWD">KWD</option>
              <option value="USD">USD</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">نطاق الموقع</label>
            <input
              type="text"
              dir="ltr"
              value={storeDomain}
              onChange={(e) => setStoreDomain(e.target.value)}
              placeholder="mystore.com"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono-code text-slate-900 focus:border-ink outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">اللون المميز</label>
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              نمط عرض الصور الافتراضي للعملاء والتضمين
            </label>
            <select
              value={displayMode}
              onChange={(e) => setDisplayMode(e.target.value as DisplayMode)}
              className="w-full border border-line-strong rounded-lg px-3 py-2 text-xs bg-white text-ink focus:border-ink outline-none"
            >
              <option value="masonry">معرض متدرج مثل إيكيا (Masonry)</option>
              <option value="grid">شبكة صور منتظمة (Grid)</option>
              <option value="slider">سلايدر أفقي لصفحات المنتجات (Horizontal Slider)</option>
              <option value="spotlight">عرض مشهد واحد عريض (Spotlight)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              خصم تلقائي عند شراء الباقة كاملة (% من 0 إلى 80)
            </label>
            <input
              type="number"
              min={0}
              max={80}
              value={bundleDiscountPct}
              onChange={(e) =>
                setBundleDiscountPct(Math.max(0, Math.min(80, Math.round(Number(e.target.value || 0)))))
              }
              placeholder="مثال: 15"
              className="w-full border border-line-strong rounded-lg px-3 py-2 text-xs font-bold tabular-nums text-ink focus:border-ink outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-line">
          <button
            type="submit"
            disabled={isSaving}
            className="px-5 py-2.5 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer transition-colors"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            <span>حفظ التغييرات</span>
          </button>
        </div>
      </form>

      {/* Account & Plan Details */}
      <div className="bg-white border border-line rounded-2xl p-6 space-y-4">
        <div className="border-b border-line pb-3 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h3 className="text-sm font-extrabold text-ink">حساب التاجر والباقة</h3>
            <p className="text-xs text-ink-muted mt-0.5">{planInfo.audience}</p>
          </div>
          <span className="text-xs font-bold text-ink">{planInfo.label}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-500">صاحب الحساب</div>
            <div className="font-bold text-slate-900 mt-1 truncate">{profile.displayName}</div>
          </div>
          <div>
            <div className="text-slate-500">البريد الإلكتروني</div>
            <div dir="ltr" className="font-mono-code text-slate-900 mt-1 truncate text-right">
              {profile.email}
            </div>
          </div>
          <div>
            <div className="text-slate-500">المتاجر المستخدمة</div>
            <div className="font-bold text-slate-900 mt-1 tabular-nums">
              {storesCount} ({planInfo.storeLimit})
            </div>
          </div>
          <div>
            <div className="text-slate-500">سعة المشاهد</div>
            <div className="font-bold text-slate-900 mt-1 tabular-nums">{planInfo.sceneLimit}</div>
          </div>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="bg-white border border-red-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-extrabold text-red-700">حذف المتجر نهائياً</h3>
          <p className="text-xs text-slate-600 mt-1">
            سيتم حذف المتجر وجميع المشاهد التفاعلية وكتالوج المنتجات المرتبطة به ولا يمكن التراجع عن ذلك.
          </p>
        </div>

        {confirmDelete ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold whitespace-nowrap disabled:opacity-50"
            >
              {isDeleting ? 'جاري الحذف...' : 'نعم، احذف المتجر'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-3 py-2 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 whitespace-nowrap"
            >
              إلغاء
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="px-4 py-2 border border-red-300 hover:bg-red-50 text-red-700 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Trash2 size={14} />
            <span>حذف هذا المتجر</span>
          </button>
        )}
      </div>
    </div>
  );
};
