import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagnoseEdge } from '../../edge/diagnose.js';
import { createDohResolver } from '../../edge/doh.js';
import { createDiagnoseHandler, healthResponse } from '../../edge/handler.js';
import { onRequest, onRequestPost } from '../../functions/api/diagnose.js';
import { onRequestGet } from '../../functions/api/health.js';
import { RateLimiter } from '../../server/rate-limit.js';

/** @typedef {{ url: string, init: RequestInit | undefined }} Call */

/**
 * Fake fetch: answers by URL and records every call.
 * @param {(url: string, init?: RequestInit) => Response | Promise<Response>} respond
 */
function fakeFetch(respond) {
  /** @type {Call[]} */
  const calls = [];
  const impl = /** @type {typeof fetch} */ (async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    return respond(url, init);
  });
  return { impl, calls };
}

/** @param {Record<string, string[]>} table host -> addresses */
const resolverFrom = (table) => async (/** @type {string} */ host) => (table[host] || []).map((address) => ({ address, family: /** @type {4 | 6} */ (address.includes(':') ? 6 : 4) }));

const PUBLIC = { 'example.com': ['93.184.216.34'], 'cdn.example.net': ['2606:4700::1'], 'evil.example': ['10.0.0.1'], 'mixed.example': ['8.8.8.8', '127.0.0.1'] };

// DNS over HTTPS resolver

test('DoH resolver returns A and AAAA answers and ignores CNAME records', async () => {
  const { impl, calls } = fakeFetch((url) => {
    const type = new URL(url).searchParams.get('type');
    const answer = type === 'A'
      ? [{ type: 5, data: 'alias.example.' }, { type: 1, data: '93.184.216.34' }]
      : [{ type: 28, data: '2606:2800:220:1::1' }];
    return Response.json({ Status: 0, Answer: answer });
  });
  const records = await createDohResolver(impl)('example.com');
  assert.deepEqual(records, [{ address: '93.184.216.34', family: 4 }, { address: '2606:2800:220:1::1', family: 6 }]);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.url.startsWith('https://cloudflare-dns.com/dns-query?name=example.com&type=')));
});

test('DoH resolver treats NXDOMAIN as no records and fails closed on other errors', async () => {
  assert.deepEqual(await createDohResolver(fakeFetch(() => Response.json({ Status: 3 })).impl)('nope.example'), []);
  await assert.rejects(createDohResolver(fakeFetch(() => Response.json({ Status: 2 })).impl)('x.example'));
  await assert.rejects(createDohResolver(fakeFetch(() => new Response('', { status: 500 })).impl)('x.example'));
});

// diagnoseEdge

test('diagnoseEdge reports status, headers, and cache, with unmeasurable fields as null', async () => {
  const { impl, calls } = fakeFetch(() => new Response('body', {
    status: 200,
    headers: { 'content-type': 'text/css', 'content-length': '4', 'cf-cache-status': 'HIT', 'alt-svc': 'h3=":443"', 'set-cookie': 'secret=1' },
  }));
  const r = await diagnoseEdge('https://example.com/a.css', { fetch: impl, resolver: resolverFrom(PUBLIC) });
  assert.equal(r.ok, true);
  assert.equal(r.runtime, 'edge');
  assert.equal(r.status, 200);
  assert.equal(r.finalUrl, 'https://example.com/a.css');
  assert.equal(r.http3Advertised, true);
  assert.equal(r.contentLength, 4);
  assert.equal(r.cache.status, 'HIT');
  assert.deepEqual(r.cache.hints, []);
  assert.equal(r.headers['set-cookie'], '[redacted]');
  assert.equal(r.protocol, null);
  assert.equal(r.tls, null);
  assert.equal(r.address, null);
  assert.equal(r.timing.dnsMs, null);
  assert.equal(r.timing.connectMs, null);
  assert.equal(typeof r.timing.ttfbMs, 'number');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init?.redirect, 'manual');
  assert.equal(calls[0].init?.method, 'GET');
});

test('diagnoseEdge rejects names that resolve to blocked addresses, including mixed answers', async () => {
  const { impl, calls } = fakeFetch(() => new Response(null));
  await assert.rejects(diagnoseEdge('https://evil.example/', { fetch: impl, resolver: resolverFrom(PUBLIC) }), { code: 'blocked_target' });
  await assert.rejects(diagnoseEdge('https://mixed.example/', { fetch: impl, resolver: resolverFrom(PUBLIC) }), { code: 'blocked_target' });
  await assert.rejects(diagnoseEdge('https://unknown.example/', { fetch: impl, resolver: resolverFrom(PUBLIC) }), { code: 'upstream_error' });
  assert.equal(calls.length, 0, 'no request is sent to a rejected target');
});

