import type { Request, Response } from 'express';
import { validatePublicWebhookUrl } from './config.ts';
import { verifyFirebaseUser } from './authVerify.ts';

export interface ImportedCatalogItem {
  name: string;
  price: number;
  sku: string;
  externalProductId: string;
  productUrl: string;
  category: string;
  stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
}

const cleanStr = (val: unknown, max = 160): string =>
  typeof val === 'string' ? val.trim().slice(0, max) : '';

const cleanHttpUrl = (val: unknown, baseOrigin: string): string => {
  if (typeof val !== 'string' || !val.trim()) return '';
  try {
    const u = new URL(val.trim(), baseOrigin);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString().slice(0, 512);
    }
  } catch {
    // ignore malformed URL
  }
  return '';
};

const safePrice = (val: unknown): number => {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
};

const normalizeShopifyProducts = (
  rawProducts: unknown[],
  baseOrigin: string
): ImportedCatalogItem[] => {
  const results: ImportedCatalogItem[] = [];
  for (const row of rawProducts) {
    if (!row || typeof row !== 'object') continue;
    const p = row as Record<string, unknown>;
    const title = cleanStr(p.title);
    if (!title) continue;

    const handle = cleanStr(p.handle, 140);
    const productUrl = handle
      ? cleanHttpUrl(`/products/${encodeURIComponent(handle)}`, baseOrigin)
      : cleanHttpUrl(p.url, baseOrigin);
    const category = cleanStr(p.product_type, 80) || 'عام';
    const variants = Array.isArray(p.variants) ? p.variants : [];
    const firstVar =
      variants.length > 0 && variants[0] && typeof variants[0] === 'object'
        ? (variants[0] as Record<string, unknown>)
        : null;

    const externalProductId = firstVar?.id
      ? String(firstVar.id).slice(0, 128)
      : p.id
        ? String(p.id).slice(0, 128)
        : '';
    const sku = cleanStr(firstVar?.sku, 100);
    const price = safePrice(firstVar?.price ?? p.price);
    const available = firstVar ? firstVar.available !== false : true;

    results.push({
      name: title,
      price,
      sku,
      externalProductId,
      productUrl,
      category,
      stockStatus: available ? 'IN_STOCK' : 'OUT_OF_STOCK',
    });
    if (results.length >= 60) break;
  }
  return results;
};

const normalizeWooProducts = (
  rawProducts: unknown[],
  baseOrigin: string
): ImportedCatalogItem[] => {
  const results: ImportedCatalogItem[] = [];
  for (const row of rawProducts) {
    if (!row || typeof row !== 'object') continue;
    const p = row as Record<string, unknown>;
    const name = cleanStr(p.name || p.title);
    if (!name) continue;

    const pricesObj =
      p.prices && typeof p.prices === 'object' ? (p.prices as Record<string, unknown>) : null;
    const minorUnit = Number(pricesObj?.currency_minor_unit ?? 2);
    const divisor = Number.isFinite(minorUnit) && minorUnit >= 0 && minorUnit <= 4 ? 10 ** minorUnit : 100;
    const price = pricesObj?.price
      ? safePrice(Number(pricesObj.price) / divisor)
      : safePrice(p.price);

    const categories = Array.isArray(p.categories) ? p.categories : [];
    const firstCat =
      categories[0] && typeof categories[0] === 'object'
        ? cleanStr((categories[0] as Record<string, unknown>).name, 80)
        : '';

    const inStock = p.is_in_stock !== false && p.stock_status !== 'outofstock';
    results.push({
      name,
      price,
      sku: cleanStr(p.sku, 100),
      externalProductId: p.id ? String(p.id).slice(0, 128) : '',
      productUrl: cleanHttpUrl(p.permalink || p.url, baseOrigin),
      category: firstCat || cleanStr(p.category, 80) || 'عام',
      stockStatus: inStock ? 'IN_STOCK' : 'OUT_OF_STOCK',
    });
    if (results.length >= 60) break;
  }
  return results;
};

