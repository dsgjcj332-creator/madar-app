import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './config.ts';
import { isValidSafeId } from './authVerify.ts';

export type AnalyticsEventType = 'scene_view' | 'pin_click' | 'add_to_cart' | 'bundle_add';

export interface AnalyticsTrackInput {
  storeId: string;
  event: AnalyticsEventType;
  sceneId?: string;
  sceneName?: string;
  productId?: string;
  productName?: string;
  sku?: string;
  revenue?: number;
  quantity?: number;
}

interface DailyMetrics {
  date: string;
  views: number;
  pinClicks: number;
  addToCarts: number;
  bundleAdds: number;
  revenue: number;
}

interface SceneMetrics {
  sceneId: string;
  name: string;
  views: number;
  pinClicks: number;
  addToCarts: number;
  bundleAdds: number;
  revenue: number;
}

interface ProductMetrics {
  productId: string;
  name: string;
  sku: string;
  pinClicks: number;
  addToCarts: number;
  revenue: number;
}

interface StoreAnalyticsBucket {
  views: number;
  pinClicks: number;
  addToCarts: number;
  bundleAdds: number;
  attributedRevenue: number;
  daily: Record<string, DailyMetrics>;
  scenes: Record<string, SceneMetrics>;
  products: Record<string, ProductMetrics>;
  updatedAt: string;
}

export interface StoreAnalyticsSummary {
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
  last7Days: DailyMetrics[];
  topScenes: SceneMetrics[];
  topProducts: ProductMetrics[];
  updatedAt: string | null;
}

const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const ANALYTICS_FILE = path.resolve(DATA_DIR, 'analytics.json');
const MAX_STORES = 1000;
const MAX_SCENES_PER_STORE = 100;
const MAX_PRODUCTS_PER_STORE = 150;
const MAX_DAYS_PER_STORE = 30;

let writeQueue: Promise<void> = Promise.resolve();
let memoryCache: Record<string, StoreAnalyticsBucket> | null = null;

const loadStoreMap = (): Record<string, StoreAnalyticsBucket> => {
  if (memoryCache) return memoryCache;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const raw = fs.readFileSync(ANALYTICS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const safeMap: Record<string, StoreAnalyticsBucket> = Object.create(null);
      for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
        if (isValidSafeId(key) && val && typeof val === 'object') {
          safeMap[key] = val as StoreAnalyticsBucket;
        }
      }
      memoryCache = safeMap;
      return safeMap;
    }
  } catch {
    // Missing or invalid initial analytics file -> start clean
  }
  memoryCache = Object.create(null);
  return memoryCache!;
};

