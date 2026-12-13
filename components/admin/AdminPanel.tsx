import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Home,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  RefreshCw,
  Save,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Store,
  Tag,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  adminDeleteStore,
  adminLoadStoreWithScenes,
  adminToggleStorePublish,
  listAllStores,
  listAllUsers,
  savePlatformConfig,
  updateUserAdminFields,
} from '../../services/adminService';
import {
  ADMIN_USERNAME,
  FIREBASE_PROJECT_ID,
  isDedicatedAdminEmail,
} from '../../services/firebase';
import type {
  AdminTab,
  AdminUserRecord,
  PlatformConfig,
  PlatformType,
  Shop,
  UserPlan,
  UserProfile,
  UserRole,
} from '../../types';
import { StoreViewer } from '../viewer/StoreViewer';
import { ADMIN_NAV_ITEMS, PLAN_LABELS, PLAN_PRICES_EGP, PLATFORM_LABELS } from './adminConstants';
import { AdminOverviewTab } from './AdminOverviewTab';
import { AdminPlatformTab } from './AdminPlatformTab';

interface AdminPanelProps {
  profile: UserProfile;
  platformConfig: PlatformConfig;
  onPlatformConfigSaved: (next: PlatformConfig) => void;
  onOpenMerchantDashboard: () => void;
  onGoHome: () => void;
  onSignOut: () => Promise<void>;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  profile,
  platformConfig,
  onPlatformConfigSaved,
  onOpenMerchantDashboard,
  onGoHome,
  onSignOut,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [stores, setStores] = useState<Shop[]>([]);

