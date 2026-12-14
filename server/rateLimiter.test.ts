import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FixedWindowRateLimiter } from './rateLimiter.ts';

describe('FixedWindowRateLimiter', () => {
  it('blocks requests after the configured limit', () => {
    const limiter = new FixedWindowRateLimiter();

    assert.deepEqual(limiter.consume('merchant-1', 2, 60_000, 1_000), {
      allowed: true,
      retryAfterSeconds: 0,
    });
    assert.equal(limiter.consume('merchant-1', 2, 60_000, 2_000).allowed, true);
    assert.deepEqual(limiter.consume('merchant-1', 2, 60_000, 3_000), {
      allowed: false,
      retryAfterSeconds: 58,
    });
  });

  it('starts a new window after the previous one expires', () => {
    const limiter = new FixedWindowRateLimiter();
    limiter.consume('merchant-1', 1, 1_000, 1_000);

    assert.equal(limiter.consume('merchant-1', 1, 1_000, 2_000).allowed, true);
  });

  it('rejects new keys when its bounded map is full', () => {
    const limiter = new FixedWindowRateLimiter(1);
    limiter.consume('merchant-1', 2, 60_000, 1_000);

    assert.equal(limiter.consume('merchant-2', 2, 60_000, 2_000).allowed, false);
  });
});