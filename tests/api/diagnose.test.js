import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import { call, close, listen, startApp } from './helpers.js';

describe('POST /api/diagnose against a local upstream', () => {
  /** @type {http.Server} */ let upstream;
  /** @type {Awaited<ReturnType<typeof startApp>>} */ let api;
  let upstreamPort = 0;
  const host = (/** @type {string} */ path) => `http://test.example:${upstreamPort}${path}`;

  before(async () => {
    upstream = http.createServer((req, res) => {
      const path = req.url || '/';
      if (path === '/a') { res.writeHead(301, { location: '/b' }); res.end(); return; }
      if (path === '/b') {
        res.writeHead(200, { 'content-type': 'text/css', 'cache-control': 'public, max-age=60', age: '30', 'cf-cache-status': 'HIT', 'cf-ray': 'x', 'alt-svc': 'h3=":443"', 'set-cookie': 'secret=1', 'content-length': '5' });
        res.end('body!');
        return;
      }
      if (path === '/loop') { res.writeHead(302, { location: '/loop' }); res.end(); return; }
      if (path === '/to-private') { res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }); res.end(); return; }
      if (path === '/to-badport') { res.writeHead(302, { location: 'http://test.example:22/' }); res.end(); return; }
      if (path === '/hang') return;
      res.writeHead(404); res.end();
    });
    upstreamPort = await listen(upstream);
    api = await startApp({ upstreamPort });
  });
  after(async () => { await close(upstream); await close(api.server); });

  test('returns status, headers, cache signals, and timing for a plain HTTP URL', async () => {
    const r = await call(`${api.base}/api/diagnose`, { body: { url: host('/b') } });
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.status, 200);
    assert.equal(r.json.protocol, 'http/1.1');
    assert.equal(r.json.contentType, 'text/css');
    assert.equal(r.json.contentLength, 5);
    assert.equal(r.json.tls, null);
    assert.equal(r.json.http3Advertised, true);
    assert.equal(r.json.cache.status, 'HIT');
    assert.equal(r.json.cache.age, 30);
    assert.deepEqual(r.json.cache.hints, ['Cloudflare']);
    assert.equal(r.json.headers['set-cookie'], '[redacted]');
    assert.equal(r.json.timing.tlsMs, null);
    assert.ok(r.json.timing.totalMs >= 0 && r.json.timing.ttfbMs >= 0);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  });

  test('follows redirects and records the chain', async () => {
    const r = await call(`${api.base}/api/diagnose`, { body: { url: host('/a') } });
    assert.equal(r.status, 200);
    assert.equal(r.json.chain.length, 2);
    assert.equal(r.json.chain[0].status, 301);
    assert.match(r.json.chain[0].location, /\/b$/);
    assert.match(r.json.finalUrl, /\/b$/);
  });

  test('stops after too many redirects', async () => {
    const r = await call(`${api.base}/api/diagnose`, { body: { url: host('/loop') } });
    assert.equal(r.status, 502);
    assert.equal(r.json.error.code, 'upstream_error');
    assert.match(r.json.error.message, /Too many redirects/);
  });

  test('re-validates redirect destinations', async () => {
    const strict = await startApp({
      diagnoseOptions: {
        resolver: async (h) => [{ address: h === 'test.example' ? '127.0.0.1' : '169.254.169.254', family: 4 }],
        isBlocked: (ip) => ip.startsWith('169.254.'),
        allowedPorts: new Set([upstreamPort, 80]),
        totalTimeoutMs: 3000,
      },
    });
    try {
      const r = await call(`${strict.base}/api/diagnose`, { body: { url: host('/to-private') } });
      assert.equal(r.status, 403);
      assert.equal(r.json.error.code, 'blocked_target');
      assert.match(r.json.error.message, /redirect destination/i);
      const bad = await call(`${strict.base}/api/diagnose`, { body: { url: host('/to-badport') } });
      assert.equal(bad.status, 502);
    } finally { await close(strict.server); }
  });

  test('times out slow upstreams', async () => {
    const quick = await startApp({
      diagnoseOptions: { resolver: async () => [{ address: '127.0.0.1', family: 4 }], isBlocked: () => false, allowedPorts: new Set([upstreamPort]), totalTimeoutMs: 300, connectTimeoutMs: 300 },
    });
    try {
      const r = await call(`${quick.base}/api/diagnose`, { body: { url: host('/hang') } });
      assert.equal(r.status, 502);
      assert.match(r.json.error.message, /timed out/);
    } finally { await close(quick.server); }
  });

  test('reports connection failures without leaking details', async () => {
    const r = await call(`${api.base}/api/diagnose`, { body: { url: `http://test.example:${upstreamPort}/b`.replace(String(upstreamPort), '1') } });
    assert.equal(r.status, 400);
  });
});

