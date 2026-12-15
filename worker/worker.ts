/**
 * Madar — Cloudflare Workers API port (from the Express server.ts).
 *
 * Serves the exact same public/authenticated surfaces the SPA expects:
 *   /widget.js                                   — universal embed SDK
 *   /api/v1/public/stores/:storeId               — public storefront sync
 *   /api/v1/public/analytics/track               — CORS analytics beacon
 *   /api/v1/stores/:storeId/analytics            — merchant analytics summary
 *   /api/analyze-store                           — Gemini scene analysis
 *   /api/auto-match-catalog                      — Gemini catalog matching
 *   /api/catalog/import-from-url                 — live feed import
 *   /api/webhooks/dispatch                       — HMAC-signed outbound webhooks
 *   /api/auth/sso-verify                         — panel (رَي) SSO handshake
 * The SPA itself is served through the ASSETS binding (SPA fallback).
 * Disk-based /api/uploads + /media are intentionally absent on Workers —
 * scene images upload to Firebase Storage (or inline data-URL fallback).
 */

import { buildWidgetScript } from './widgetScript';

export interface Env {
  ASSETS: Fetcher;
  FIREBASE_PROJECT_ID: string;
  FIRESTORE_DATABASE_ID: string;
  FIREBASE_API_KEY: string;
  PANEL_SSO_AUD: string;
  APPS_SSO_SECRET?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

type FirestoreRestValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
};

const decodeFirestoreValue = (val: FirestoreRestValue | undefined): unknown => {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue?.values ?? []).map(decodeFirestoreValue);
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields ?? {})) out[k] = decodeFirestoreValue(v);
    return out;
  }
  return null;
};

const decodeFirestoreDoc = (doc: { fields?: Record<string, FirestoreRestValue> }): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) out[k] = decodeFirestoreValue(v);
  return out;
};

const isValidSafeId = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) return false;
  return value !== '__proto__' && value !== 'constructor' && value !== 'prototype';
};

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/* ---------------- Auth: verify Firebase ID token via IdentityToolkit ---------------- */

interface VerifiedFirebaseUser {
  uid: string;
  idToken: string;
}

async function verifyFirebaseUser(req: Request, env: Env): Promise<VerifiedFirebaseUser | null> {
  const header = req.headers.get('Authorization') || '';
  const idToken = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!idToken || idToken.length < 20 || idToken.length > 8192) return null;
  if (!env.FIREBASE_API_KEY) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!resp.ok) return null;
    const data: any = await resp.json().catch(() => null);
    const user = data?.users?.[0];
    const uid = user?.localId;
    if (!isValidSafeId(uid) || user?.emailVerified !== true) return null;
    return { uid, idToken };
  } catch {
    return null;
  }
}

function firestoreBase(env: Env): string | null {
  if (!env.FIREBASE_PROJECT_ID) return null;
  const dbId = env.FIRESTORE_DATABASE_ID || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(dbId)}/documents`;
}

const PUBLISHED_STORE_CACHE = new Map<string, { published: boolean; expiresAt: number }>();
const CACHE_TTL_MS = 60_000;

async function verifyStoreAccess(req: Request, env: Env, storeId: string, verified?: VerifiedFirebaseUser | null): Promise<{ authorized: boolean; uid?: string }> {
  if (!isValidSafeId(storeId)) return { authorized: false };
  const v = verified ?? (await verifyFirebaseUser(req, env));
  if (!v) return { authorized: false };
  const base = firestoreBase(env);
  if (!base) return { authorized: false };
  try {
    const storeResp = await fetch(`${base}/stores/${encodeURIComponent(storeId)}`, {
      headers: { Authorization: `Bearer ${v.idToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (storeResp.ok) {
      const store = decodeFirestoreDoc(await storeResp.json());
      if (store.ownerId === v.uid) return { authorized: true, uid: v.uid };
    }
    const userResp = await fetch(`${base}/users/${encodeURIComponent(v.uid)}`, {
      headers: { Authorization: `Bearer ${v.idToken}` },
      signal: AbortSignal.timeout(5000),
    });
    if (userResp.ok) {
      const userDoc = decodeFirestoreDoc(await userResp.json());
      if (userDoc.role === 'admin') return { authorized: true, uid: v.uid };
    }
  } catch {
    return { authorized: false };
  }
  return { authorized: false };
}

async function isPublishedStoreFast(env: Env, storeId: string): Promise<boolean> {
  if (!isValidSafeId(storeId)) return false;
  const now = Date.now();
  const cached = PUBLISHED_STORE_CACHE.get(storeId);
  if (cached && cached.expiresAt > now) return cached.published;
  const base = firestoreBase(env);
  if (!base) return false;
  try {
    const resp = await fetch(`${base}/stores/${encodeURIComponent(storeId)}`, { signal: AbortSignal.timeout(4000) });
    let published = false;
    if (resp.ok) {
      const decoded = decodeFirestoreDoc(await resp.json());
      published = decoded.isPublished === true;
    }
    if (PUBLISHED_STORE_CACHE.size > 500) PUBLISHED_STORE_CACHE.clear();
    PUBLISHED_STORE_CACHE.set(storeId, { published, expiresAt: now + CACHE_TTL_MS });
    return published;
  } catch {
    return false;
  }
}

/* ---------------- Rate limiting (fixed window, per isolate) ---------------- */

