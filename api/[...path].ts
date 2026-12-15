/**
 * Catch-all under /api/* — Vercel filesystem routing dispatches unmatched
 * /api/* paths here and preserves the ORIGINAL request path, so the Express
 * app (mounted on the full public paths) sees them untouched.
 */
import { madarApp } from '../server.js';

export const config = { runtime: 'nodejs' };

export default async function handler(req: any, res: any) {
  const app = await madarApp;
  return app(req, res);
}
