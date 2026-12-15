import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  EXT_TO_MIME,
  MIME_TO_EXT,
  PORT,
  ROOT_DIR,
  UPLOADS_DIR,
  requestPublicUrl,
  hasValidImageSignature,
  readFirebaseConfig,
  validatePublicWebhookUrl,
} from './server/config.ts';
import { decodeFirestoreDoc, type FirestoreRestValue } from './server/firestoreRest.ts';
import { handleAnalyzeStore, handleAutoMatchCatalog } from './server/aiAnalyzer.ts';
import {
  getStoreAnalyticsSummary,
  recordAnalyticsEvent,
  type AnalyticsEventType,
} from './server/analyticsStore.ts';
import {
  isPublishedStoreFast,
  isValidSafeId,
  verifyFirebaseUser,
  verifyStoreAccess,
  type VerifiedFirebaseUser,
} from './server/authVerify.ts';
import { handleImportCatalogFromUrl } from './server/catalogImporter.ts';
import { FixedWindowRateLimiter } from './server/rateLimiter.ts';
import { buildWidgetScript } from './server/widgetScript.ts';

const __dirname = ROOT_DIR;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

const requireFirebaseUser: RequestHandler = async (req, res, next) => {
  const user = await verifyFirebaseUser(req);
  if (!user) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
    return;
  }
  res.locals.firebaseUser = user;
  next();
};

const createRateLimit = (
  limit: number,
  windowMs: number,
  keyForRequest: (req: Request, res: Response) => string
): RequestHandler => {
  const limiter = new FixedWindowRateLimiter();
  return (req, res, next) => {
    const result = limiter.consume(keyForRequest(req, res), limit, windowMs);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      res.status(429).json({ error: 'تم تجاوز حد الطلبات. يرجى المحاولة لاحقًا.' });
      return;
    }
    next();
  };
};

const rateLimitByUser = (limit: number): RequestHandler =>
  createRateLimit(limit, RATE_LIMIT_WINDOW_MS, (_req, res) => {
    const user = res.locals.firebaseUser as VerifiedFirebaseUser | undefined;
    return user?.uid || 'unauthenticated';
  });

const publicAnalyticsRateLimit = createRateLimit(300, 60_000, (req) =>
  req.ip || req.socket.remoteAddress || 'unknown'
);

const protectedApiIpRateLimit = createRateLimit(120, 60_000, (req) =>
  req.ip || req.socket.remoteAddress || 'unknown'
);

