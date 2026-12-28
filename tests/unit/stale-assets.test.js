import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RETRY_KEY, assetUrlsToRefresh, shouldRetry } from '../../assets/js/lib/stale-assets.js';

const ORIGIN = 'https://cdn.example.org';

test('assetUrlsToRefresh keeps same-origin /assets/ scripts and styles only', () => {
  const entries = [
    { name: `${ORIGIN}/assets/js/main.js` },
    { name: `${ORIGIN}/assets/js/lib/ui.js?v=1#x` },
    { name: `${ORIGIN}/assets/css/main.css` },
    { name: `${ORIGIN}/assets/img/logo.svg` },
    { name: `${ORIGIN}/api/health` },
    { name: `${ORIGIN}/cdn/jquery/3.7.1/jquery.min.js` },
    { name: 'https://static.cloudflareinsights.com/beacon.min.js' },
    { name: 'not a url' },
    { name: `${ORIGIN}/assets/js/main.js` },
  ];
  assert.deepEqual(assetUrlsToRefresh(entries, ORIGIN, ['/assets/js/pages/diagnostics.js', 'https://evil.example/assets/x.js']), [
    `${ORIGIN}/assets/css/main.css`,
    `${ORIGIN}/assets/js/lib/ui.js`,
    `${ORIGIN}/assets/js/main.js`,
    `${ORIGIN}/assets/js/pages/diagnostics.js`,
  ]);
});

test('shouldRetry allows one attempt per session and fails closed without storage', () => {
  /** @type {Map<string, string>} */
  const map = new Map();
  const store = { getItem: (/** @type {string} */ k) => map.get(k) ?? null, setItem: (/** @type {string} */ k, /** @type {string} */ v) => { map.set(k, v); } };
  assert.equal(shouldRetry(store), true);
  assert.equal(map.get(RETRY_KEY), '1');
  assert.equal(shouldRetry(store), false);
  assert.equal(shouldRetry(null), false);
  const throwing = { getItem: () => { throw new Error('denied'); }, setItem: () => {} };
  assert.equal(shouldRetry(throwing), false);
  const ignoring = { getItem: () => null, setItem: () => {} };
  assert.equal(shouldRetry(ignoring), false, 'storage that does not persist cannot guard a loop');
});
