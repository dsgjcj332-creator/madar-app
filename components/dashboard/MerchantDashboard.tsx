import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Code2,
  Eye,
  Home,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  MailCheck,
  Menu,
  Package,
  Plus,
  Settings,
  Shield,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import { resendVerificationEmail } from '../../services/firebase';
import { DEMO_SHOWCASE_ITEMS } from '../../data/demoScenes';
import { analyzeStoreImage, fileToBase64, uploadSceneImage } from '../../services/geminiService';
import {
  createStore,
  deleteStore,
  getIntegrationConfig,
  listCatalogProducts,
  listMerchantStores,
  sanitizeSceneProduct,
} from '../../services/storeService';
import type {
  CatalogProduct,
  CurrencyCode,
  PlatformType,
  Shop,
  StoreIntegrationConfig,
  StoreSection,
  UserProfile,
  WorkspaceTab,
} from '../../types';
import { BrandMark } from '../common/BrandMark';
import { CatalogSyncPanel } from './CatalogSyncPanel';
import { CustomerView } from '../storefront/CustomerView';
import { IntegrationsHub } from './IntegrationsHub';
import { StoreEditor } from '../editor/StoreEditor';
import { StoreOverview } from './StoreOverview';
import { StoreSettingsPanel } from './StoreSettingsPanel';

interface MerchantDashboardProps {
  profile: UserProfile;
  isAdmin?: boolean;
  emailVerified?: boolean;
  platformName?: string;
  onOpenAdminPanel?: () => void;
  onGoHome: () => void;
  onSignOut: () => Promise<void>;
}

const TAB_TITLES: Record<WorkspaceTab, string> = {
  overview: 'لوحة التحكم الإدارية',
  scenes: 'إدارة المشاهد والنقاط',
  catalog: 'كتالوج المنتجات',
  integrations: 'التكامل والتضمين',
  settings: 'إعدادات المتجر',
  preview: 'معاينة تجربة العميل',
};

const MANAGEMENT_NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
}> = [
  { id: 'overview', label: 'الرئيسية والإحصائيات', icon: LayoutDashboard },
  { id: 'scenes', label: 'المشاهد والنقاط التفاعلية', icon: Layers },
  { id: 'catalog', label: 'كتالوج المنتجات والـ SKU', icon: Package },
  { id: 'integrations', label: 'أكواد التكامل والربط', icon: Code2 },
  { id: 'settings', label: 'إعدادات المتجر', icon: Settings },
];

