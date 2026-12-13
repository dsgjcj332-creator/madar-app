import { auth } from './firebase';

export type ClientAnalyticsEvent = 'scene_view' | 'pin_click' | 'add_to_cart' | 'bundle_add';

export interface StoreAnalyticsResponse {
  storeId: string;
  totals: {
    views: number;
    pinClicks: number;
    addToCarts: number;
    bundleAdds: number;
    attributedRevenue: number;
    pinCtr: number;
    conversionRate: number;
  };
  last7Days: Array<{
    date: string;
    views: number;
    pinClicks: number;
    addToCarts: number;
    bundleAdds: number;
    revenue: number;
  }>;
  topScenes: Array<{
    sceneId: string;
    name: string;
    views: number;
    pinClicks: number;
    addToCarts: number;
    bundleAdds: number;
    revenue: number;
  }>;
  topProducts: Array<{
    productId: string;
    name: string;
    sku: string;
    pinClicks: number;
    addToCarts: number;
    revenue: number;
  }>;
  updatedAt: string | null;
}

export function trackStoreAnalyticsEvent(payload: {
  storeId: string;
  event: ClientAnalyticsEvent;
  sceneId?: string;
  sceneName?: string;
  productId?: string;
  productName?: string;
  sku?: string;
  revenue?: number;
  quantity?: number;
}): void {
  if (!payload.storeId) return;
  try {
    void fetch('/api/v1/public/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never interrupt storefront interaction for telemetry
  }
}

export async function fetchStoreAnalytics(storeId: string): Promise<StoreAnalyticsResponse> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  const resp = await fetch(`/api/v1/stores/${encodeURIComponent(storeId)}/analytics`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    throw new Error(data?.error || 'تعذر تحميل تحليلات المتجر حالياً.');
  }
  return data as StoreAnalyticsResponse;
}
