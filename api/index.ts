/**
 * Vercel entry: hands every /api/* and /widget.js request to the Express app
 * built in server.ts (exported without .listen when VERCEL=1).
 */
import { madarApp } from '../server.js';  // explicit FILE: ESM cannot import the 'server' directory (server.ts vs server/ ambiguity)

export const config = { runtime: 'nodejs' };

/**
 * Rewrites hand this function the DESTINATION path ('/api'), losing the
 * original. Vercel's edge router preserves the matched source path in the
 * `x-matched-path` header — restore it for the Express routes, which are
 * mounted on the full public paths ('/api/...').
 */
function restoreOriginalPath(req: any): void {
  const matched = req?.headers?.['x-matched-path'];
  if (typeof matched === 'string' && matched.startsWith('/api/')) {
    const qi = typeof req.url === 'string' ? req.url.indexOf('?') : -1;
    req.url = qi >= 0 ? matched + req.url.slice(qi) : matched;
  }
}

export default async function handler(req: any, res: any) {
  restoreOriginalPath(req);
  const app = await madarApp;
  return app(req, res);
}
