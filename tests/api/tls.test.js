import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http2 from 'node:http2';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { call, close, startApp } from './helpers.js';

let hasOpenssl = true;
try { execFileSync('openssl', ['version'], { stdio: 'ignore' }); } catch { hasOpenssl = false; }

describe('HTTPS diagnostics with a throwaway certificate', { skip: !hasOpenssl && 'openssl is not installed' }, () => {
  /** @type {http2.Http2SecureServer} */ let upstream;
  /** @type {Awaited<ReturnType<typeof startApp>>} */ let api;
  let port = 0;
  let dir = '';

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdn-tls-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem'), '-days', '2', '-subj', '/CN=test.example/O=Test Org', '-addext', 'subjectAltName=DNS:test.example'], { stdio: 'ignore' });
    const cert = fs.readFileSync(path.join(dir, 'cert.pem'));
    upstream = http2.createSecureServer({ key: fs.readFileSync(path.join(dir, 'key.pem')), cert, allowHTTP1: true });
    upstream.on('request', (req, res) => { res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); res.end('ok'); });
    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', () => resolve(undefined)));
    port = /** @type {import('node:net').AddressInfo} */ (upstream.address()).port;
    api = await startApp({
      diagnoseOptions: { resolver: async () => [{ address: '127.0.0.1', family: 4 }], isBlocked: () => false, allowedPorts: new Set([port]), tlsOptions: { ca: cert }, totalTimeoutMs: 4000 },
    });
  });
  after(async () => { await close(api.server); upstream.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  test('negotiates HTTP/2 and reports certificate details', async () => {
    const r = await call(`${api.base}/api/diagnose`, { body: { url: `https://test.example:${port}/` } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.protocol, 'h2');
    assert.equal(r.json.status, 200);
    assert.match(r.json.tls.protocol, /^TLSv1\.[23]$/);
    assert.equal(r.json.tls.subject, 'test.example');
    assert.equal(r.json.tls.issuer, 'Test Org');
    assert.ok(r.json.tls.daysRemaining >= 0 && r.json.tls.daysRemaining <= 2);
    assert.ok(typeof r.json.timing.tlsMs === 'number');
  });

  test('refuses certificates that are not trusted', async () => {
    const untrusting = await startApp({
      diagnoseOptions: { resolver: async () => [{ address: '127.0.0.1', family: 4 }], isBlocked: () => false, allowedPorts: new Set([port]), totalTimeoutMs: 4000 },
    });
    try {
      const r = await call(`${untrusting.base}/api/diagnose`, { body: { url: `https://test.example:${port}/` } });
      assert.equal(r.status, 502);
      assert.match(r.json.error.message, /certificate/i);
    } finally { await close(untrusting.server); }
  });
});