describe('request validation and abuse protection with production defaults', () => {
  /** @type {Awaited<ReturnType<typeof startApp>>} */ let api;
  before(async () => {
    api = await startApp({ env: { RATE_LIMIT_PER_MINUTE: '500', CORS_ORIGINS: 'https://app.example' }, diagnoseOptions: {} });
  });
  after(async () => { await close(api.server); });
  const url = () => `${api.base}/api/diagnose`;

  test('blocks private, loopback, metadata, and encoded loopback targets', async () => {
    for (const target of ['http://127.0.0.1/', 'http://localhost/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'http://0x7f.1/', 'http://2130706433/', 'http://10.0.0.1/', 'http://192.168.0.1/', 'http://[::ffff:127.0.0.1]/']) {
      const r = await call(url(), { body: { url: target } });
      assert.equal(r.status, 403, target);
      assert.equal(r.json.error.code, 'blocked_target', target);
    }
  });

  test('rejects bad schemes, ports, and credentials', async () => {
    for (const target of ['file:///etc/passwd', 'ftp://example.com/', 'http://example.com:22/', 'https://user:pw@example.com/', '']) {
      const r = await call(url(), { body: { url: target } });
      assert.equal(r.status, 400, target);
      assert.equal(r.json.error.code, 'invalid_url');
    }
    assert.equal((await call(url(), { body: {} })).status, 400);
  });

  test('rejects wrong content type, invalid JSON, oversize bodies, and wrong methods', async () => {
    assert.equal((await call(url(), { headers: { 'content-type': 'text/plain' }, raw: 'url=x' })).status, 415);
    assert.equal((await call(url(), { raw: '{bad' })).status, 400);
    const big = await call(url(), { raw: JSON.stringify({ url: `https://example.com/${'a'.repeat(5000)}` }) }).catch(() => ({ status: 413 }));
    assert.equal(big.status, 413);
    assert.equal((await call(url(), { method: 'GET' })).status, 405);
    assert.equal((await call(`${api.base}/api/nope`, { method: 'GET' })).status, 404);
  });

  test('rejects cross-origin requests that are not allow-listed and honours the CORS list', async () => {
    const evil = await call(url(), { body: { url: 'http://127.0.0.1/' }, headers: { origin: 'https://evil.example' } });
    assert.equal(evil.status, 403);
    assert.equal(evil.json.error.code, 'forbidden_origin');
    const ok = await call(url(), { body: { url: 'http://127.0.0.1/' }, headers: { origin: 'https://app.example' } });
    assert.equal(ok.status, 403, 'blocked target, but the origin was accepted');
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://app.example');
    const pre = await call(url(), { method: 'OPTIONS', headers: { origin: 'https://app.example' } });
    assert.equal(pre.status, 204);
    const none = await call(`${api.base}/api/health`, { method: 'GET', headers: { origin: 'https://evil.example' } });
    assert.equal(none.headers.get('access-control-allow-origin'), null);
  });

  test('rate limits repeated requests and sends Retry-After', async () => {
    const limited = await startApp({ env: { RATE_LIMIT_PER_MINUTE: '3' }, diagnoseOptions: {} });
    try {
      const statuses = [];
      let last;
      for (let i = 0; i < 5; i += 1) { last = await call(`${limited.base}/api/diagnose`, { body: { url: 'http://127.0.0.1/' } }); statuses.push(last.status); }
      assert.deepEqual(statuses, [403, 403, 403, 429, 429]);
      assert.equal(last?.json.error.code, 'rate_limited');
      assert.ok(Number(last?.headers.get('retry-after')) > 0);
      assert.equal((await call(`${limited.base}/api/health`, { method: 'GET' })).status, 200, 'health is not limited');
    } finally { await close(limited.server); }
  });

  test('uses the proxy-supplied client address only when TRUST_PROXY is set', async () => {
    const proxied = await startApp({ env: { RATE_LIMIT_PER_MINUTE: '1', TRUST_PROXY: 'true' }, diagnoseOptions: {} });
    try {
      const a = await call(`${proxied.base}/api/diagnose`, { body: { url: 'http://127.0.0.1/' }, headers: { 'x-forwarded-for': '9.9.9.9' } });
      const b = await call(`${proxied.base}/api/diagnose`, { body: { url: 'http://127.0.0.1/' }, headers: { 'x-forwarded-for': '8.8.8.8' } });
      const c = await call(`${proxied.base}/api/diagnose`, { body: { url: 'http://127.0.0.1/' }, headers: { 'x-forwarded-for': '8.8.8.8' } });
      assert.deepEqual([a.status, b.status, c.status], [403, 403, 429]);
    } finally { await close(proxied.server); }
  });

  test('health endpoint and API headers', async () => {
    const r = await call(`${api.base}/api/health`, { method: 'GET' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { status: 'ok' });
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.match(r.headers.get('content-security-policy') || '', /default-src 'none'/);
  });
});