const normalizeGenericFeed = (
  rawProducts: unknown[],
  baseOrigin: string
): ImportedCatalogItem[] => {
  const results: ImportedCatalogItem[] = [];
  for (const row of rawProducts) {
    if (!row || typeof row !== 'object') continue;
    const p = row as Record<string, unknown>;
    const name = cleanStr(p.name || p.title);
    if (!name) continue;

    const rawStock = p.stockStatus;
    const stockStatus: ImportedCatalogItem['stockStatus'] =
      rawStock === 'LOW_STOCK' || rawStock === 'OUT_OF_STOCK' ? rawStock : 'IN_STOCK';

    results.push({
      name,
      price: safePrice(p.price),
      sku: cleanStr(p.sku, 100),
      externalProductId: String(p.externalProductId || p.variant_id || p.id || '').slice(0, 128),
      productUrl: cleanHttpUrl(p.productUrl || p.url || p.permalink, baseOrigin),
      category: cleanStr(p.category || p.product_type, 80) || 'عام',
      stockStatus,
    });
    if (results.length >= 60) break;
  }
  return results;
};

async function fetchJsonSafe(url: URL): Promise<unknown | null> {
  // Verify target hostname & IP before each request
  await validatePublicWebhookUrl(url.toString());
  const resp = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Madar-Catalog-Sync/1.0',
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(7000),
  });
  if (!resp.ok) return null;
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('json') && !ct.includes('text/plain')) {
    return null;
  }
  const declaredLen = Number(resp.headers.get('content-length') || 0);
  if (declaredLen > 2_000_000) {
    return null;
  }
  const rawText = await resp.text();
  if (rawText.length > 2_000_000) {
    return null;
  }
  return JSON.parse(rawText) as unknown;
}

export const handleImportCatalogFromUrl = async (req: Request, res: Response) => {
  try {
    const authUser = await verifyFirebaseUser(req);
    if (!authUser) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول لاستيراد كتالوج المتجر.' });
      return;
    }

    const body = req.body as { storeUrl?: unknown } | undefined;
    const rawInput = typeof body?.storeUrl === 'string' ? body.storeUrl.trim() : '';
    if (!rawInput) {
      res.status(400).json({ error: 'يرجى إدخال رابط المتجر أو ملف المنتجات (JSON).' });
      return;
    }

    const withProtocol = /^https?:\/\//i.test(rawInput) ? rawInput : `https://${rawInput}`;
    const baseParsed = await validatePublicWebhookUrl(withProtocol);
    const origin = baseParsed.origin;

    const candidateUrls: URL[] = [];
    if (/\.json(\?|$)/i.test(baseParsed.pathname) || baseParsed.pathname.includes('/wp-json/')) {
      candidateUrls.push(baseParsed);
    } else {
      const shopifyUrl = new URL('/products.json?limit=50', origin);
      const wooUrl = new URL('/wp-json/wc/store/v1/products?per_page=50', origin);
      candidateUrls.push(shopifyUrl, wooUrl);
    }

    let items: ImportedCatalogItem[] = [];
    let detectedSource = 'custom';

    for (const candidate of candidateUrls) {
      try {
        const data = await fetchJsonSafe(candidate);
        if (!data) continue;

        if (
          typeof data === 'object' &&
          data !== null &&
          'products' in data &&
          Array.isArray((data as { products?: unknown[] }).products)
        ) {
          const arr = (data as { products: unknown[] }).products;
          if (arr.length > 0 && arr[0] && typeof arr[0] === 'object' && 'variants' in (arr[0] as object)) {
            items = normalizeShopifyProducts(arr, origin);
            detectedSource = 'shopify';
          } else {
            items = normalizeGenericFeed(arr, origin);
            detectedSource = 'json';
          }
          if (items.length > 0) break;
        } else if (Array.isArray(data) && data.length > 0) {
          const first = data[0];
          if (first && typeof first === 'object' && ('prices' in first || 'permalink' in first)) {
            items = normalizeWooProducts(data, origin);
            detectedSource = 'woocommerce';
          } else {
            items = normalizeGenericFeed(data, origin);
            detectedSource = 'json';
          }
          if (items.length > 0) break;
        }
      } catch {
        // Try next candidate endpoint
      }
    }

    if (items.length === 0) {
      res.status(422).json({
        error:
          'لم يُعثر على واجهة منتجات عامة في هذا الرابط. يمكنك تصدير ملف CSV أو JSON من لوحة متجرك ورفعه مباشرة هنا.',
      });
      return;
    }

    res.json({
      source: detectedSource,
      items,
      count: items.length,
    });
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : 'تعذر الاتصال برابط المتجر للاستيراد.';
    res.status(400).json({ error: msg });
  }
};
