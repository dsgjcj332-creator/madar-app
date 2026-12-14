import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { describe, it } from 'node:test';
import { isPrivateOrBlockedIp, requestPublicUrl, validatePublicWebhookUrl } from './config.ts';

describe('public URL protection', () => {
  it('blocks private, reserved, and IPv4-mapped private addresses', () => {
    for (const address of [
      '127.0.0.1',
      '10.0.0.1',
      '100.64.0.1',
      '169.254.169.254',
      '192.0.2.1',
      '198.18.0.1',
      '::1',
      'fe80::1',
      'fc00::1',
      '::ffff:7f00:1',
    ]) {
      assert.equal(isPrivateOrBlockedIp(address), true, address);
    }
  });

  it('allows representative public IPv4 and IPv6 addresses', () => {
    assert.equal(isPrivateOrBlockedIp('8.8.8.8'), false);
    assert.equal(isPrivateOrBlockedIp('2606:4700:4700::1111'), false);
  });

  it('rejects local hosts and credentials before making a request', async () => {
    await assert.rejects(validatePublicWebhookUrl('http://127.0.0.1'), /IP/);
    await assert.rejects(validatePublicWebhookUrl('http://localhost'), /الشبكة الداخلية/);
    await assert.rejects(validatePublicWebhookUrl('https://user:pass@example.com'), /بيانات دخول/);
  });

  it('connects to the previously checked address and does not follow redirects', async () => {
    const server = createServer((_req, res) => {
      res.writeHead(302, { Location: 'http://127.0.0.1/private' });
      res.end('redirect');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    const address = server.address();
    assert.ok(address && typeof address !== 'string');

    try {
      const response = await requestPublicUrl(
        {
          url: new URL(`http://pinned-test.invalid:${address.port}/webhook`),
          hostname: 'pinned-test.invalid',
          addresses: [{ address: '127.0.0.1', family: 4 }],
        },
        {
          method: 'GET',
          headers: {},
          timeoutMs: 1_000,
          maxResponseBytes: 1_024,
        }
      );

      assert.equal(response.statusCode, 302);
      assert.equal(response.body, 'redirect');
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it('rejects oversized upstream responses', async () => {
    const server = createServer((_req, res) => {
      res.end('response larger than limit');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    const address = server.address();
    assert.ok(address && typeof address !== 'string');

    try {
      await assert.rejects(
        requestPublicUrl(
          {
            url: new URL(`http://pinned-test.invalid:${address.port}/large`),
            hostname: 'pinned-test.invalid',
            addresses: [{ address: '127.0.0.1', family: 4 }],
          },
          {
            method: 'GET',
            headers: {},
            timeoutMs: 1_000,
            maxResponseBytes: 4,
          }
        ),
        /حجم استجابة الوجهة أكبر من الحد المسموح/
      );
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});