class FixedWindowRateLimiter {
  private hits = new Map<string, { count: number; windowStart: number }>();
  consume(key: string, limit: number, windowMs: number): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    const rec = this.hits.get(key);
    if (!rec || now - rec.windowStart >= windowMs) {
      this.hits.set(key, { count: 1, windowStart: now });
      if (this.hits.size > 10_000) this.hits.clear();
      return { allowed: true, retryAfterSeconds: 0 };
    }
    rec.count += 1;
    if (rec.count > limit) {
      return { allowed: false, retryAfterSeconds: Math.ceil((rec.windowStart + windowMs - now) / 1000) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

const json = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });

/* ---------------- Analytics (in-memory per isolate; best-effort on Workers) ---------------- */

interface DailyMetrics { date: string; views: number; pinClicks: number; addToCarts: number; bundleAdds: number; revenue: number }
interface SceneMetrics { sceneId: string; name: string; views: number; pinClicks: number; addToCarts: number; bundleAdds: number; revenue: number }
interface ProductMetrics { productId: string; name: string; sku: string; pinClicks: number; addToCarts: number; revenue: number }
interface Bucket {
  views: number; pinClicks: number; addToCarts: number; bundleAdds: number; attributedRevenue: number;
  daily: Record<string, DailyMetrics>;
  scenes: Record<string, SceneMetrics>;
  products: Record<string, ProductMetrics>;
  updatedAt: string | null;
}
type AnalyticsEventType = 'scene_view' | 'pin_click' | 'add_to_cart' | 'bundle_add';
const ANALYTICS_STORES = new Map<string, Bucket>();
const MAX_SCENES_PER_STORE = 200;
const MAX_PRODUCTS_PER_STORE = 2000;

const getUtcDateKey = (d: Date): string => d.toISOString().slice(0, 10);
const cleanLabel = (val: unknown, fallback: string, max = 120): string => {
  const s = typeof val === 'string' ? val.trim().slice(0, max) : '';
  return s || fallback;
};

async function recordAnalyticsEvent(env: Env, input: {
  storeId: string; event: AnalyticsEventType; sceneId?: string; sceneName?: string;
  productId?: string; productName?: string; sku?: string; quantity?: number;
}): Promise<void> {
  const now = Date.now();
  const today = getUtcDateKey(new Date(now));
  let bucket = ANALYTICS_STORES.get(input.storeId);
  if (!bucket) {
    bucket = { views: 0, pinClicks: 0, addToCarts: 0, bundleAdds: 0, attributedRevenue: 0, daily: {}, scenes: {}, products: {}, updatedAt: null };
    ANALYTICS_STORES.set(input.storeId, bucket);
    if (ANALYTICS_STORES.size > 2000) ANALYTICS_STORES.delete(ANALYTICS_STORES.keys().next().value as string);
  }
  const day: DailyMetrics = bucket.daily[today] || { date: today, views: 0, pinClicks: 0, addToCarts: 0, bundleAdds: 0, revenue: 0 };
  bucket.daily[today] = day;
  const dayKeys = Object.keys(bucket.daily).sort();
  while (dayKeys.length > 14) delete bucket.daily[dayKeys.shift() as string];

  const rev = 0; // cart price joins stay client-side; Workers beacon carries no price

  if (input.event === 'scene_view') { bucket.views += 1; day.views += 1; }
  if (input.event === 'pin_click') { bucket.pinClicks += 1; day.pinClicks += 1; }
  if (input.event === 'add_to_cart') {
    bucket.addToCarts += 1;
    bucket.attributedRevenue = Math.round((bucket.attributedRevenue + rev) * 100) / 100;
    day.addToCarts += 1;
    day.revenue = Math.round((day.revenue + rev) * 100) / 100;
  }
  if (input.event === 'bundle_add') {
    bucket.bundleAdds += 1;
    bucket.addToCarts += 1;
    bucket.attributedRevenue = Math.round((bucket.attributedRevenue + rev) * 100) / 100;
    day.bundleAdds += 1;
    day.addToCarts += 1;
    day.revenue = Math.round((day.revenue + rev) * 100) / 100;
  }

  if (isValidSafeId(input.sceneId)) {
    const existing = bucket.scenes[input.sceneId];
    if (existing || Object.keys(bucket.scenes).length < MAX_SCENES_PER_STORE) {
      const sc: SceneMetrics = existing || { sceneId: input.sceneId, name: 'مشهد تفاعلي', views: 0, pinClicks: 0, addToCarts: 0, bundleAdds: 0, revenue: 0 };
      if (input.sceneName) sc.name = cleanLabel(input.sceneName, sc.name);
      if (input.event === 'scene_view') sc.views += 1;
      if (input.event === 'pin_click') sc.pinClicks += 1;
      if (input.event === 'add_to_cart' || input.event === 'bundle_add') {
        sc.addToCarts += 1;
        sc.revenue = Math.round((sc.revenue + rev) * 100) / 100;
      }
      if (input.event === 'bundle_add') sc.bundleAdds += 1;
      bucket.scenes[input.sceneId] = sc;
    }
  }

  if (isValidSafeId(input.productId)) {
    const existing = bucket.products[input.productId];
    if (existing || Object.keys(bucket.products).length < MAX_PRODUCTS_PER_STORE) {
      const pr: ProductMetrics = existing || { productId: input.productId, name: cleanLabel(input.productName, 'منتج'), sku: '', pinClicks: 0, addToCarts: 0, revenue: 0 };
      if (input.productName) pr.name = cleanLabel(input.productName, pr.name);
      if (input.sku) pr.sku = cleanLabel(input.sku, pr.sku, 80);
      if (input.event === 'pin_click') pr.pinClicks += 1;
      if (input.event === 'add_to_cart') pr.addToCarts += Math.min(99, Math.max(1, Math.round(Number(input.quantity) || 1)));
      pr.revenue = Math.round((pr.revenue + rev) * 100) / 100;
      bucket.products[input.productId] = pr;
    }
  }

  bucket.updatedAt = new Date().toISOString();
}

function getStoreAnalyticsSummary(storeId: string) {
  const bucket = isValidSafeId(storeId) ? ANALYTICS_STORES.get(storeId) : undefined;
  const days: DailyMetrics[] = [];
  for (let i = 6; i >= 0; i--) {
    const key = getUtcDateKey(new Date(Date.now() - i * 86_400_000));
    days.push(bucket?.daily?.[key] || { date: key, views: 0, pinClicks: 0, addToCarts: 0, bundleAdds: 0, revenue: 0 });
  }
  if (!bucket) {
    return {
      storeId,
      totals: { views: 0, pinClicks: 0, addToCarts: 0, bundleAdds: 0, attributedRevenue: 0, pinCtr: 0, conversionRate: 0 },
      last7Days: days, topScenes: [], topProducts: [], updatedAt: null,
    };
  }
  const pinCtr = bucket.views > 0 ? Math.min(100, Math.round((bucket.pinClicks / bucket.views) * 1000) / 10) : 0;
  const conversionRate = bucket.views > 0 ? Math.min(100, Math.round((bucket.addToCarts / bucket.views) * 1000) / 10) : 0;
  const topScenes = Object.values(bucket.scenes)
    .sort((a, b) => (b.addToCarts * 4 + b.bundleAdds * 5 + b.pinClicks + b.views * 0.1) - (a.addToCarts * 4 + a.bundleAdds * 5 + a.pinClicks + a.views * 0.1))
    .slice(0, 8);
  const topProducts = Object.values(bucket.products)
    .sort((a, b) => b.addToCarts * 4 + b.pinClicks - (a.addToCarts * 4 + a.pinClicks))
    .slice(0, 8);
  return {
    storeId,
    totals: { views: bucket.views, pinClicks: bucket.pinClicks, addToCarts: bucket.addToCarts, bundleAdds: bucket.bundleAdds, attributedRevenue: bucket.attributedRevenue, pinCtr, conversionRate },
    last7Days: days, topScenes, topProducts, updatedAt: bucket.updatedAt,
  };
}

/* ---------------- SSRF-lite outbound URL guard (Workers can't reach private nets) ---------------- */

interface ValidatedPublicUrl { url: URL }

const BLOCKED_HOST_PATTERN = /(localhost|\.local|\.internal|\.localdomain|metadata\.google\.internal)$/i;

async function validatePublicWebhookUrl(rawUrl: string): Promise<ValidatedPublicUrl> {
  const value = rawUrl.trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('رابط غير صالح.');
  }
  if (url.protocol !== 'https:') {
    throw new Error('يجب أن يكون رابط الـ Webhook عبر HTTPS فقط.');
  }
  if (BLOCKED_HOST_PATTERN.test(url.hostname)) {
    throw new Error('لا يُسمح باستهداف مضيفين داخليين.');
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname)) {
    const parts = url.hostname.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0 || a === 169 || a >= 224 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) {
      throw new Error('لا يُسمح باستهداف عناوين IP الخاصة.');
    }
  }
  return { url };
}