const flushToDisk = async (data: Record<string, StoreAnalyticsBucket>): Promise<void> => {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${ANALYTICS_FILE}.tmp`;
  await fs.promises.writeFile(tmpFile, JSON.stringify(data), 'utf8');
  await fs.promises.rename(tmpFile, ANALYTICS_FILE);
};

const cleanLabel = (val: unknown, fallback: string, maxLen = 120): string => {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed || fallback;
};

const safeMoney = (val: unknown): number => {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(1_000_000, Math.round(num * 100) / 100);
};

const getUtcDateKey = (d = new Date()): string => d.toISOString().slice(0, 10);

const getEmptyBucket = (): StoreAnalyticsBucket => ({
  views: 0,
  pinClicks: 0,
  addToCarts: 0,
  bundleAdds: 0,
  attributedRevenue: 0,
  daily: Object.create(null),
  scenes: Object.create(null),
  products: Object.create(null),
  updatedAt: new Date().toISOString(),
});

export function recordAnalyticsEvent(input: AnalyticsTrackInput): Promise<void> {
  if (!isValidSafeId(input.storeId)) {
    return Promise.resolve();
  }

  writeQueue = writeQueue
    .then(async () => {
      const storeMap = loadStoreMap();
      if (!storeMap[input.storeId] && Object.keys(storeMap).length >= MAX_STORES) {
        return;
      }
      const bucket = storeMap[input.storeId] || getEmptyBucket();
      storeMap[input.storeId] = bucket;

      const today = getUtcDateKey();
      const dayEntry: DailyMetrics = bucket.daily[today] || {
        date: today,
        views: 0,
        pinClicks: 0,
        addToCarts: 0,
        bundleAdds: 0,
        revenue: 0,
      };
      bucket.daily[today] = dayEntry;

      const dayKeys = Object.keys(bucket.daily).sort();
      if (dayKeys.length > MAX_DAYS_PER_STORE) {
        for (const oldKey of dayKeys.slice(0, dayKeys.length - MAX_DAYS_PER_STORE)) {
          delete bucket.daily[oldKey];
        }
      }

      const rev =
        input.event === 'add_to_cart' || input.event === 'bundle_add'
          ? safeMoney(input.revenue)
          : 0;

      if (input.event === 'scene_view') {
        bucket.views += 1;
        dayEntry.views += 1;
      } else if (input.event === 'pin_click') {
        bucket.pinClicks += 1;
        dayEntry.pinClicks += 1;
      } else if (input.event === 'add_to_cart') {
        bucket.addToCarts += 1;
        bucket.attributedRevenue = Math.round((bucket.attributedRevenue + rev) * 100) / 100;
        dayEntry.addToCarts += 1;
        dayEntry.revenue = Math.round((dayEntry.revenue + rev) * 100) / 100;
      } else if (input.event === 'bundle_add') {
        bucket.bundleAdds += 1;
        bucket.addToCarts += 1;
        bucket.attributedRevenue = Math.round((bucket.attributedRevenue + rev) * 100) / 100;
        dayEntry.bundleAdds += 1;
        dayEntry.addToCarts += 1;
        dayEntry.revenue = Math.round((dayEntry.revenue + rev) * 100) / 100;
      }

      if (input.sceneId && isValidSafeId(input.sceneId)) {
        const existingScene = bucket.scenes[input.sceneId];
        if (existingScene || Object.keys(bucket.scenes).length < MAX_SCENES_PER_STORE) {
          const sc: SceneMetrics = existingScene || {
            sceneId: input.sceneId,
            name: cleanLabel(input.sceneName, 'مشهد تفاعلي'),
            views: 0,
            pinClicks: 0,
            addToCarts: 0,
            bundleAdds: 0,
            revenue: 0,
          };
          if (input.sceneName) sc.name = cleanLabel(input.sceneName, sc.name);
          if (input.event === 'scene_view') sc.views += 1;
          if (input.event === 'pin_click') sc.pinClicks += 1;
          if (input.event === 'add_to_cart') {
            sc.addToCarts += 1;
            sc.revenue = Math.round((sc.revenue + rev) * 100) / 100;
          }
          if (input.event === 'bundle_add') {
            sc.bundleAdds += 1;
            sc.addToCarts += 1;
            sc.revenue = Math.round((sc.revenue + rev) * 100) / 100;
          }
          bucket.scenes[input.sceneId] = sc;
        }
      }

      if (input.productId && isValidSafeId(input.productId)) {
        const existingProd = bucket.products[input.productId];
        if (existingProd || Object.keys(bucket.products).length < MAX_PRODUCTS_PER_STORE) {
          const pr: ProductMetrics = existingProd || {
            productId: input.productId,
            name: cleanLabel(input.productName, 'منتج'),
            sku: cleanLabel(input.sku, '', 80),
            pinClicks: 0,
            addToCarts: 0,
            revenue: 0,
          };
          if (input.productName) pr.name = cleanLabel(input.productName, pr.name);
          if (input.sku) pr.sku = cleanLabel(input.sku, pr.sku, 80);
          if (input.event === 'pin_click') pr.pinClicks += 1;
          if (input.event === 'add_to_cart') {
            const qty = Math.min(99, Math.max(1, Math.round(Number(input.quantity) || 1)));
            pr.addToCarts += qty;
            pr.revenue = Math.round((pr.revenue + rev) * 100) / 100;
          }
          bucket.products[input.productId] = pr;
        }
      }

      bucket.updatedAt = new Date().toISOString();
      await flushToDisk(storeMap);
    })
    .catch((err) => {
      console.error('Analytics flush error:', err instanceof Error ? err.message : String(err));
    });

  return writeQueue;
}

export function getStoreAnalyticsSummary(storeId: string): StoreAnalyticsSummary {
  const storeMap = loadStoreMap();
  const bucket = isValidSafeId(storeId) ? storeMap[storeId] : undefined;

  const days: DailyMetrics[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000);
    const key = getUtcDateKey(d);
    const existing = bucket?.daily?.[key];
    days.push(
      existing || {
        date: key,
        views: 0,
        pinClicks: 0,
        addToCarts: 0,
        bundleAdds: 0,
        revenue: 0,
      }
    );
  }

  if (!bucket) {
    return {
      storeId,
      totals: {
        views: 0,
        pinClicks: 0,
        addToCarts: 0,
        bundleAdds: 0,
        attributedRevenue: 0,
        pinCtr: 0,
        conversionRate: 0,
      },
      last7Days: days,
      topScenes: [],
      topProducts: [],
      updatedAt: null,
    };
  }

  const pinCtr =
    bucket.views > 0 ? Math.min(100, Math.round((bucket.pinClicks / bucket.views) * 1000) / 10) : 0;
  const conversionRate =
    bucket.views > 0
      ? Math.min(100, Math.round((bucket.addToCarts / bucket.views) * 1000) / 10)
      : 0;

  const topScenes = Object.values(bucket.scenes)
    .sort(
      (a, b) =>
        b.addToCarts * 4 +
        b.bundleAdds * 5 +
        b.pinClicks +
        b.views * 0.1 -
        (a.addToCarts * 4 + a.bundleAdds * 5 + a.pinClicks + a.views * 0.1)
    )
    .slice(0, 8);

  const topProducts = Object.values(bucket.products)
    .sort((a, b) => b.addToCarts * 4 + b.pinClicks - (a.addToCarts * 4 + a.pinClicks))
    .slice(0, 8);

  return {
    storeId,
    totals: {
      views: bucket.views,
      pinClicks: bucket.pinClicks,
      addToCarts: bucket.addToCarts,
      bundleAdds: bucket.bundleAdds,
      attributedRevenue: bucket.attributedRevenue,
      pinCtr,
      conversionRate,
    },
    last7Days: days,
    topScenes,
    topProducts,
    updatedAt: bucket.updatedAt,
  };
}
