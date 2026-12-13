import React from 'react';
import { Globe, Layers, Store, Tag, Users, Wallet } from 'lucide-react';
import type { AdminTab, PlatformConfig, PlatformType, UserPlan } from '../../types';
import { PLAN_LABELS, PLATFORM_LABELS } from './adminConstants';

export interface AdminOverviewMetrics {
  totalStores: number;
  publishedStores: number;
  draftStores: number;
  totalUsers: number;
  adminCount: number;
  estimatedMrr: number;
  totalScenes: number;
  totalProducts: number;
  planCounts: Record<UserPlan, number>;
  platformCounts: Record<PlatformType, number>;
}

interface AdminOverviewTabProps {
  metrics: AdminOverviewMetrics;
  platformConfig: PlatformConfig;
  onOpenPlatformTab: (tab: AdminTab) => void;
}

export const AdminOverviewTab: React.FC<AdminOverviewTabProps> = ({
  metrics,
  platformConfig,
  onOpenPlatformTab,
}) => {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-500">إجمالي المتاجر</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {metrics.totalStores}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {metrics.publishedStores} منشور · {metrics.draftStores} مسودة
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center">
            <Store size={19} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-500">الحسابات المسجّلة</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {metrics.totalUsers}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              منهم {metrics.adminCount} مدير عام
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center">
            <Users size={19} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-500">الإيراد الشهري المتوقع</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {metrics.estimatedMrr.toLocaleString('en-US')}{' '}
              <span className="text-xs font-bold text-slate-500">ج.م</span>
            </div>
            <div className="text-[11px] text-slate-500">بحسب الباقات المفعّلة للحسابات</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <Wallet size={19} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-500">المشاهد التفاعلية</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {metrics.totalScenes}
            </div>
            <div className="text-[11px] text-slate-500">إجمالي الصور المرفوعة</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center">
            <Layers size={19} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-500">النقاط والمنتجات المربوطة</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {metrics.totalProducts}
            </div>
            <div className="text-[11px] text-slate-500">عبر جميع المتاجر</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center">
            <Tag size={19} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-500">حالة التسجيل الجديد</div>
            <div className="text-lg font-extrabold text-slate-900">
              {platformConfig.allowRegistrations ? 'مفتوح للجميع' : 'مغلق مؤقتاً'}
            </div>
            <button
              type="button"
              onClick={() => onOpenPlatformTab('platform')}
              className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
            >
              تعديل من إعدادات المنصة
            </button>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center">
            <Globe size={19} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-extrabold text-slate-900">توزيع الحسابات حسب الباقة</h2>
          <div className="space-y-3">
            {(['starter', 'growth', 'enterprise'] as UserPlan[]).map((plan) => {
              const count = metrics.planCounts[plan];
              const pct =
                metrics.totalUsers > 0 ? Math.round((count / metrics.totalUsers) * 100) : 0;
              return (
                <div key={plan} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{PLAN_LABELS[plan]}</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        plan === 'enterprise'
                          ? 'bg-slate-900'
                          : plan === 'growth'
                            ? 'bg-blue-700'
                            : 'bg-slate-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-extrabold text-slate-900">توزيع المتاجر حسب المنصة</h2>
          <div className="space-y-3">
            {(['custom', 'shopify', 'salla', 'zid', 'woocommerce'] as PlatformType[]).map((plat) => {
              const count = metrics.platformCounts[plat];
              const pct =
                metrics.totalStores > 0 ? Math.round((count / metrics.totalStores) * 100) : 0;
              return (
                <div key={plat} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{PLATFORM_LABELS[plat]}</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-800 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