async function requestPublicUrl(target: ValidatedPublicUrl, init: { method: string; headers: Record<string, string>; body: string; timeoutMs: number; maxResponseBytes: number }): Promise<{ statusCode: number; body: string }> {
  const resp = await fetch(target.url.toString(), {
    method: init.method,
    headers: init.headers,
    body: init.body,
    signal: AbortSignal.timeout(init.timeoutMs),
    redirect: 'error',
  });
  const buf = await resp.arrayBuffer();
  const body = buf.byteLength > init.maxResponseBytes ? '' : new TextDecoder().decode(buf.slice(0, init.maxResponseBytes));
  return { statusCode: resp.status, body };
}

/* ---------------- Gemini (direct REST — same schema contract as the Express port) ---------------- */

async function callGemini(env: Env, systemInstruction: string, parts: unknown[], schema: unknown): Promise<string> {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'PLACEHOLDER_API_KEY') {
    const err: any = new Error('GEMINI_API_KEY غير مضبوط على الخادم.');
    err.statusCode = 503;
    throw err;
  }
  const model = env.GEMINI_MODEL || 'gemini-4-hydrogen';
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: { role: 'user', parts },
        generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
      }),
      signal: AbortSignal.timeout(120_000),
    }
  );
  if (!resp.ok) {
    const detail: any = await resp.json().catch(() => null);
    const msg = String(detail?.error?.message || resp.status);
    const err: any = new Error(`Gemini API error: ${msg}`);
    err.statusCode = resp.status === 429 ? 429 : 502;
    throw err;
  }
  const data: any = await resp.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
  if (!text) {
    const err: any = new Error('لم يتم استلام استجابة من خدمة الذكاء الاصطناعي.');
    err.statusCode = 502;
    throw err;
  }
  return text;
}

/* ---------------- AI handlers ---------------- */

const ETHICAL_SYSTEM_INSTRUCTION = `You are Madar's AI Commerce Moderator & Product Extractor.
FIRST, strictly evaluate whether the image complies with Madar's Ethical Content Charter:
- REJECT (moderation.allowed = false):
  1. Women's clothing, dresses, skirts, abayas, lingerie, swimwear, women's fashion lookbooks, female models, or female clothing mannequins/flatlays.
  2. Any revealing, immodest, or suggestive human figures.
  3. Alcohol/wine/spirits, tobacco/cigarettes/vapes/hookah, gambling/betting, pork, or inappropriate adult items.
- ALLOW (moderation.allowed = true):
  Home furniture, decor, lighting, kitchen & coffee gear, electronics & desk setups, skincare/perfume bottles & jars (without immodest models), men's watches/accessories/classic attire, tools, automotive accessories, and general groceries.
If moderation.allowed is false, set violationCategory and a clear polite Arabic reason explaining why the image cannot be uploaded under Madar's ethical commerce policy, and return an empty products array.`;