export const MerchantDashboard: React.FC<MerchantDashboardProps> = ({
  profile,
  isAdmin = false,
  emailVerified = true,
  platformName = 'مدار',
  onOpenAdminPanel,
  onGoHome,
  onSignOut,
}) => {
  const [stores, setStores] = useState<Shop[]>([]);
  const [activeStoreId, setActiveStoreId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [previousTab, setPreviousTab] = useState<WorkspaceTab>('overview');
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [integrationConfig, setIntegrationConfig] = useState<StoreIntegrationConfig | null>(null);
  const [loadingStores, setLoadingStores] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [verifySent, setVerifySent] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [dismissVerifyBanner, setDismissVerifyBanner] = useState(false);
  const logoTapCountRef = useRef(0);
  const logoTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (logoTapTimerRef.current !== null) window.clearTimeout(logoTapTimerRef.current);
    };
  }, []);

  const handleSidebarLogoTap = () => {
    if (!onOpenAdminPanel) return;
    logoTapCountRef.current += 1;
    if (logoTapTimerRef.current !== null) window.clearTimeout(logoTapTimerRef.current);
    if (logoTapCountRef.current >= 5) {
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
      onOpenAdminPanel();
      return;
    }
    logoTapTimerRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
      logoTapTimerRef.current = null;
    }, 2500);
  };

  // Setup / Initialize Store State (Single Store Mode)
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const quickUploadRef = useRef<HTMLInputElement>(null);

  const activeStore = stores[0] || null;

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingStores(true);
      try {
        const list = await listMerchantStores(profile.uid);
        if (!active) return;
        setStores(list);
        if (list.length > 0) {
          setActiveStoreId(list[0].id);
        }
      } finally {
        if (active) setLoadingStores(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profile.uid]);

  useEffect(() => {
    if (!activeStoreId) {
      setCatalog([]);
      setIntegrationConfig(null);
      return;
    }
    let active = true;
    const loadDetails = async () => {
      setLoadingDetails(true);
      try {
        const [cat, cfg] = await Promise.all([
          listCatalogProducts(activeStoreId),
          getIntegrationConfig(activeStoreId, profile.uid),
        ]);
        if (!active) return;
        setCatalog(cat);
        setIntegrationConfig(cfg);
      } finally {
        if (active) setLoadingDetails(false);
      }
    };
    void loadDetails();
    return () => {
      active = false;
    };
  }, [activeStoreId, profile.uid]);

  const navigateTo = (tab: WorkspaceTab) => {
    if (tab !== 'preview') {
      setPreviousTab(tab);
    }
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleInitializeDefaultStore = async (starterTemplateId: string) => {
    setIsCreating(true);
    setCreateError('');
    try {
      const demo = DEMO_SHOWCASE_ITEMS.find((d) => d.id === starterTemplateId) || DEMO_SHOWCASE_ITEMS[0];
      const firstScene: StoreSection = {
        ...demo.section,
        id: `sec_${Date.now()}`,
        orderIndex: 0,
        products: demo.section.products.map((p, idx) =>
          sanitizeSceneProduct({ ...p, id: `prod_${Date.now()}_${idx}` }, idx)
        ),
      };

      const created = await createStore(profile.uid, {
        name: 'متجري الذكي',
        type: 'تجارة إلكترونية وتصميم',
        platform: 'custom',
        storeDomain: 'mystore.com',
        currency: 'EGP',
        accentColor: '#111111',
        displayMode: 'masonry',
        firstScene,
      });

      setStores([created]);
      setActiveStoreId(created.id);
      navigateTo('overview');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'تعذر إعداد المتجر.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleQuickCreateFromUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsCreating(true);
    setCreateError('');
    try {
      const base64 = await fileToBase64(file);
      const analysis = await analyzeStoreImage(base64, {
        currency: 'EGP',
        storeType: 'متجر إلكتروني',
      });
      const imageUrl = await uploadSceneImage(base64);
      const firstScene: StoreSection = {
        id: `sec_${Date.now()}`,
        name: 'القسم الرئيسي',
        summary: analysis.summary,
        image: imageUrl,
        orderIndex: 0,
        products: analysis.products.map((p, idx) => sanitizeSceneProduct(p, idx)),
      };

      const created = await createStore(profile.uid, {
        name: 'متجري الذكي',
        type: 'تجارة إلكترونية',
        platform: 'custom',
        storeDomain: '',
        currency: 'EGP',
        accentColor: '#111111',
        displayMode: 'masonry',
        firstScene,
      });
      setStores([created]);
      setActiveStoreId(created.id);
      navigateTo('overview');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'فشل تحليل الصورة.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteStore = async (storeId: string) => {
    await deleteStore(storeId);
    setStores([]);
    setActiveStoreId('');
    navigateTo('overview');
  };

  if (activeTab === 'preview' && activeStore) {
    return (
      <CustomerView
        shop={activeStore}
        onExit={() => setActiveTab(previousTab)}
      />
    );
  }

  const sidebarBody = (
    <>
      <div className="p-5 space-y-5">
        {/* Merchant Header */}
        <div className="flex items-center justify-between gap-2 border-b border-line pb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div onClick={handleSidebarLogoTap} className="shrink-0 select-none cursor-pointer">
              <BrandMark size={36} variant="dark" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-ink text-sm truncate">لوحة التاجر</div>
              <div className="text-[11px] text-ink-muted flex items-center gap-1 truncate">
                <ShieldCheck size={12} className="text-ink-subtle shrink-0" />
                <span className="truncate">{isAdmin ? 'مدير عام · حساب تاجر' : platformName}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoHome}
            title="العودة للموقع الرئيسي"
            aria-label="العودة للموقع الرئيسي"
            className="w-8 h-8 flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface border border-transparent hover:border-line rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <Home size={16} />
          </button>
        </div>

        {/* Store Brand Card */}
        {activeStore && (
          <div className="bg-surface border border-line rounded-xl p-3.5 space-y-1">
            <div className="text-[11px] font-medium text-ink-subtle">المتجر المُدار حالياً</div>
            <div className="text-xs font-bold text-ink truncate">{activeStore.name}</div>
            <div className="text-[11px] text-ink-muted font-mono-code truncate" dir="ltr">
              {activeStore.storeDomain || activeStore.platform}
            </div>
          </div>
        )}

        {/* Primary Management Navigation */}
        <div className="space-y-1.5">
          <div className="px-1.5 text-[11px] font-semibold text-ink-subtle">إدارة المتجر</div>
          <nav className="space-y-1" aria-label="التنقل في لوحة الإدارة">
            {MANAGEMENT_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const count =
                activeStore && item.id === 'scenes'
                  ? activeStore.sections.length
                  : activeStore && item.id === 'catalog'
                    ? catalog.length
                    : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full min-h-[42px] flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-ink text-white'
                      : 'text-ink-muted hover:bg-surface hover:text-ink'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0 flex items-center">
                      <Icon size={16} />
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {count !== null && (
                    <span
                      className={`text-[11px] tabular-nums font-medium shrink-0 ${
                        isActive ? 'text-white/75' : 'text-ink-subtle'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Live Preview & Access Section */}
        <div className="pt-4 border-t border-line space-y-2">
          <div className="px-1.5 text-[11px] font-semibold text-ink-subtle">المعاينة والوصول</div>

          {activeStore && (
            <button
              type="button"
              onClick={() => navigateTo('preview')}
              className="w-full min-h-[42px] flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold border border-line-strong bg-white hover:border-ink hover:bg-surface text-ink transition-colors whitespace-nowrap cursor-pointer"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Eye size={15} className="shrink-0" />
                <span className="truncate">معاينة العميل الحية</span>
              </span>
              <ArrowUpRight size={14} className="text-ink-subtle shrink-0" />
            </button>
          )}

          {isAdmin && onOpenAdminPanel && (
            <button
              type="button"
              onClick={onOpenAdminPanel}
              className="w-full min-h-[42px] flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-ink text-white hover:bg-ink-soft transition-colors whitespace-nowrap cursor-pointer"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Shield size={15} className="shrink-0" />
                <span className="truncate">لوحة الإدارة العامة</span>
              </span>
              <ArrowUpRight size={14} className="text-white/70 shrink-0" />
            </button>
          )}
        </div>
      </div>

      {/* Account Footer */}
      <div className="p-4 border-t border-line flex items-center justify-between gap-3 bg-surface">
        <div className="flex items-center gap-2.5 min-w-0">
          {profile.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-line shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-ink text-white text-xs font-bold flex items-center justify-center shrink-0">
              {profile.displayName.slice(0, 1)}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink truncate">{profile.displayName}</div>
            <div className="text-[11px] text-ink-subtle truncate">{profile.email}</div>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          title="تسجيل الخروج"
          aria-label="تسجيل الخروج"
          className="w-8 h-8 flex items-center justify-center text-ink-subtle hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0 cursor-pointer"
        >
          <LogOut size={15} />
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-surface text-ink flex flex-col lg:flex-row">
      {/* Desktop Fixed-Width Admin Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:w-72 lg:sticky lg:top-0 lg:h-screen bg-white border-l border-line shrink-0 overflow-y-auto">
        {sidebarBody}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-ink/45 backdrop-blur-sm"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-white border-l border-line flex flex-col justify-between overflow-y-auto shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      )}

      {/* Main Admin Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Admin Top Header */}
        <header className="bg-white border-b border-line px-5 lg:px-8 h-16 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة الجانبية"
              className="p-2 -mr-2 text-ink-muted hover:text-ink hover:bg-surface rounded-lg lg:hidden shrink-0"
            >
              <Menu size={18} />
            </button>

            <div className="flex items-center gap-2 text-xs text-ink-subtle min-w-0 truncate">
              <span className="shrink-0 font-bold text-ink-soft">لوحة الإدارة</span>
              {activeStore && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="font-bold text-ink truncate">{activeStore.name}</span>
                  <span aria-hidden="true" className="hidden sm:inline">/</span>
                  <span className="text-ink font-semibold truncate hidden sm:inline">
                    {TAB_TITLES[activeTab]}
                  </span>
                </>
              )}
            </div>
          </div>

          {activeStore ? (
            <div className="flex items-center gap-3 shrink-0">
              <span
                className={`px-3 py-1 text-xs font-semibold rounded-lg border ${
                  activeStore.isPublished
                    ? 'bg-white text-ink border-ink'
                    : 'bg-surface text-ink-muted border-line'
                }`}
              >
                {activeStore.isPublished ? 'منشور ومباشر' : 'مسودة خاصة'}
              </span>

              <button
                type="button"
                onClick={() => navigateTo('preview')}
                className="px-4 py-2 bg-ink hover:bg-ink-soft text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Eye size={14} />
                <span>معاينة حية للعملاء</span>
              </button>
            </div>
          ) : (
            <div className="text-xs text-ink-muted">جاري إعداد المتجر...</div>
          )}
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-5 lg:p-8 max-w-7xl w-full mx-auto">
          {!emailVerified && !dismissVerifyBanner && (
            <div className="mb-5 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <MailCheck size={16} className="text-amber-700 shrink-0" />
                <span>
                  {verifySent
                    ? 'تم إرسال رابط التفعيل إلى بريدك الإلكتروني. افحص صندوق الوارد أو الرسائل غير المرغوبة.'
                    : 'يرجى تأكيد بريدك الإلكتروني لتأمين حسابك وإتاحة استعادة كلمة المرور بسلاسة.'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {!verifySent && (
                  <button
                    type="button"
                    disabled={sendingVerify}
                    onClick={() => {
                      setSendingVerify(true);
                      void resendVerificationEmail()
                        .then(() => setVerifySent(true))
                        .catch(() => {})
                        .finally(() => setSendingVerify(false));
                    }}
                    className="px-3 py-1.5 bg-amber-900 text-white rounded-lg font-bold hover:bg-amber-950 disabled:opacity-50 cursor-pointer"
                  >
                    {sendingVerify ? 'جاري الإرسال...' : 'إعادة إرسال الرابط'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDismissVerifyBanner(true)}
                  aria-label="إخفاء"
                  className="p-1 text-amber-700 hover:text-amber-950 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}
          {loadingStores ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-ink-muted text-sm">
              <Loader2 className="animate-spin text-ink" size={28} />
              <span>جاري تهيئة لوحة التحكم الإدارية...</span>
            </div>
          ) : !activeStore ? (
            <div className="bg-white border border-line rounded-3xl p-10 max-w-2xl mx-auto text-center space-y-6 my-8 shadow-lg shadow-ink/5">
              <div className="w-16 h-16 rounded-2xl bg-surface border border-line text-ink flex items-center justify-center mx-auto">
                <Store size={32} />
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-2xl font-extrabold text-ink">أهلاً بك في لوحة الإدارة الذكية</h2>
                <p className="text-sm text-ink-muted leading-relaxed">
                  متجرك الاحترافي جاهز للربط الفوري. اختر قالب عرض جاهز أو ارفع صورة متجرك ليبدأ الذكاء الاصطناعي في تنظيم المنتجات ونقاط الشراء.
                </p>
              </div>

              {createError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-semibold">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => handleInitializeDefaultStore(DEMO_SHOWCASE_ITEMS[0].id)}
                  className="px-6 py-3.5 bg-ink hover:bg-ink-soft text-white rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isCreating && <Loader2 size={16} className="animate-spin" />}
                  <span>ابدأ بقالب إيكيا وتجهيز الغرف</span>
                </button>

                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => quickUploadRef.current?.click()}
                  className="px-5 py-3.5 border border-line-strong hover:border-ink bg-white text-ink rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isCreating && <Loader2 size={16} className="animate-spin" />}
                  <span>رفع صورة متجري بالذكاء الاصطناعي</span>
                </button>
                <input
                  ref={quickUploadRef}
                  type="file"
                  accept="image/*"
                  onChange={handleQuickCreateFromUpload}
                  className="hidden"
                />
              </div>
            </div>
          ) : loadingDetails || !integrationConfig ? (
            <div className="py-20 flex items-center justify-center gap-2 text-ink-muted text-sm">
              <Loader2 className="animate-spin text-ink" size={20} />
              <span>جاري تحميل بيانات لوحة الإدارة...</span>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <StoreOverview
                  shop={activeStore}
                  catalog={catalog}
                  config={integrationConfig}
                  onNavigate={navigateTo}
                />
              )}

              {activeTab === 'scenes' && (
                <StoreEditor
                  key={activeStore.id}
                  shop={activeStore}
                  catalog={catalog}
                  integrationConfig={integrationConfig}
                  onShopSaved={(updated) =>
                    setStores([updated])
                  }
                  onConfigUpdated={setIntegrationConfig}
                  onOpenPreview={() => navigateTo('preview')}
                />
              )}

              {activeTab === 'catalog' && (
                <CatalogSyncPanel
                  key={`cat_${activeStore.id}`}
                  storeId={activeStore.id}
                  ownerId={profile.uid}
                  currency={activeStore.currency}
                  storeDomain={activeStore.storeDomain}
                  catalog={catalog}
                  onCatalogChange={setCatalog}
                />
              )}

              {activeTab === 'integrations' && (
                <IntegrationsHub
                  key={`int_${activeStore.id}`}
                  shop={activeStore}
                  config={integrationConfig}
                  onShopUpdated={(updated) =>
                    setStores([updated])
                  }
                  onConfigUpdated={setIntegrationConfig}
                />
              )}

              {activeTab === 'settings' && (
                <StoreSettingsPanel
                  key={`set_${activeStore.id}`}
                  shop={activeStore}
                  profile={profile}
                  storesCount={stores.length}
                  onShopUpdated={(updated) =>
                    setStores([updated])
                  }
                  onDeleteStore={handleDeleteStore}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
