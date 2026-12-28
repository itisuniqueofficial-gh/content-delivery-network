import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { headersFor, parseHeadersFile, parseRedirectsFile } from '../../server/static.js';
import { call, close, startApp } from './helpers.js';

describe('static file serving', () => {
  /** @type {Awaited<ReturnType<typeof startApp>>} */ let api;
  let dir = '';
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdn-static-'));
    fs.mkdirSync(path.join(dir, 'about'));
    fs.writeFileSync(path.join(dir, 'index.html'), '<h1>home</h1>');
    fs.writeFileSync(path.join(dir, 'about', 'index.html'), '<h1>about</h1>');
    fs.writeFileSync(path.join(dir, '404.html'), '<h1>missing</h1>');
    fs.writeFileSync(path.join(dir, 'app.js'), 'x'.repeat(5000));
    fs.writeFileSync(path.join(dir, '_headers'), '/*\n  X-Test: yes\n\n/app.js\n  Cache-Control: public, max-age=99\n');
    fs.writeFileSync(path.join(dir, '_redirects'), '/old/ /about/ 301\n');
    fs.writeFileSync(path.join(path.dirname(dir), 'secret.txt'), 'secret');
    api = await startApp({ env: { STATIC_DIR: dir }, diagnoseOptions: {} });
  });
  after(async () => { await close(api.server); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(path.join(path.dirname(dir), 'secret.txt'), { force: true }); });

  test('serves pages, directory indexes, and applies _headers rules', async () => {
    const home = await call(`${api.base}/`, { method: 'GET' });
    assert.equal(home.status, 200);
    assert.equal(home.headers.get('x-test'), 'yes');
    assert.equal((await call(`${api.base}/about/`, { method: 'GET' })).text, '<h1>about</h1>');
    const js = await call(`${api.base}/app.js`, { method: 'GET' });
    assert.equal(js.headers.get('cache-control'), 'public, max-age=99');
  });

  test('redirects directories without a trailing slash and applies _redirects', async () => {
    const dirRedirect = await fetch(`${api.base}/about`, { redirect: 'manual' });
    assert.equal(dirRedirect.status, 301);
    assert.equal(dirRedirect.headers.get('location'), '/about/');
    const moved = await fetch(`${api.base}/old/`, { redirect: 'manual' });
    assert.equal(moved.status, 301);
    assert.equal(moved.headers.get('location'), '/about/');
  });

  test('returns a real 404 status with the custom page', async () => {
    const r = await call(`${api.base}/nope`, { method: 'GET' });
    assert.equal(r.status, 404);
    assert.equal(r.text, '<h1>missing</h1>');
  });

  test('blocks path traversal and hidden files', async () => {
    for (const p of ['/..%2fsecret.txt', '/%2e%2e/secret.txt', '/_headers', '/_redirects', '/%00']) {
      const r = await fetch(`${api.base}${p}`, { redirect: 'manual' });
      assert.equal(r.status, 404, p);
      assert.ok(!(await r.text()).includes('secret'), p);
    }
  });

  test('compresses text, supports conditional requests, and rejects other methods', async () => {
    const r = await fetch(`${api.base}/app.js`, { headers: { 'accept-encoding': 'gzip' } });
    assert.equal(r.headers.get('content-encoding'), 'gzip');
    const etag = r.headers.get('etag') || '';
    const cached = await fetch(`${api.base}/app.js`, { headers: { 'if-none-match': etag } });
    assert.equal(cached.status, 304);
    const post = await fetch(`${api.base}/app.js`, { method: 'POST' });
    assert.equal(post.status, 405);
  });
});

test('parsers handle comments and globs', () => {
  const rules = parseHeadersFile('# c\n/assets/*\n  Cache-Control: x\n');
  assert.equal(rules[0].pattern.test('/assets/a/b.css'), true);
  assert.equal(rules[0].pattern.test('/other'), false);
  assert.deepEqual(parseRedirectsFile('# c\n/a /b 302\nbad line\n'), [{ from: '/a', to: '/b', status: 302 }]);
});

test('headers combine like Cloudflare Pages: joined duplicates and "! Name" detach', () => {
  const rules = parseHeadersFile('/*\n  Cache-Control: no-transform\n  X-A: 1\n/assets/*\n  ! Cache-Control\n  Cache-Control: public, no-cache\n/docs/*\n  X-A: 2\n');
  assert.deepEqual(headersFor(rules, '/'), { 'cache-control': 'no-transform', 'x-a': '1' });
  assert.deepEqual(headersFor(rules, '/assets/app.js'), { 'cache-control': 'public, no-cache', 'x-a': '1' });
  assert.deepEqual(headersFor(rules, '/docs/a/'), { 'cache-control': 'no-transform', 'x-a': '1, 2' });
});
