/**
 * /widget.js is rewritten to this function (the builder hands functions the
 * rewrite DESTINATION path), then the URL is restored to what the Express
 * route app.get('/widget.js') expects.
 */
import { madarApp } from '../server.js';

export const config = { runtime: 'nodejs' };

export default async function handler(req: any, res: any) {
  req.url = '/widget.js';
  const app = await madarApp;
  return app(req, res);
}