// Load .env.local in local development only if GEMINI_API_KEY is not already set
if (!process.env.GEMINI_API_KEY) {
  try {
    process.loadEnvFile(path.join(ROOT_DIR, '.env.local'));
  } catch {
    // .env.local is optional when environment variables are injected by the host
  }
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  const jsonBodyParser = express.json({ limit: '25mb' });
  const smallJsonBodyParser = express.json({ limit: '16kb' });

  // 1. Hosted Media Upload (keeps Firestore documents small and URL-based)
  app.post('/api/uploads', protectedApiIpRateLimit, requireFirebaseUser, rateLimitByUser(40), jsonBodyParser, async (req: Request, res: Response) => {
    try {
      const body = req.body as { base64Image?: unknown; mimeType?: unknown } | undefined;
      if (!body || typeof body.base64Image !== 'string' || !body.base64Image.trim()) {
        res.status(400).json({ error: 'بيانات الصورة مطلوبة.' });
        return;
      }

      const raw = body.base64Image.trim();
      const base64Data = raw.replace(/^data:[^;]+;base64,/, '');
      const requestedMime = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';
      const mimeType = ALLOWED_IMAGE_MIME_TYPES.has(requestedMime) ? requestedMime : 'image/jpeg';

      const buffer = Buffer.from(base64Data, 'base64');
      if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
        res.status(400).json({ error: 'حجم الصورة يتجاوز الحد المسموح (6 ميجابايت).' });
        return;
      }
      if (!hasValidImageSignature(buffer, mimeType)) {
        res.status(400).json({ error: 'محتوى الملف لا يطابق صيغة صورة صالحة.' });
        return;
      }

      const ext = MIME_TO_EXT[mimeType] ?? 'jpg';
      const filename = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'مسار ملف غير صالح.' });
        return;
      }

      await fs.promises.writeFile(targetPath, buffer);
      res.status(201).json({ url: `/media/${filename}` });
    } catch (error) {
      console.error('Upload failed:', error instanceof Error ? error.message : String(error));
      res.status(500).json({ error: 'تعذر حفظ الصورة على الخادم.' });
    }
  });

  // Public read-only media serving with path-traversal confinement
  app.get('/media/:filename', async (req: Request, res: Response) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(filename)) {
      res.status(404).end();
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).end();
      return;
    }
    try {
      await fs.promises.access(resolved, fs.constants.R_OK);
      const ext = path.extname(filename);
      res.setHeader('Content-Type', EXT_TO_MIME[ext] ?? 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.sendFile(resolved);
    } catch {
      res.status(404).end();
    }
  });

  // 2. Gemini Store / Bundle Image Analysis, Smart Catalog Matching & Live Feed Import
  app.post('/api/analyze-store', protectedApiIpRateLimit, requireFirebaseUser, rateLimitByUser(30), jsonBodyParser, handleAnalyzeStore);
  app.post('/api/auto-match-catalog', protectedApiIpRateLimit, requireFirebaseUser, rateLimitByUser(60), jsonBodyParser, handleAutoMatchCatalog);
  app.post('/api/catalog/import-from-url', protectedApiIpRateLimit, requireFirebaseUser, rateLimitByUser(30), jsonBodyParser, handleImportCatalogFromUrl);

  // 3. Public Storefront Sync API (CORS-enabled read-only endpoint for published stores)
  app.options('/api/v1/public/stores/:storeId', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  });

  app.get('/api/v1/public/stores/:storeId', async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Cache-Control', 'no-store');

    const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const hostHeader = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    const publicOrigin = hostHeader ? `${forwardedProto}://${hostHeader}` : '';
    const toAbsoluteAssetUrl = (value: unknown): unknown => {
      if (typeof value !== 'string' || !value.startsWith('/') || !publicOrigin) return value;
      return `${publicOrigin}${value}`;
    };

    const storeId = String(req.params.storeId || '');
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(storeId)) {
      res.status(400).json({ error: 'Invalid store ID' });
      return;
    }

    const fb = readFirebaseConfig();
    if (!fb?.projectId) {
      res.status(503).json({ error: 'Firebase configuration missing' });
      return;
    }

    const dbId = fb.firestoreDatabaseId || '(default)';
    const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fb.projectId)}/databases/${encodeURIComponent(dbId)}/documents`;

    try {
      const storeResp = await fetch(`${baseUrl}/stores/${encodeURIComponent(storeId)}`);
      if (!storeResp.ok) {
        res.status(404).json({ error: 'Store not found or unpublished' });
        return;
      }

      const storeDoc = (await storeResp.json()) as { fields?: Record<string, FirestoreRestValue> };
      const store = decodeFirestoreDoc(storeDoc);
      if (store.isPublished !== true) {
        res.status(404).json({ error: 'Store is not published' });
        return;
      }

      const scenesResp = await fetch(
        `${baseUrl}/stores/${encodeURIComponent(storeId)}/scenes?pageSize=50`
      );
      let scenes: Record<string, unknown>[] = [];
      if (scenesResp.ok) {
        const scenesPayload = (await scenesResp.json()) as {
          documents?: Array<{ fields?: Record<string, FirestoreRestValue> }>;
        };
        scenes = (scenesPayload.documents ?? [])
          .map(decodeFirestoreDoc)
          .map((scene): Record<string, unknown> => {
            const publicScene = { ...scene };
            delete publicScene.ownerId;
            return {
              ...publicScene,
              imageUrl: toAbsoluteAssetUrl(scene.imageUrl),
            };
          })
          .sort((a, b) => Number(a.orderIndex ?? 0) - Number(b.orderIndex ?? 0));
      }

      res.json({
        store: {
          id: store.id,
          name: store.name,
          type: store.type,
          platform: store.platform,
          storeDomain: store.storeDomain,
          currency: store.currency || 'EGP',
          accentColor: store.accentColor,
          displayMode: store.displayMode || 'masonry',
          bundleDiscountPct: Number(store.bundleDiscountPct || 0),
          coverImageUrl: toAbsoluteAssetUrl(store.coverImageUrl),
        },
        scenes,
        syncedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error('Public store sync read failed:', error instanceof Error ? error.message : String(error));
      res.status(502).json({ error: 'Failed to read published store' });
    }
  });

  // 3b. Public CORS Analytics Beacon & Authenticated Merchant Analytics Summary
  app.options('/api/v1/public/analytics/track', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  });

  app.post('/api/v1/public/analytics/track', publicAnalyticsRateLimit, smallJsonBodyParser, async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || !isValidSafeId(body.storeId)) {
      res.status(400).json({ error: 'Invalid storeId' });
      return;
    }

    const eventType = body.event;
    if (
      eventType !== 'scene_view' &&
      eventType !== 'pin_click' &&
      eventType !== 'add_to_cart' &&
      eventType !== 'bundle_add'
    ) {
      res.status(400).json({ error: 'Invalid event type' });
      return;
    }

    const published = await isPublishedStoreFast(body.storeId);
    if (!published) {
      res.status(202).json({ ok: false });
      return;
    }

    await recordAnalyticsEvent({
      storeId: body.storeId,
      event: eventType as AnalyticsEventType,
      sceneId: isValidSafeId(body.sceneId) ? body.sceneId : undefined,
      sceneName: typeof body.sceneName === 'string' ? body.sceneName : undefined,
      productId: isValidSafeId(body.productId) ? body.productId : undefined,
      productName: typeof body.productName === 'string' ? body.productName : undefined,
      sku: typeof body.sku === 'string' ? body.sku : undefined,
      quantity: typeof body.quantity === 'number' ? body.quantity : Number(body.quantity || 1),
    });

    res.status(202).json({ ok: true });
  });

  app.get('/api/v1/stores/:storeId/analytics', async (req: Request, res: Response) => {
    const storeId = String(req.params.storeId || '');
    if (!isValidSafeId(storeId)) {
      res.status(400).json({ error: 'معرّف المتجر غير صالح.' });
      return;
    }

    const access = await verifyStoreAccess(req, storeId);
    if (!access.authorized) {
      res.status(403).json({ error: 'غير مصرح بالوصول إلى تحليلات هذا المتجر.' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json(getStoreAnalyticsSummary(storeId));
  });

  // 4. Universal Embeddable JS SDK for Shopify, Salla, Zid, WooCommerce, and Custom Sites
  app.get('/widget.js', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.send(buildWidgetScript());
  });

  // 5. Outbound Webhook Dispatcher (SSRF-guarded + HMAC-SHA256 signed)
  app.post('/api/webhooks/dispatch', protectedApiIpRateLimit, requireFirebaseUser, rateLimitByUser(30), jsonBodyParser, async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        storeId?: unknown;
        webhookUrl?: unknown;
        webhookSecret?: unknown;
        event?: unknown;
        payload?: unknown;
      } | undefined;

      if (
        !body ||
        !isValidSafeId(body.storeId) ||
        typeof body.webhookUrl !== 'string' ||
        !body.webhookUrl.trim()
      ) {
        res.status(400).json({ error: 'معرّف المتجر ورابط Webhook صالحان ومطلوبان.' });
        return;
      }

      const verifiedUser = res.locals.firebaseUser as VerifiedFirebaseUser;
      const storeAccess = await verifyStoreAccess(req, body.storeId, verifiedUser);
      if (!storeAccess.authorized) {
        res.status(403).json({ error: 'غير مصرح بإرسال Webhook لهذا المتجر.' });
        return;
      }

      const targetUrl = await validatePublicWebhookUrl(body.webhookUrl.trim());
      const eventName =
        typeof body.event === 'string' && /^[a-zA-Z0-9._-]{1,80}$/.test(body.event.trim())
          ? body.event.trim()
          : 'store.synced';
      const secret = typeof body.webhookSecret === 'string' ? body.webhookSecret.slice(0, 256) : '';

      const envelope = {
        event: eventName,
        timestamp: new Date().toISOString(),
        data: body.payload ?? {},
      };
      const serialized = JSON.stringify(envelope);
      if (Buffer.byteLength(serialized, 'utf8') > 1_000_000) {
        res.status(413).json({ error: 'حجم بيانات Webhook أكبر من الحد المسموح.' });
        return;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Madar-Event': eventName,
        'User-Agent': 'Madar-Webhook-Dispatcher/1.0',
      };
      if (secret) {
        const signature = crypto.createHmac('sha256', secret).update(serialized).digest('hex');
        headers['X-Madar-Signature'] = `sha256=${signature}`;
      }

      const t0 = Date.now();
      const response = await requestPublicUrl(targetUrl, {
        method: 'POST',
        headers,
        body: serialized,
        timeoutMs: 5000,
        maxResponseBytes: 64 * 1024,
      });
      const latencyMs = Date.now() - t0;

      res.json({
        delivered: response.statusCode >= 200 && response.statusCode < 300,
        statusCode: response.statusCode,
        latencyMs,
        timestamp: envelope.timestamp,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'فشل إرسال الـ Webhook.';
      res.status(400).json({ error: msg });
    }
  });

  // Read-only fallback for static bundled template scenes when queried directly by path
  const STATIC_DEMO_DIR = path.resolve(__dirname, 'src', 'assets', 'images');
  app.get('/src/assets/images/:filename', async (req: Request, res: Response, next: NextFunction) => {
    // Allow Vite dev middleware to transform ES module asset queries (?import, ?url, ?raw, ?inline)
    if (Object.keys(req.query).length > 0) {
      next();
      return;
    }
    const filename = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
      res.status(404).end();
      return;
    }
    const resolved = path.resolve(STATIC_DEMO_DIR, filename);
    if (!resolved.startsWith(STATIC_DEMO_DIR + path.sep)) {
      res.status(403).end();
      return;
    }
    try {
      await fs.promises.access(resolved, fs.constants.R_OK);
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.sendFile(resolved);
    } catch {
      res.status(404).end();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}

export const madarApp = createServer();

if (!process.env.VERCEL) {
  madarApp
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Server listening on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}