const productSchema = {
  type: 'OBJECT',
  properties: {
    moderation: {
      type: 'OBJECT',
      properties: {
        allowed: { type: 'BOOLEAN' },
        violationCategory: { type: 'STRING' },
        reason: { type: 'STRING' },
      },
      required: ['allowed', 'violationCategory', 'reason'],
    },
    products: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          description: { type: 'STRING' },
          price: { type: 'NUMBER' },
          compareAtPrice: { type: 'NUMBER' },
          unit: { type: 'STRING' },
          unitValue: { type: 'NUMBER' },
          category: { type: 'STRING' },
          brand: { type: 'STRING' },
          material: { type: 'STRING' },
          dimensions: { type: 'STRING' },
          sizes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { label: { type: 'STRING' } }, required: ['label'] } },
          colors: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, hex: { type: 'STRING' } }, required: ['name', 'hex'] } },
          confidence: { type: 'NUMBER' },
          stockStatus: { type: 'STRING', enum: ['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'] },
          x: { type: 'NUMBER' },
          y: { type: 'NUMBER' },
        },
        required: ['name', 'description', 'price', 'unit', 'category', 'stockStatus', 'x', 'y'],
      },
    },
    summary: { type: 'STRING' },
  },
  required: ['moderation', 'products', 'summary'],
};

const normalizeStockStatus = (value: unknown): 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' =>
  value === 'LOW_STOCK' || value === 'OUT_OF_STOCK' || value === 'IN_STOCK' ? value : 'IN_STOCK';

const clampCoord = (value: unknown, fallback: number): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.min(95, Math.max(5, Math.round(value * 10) / 10));
  return fallback;
};

async function handleAnalyzeStore(req: Request, env: Env, uid: string): Promise<Response> {
  try {
    const body: any = await req.json().catch(() => null);
    if (!body || typeof body.base64Image !== 'string' || !body.base64Image.trim()) {
      return json({ error: 'بيانات الصورة مطلوبة للتحليل.' }, 400);
    }
    const base64Data = body.base64Image.trim().replace(/^data:[^;]+;base64,/, '');
    if (!/^[A-Za-z0-9+/=\r\n]+$/.test(base64Data) || base64Data.length > 20 * 1024 * 1024) {
      return json({ error: 'صيغة الصورة غير صالحة أو حجمها كبير جداً.' }, 400);
    }
    const mimeType = ALLOWED_IMAGE_MIME_TYPES.has(body.mimeType) ? body.mimeType : 'image/jpeg';
    const currency = typeof body.currency === 'string' && ['SAR', 'EGP', 'AED', 'KWD', 'USD'].includes(body.currency) ? body.currency : 'EGP';
    const storeTypeHint = typeof body.storeType === 'string' && body.storeType.trim() ? `Store vertical: ${body.storeType.trim().slice(0, 100)}. ` : '';

    const text = await callGemini(env, ETHICAL_SYSTEM_INSTRUCTION, [
      { inlineData: { mimeType, data: base64Data } },
      {
        text: `${storeTypeHint}Step 1: Verify ethical policy compliance cleanly in moderation.allowed. Step 2 (only if allowed=true): Analyze this retail shelf, room bundle, desk, or product scene. Identify all distinct sellable products visible (up to 15). For each product return its Arabic name, short Arabic description, estimated current price in ${currency}, optional compareAtPrice only if a discount/original price is visible, accurate Arabic selling unit (قطعة, لتر, مل, كجم, جم, متر, علبة, عبوة, طاقم, زوج) and unitValue, Arabic category, visible brand/material/dimensions when identifiable, visible color(s) with Arabic name and hex code, standard selectable sizes/dimensions/capacities when appropriate for the item, stockStatus, and accurate (x, y) percentage coordinates (5 to 95) pointing directly at where that item sits in the image.`,
      },
    ], productSchema);

    const cleanedText = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const parsed: any = JSON.parse(cleanedText);

    if (parsed?.moderation?.allowed === false) {
      const reason = typeof parsed.moderation.reason === 'string' && parsed.moderation.reason.trim()
        ? parsed.moderation.reason.trim()
        : 'عذراً، هذه الصورة تخالف ميثاق المحتوى الملتزم في مدار (يُمنع رفع الملابس النسائية أو الصور غير المحتشمة أو السلع المحظورة).';
      return json({ error: reason, policyRejected: true, violationCategory: String(parsed.moderation.violationCategory || 'policy_violation') }, 422);
    }

    const rawProducts = Array.isArray(parsed?.products) ? parsed.products : [];
    const now = Date.now();
    const productsWithIds = rawProducts.slice(0, 40).map((p: any, index: number) => {
      const price = typeof p?.price === 'number' && Number.isFinite(p.price) && p.price >= 0 ? p.price : 0;
      const capRaw = typeof p?.compareAtPrice === 'number' && Number.isFinite(p.compareAtPrice) ? p.compareAtPrice : 0;
      const sizes = Array.isArray(p?.sizes) ? p.sizes.slice(0, 12).map((s: any, sIdx: number) => {
        const label = typeof s === 'object' && s !== null ? String(s.label || '').trim().slice(0, 48) : '';
        return label ? { id: `sz_${now}_${index}_${sIdx}`, label } : null;
      }).filter(Boolean) : [];
      const colors = Array.isArray(p?.colors) ? p.colors.slice(0, 10).map((c: any, cIdx: number) => {
        if (typeof c !== 'object' || c === null) return null;
        const name = String(c.name || '').trim().slice(0, 40);
        const hexRaw = String(c.hex || '').trim();
        const hex = /^#[0-9a-fA-F]{6}$/.test(hexRaw) ? hexRaw : '#0F172A';
        return name ? { id: `clr_${now}_${index}_${cIdx}`, name, hex } : null;
      }).filter(Boolean) : [];

      const product: any = {
        id: `prod_${now}_${index}`,
        name: typeof p?.name === 'string' && p.name.trim() ? p.name.trim() : 'منتج',
        description: typeof p?.description === 'string' ? p.description.trim() : '',
        price,
        ...(capRaw > price ? { compareAtPrice: capRaw } : {}),
        unit: typeof p?.unit === 'string' && p.unit.trim() ? p.unit.trim().slice(0, 32) : 'قطعة',
        unitValue: typeof p?.unitValue === 'number' && Number.isFinite(p.unitValue) && p.unitValue > 0 ? p.unitValue : 1,
        category: typeof p?.category === 'string' && p.category.trim() ? p.category.trim() : 'عام',
        ...(typeof p?.brand === 'string' && p.brand.trim() ? { brand: p.brand.trim().slice(0, 80) } : {}),
        ...(typeof p?.material === 'string' && p.material.trim() ? { material: p.material.trim().slice(0, 120) } : {}),
        ...(typeof p?.dimensions === 'string' && p.dimensions.trim() ? { dimensions: p.dimensions.trim().slice(0, 80) } : {}),
        ...(sizes.length > 0 ? { sizes } : {}),
        ...(colors.length > 0 ? { colors } : {}),
        confidence: typeof p?.confidence === 'number' && Number.isFinite(p.confidence) ? Math.min(1, Math.max(0, p.confidence)) : 0.85,
        stockStatus: normalizeStockStatus(p?.stockStatus),
        x: clampCoord(p?.x, 20 + ((index * 17) % 60)),
        y: clampCoord(p?.y, 25 + ((index * 23) % 50)),
        sku: '', externalProductId: '', productUrl: '',
      };
      return product;
    });

    return json({
      products: productsWithIds,
      summary: typeof parsed?.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : 'تم تحليل المشهد وتحديد المنتجات بنجاح',
    });
  } catch (error: any) {
    const status = error?.statusCode || error?.status || 500;
    if (status === 429) return json({ error: 'تم تجاوز حد الطلبات المؤقت. حاول مجدداً بعد قليل.' }, 429);
    if (status === 503) return json({ error: 'خدمة الذكاء الاصطناعي غير مفعّلة على هذا الخادم بعد (GEMINI_API_KEY). يمكنك إضافة النقاط يدوياً.' }, 503);
    return json({ error: 'تعذر تحليل الصورة حالياً.' }, 500);
  }
}

