import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCustomUrl, buildLocalUrl, buildPublicUrl, fileError } from '../../assets/js/lib/url-builder.js';

test('builds npm URLs for jsDelivr and unpkg style bases', () => {
  const r = buildPublicUrl({ kind: 'npm', base: 'https://cdn.jsdelivr.net/npm/', package: 'jquery', version: '3.7.1', file: '/dist/jquery.min.js' });
  assert.deepEqual(r, { ok: true, url: 'https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js' });
  const scoped = buildPublicUrl({ kind: 'npm', base: 'https://unpkg.com/', package: '@popperjs/core', version: '2.11.8', file: '' });
  assert.deepEqual(scoped, { ok: true, url: 'https://unpkg.com/@popperjs/core@2.11.8' });
});

test('builds GitHub and cdnjs URLs', () => {
  assert.deepEqual(buildPublicUrl({ kind: 'gh', base: 'https://cdn.jsdelivr.net/gh/', user: 'jquery', repo: 'jquery', ref: '3.7.1', file: 'dist/jquery.js' }),
    { ok: true, url: 'https://cdn.jsdelivr.net/gh/jquery/jquery@3.7.1/dist/jquery.js' });
  assert.deepEqual(buildPublicUrl({ kind: 'cdnjs', base: 'https://cdnjs.cloudflare.com/ajax/libs/', library: 'jquery', version: '3.7.1', file: 'jquery.min.js' }),
    { ok: true, url: 'https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js' });
});

test('requires pinned versions and required files', () => {
  const r = buildPublicUrl({ kind: 'npm', base: 'https://unpkg.com/', package: 'react', version: '', file: '' });
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.errors.version);
  const g = buildPublicUrl({ kind: 'gh', base: 'x/', user: 'a', repo: 'b', ref: 'v1', file: '' });
  assert.ok(!g.ok && g.errors.file);
});

test('rejects invalid names, ranges, and path traversal', () => {
  for (const bad of [{ package: 'Bad Name' }, { package: '../x' }, { version: '^1.0.0' }, { version: '1.0.0/evil' }, { file: '../secret' }, { file: 'a/../../b' }, { file: 'a b' }, { file: 'a?x=1' }, { file: 'a\\b' }]) {
    const r = buildPublicUrl({ kind: 'npm', base: 'https://unpkg.com/', package: 'react', version: '18.3.1', file: 'ok.js', ...bad });
    assert.equal(r.ok, false, JSON.stringify(bad));
  }
  assert.equal(fileError('a/b.js'), null);
});

test('custom URLs join a base with the path and query of an origin', () => {
  assert.deepEqual(buildCustomUrl({ base: 'https://cdn.example.com', asset: 'https://www.example.org/assets/app.css?v=3#top' }), { ok: true, url: 'https://cdn.example.com/assets/app.css?v=3' });
  assert.deepEqual(buildCustomUrl({ base: 'https://cdn.example.com/', asset: '/img/logo.png' }), { ok: true, url: 'https://cdn.example.com/img/logo.png' });
  assert.deepEqual(buildCustomUrl({ base: 'https://cdn.example.com/static/', asset: 'img/logo.png' }), { ok: true, url: 'https://cdn.example.com/static/img/logo.png' });
});

test('custom URLs reject unsafe bases and assets', () => {
  const badBases = ['', 'cdn.example.com', 'http://cdn.example.com', 'https://user:pw@cdn.example.com', 'https://cdn.example.com?x=1', 'https://localhost', 'https://127.0.0.1', 'https://[::1]'];
  for (const base of badBases) assert.equal(buildCustomUrl({ base, asset: '/a.js' }).ok, false, base);
  for (const asset of ['', '/', '//evil.com/a.js', 'javascript:alert(1)', 'ftp://x.com/a', '/a/../b', 'https://u:p@x.com/a.js', '/a b.js']) {
    assert.equal(buildCustomUrl({ base: 'https://cdn.example.com', asset }).ok, false, asset);
  }
});

test('local URLs only accept files under /cdn/', () => {
  assert.deepEqual(buildLocalUrl('https://cdn.example.com/', '/cdn/jquery/3.7.1/jquery.min.js'), { ok: true, url: 'https://cdn.example.com/cdn/jquery/3.7.1/jquery.min.js' });
  assert.equal(buildLocalUrl('https://cdn.example.com', '/etc/passwd').ok, false);
  assert.equal(buildLocalUrl('https://cdn.example.com', '/cdn/../etc/passwd').ok, false);
});