test('diagnoseEdge rejects invalid URLs, ports, internal names, and IP literals before any request', async () => {
  const { impl, calls } = fakeFetch(() => new Response(null));
  const opts = { fetch: impl, resolver: resolverFrom(PUBLIC) };
  await assert.rejects(diagnoseEdge('ftp://example.com/', opts), { code: 'invalid_url' });
  await assert.rejects(diagnoseEdge('https://example.com:8443/', opts), { code: 'invalid_url' });
  await assert.rejects(diagnoseEdge('https://user:pw@example.com/', opts), { code: 'invalid_url' });
  await assert.rejects(diagnoseEdge('http://printer.local/', opts), { code: 'blocked_target' });
  await assert.rejects(diagnoseEdge('http://169.254.169.254/', opts), { code: 'blocked_target' });
  await assert.rejects(diagnoseEdge('http://[::1]/', opts), { code: 'blocked_target' });
  await assert.rejects(diagnoseEdge('http://8.8.8.8/', opts), { code: 'invalid_url' });
  assert.equal(calls.length, 0);
});

test('diagnoseEdge follows redirects and validates every destination', async () => {
  const { impl, calls } = fakeFetch((url) => (url === 'http://example.com/'
    ? new Response(null, { status: 301, headers: { location: 'https://cdn.example.net/x' } })
    : new Response(null, { status: 200 })));
  const r = await diagnoseEdge('http://example.com/', { fetch: impl, resolver: resolverFrom(PUBLIC) });
  assert.equal(r.finalUrl, 'https://cdn.example.net/x');
  assert.deepEqual(r.chain.map((h) => [h.status, h.url]), [[301, 'http://example.com/'], [200, 'https://cdn.example.net/x']]);
  assert.equal(calls.length, 2);

  const toPrivate = fakeFetch(() => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }));
  await assert.rejects(diagnoseEdge('https://example.com/', { fetch: toPrivate.impl, resolver: resolverFrom(PUBLIC) }), (e) => {
    assert.equal(/** @type {any} */ (e).code, 'blocked_target');
    assert.match(/** @type {Error} */ (e).message, /redirect destination was rejected/);
    return true;
  });
  assert.equal(toPrivate.calls.length, 1, 'the private destination is never fetched');

  const toPort = fakeFetch(() => new Response(null, { status: 302, headers: { location: 'http://example.com:22/' } }));
  await assert.rejects(diagnoseEdge('https://example.com/', { fetch: toPort.impl, resolver: resolverFrom(PUBLIC) }), { code: 'upstream_error' });

  const toMetadata = fakeFetch(() => new Response(null, { status: 307, headers: { location: 'http://169.254.169.254/latest/' } }));
  await assert.rejects(diagnoseEdge('https://example.com/', { fetch: toMetadata.impl, resolver: resolverFrom(PUBLIC) }), { code: 'blocked_target' });
  assert.equal(toMetadata.calls.length, 1);
});

test('diagnoseEdge stops after the redirect limit', async () => {
  const loop = fakeFetch(() => new Response(null, { status: 302, headers: { location: 'https://example.com/' } }));
  await assert.rejects(diagnoseEdge('https://example.com/', { fetch: loop.impl, resolver: resolverFrom(PUBLIC), maxRedirects: 3 }), /Too many redirects/);
  assert.equal(loop.calls.length, 4);
});

test('diagnoseEdge maps timeouts and network failures to upstream errors', async () => {
  const timeout = fakeFetch(() => { throw new DOMException('timed out', 'TimeoutError'); });
  await assert.rejects(diagnoseEdge('https://example.com/', { fetch: timeout.impl, resolver: resolverFrom(PUBLIC) }), { code: 'upstream_error', message: 'The request timed out.' });
  const failed = fakeFetch(() => { throw new TypeError('network'); });
  await assert.rejects(diagnoseEdge('https://example.com/', { fetch: failed.impl, resolver: resolverFrom(PUBLIC) }), { code: 'upstream_error', message: 'The request failed.' });
});

// Handler

const SITE = 'https://cdn.itisuniqueofficial.com';
/** @param {Record<string, string>} [headers] @param {BodyInit | null} [body] @param {string} [method] */
const post = (headers = {}, body = JSON.stringify({ url: 'https://example.com/' }), method = 'POST') =>
  new Request(`${SITE}/api/diagnose`, { method, headers: { 'content-type': 'application/json', origin: SITE, 'cf-connecting-ip': '203.0.113.7', ...headers }, body });

