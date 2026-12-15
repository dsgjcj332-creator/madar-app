/**
 * Vercel entry: hands every /api/* and /widget.js request to the Express app
 * built in server.ts (exported without .listen when VERCEL=1).
 */
import { madarApp } from '../server';

export const config = { runtime: 'nodejs' };

export default async function handler(req: any, res: any) {
  const app = await madarApp;
  return app(req, res);
}
