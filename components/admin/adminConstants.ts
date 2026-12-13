import type React from 'react';
import { LayoutDashboard, Settings, Store, Users } from 'lucide-react';
import type { AdminTab, PlatformType, UserPlan } from '../../types';

export const PLAN_PRICES_EGP: Record<UserPlan, number> = {
  starter: 0,
  growth: 990,
  enterprise: 2990,
};

export const PLAN_LABELS: Record<UserPlan, string> = {
  starter: 'Starter (مجانية)',
  growth: 'Growth (990 ج.م)',
  enterprise: 'Enterprise (2,990 ج.م)',
};

export const PLATFORM_LABELS: Record<PlatformType, string> = {
  custom: 'موقع خاص',
  shopify: 'Shopify',
  salla: 'سلة',
  zid: 'زد',
  woocommerce: 'WooCommerce',
};

export const ADMIN_NAV_ITEMS: Array<{
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ size?: number }>;
}> = [
  { id: 'overview', label: 'نظرة عامة وإحصائيات', icon: LayoutDashboard },
  { id: 'stores', label: 'إدارة المتاجر', icon: Store },
  { id: 'users', label: 'المستخدمون والصلاحيات', icon: Users },
  { id: 'platform', label: 'إعدادات المنصة', icon: Settings },
];