const autoMatchSchema = {
  type: 'OBJECT',
  properties: {
    matches: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          productId: { type: 'STRING' },
          catalogId: { type: 'STRING' },
          confidence: { type: 'NUMBER' },
          reason: { type: 'STRING' },
        },
        required: ['productId', 'catalogId', 'confidence'],
      },
    },
  },
  required: ['matches'],
};

interface CompactMatchInput { id: string; name: string; category?: string; price?: number }

async function handleAutoMatchCatalog(req: Request, env: Env, uid: string): Promise<Response> {
  try {
    const body: any = await req.json().catch(() => null);
    if (!body || !Array.isArray(body.products) || !Array.isArray(body.catalog)) {
      return json({ error: 'بيانات المنتجات والكتالوج مطلوبة للمطابقة.' }, 400);
    }
    const toInput = (item: unknown): CompactMatchInput | null => {
      if (!item || typeof item !== 'object') return null;
      const r = item as Record<string, unknown>;
      const id = typeof r.id === 'string' ? r.id.trim().slice(0, 128) : '';
      const name = typeof r.name === 'string' ? r.name.trim().slice(0, 160) : '';
      if (!id || !name) return null;
      const out: CompactMatchInput = { id, name };
      if (typeof r.category === 'string' && r.category.trim()) out.category = r.category.trim().slice(0, 80);
      if (Number.isFinite(Number(r.price)) && Number(r.price) >= 0) out.price = Number(r.price);
      return out;
    };
    const sceneProducts = body.products.slice(0, 60).map(toInput).filter(Boolean) as CompactMatchInput[];
    const catalogItems = body.catalog.slice(0, 120).map(toInput).filter(Boolean) as CompactMatchInput[];
    if (sceneProducts.length === 0 || catalogItems.length === 0) {
      return json({ error: 'تأكد من وجود منتجات في المشهد ومنتجات مستوردة في الكتالوج.' }, 400);
    }
    const validProductIds = new Set(sceneProducts.map((p) => p.id));
    const validCatalogIds = new Set(catalogItems.map((c) => c.id));

    const text = await callGemini(env,
      'You are an e-commerce catalog matching engine for Arabic and English retail stores. Match scene items to merchant catalog items accurately without inventing IDs.',
      [{
        text: `Match each scene hotspot product in sceneProducts to the closest real SKU product in catalogItems based on product name, category, function, and approximate price. Only return confident matches (>= 0.55). Skip items that have no genuine match in catalogItems.\n\nsceneProducts:\n${JSON.stringify(sceneProducts)}\n\ncatalogItems:\n${JSON.stringify(catalogItems)}`,
      }], autoMatchSchema);

    const rawText = (text || '{}').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const parsed: any = JSON.parse(rawText);
    const seenProducts = new Set<string>();
    const matches = (Array.isArray(parsed?.matches) ? parsed.matches : []).map((m: any) => {
      if (!m || typeof m !== 'object') return null;
      const productId = typeof m.productId === 'string' ? m.productId.trim() : '';
      const catalogId = typeof m.catalogId === 'string' ? m.catalogId.trim() : '';
      const confidence = Number(m.confidence);
      if (!validProductIds.has(productId) || !validCatalogIds.has(catalogId) || seenProducts.has(productId) || !Number.isFinite(confidence) || confidence < 0.55) return null;
      seenProducts.add(productId);
      return {
        productId, catalogId,
        confidence: Math.min(1, Math.round(confidence * 100) / 100),
        reason: typeof m.reason === 'string' ? m.reason.trim().slice(0, 120) : 'تطابق ذكي بالوصف والفئة',
      };
    }).filter(Boolean);

    return json({ matches });
  } catch (error: any) {
    const status = error?.statusCode || error?.status || 500;
    if (status === 429) return json({ error: 'تم تجاوز حد الطلبات المؤقت. حاول مجدداً بعد قليل.' }, 429);
    if (status === 503) return json({ error: 'خدمة الذكاء الاصطناعي غير مفعّلة على هذا الخادم بعد (GEMINI_API_KEY).' }, 503);
    return json({ error: 'تعذر إتمام المطابقة الذكية حالياً.' }, 500);
  }
}

