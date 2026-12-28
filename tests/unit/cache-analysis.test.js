import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeCache } from '../../server/cache-analysis.js';

test('detects cache status and signatures from headers', () => {
  const r = analyzeCache({ 'cf-cache-status': 'HIT', 'cf-ray': 'abc', age: '120', 'cache-control': 'public, max-age=60' });
  assert.equal(r.status, 'HIT');
  assert.equal(r.statusHeader, 'cf-cache-status');
  assert.equal(r.age, 120);
  assert.deepEqual(r.hints, ['Cloudflare']);
});

test('reads x-cache values with multiple tiers', () => {
  assert.equal(analyzeCache({ 'x-cache': 'Miss from cloudfront', 'x-amz-cf-id': 'x' }).status, 'MISS');
  assert.deepEqual(analyzeCache({ 'x-served-by': 'cache-fra-1', 'x-cache': 'HIT, HIT' }).hints, ['Fastly']);
});

test('reports nothing when no signals exist', () => {
  const r = analyzeCache({ server: 'nginx' });
  assert.equal(r.status, null);
  assert.equal(r.age, null);
  assert.deepEqual(r.hints, []);
});

test('ignores a non-numeric age', () => {
  assert.equal(analyzeCache({ age: 'soon' }).age, null);
});