test('handler returns the diagnosis with API security headers', async () => {
  /** @type {string[]} */
  const seen = [];
  const handle = createDiagnoseHandler({ diagnose: async (url) => { seen.push(url); return /** @type {any} */ ({ ok: true, status: 200 }); } });
  const res = await handle(post());
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, status: 200 });
  assert.deepEqual(seen, ['https://example.com/']);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('handler enforces method, origin, media type, body size, and JSON', async () => {
  const handle = createDiagnoseHandler({ diagnose: async () => /** @type {any} */ ({ ok: true }) });
  const code = async (/** @type {Request} */ req) => { const r = await handle(req); return [r.status, (await r.json()).error?.code]; };
  assert.deepEqual(await code(new Request(`${SITE}/api/diagnose`, { method: 'PUT' })), [405, 'method_not_allowed']);
  assert.deepEqual(await code(post({ origin: 'https://evil.example' })), [403, 'forbidden_origin']);
  assert.deepEqual(await code(post({ origin: 'null' })), [403, 'forbidden_origin']);
  assert.deepEqual(await code(post({ 'content-type': 'text/plain' })), [415, 'unsupported_media_type']);
  assert.deepEqual(await code(post({ 'content-length': '5000' })), [413, 'payload_too_large']);
  assert.deepEqual(await code(post({}, JSON.stringify({ url: 'x'.repeat(3000) }))), [413, 'payload_too_large']);
  assert.deepEqual(await code(post({}, '{not json')), [400, 'invalid_json']);
});

test('handler without an Origin header is allowed (same-origin tools, curl)', async () => {
  const handle = createDiagnoseHandler({ diagnose: async () => /** @type {any} */ ({ ok: true }) });
  const req = new Request(`${SITE}/api/diagnose`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"url":"https://example.com/"}' });
  assert.equal((await handle(req)).status, 200);
});

test('handler rate limits per client IP with Retry-After', async () => {
  const handle = createDiagnoseHandler({ limiter: new RateLimiter({ limit: 2, windowMs: 60000 }), diagnose: async () => /** @type {any} */ ({ ok: true }) });
  assert.equal((await handle(post())).status, 200);
  assert.equal((await handle(post())).status, 200);
  const limited = await handle(post());
  assert.equal(limited.status, 429);
  assert.equal((await limited.json()).error.code, 'rate_limited');
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  assert.equal((await handle(post({ 'cf-connecting-ip': '198.51.100.2' }))).status, 200, 'other clients are unaffected');
});

test('handler caps concurrent diagnoses', async () => {
  /** @type {() => void} */
  let release = () => {};
  const gate = new Promise((r) => { release = () => r(undefined); });
  const handle = createDiagnoseHandler({ maxConcurrent: 1, diagnose: async () => { await gate; return /** @type {any} */ ({ ok: true }); } });
  const first = handle(post());
  await new Promise((r) => setTimeout(r, 10));
  const second = await handle(post({ 'cf-connecting-ip': '198.51.100.3' }));
  assert.equal(second.status, 429);
  assert.equal((await second.json()).error.code, 'busy');
  release();
  assert.equal((await first).status, 200);
});

test('handler hides internal errors and maps API errors', async () => {
  const handle = createDiagnoseHandler({ diagnose: async () => { throw new Error('secret internal detail'); } });
  const originalError = console.error;
  console.error = () => {};
  try {
    const res = await handle(post());
    assert.equal(res.status, 500);
    const text = await res.text();
    assert.doesNotMatch(text, /secret internal detail/);
  } finally {
    console.error = originalError;
  }
  const real = createDiagnoseHandler({ diagnose: (url) => diagnoseEdge(url, { fetch: fakeFetch(() => new Response(null)).impl, resolver: resolverFrom(PUBLIC) }) });
  const blocked = await real(post({}, JSON.stringify({ url: 'https://evil.example/' })));
  assert.equal(blocked.status, 403);
  assert.equal((await blocked.json()).error.code, 'blocked_target');
});

// Pages Function entry points

test('Pages Functions expose health, POST diagnose, and 405 for other methods', async () => {
  for (const res of [healthResponse(), onRequestGet()]) {
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok', runtime: 'edge' });
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
  const other = onRequest();
  assert.equal(other.status, 405);
  assert.equal(other.headers.get('allow'), 'POST');
  const bad = await onRequestPost({ request: post({ origin: 'https://evil.example' }) });
  assert.equal(bad.status, 403);
});