/* ---------------- Catalog importer (Shopify products.json / Woo store API / generic feed) ---------------- */

interface ImportedCatalogItem {
  name: string; price: number; sku: string; externalProductId: string;
  productUrl: string; category: string; stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
}

const cleanStr = (val: unknown, max = 160): string => (typeof val === 'string' ? val.trim().slice(0, max) : '');
const safePrice = (val: unknown): number => {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 && n <= 1e9 ? Math.round(n * 100) / 100 : 0;
};
const cleanHttpUrl = (val: unknown, baseOrigin: string): string => {
  if (typeof val !== 'string' || !val.trim()) return '';
  try {
    const u = new URL(val.trim(), baseOrigin);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString().slice(0, 512);
  } catch { /* ignore */ }
  return '';
};

function normalizeShopifyProducts(rawProducts: any[], baseOrigin: string): ImportedCatalogItem[] {
  const results: ImportedCatalogItem[] = [];
  for (const p of rawProducts) {
    if (!p || typeof p !== 'object') continue;
    const title = cleanStr(p.title);
    if (!title) continue;
    const handle = cleanStr(p.handle, 140);
    const productUrl = handle ? cleanHttpUrl(`/products/${encodeURIComponent(handle)}`, baseOrigin) : cleanHttpUrl(p.url, baseOrigin);
    const category = cleanStr(p.product_type, 80) || 'عام';
    const variants = Array.isArray(p.variants) ? p.variants : [];
    const firstVar = variants.length > 0 && variants[0] && typeof variants[0] === 'object' ? variants[0] : null;
    const externalProductId = firstVar?.id ? String(firstVar.id).slice(0, 128) : p.id ? String(p.id).slice(0, 128) : '';
    const sku = cleanStr(firstVar?.sku, 100);
    const price = safePrice(firstVar?.price ?? p.price);
    const available = firstVar ? firstVar.available !== false : true;
    results.push({ name: title, price, sku, externalProductId, productUrl, category, stockStatus: available ? 'IN_STOCK' : 'OUT_OF_STOCK' });
    if (results.length >= 60) break;
  }
  return results;
}

function normalizeWooProducts(rawProducts: any[], baseOrigin: string): ImportedCatalogItem[] {
  const results: ImportedCatalogItem[] = [];
  for (const p of rawProducts) {
    if (!p || typeof p !== 'object') continue;
    const name = cleanStr(p.name || p.title);
    if (!name) continue;
    const pricesObj = p.prices && typeof p.prices === 'object' ? p.prices : null;
    const minorUnit = Number(pricesObj?.currency_minor_unit ?? 2);
    const divisor = Number.isFinite(minorUnit) && minorUnit >= 0 && minorUnit <= 4 ? 10 ** minorUnit : 100;
    const price = pricesObj?.price ? safePrice(Number(pricesObj.price) / divisor) : safePrice(p.price);
    const categories = Array.isArray(p.categories) ? p.categories : [];
    const firstCat = categories[0] && typeof categories[0] === 'object' ? cleanStr(categories[0].name, 80) : '';
    const inStock = p.is_in_stock !== false && p.stock_status !== 'outofstock';
    results.push({
      name, price, sku: cleanStr(p.sku, 100),
      externalProductId: p.id ? String(p.id).slice(0, 128) : '',
      productUrl: cleanHttpUrl(p.permalink || p.url, baseOrigin),
      category: firstCat || cleanStr(p.category, 80) || 'عام',
      stockStatus: inStock ? 'IN_STOCK' : 'OUT_OF_STOCK',
    });
    if (results.length >= 60) break;
  }
  return results;
}

