import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RateLimiter } from '../../server/rate-limit.js';

test('allows up to the limit then blocks with a retry time', () => {
  let t = 1000;
  const limiter = new RateLimiter({ limit: 2, windowMs: 60000, now: () => t });
  assert.equal(limiter.take('a').allowed, true);
  assert.equal(limiter.take('a').allowed, true);
  const third = limiter.take('a');
  assert.equal(third.allowed, false);
  assert.equal(third.retryAfterSeconds, 60);
  assert.equal(limiter.take('b').allowed, true, 'other clients are unaffected');
  t += 60000;
  assert.equal(limiter.take('a').allowed, true, 'window resets');
});

test('sweep removes expired entries', () => {
  let t = 0;
  const limiter = new RateLimiter({ limit: 1, windowMs: 10, now: () => t });
  limiter.take('x');
  t = 50;
  limiter.sweep();
  assert.equal(limiter.hits.size, 0);
});