  // Stores filters
  const [storeSearch, setStoreSearch] = useState('');
  const [storeStatusFilter, setStoreStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [storePlatformFilter, setStorePlatformFilter] = useState<'all' | PlatformType>('all');
  const [busyStoreId, setBusyStoreId] = useState('');
  const [confirmDeleteStore, setConfirmDeleteStore] = useState<Shop | null>(null);

  // Store preview modal
  const [previewStore, setPreviewStore] = useState<Shop | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  // Users filters
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [userPlanFilter, setUserPlanFilter] = useState<'all' | UserPlan>('all');
  const [busyUserId, setBusyUserId] = useState('');

  // Platform settings form
  const [configDraft, setConfigDraft] = useState<PlatformConfig>(platformConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    setConfigDraft(platformConfig);
  }, [platformConfig]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? '' : curr));
    }, 3000);
  };

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const [allUsers, allStores] = await Promise.all([listAllUsers(), listAllStores()]);
      setUsers(allUsers);
      setStores(allStores);
    } catch (err) {
      setError(
        err instanceof Error
          ? 'تعذر تحميل بيانات الإدارة العامة. تأكد من تسجيل الدخول بحساب مدير عام ومن نشر قواعد Firestore.'
          : 'حدث خطأ غير متوقع أثناء تحميل البيانات.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const userById = useMemo(() => {
    const map = new Map<string, AdminUserRecord>();
    for (const u of users) map.set(u.uid, u);
    return map;
  }, [users]);

  const storeCountByOwner = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of stores) {
      map.set(s.ownerId, (map.get(s.ownerId) || 0) + 1);
    }
    return map;
  }, [stores]);

  const metrics = useMemo(() => {
    const publishedStores = stores.filter((s) => s.isPublished).length;
    const totalScenes = stores.reduce((sum, s) => sum + (s.sceneCount || 0), 0);
    const totalProducts = stores.reduce((sum, s) => sum + (s.productCount || 0), 0);
    const planCounts: Record<UserPlan, number> = { starter: 0, growth: 0, enterprise: 0 };
    for (const u of users) {
      planCounts[u.plan] = (planCounts[u.plan] || 0) + 1;
    }
    const estimatedMrr =
      planCounts.starter * PLAN_PRICES_EGP.starter +
      planCounts.growth * PLAN_PRICES_EGP.growth +
      planCounts.enterprise * PLAN_PRICES_EGP.enterprise;

    const platformCounts: Record<PlatformType, number> = {
      custom: 0,
      shopify: 0,
      salla: 0,
      zid: 0,
      woocommerce: 0,
    };
    for (const s of stores) {
      platformCounts[s.platform] = (platformCounts[s.platform] || 0) + 1;
    }

    return {
      totalStores: stores.length,
      publishedStores,
      draftStores: stores.length - publishedStores,
      totalUsers: users.length,
      adminCount: users.filter((u) => u.role === 'admin').length,
      totalScenes,
      totalProducts,
      estimatedMrr,
      planCounts,
      platformCounts,
    };
  }, [stores, users]);

  const filteredStores = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    return stores.filter((s) => {
      if (storeStatusFilter === 'published' && !s.isPublished) return false;
      if (storeStatusFilter === 'draft' && s.isPublished) return false;
      if (storePlatformFilter !== 'all' && s.platform !== storePlatformFilter) return false;
      if (!q) return true;
      const owner = userById.get(s.ownerId);
      return (
        s.name.toLowerCase().includes(q) ||
        s.storeDomain.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (owner?.email || '').toLowerCase().includes(q) ||
        (owner?.displayName || '').toLowerCase().includes(q)
      );
    });
  }, [stores, storeSearch, storeStatusFilter, storePlatformFilter, userById]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (userPlanFilter !== 'all' && u.plan !== userPlanFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userRoleFilter, userPlanFilter]);

  const handleTogglePublish = async (store: Shop) => {
    setBusyStoreId(store.id);
    try {
      const next = !store.isPublished;
      await adminToggleStorePublish(store.id, next);
      setStores((prev) => prev.map((s) => (s.id === store.id ? { ...s, isPublished: next } : s)));
      showToast(next ? `تم نشر متجر «${store.name}»` : `تم تحويل متجر «${store.name}» إلى مسودة`);
    } catch {
      setError('تعذر تحديث حالة نشر المتجر.');
    } finally {
      setBusyStoreId('');
    }
  };

  const handlePreviewStore = async (store: Shop) => {
    setLoadingPreview(true);
    try {
      const loaded = await adminLoadStoreWithScenes(store);
      setPreviewStore(loaded);
    } catch {
      setError('تعذر تحميل مشاهد المتجر للمعاينة.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmDeleteStore = async () => {
    if (!confirmDeleteStore) return;
    const target = confirmDeleteStore;
    setBusyStoreId(target.id);
    try {
      await adminDeleteStore(target.id);
      setStores((prev) => prev.filter((s) => s.id !== target.id));
      setConfirmDeleteStore(null);
      showToast(`تم حذف متجر «${target.name}» نهائياً`);
    } catch {
      setError('تعذر حذف المتجر. حاول مرة أخرى.');
    } finally {
      setBusyStoreId('');
    }
  };

  const handleUpdateUser = async (
    target: AdminUserRecord,
    updates: { plan?: UserPlan; role?: UserRole }
  ) => {
    setBusyUserId(target.uid);
    try {
      await updateUserAdminFields(target.uid, updates);
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, ...updates } : u))
      );
      showToast(`تم تحديث بيانات «${target.displayName}»`);
    } catch {
      setError('تعذر تحديث صلاحيات أو باقة المستخدم.');
    } finally {
      setBusyUserId('');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setError('');
    try {
      const saved = await savePlatformConfig(configDraft);
      onPlatformConfigSaved(saved);
      showToast('تم حفظ إعدادات المنصة العامة بنجاح');
    } catch {
      setError('تعذر حفظ إعدادات المنصة.');
    } finally {
      setSavingConfig(false);
    }
  };

  const formatDate = (d?: Date | null) => {
    if (!d) return '—';
    try {
      return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
      return '—';
    }
  };

  const sidebarContent = (
    <>
      <div className="p-5 space-y-6">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-line">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-ink text-white flex items-center justify-center shrink-0">
              <ShieldCheck size={19} />
            </div>
            <div>
              <div className="font-display text-sm font-bold text-ink">الإدارة العامة</div>
              <div className="text-[11px] text-ink-muted">منصة {platformConfig.platformName}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-1.5 text-ink-muted hover:text-ink lg:hidden cursor-pointer"
            aria-label="إغلاق القائمة"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="px-1.5 text-[11px] font-semibold text-ink-subtle">أقسام الإدارة</div>
          <nav className="space-y-1" aria-label="أقسام الإدارة العامة">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const count =
                !loading && item.id === 'stores'
                  ? stores.length
                  : !loading && item.id === 'users'
                    ? users.length
                    : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full min-h-[42px] flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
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
                        active ? 'text-white/75' : 'text-ink-subtle'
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

        <div className="pt-4 border-t border-line space-y-1.5">
          <div className="px-1.5 text-[11px] font-semibold text-ink-subtle">التنقل السريع</div>
          {!isDedicatedAdminEmail(profile.email) && (
            <button
              type="button"
              onClick={onOpenMerchantDashboard}
              className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-ink-muted hover:bg-surface hover:text-ink transition-colors whitespace-nowrap cursor-pointer"
            >
              <Store size={15} className="shrink-0" />
              <span className="truncate">الانتقال إلى لوحة متجري</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoHome}
            className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-ink-muted hover:bg-surface hover:text-ink transition-colors whitespace-nowrap cursor-pointer"
          >
            <Home size={15} className="shrink-0" />
            <span className="truncate">عرض الصفحة الرئيسية</span>
          </button>
        </div>
      </div>

      <div className="p-4 border-t border-line bg-surface flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-xs font-bold text-ink truncate">{profile.displayName}</div>
          <div className="text-[11px] text-ink-subtle truncate font-mono-code">
            {isDedicatedAdminEmail(profile.email) ? ADMIN_USERNAME : profile.email}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onSignOut()}
          title="تسجيل الخروج"
          aria-label="تسجيل الخروج"
          className="p-2 text-ink-subtle hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0 cursor-pointer"
        >
          <LogOut size={15} />
        </button>
      </div>
    </>
  );

  return (
    <div dir="rtl" className="min-h-screen bg-surface text-ink flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:w-[272px] lg:sticky lg:top-0 lg:h-screen bg-white border-l border-line text-ink shrink-0 overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-ink/40 backdrop-blur-xs"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-white border-l border-line text-ink flex flex-col justify-between overflow-y-auto shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-line px-5 lg:px-8 h-16 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة"
              className="p-2 -mr-2 text-ink-muted hover:text-ink hover:bg-surface rounded-lg lg:hidden cursor-pointer"
            >
              <Menu size={18} />
            </button>
            <h1 className="font-display text-sm sm:text-base font-bold text-ink truncate">
              {ADMIN_NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => void loadData(true)}
            className="px-3.5 py-2 text-xs font-bold text-ink bg-surface border border-line hover:border-ink rounded-xl inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>تحديث البيانات</span>
          </button>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {toast && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              <span>{toast}</span>
            </div>
          )}

          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError('')}
                className="text-red-500 hover:text-red-800 cursor-pointer"
                aria-label="إغلاق التنبيه"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-500 text-sm">
              <Loader2 size={26} className="animate-spin text-brand-600" />
              <span>جاري تحميل بيانات المنصة...</span>
            </div>
          ) : (
            <>
              {/* OVERVIEW TAB */}
              {activeTab === 'overview' && (
                <AdminOverviewTab
                  metrics={metrics}
                  platformConfig={platformConfig}
                  onOpenPlatformTab={setActiveTab}
                />
              )}

              {/* STORES TAB */}
              {activeTab === 'stores' && (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                    <div className="relative flex-1 max-w-md">
                      <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={storeSearch}
                        onChange={(e) => setStoreSearch(e.target.value)}
                        placeholder="ابحث باسم المتجر أو الدومين أو بريد التاجر..."
                        className="w-full pr-9 pl-3 py-2 text-xs bg-canvas border border-line rounded-xl focus:bg-white focus:outline-none focus:border-brand-600"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={storeStatusFilter}
                        onChange={(e) => setStoreStatusFilter(e.target.value as 'all' | 'published' | 'draft')}
                        className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
                      >
                        <option value="all">كل الحالات</option>
                        <option value="published">منشور فقط</option>
                        <option value="draft">مسودة فقط</option>
                      </select>
                      <select
                        value={storePlatformFilter}
                        onChange={(e) => setStorePlatformFilter(e.target.value as 'all' | PlatformType)}
                        className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
                      >
                        <option value="all">كل المنصات</option>
                        {Object.entries(PLATFORM_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {filteredStores.length === 0 ? (
                    <div className="py-16 text-center text-xs text-slate-500">
                      لا توجد متاجر مطابقة لمعايير البحث الحالية.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                          <tr>
                            <th className="py-3 px-4">المتجر</th>
                            <th className="py-3 px-4">المالك</th>
                            <th className="py-3 px-4">المنصة</th>
                            <th className="py-3 px-4">المحتوى</th>
                            <th className="py-3 px-4">الحالة</th>
                            <th className="py-3 px-4 text-left">إجراءات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredStores.map((store) => {
                            const owner = userById.get(store.ownerId);
                            const busy = busyStoreId === store.id;
                            return (
                              <tr key={store.id} className="hover:bg-slate-50/70">
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-3">
                                    {store.coverImage ? (
                                      <img
                                        src={store.coverImage}
                                        alt={store.name}
                                        className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                                      />
                                    ) : (
                                      <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                                        <Store size={16} />
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className="font-bold text-slate-900 truncate max-w-[180px]">
                                        {store.name}
                                      </div>
                                      <div className="text-[11px] text-slate-500 font-mono-code truncate max-w-[180px]">
                                        {store.storeDomain || store.id}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-slate-800">
                                    {owner?.displayName || 'مستخدم'}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {owner?.email || store.ownerId}
                                  </div>
                                </td>
                                <td className="py-3 px-4 font-medium text-slate-700">
                                  {PLATFORM_LABELS[store.platform]} · {store.currency}
                                </td>
                                <td className="py-3 px-4 tabular-nums text-slate-700">
                                  {store.sceneCount} مشهد · {store.productCount} منتج
                                </td>
                                <td className="py-3 px-4">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleTogglePublish(store)}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                                      store.isPublished
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                        : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                    }`}
                                  >
                                    {store.isPublished ? <Eye size={12} /> : <EyeOff size={12} />}
                                    <span>{store.isPublished ? 'منشور' : 'مسودة'}</span>
                                  </button>
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={loadingPreview}
                                      onClick={() => void handlePreviewStore(store)}
                                      className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                                    >
                                      معاينة
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setConfirmDeleteStore(store)}
                                      aria-label={`حذف ${store.name}`}
                                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* USERS TAB */}
              {activeTab === 'users' && (
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                    <div className="relative flex-1 max-w-md">
                      <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="ابحث بالاسم أو البريد الإلكتروني..."
                        className="w-full pr-9 pl-3 py-2 text-xs bg-canvas border border-line rounded-xl focus:bg-white focus:outline-none focus:border-brand-600"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={userRoleFilter}
                        onChange={(e) => setUserRoleFilter(e.target.value as 'all' | UserRole)}
                        className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
                      >
                        <option value="all">كل الصلاحيات</option>
                        <option value="admin">مدير عام</option>
                        <option value="merchant">تاجر</option>
                      </select>
                      <select
                        value={userPlanFilter}
                        onChange={(e) => setUserPlanFilter(e.target.value as 'all' | UserPlan)}
                        className="px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl"
                      >
                        <option value="all">كل الباقات</option>
                        <option value="starter">Starter</option>
                        <option value="growth">Growth</option>
                        <option value="enterprise">Enterprise</option>
                      </select>
                    </div>
                  </div>

                  {filteredUsers.length === 0 ? (
                    <div className="py-16 text-center text-xs text-slate-500">
                      لا توجد حسابات مطابقة لمعايير البحث الحالية.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                          <tr>
                            <th className="py-3 px-4">المستخدم</th>
                            <th className="py-3 px-4">طريقة الدخول</th>
                            <th className="py-3 px-4">المتاجر</th>
                            <th className="py-3 px-4">تاريخ التسجيل</th>
                            <th className="py-3 px-4">الباقة</th>
                            <th className="py-3 px-4">الصلاحية</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredUsers.map((u) => {
                            const isSelf = u.uid === profile.uid;
                            const isPrimaryOwner = isDedicatedAdminEmail(u.email);
                            const busy = busyUserId === u.uid;
                            return (
                              <tr key={u.uid} className="hover:bg-slate-50/70">
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-2.5">
                                    {u.photoURL ? (
                                      <img
                                        src={u.photoURL}
                                        alt={u.displayName}
                                        referrerPolicy="no-referrer"
                                        className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                                      />
                                    ) : (
                                      <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                                        {u.displayName.slice(0, 1)}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className="font-bold text-slate-900 truncate max-w-[180px]">
                                        {u.displayName} {isSelf ? '(أنت)' : ''}
                                      </div>
                                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                        {u.email}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-slate-600 font-medium">
                                  {u.provider === 'google.com' ? 'Google' : 'بريد وكلمة مرور'}
                                </td>
                                <td className="py-3 px-4 tabular-nums font-bold text-slate-800">
                                  {storeCountByOwner.get(u.uid) || 0}
                                </td>
                                <td className="py-3 px-4 text-slate-500">{formatDate(u.createdAt)}</td>
                                <td className="py-3 px-4">
                                  <select
                                    disabled={busy}
                                    value={u.plan}
                                    onChange={(e) =>
                                      void handleUpdateUser(u, { plan: e.target.value as UserPlan })
                                    }
                                    className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg disabled:opacity-50"
                                  >
                                    <option value="starter">Starter (0 ج.م)</option>
                                    <option value="growth">Growth (990 ج.م)</option>
                                    <option value="enterprise">Enterprise (2,990 ج.م)</option>
                                  </select>
                                </td>
                                <td className="py-3 px-4">
                                  <button
                                    type="button"
                                    disabled={busy || isSelf || isPrimaryOwner}
                                    onClick={() =>
                                      void handleUpdateUser(u, {
                                        role: u.role === 'admin' ? 'merchant' : 'admin',
                                      })
                                    }
                                    title={
                                      isPrimaryOwner || isSelf
                                        ? 'لا يمكن إزالة صلاحية المدير الأساسي أو حسابك الحالي'
                                        : 'تبديل الصلاحية'
                                    }
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed ${
                                      u.role === 'admin'
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    <Shield size={12} />
                                    <span>{u.role === 'admin' ? 'مدير عام' : 'تاجر'}</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* PLATFORM CONFIG TAB */}
              {activeTab === 'platform' && (
                <AdminPlatformTab
                  configDraft={configDraft}
                  savingConfig={savingConfig}
                  onChange={setConfigDraft}
                  onSubmit={handleSaveConfig}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Store Preview Modal */}
      {previewStore && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewStore(null);
          }}
        >
          <div className="w-full max-w-5xl bg-white rounded-2xl overflow-hidden border border-slate-200 shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-slate-900">{previewStore.name}</div>
                <div className="text-[11px] text-slate-500">
                  {PLATFORM_LABELS[previewStore.platform]} · {previewStore.sections.length} مشاهد
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewStore(null)}
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                aria-label="إغلاق المعاينة"
              >
                <X size={18} />
              </button>
            </div>
            <div className="h-[68vh] bg-slate-900">
              {previewStore.sections.length > 0 ? (
                <StoreViewer
                  sections={previewStore.sections}
                  currency={previewStore.currency}
                  accentColor={previewStore.accentColor}
                  onAddToCart={() => showToast('وضع معاينة الإدارة — لن يُضاف المنتج لسلة حقيقية')}
                  compact
                />
              ) : (
                <div className="h-full flex items-center justify-center text-slate-300 text-sm">
                  لا توجد مشاهد مضافة في هذا المتجر بعد.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteStore && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busyStoreId) setConfirmDeleteStore(null);
          }}
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-extrabold text-slate-900">تأكيد حذف المتجر</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              هل أنت متأكد من حذف متجر <strong className="text-slate-900">«{confirmDeleteStore.name}»</strong>؟ سيتم حذف جميع المشاهد والنقاط والكتالوج المرتبط به نهائياً ولا يمكن التراجع عن ذلك.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={Boolean(busyStoreId)}
                onClick={() => setConfirmDeleteStore(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={Boolean(busyStoreId)}
                onClick={() => void handleConfirmDeleteStore()}
                className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {busyStoreId && <Loader2 size={13} className="animate-spin" />}
                <span>حذف نهائياً</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