function normalizeGenericFeed(rawProducts: any[], baseOrigin: string): ImportedCatalogItem[] {
  const results: ImportedCatalogItem[] = [];
  for (const p of rawProducts) {
    if (!p || typeof p !== 'object') continue;
    const name = cleanStr(p.name || p.title);
    if (!name) continue;
    const rawStock = p.stockStatus;
    const stockStatus: ImportedCatalogItem['stockStatus'] = rawStock === 'LOW_STOCK' || rawStock === 'OUT_OF_STOCK' ? rawStock : 'IN_STOCK';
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
}

async function handleImportCatalogFromUrl(req: Request, env: Env, uid: string): Promise<Response> {
  try {
    const body: any = await req.json().catch(() => null);
    const rawInput = typeof body?.storeUrl === 'string' ? body.storeUrl.trim() : '';
    if (!rawInput) return json({ error: 'يرجى إدخال رابط المتجر أو ملف المنتجات (JSON).' }, 400);

    const withProtocol = /^https?:\/\//i.test(rawInput) ? rawInput : `https://${rawInput}`;
    const baseParsed = await validatePublicWebhookUrl(withProtocol);
    const origin = baseParsed.url.origin;

    const candidateUrls: URL[] = [];
    if (/\.json$/i.test(baseParsed.url.pathname) || baseParsed.url.pathname.includes('/wp-json/')) {
      candidateUrls.push(baseParsed.url);
    } else {
      candidateUrls.push(new URL('/products.json?limit=50', origin));
      candidateUrls.push(new URL('/wp-json/wc/store/v1/products?per_page=50', origin));
    }

    let items: ImportedCatalogItem[] = [];
    let detectedSource = 'custom';

    for (const candidate of candidateUrls) {
      try {
        const v = await validatePublicWebhookUrl(candidate.toString());
        const resp = await fetch(v.url.toString(), {
          headers: { Accept: 'application/json', 'User-Agent': 'Madar-Catalog-Sync/1.0' },
          signal: AbortSignal.timeout(7000),
          redirect: 'error',
        });
        if (!resp.ok) continue;
        const buf = await resp.arrayBuffer();
        if (buf.byteLength > 2_000_000) continue;
        const data = JSON.parse(new TextDecoder().decode(buf));
        if (data && typeof data === 'object' && Array.isArray(data.products)) {
          const arr = data.products;
          if (arr.length > 0 && arr[0] && typeof arr[0] === 'object' && 'variants' in arr[0]) {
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
        // try next candidate
      }
    }

    if (items.length === 0) {
      return json({ error: 'لم يُعثر على واجهة منتجات عامة في هذا الرابط. يمكنك تصدير ملف CSV أو JSON من لوحة متجرك ورفعه مباشرة هنا.' }, 422);
    }
    return json({ source: detectedSource, items, count: items.length });
  } catch (error: any) {
    return json({ error: error instanceof Error ? error.message : 'تعذر الاتصال برابط المتجر للاستيراد.' }, 400);
  }
}

/* ---------------- Panel (رَي) SSO handshake ---------------- */

const b64url = (s: string): Uint8Array => {
  const pad = s.length % 4 === 0 ? s : s + '='.repeat(4 - (s.length % 4));
  const bin = atob(pad.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function verifyPanelToken(env: Env, token: string): Promise<{ ok: boolean; reason?: string; claims?: Record<string, unknown> }> {
  const secret = env.APPS_SSO_SECRET || '';
  if (!secret) return { ok: false, reason: 'sso_not_configured' };
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed_token' };
  const [head64, claims64, sig64] = parts;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${head64}.${claims64}`));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (sig64 !== expected) return { ok: false, reason: 'invalid_signature' };
  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(new TextDecoder().decode(b64url(claims64)));
  } catch {
    return { ok: false, reason: 'bad_claims' };
  }
  const now = Math.floor(Date.now() / 1000);
  if (Number(claims.exp) < now) return { ok: false, reason: 'expired_token' };
  if (String(claims.aud || '') !== env.PANEL_SSO_AUD) return { ok: false, reason: 'bad_audience' };
  return { ok: true, claims };
}

async function handleSsoVerify(req: Request, env: Env): Promise<Response> {
  const body: any = await req.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!token) return json({ error: 'التوكن مفقود — افتح مدار من لوحة المتجر' }, 400);
  const verdict = await verifyPanelToken(env, token);
  if (!verdict.ok || !verdict.claims) {
    const friendly: Record<string, string> = {
      malformed_token: 'التوكن غير صالح',
      invalid_signature: 'التوكن غير موثوق — تأكد من تطابق APPS_SSO_SECRET على الخادمين',
      expired_token: 'انتهت صلاحية رابط الفتح — أرجِح افتح التطبيق من اللوحة مرة أخرى',
      bad_audience: 'التوكن غير مخصص لهذا التطبيق',
      sso_not_configured: 'تسجيل الدخول الموحد غير مضبوط على الخادم بعد',
    };
    return json({ error: friendly[verdict.reason || ''] || 'التوكن غير صالح', reason: verdict.reason }, verdict.reason === 'expired_token' ? 401 : 400);
  }
  const claims = verdict.claims;
  const shopId = String(claims.shopId || '').trim();
  const shopName = String(claims.shopName || '').trim();
  if (!shopId) return json({ error: 'التوكن لا يحتوي على معرف المتجر' }, 400);
  return json({ ok: true, shopId, shopName, dashboardUserId: String(claims.sub || '') });
}

/* ---------------- Main fetch router ---------------- */

const WIDGET_JS = buildWidgetScript();

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Max-Age': '86400' } });

    const ip = req.headers.get('cf-connecting-ip') || 'unknown';
    const publicRate = new FixedWindowRateLimiter();
    const protectedRate = new FixedWindowRateLimiter();

    try {
      if (path === '/widget.js' && req.method === 'GET') {
        return new Response(WIDGET_JS, {
          headers: {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
            'Cross-Origin-Resource-Policy': 'cross-origin',
            'Cache-Control': 'public, max-age=60',
          },
        });
      }

      if (path === '/api/health' && req.method === 'GET') {
        return json({ ok: true, service: 'madar', storage: 'memory', ts: new Date().toISOString() });
      }

      if (path.startsWith('/api/auth/sso-verify') && req.method === 'POST') {
        return await handleSsoVerify(req, env);
      }

      if (path.startsWith('/api/v1/public/stores/') && req.method === 'GET') {
        const storeId = path.split('/').pop() || '';
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(storeId)) return json({ error: 'Invalid store ID' }, 400);
        const base = firestoreBase(env);
        if (!base) return json({ error: 'Firebase configuration missing' }, 503);
        const storeResp = await fetch(`${base}/stores/${encodeURIComponent(storeId)}`);
        if (!storeResp.ok) return json({ error: 'Store not found or unpublished' }, 404);
        const store = decodeFirestoreDoc(await storeResp.json());
        if (store.isPublished !== true) return json({ error: 'Store is not published' }, 404);
        const scenesResp = await fetch(`${base}/stores/${encodeURIComponent(storeId)}/scenes?pageSize=50`);
        let scenes: Record<string, unknown>[] = [];
        if (scenesResp.ok) {
          const payload: any = await scenesResp.json().catch(() => null);
          scenes = (payload?.documents ?? []).map((doc: any) => {
            const publicScene = decodeFirestoreDoc(doc) as Record<string, unknown>;
            delete publicScene.ownerId;
            return publicScene;
          }).sort((a: any, b: any) => Number(a.orderIndex ?? 0) - Number(b.orderIndex ?? 0));
        }
        return json({
          store: {
            id: store.id, name: store.name, type: store.type, platform: store.platform,
            storeDomain: store.storeDomain, currency: store.currency || 'EGP', accentColor: store.accentColor,
            displayMode: store.displayMode || 'masonry', bundleDiscountPct: Number(store.bundleDiscountPct || 0),
            coverImageUrl: store.coverImageUrl,
          },
          scenes, syncedAt: new Date().toISOString(),
        }, 200, cors);
      }

      if (path === '/api/v1/public/analytics/track' && req.method === 'POST') {
        if (!publicRate.consume(ip, 300, 60_000).allowed) return json({ error: 'تم تجاوز حد الطلبات. يرجى المحاولة لاحقًا.' }, 429, cors);
        const body: any = await req.json().catch(() => null);
        if (!body || !isValidSafeId(body.storeId)) return json({ error: 'Invalid storeId' }, 400, cors);
        const eventType = body.event;
        if (!['scene_view', 'pin_click', 'add_to_cart', 'bundle_add'].includes(eventType)) {
          return json({ error: 'Invalid event type' }, 400, cors);
        }
        const published = await isPublishedStoreFast(env, body.storeId);
        if (!published) return json({ ok: false }, 202, cors);
        await recordAnalyticsEvent(env, {
          storeId: body.storeId,
          event: eventType,
          sceneId: isValidSafeId(body.sceneId) ? body.sceneId : undefined,
          sceneName: typeof body.sceneName === 'string' ? body.sceneName : undefined,
          productId: isValidSafeId(body.productId) ? body.productId : undefined,
          productName: typeof body.productName === 'string' ? body.productName : undefined,
          sku: typeof body.sku === 'string' ? body.sku : undefined,
          quantity: typeof body.quantity === 'number' ? body.quantity : Number(body.quantity || 1),
        });
        return json({ ok: true }, 202, cors);
      }

      // Authenticated APIs below
      const user = await verifyFirebaseUser(req, env);
      if (!user) return json({ error: 'يرجى تسجيل الدخول للمتابعة.' }, 401);

      if (path === '/api/analyze-store' && req.method === 'POST') {
        if (!protectedRate.consume(user.uid, 30, 3_600_000).allowed) return json({ error: 'تم تجاوز حد الطلبات. يرجى المحاولة لاحقًا.' }, 429);
        return await handleAnalyzeStore(req, env, user.uid);
      }
      if (path === '/api/auto-match-catalog' && req.method === 'POST') {
        if (!protectedRate.consume(user.uid, 60, 3_600_000).allowed) return json({ error: 'تم تجاوز حد الطلبات. يرجى المحاولة لاحقًا.' }, 429);
        return await handleAutoMatchCatalog(req, env, user.uid);
      }
      if (path === '/api/catalog/import-from-url' && req.method === 'POST') {
        if (!protectedRate.consume(user.uid, 30, 3_600_000).allowed) return json({ error: 'تم تجاوز حد الطلبات. يرجى المحاولة لاحقًا.' }, 429);
        return await handleImportCatalogFromUrl(req, env, user.uid);
      }
      if (req.method === 'GET' && /^\/api\/v1\/stores\/[^/]+\/analytics$/.test(path)) {
        const storeId = decodeURIComponent(path.split('/')[4] || '');
        const access = await verifyStoreAccess(req, env, storeId, user);
        if (!access.authorized) return json({ error: 'غير مصرح بالوصول إلى تحليلات هذا المتجر.' }, 403);
        return json(getStoreAnalyticsSummary(storeId), 200, { 'Cache-Control': 'no-store' });
      }
      if (path === '/api/webhooks/dispatch' && req.method === 'POST') {
        if (!protectedRate.consume(user.uid, 30, 3_600_000).allowed) return json({ error: 'تم تجاوز حد الطلبات. يرجى المحاولة لاحقًا.' }, 429);
        const body: any = await req.json().catch(() => null);
        if (!body || !isValidSafeId(body.storeId) || typeof body.webhookUrl !== 'string' || !body.webhookUrl.trim()) {
          return json({ error: 'معرّف المتجر ورابط Webhook صالحان ومطلوبان.' }, 400);
        }
        const access = await verifyStoreAccess(req, env, body.storeId, user);
        if (!access.authorized) return json({ error: 'غير مصرح بإرسال Webhook لهذا المتجر.' }, 403);
        const targetUrl = await validatePublicWebhookUrl(body.webhookUrl.trim()).catch((err: Error) => { throw new Error(err.message); });
        const eventName = typeof body.event === 'string' && /^[a-zA-Z0-9._-]{1,80}$/.test(body.event.trim()) ? body.event.trim() : 'store.synced';
        const secret = typeof body.webhookSecret === 'string' ? body.webhookSecret.slice(0, 256) : '';
        const envelope = { event: eventName, timestamp: new Date().toISOString(), data: body.payload ?? {} };
        const serialized = JSON.stringify(envelope);
        if (new TextEncoder().encode(serialized).byteLength > 1_000_000) return json({ error: 'حجم بيانات Webhook أكبر من الحد المسموح.' }, 413);
        const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Madar-Event': eventName, 'User-Agent': 'Madar-Webhook-Dispatcher/1.0' };
        if (secret) {
          const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
          const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(serialized));
          headers['X-Madar-Signature'] = `sha256=${[...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
        }
        const t0 = Date.now();
        const response = await requestPublicUrl(targetUrl, { method: 'POST', headers, body: serialized, timeoutMs: 5000, maxResponseBytes: 64 * 1024 });
        return json({ delivered: response.statusCode >= 200 && response.statusCode < 300, statusCode: response.statusCode, latencyMs: Date.now() - t0, timestamp: envelope.timestamp });
      }

      return json({ error: 'Not found' }, 404);
    } catch (error: any) {
      const msg = error instanceof Error ? error.message : 'خطأ غير متوقع';
      if (String(error?.name) === 'TimeoutError') return json({ error: 'انتهت مهلة الطلب.' }, 504);
      return json({ error: msg }, 500);
    }
  },
};

