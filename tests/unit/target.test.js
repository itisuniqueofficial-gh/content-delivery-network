import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../../server/errors.js';
import { parseTarget, resolveSafe } from '../../server/target.js';

/** @param {() => unknown} fn @param {string} code */
const throwsCode = (fn, code) => assert.throws(fn, (e) => e instanceof ApiError && e.code === code);

test('accepts public http and https URLs', () => {
  assert.equal(parseTarget('https://cdn.example.com/a.js').hostname, 'cdn.example.com');
  assert.equal(parseTarget('  http://example.com:80/x ').port, '');
  assert.equal(parseTarget('https://example.com:443/').port, '');
});

test('rejects non-strings, empty, and oversized input', () => {
  throwsCode(() => parseTarget(undefined), 'invalid_url');
  throwsCode(() => parseTarget(''), 'invalid_url');
  throwsCode(() => parseTarget(`https://example.com/${'a'.repeat(2100)}`), 'invalid_url');
});

test('rejects unsupported schemes, credentials, and ports', () => {
  for (const url of ['ftp://example.com/', 'file:///etc/passwd', 'javascript:alert(1)', 'gopher://example.com/']) throwsCode(() => parseTarget(url), 'invalid_url');
  throwsCode(() => parseTarget('https://user:pass@example.com/'), 'invalid_url');
  for (const url of ['http://example.com:22/', 'https://example.com:8443/', 'http://example.com:6379/']) throwsCode(() => parseTarget(url), 'invalid_url');
});

test('rejects non-public hostnames', () => {
  for (const url of ['http://localhost/', 'http://app.localhost/', 'http://printer.local/', 'http://db.internal/', 'http://intranet/', 'http://router.home.arpa/']) {
    throwsCode(() => parseTarget(url), 'blocked_target');
  }
});

test('resolveSafe rejects private resolutions, including mixed answers', async () => {
  const url = new URL('https://example.com/');
  await assert.rejects(resolveSafe(url, { resolver: async () => [{ address: '10.0.0.5', family: 4 }] }), { code: 'blocked_target' });
  await assert.rejects(resolveSafe(url, { resolver: async () => [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }] }), { code: 'blocked_target' });
  await assert.rejects(resolveSafe(url, { resolver: async () => [] }), { code: 'upstream_error' });
  await assert.rejects(resolveSafe(url, { resolver: async () => { throw new Error('ENOTFOUND'); } }), { code: 'upstream_error' });
});

test('resolveSafe returns a public address and blocks IP literals', async () => {
  const ok = await resolveSafe(new URL('https://example.com/'), { resolver: async () => [{ address: '93.184.216.34', family: 4 }] });
  assert.equal(ok.address, '93.184.216.34');
  await assert.rejects(resolveSafe(new URL('http://127.0.0.1/')), { code: 'blocked_target' });
  await assert.rejects(resolveSafe(new URL('http://[::1]/')), { code: 'blocked_target' });
  await assert.rejects(resolveSafe(new URL('http://2130706433/')), { code: 'blocked_target' });
});
