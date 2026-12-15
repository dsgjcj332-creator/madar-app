import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');

export interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

export const readFirebaseConfig = (): FirebaseAppletConfig | null => {
  try {
    const raw = fs.readFileSync(path.join(ROOT_DIR, 'firebase-applet-config.json'), 'utf8');
    return JSON.parse(raw) as FirebaseAppletConfig;
  } catch {
    return null;
  }
};

export const PORT = Number(process.env.PORT) || 3000;
export const UPLOADS_DIR = path.resolve(
  process.env.MADAR_UPLOADS_DIR || path.join(ROOT_DIR, 'data', 'uploads')
);
try {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
} catch {
  // Read-only filesystem (Vercel/other serverless): the scene-image upload
  // path is Firebase Storage first, so this is non-fatal.
}

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

export const hasValidImageSignature = (buf: Buffer, mimeType: string): boolean => {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
};

// SSRF protection for outbound webhooks
export const isPrivateOrBlockedIp = (ip: string): boolean => {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b, c] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && c <= 2) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrBlockedIp(mapped);
      const groups = mapped.split(':');
      if (groups.length === 2) {
        const value = (Number.parseInt(groups[0], 16) << 16) | Number.parseInt(groups[1], 16);
        return isPrivateOrBlockedIp([
          (value >>> 24) & 255,
          (value >>> 16) & 255,
          (value >>> 8) & 255,
          value & 255,
        ].join('.'));
      }
      return true;
    }
    const firstGroup = Number.parseInt(lower.split(':')[0] || '0', 16);
    if (
      lower === '::1' ||
      lower === '::' ||
      firstGroup < 0x2000 ||
      firstGroup > 0x3fff ||
      (firstGroup >= 0xfe80 && firstGroup <= 0xfebf) ||
      lower.startsWith('2001:db8:')
    ) {
      return true;
    }
    return false;
  }
  return true;
};

export interface ValidatedPublicUrl {
  url: URL;
  hostname: string;
  addresses: Array<{ address: string; family: number }>;
}

export const validatePublicWebhookUrl = async (rawUrl: string): Promise<ValidatedPublicUrl> => {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('رابط الـ Webhook غير صالح.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('يجب أن يبدأ رابط الـ Webhook بـ https:// أو http://');
  }
  if (parsed.username || parsed.password) {
    throw new Error('لا يُسمح ببيانات دخول داخل رابط Webhook.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('لا يُسمح باستخدام عناوين الشبكة الداخلية في الـ Webhook.');
  }
  let addresses: Array<{ address: string; family: number }>;
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('لا يُسمح بعناوين IP الخاصة أو المحلية.');
    }
    addresses = [{ address: host, family: net.isIPv4(host) ? 4 : 6 }];
  } else {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
    if (!addresses.length || addresses.some((entry) => isPrivateOrBlockedIp(entry.address))) {
      throw new Error('النطاق المستهدف يشير إلى عنوان داخلي غير مسموح.');
    }
  }
  return { url: parsed, hostname: host, addresses };
};

export const requestPublicUrl = async (
  target: ValidatedPublicUrl,
  options: {
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
    timeoutMs: number;
    maxResponseBytes: number;
  }
): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }> => {
  const transport = target.url.protocol === 'https:' ? https : http;
  const lookup = (hostname: string, lookupOptions: Parameters<NonNullable<http.RequestOptions['lookup']>>[1], callback: Parameters<NonNullable<http.RequestOptions['lookup']>>[2]) => {
    if (hostname.toLowerCase() !== target.hostname) {
      callback(Object.assign(new Error('عنوان الوجهة لا يطابق العنوان الذي تم فحصه.'), { code: 'ENOTFOUND' }), '', 0);
      return;
    }
    const eligible = target.addresses.filter((entry) => !lookupOptions.family || entry.family === lookupOptions.family);
    if (!eligible.length) {
      callback(Object.assign(new Error('لا يوجد عنوان IP صالح للاتصال.'), { code: 'ENOTFOUND' }), '', 0);
      return;
    }
    if ('all' in lookupOptions && lookupOptions.all) callback(null, eligible);
    else callback(null, eligible[0].address, eligible[0].family);
  };

  return new Promise((resolve, reject) => {
    let responseBytes = 0;
    const chunks: Buffer[] = [];
    const request = transport.request(
      target.url,
      {
        method: options.method,
        headers: options.headers,
        lookup,
        ...(target.url.protocol === 'https:' && !net.isIP(target.hostname)
          ? { servername: target.hostname }
          : {}),
      },
      (response) => {
        response.on('error', (error) => {
          clearTimeout(timeout);
          reject(error);
        });
        response.on('data', (chunk: Buffer) => {
          responseBytes += chunk.length;
          if (responseBytes > options.maxResponseBytes) {
            clearTimeout(timeout);
            reject(new Error('حجم استجابة الوجهة أكبر من الحد المسموح.'));
            response.destroy();
            request.destroy();
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          clearTimeout(timeout);
          resolve({
            statusCode: response.statusCode || 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );

    const timeout = setTimeout(
      () => request.destroy(new Error('انتهت مهلة الاتصال بالوجهة.')),
      options.timeoutMs
    );
    request.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    if (options.body) request.write(options.body);
    request.end();
  });
};
