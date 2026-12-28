import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeTls, formatMs, reportToText, serviceNotice, validateInput } from '../../assets/js/lib/diagnostics.js';

test('validateInput accepts http and https only', () => {
  assert.deepEqual(validateInput(' https://example.com/a '), { ok: true, url: 'https://example.com/a' });
  for (const bad of ['', 'example.com', 'ftp://example.com', 'javascript:alert(1)', 'https://u:p@example.com', `https://example.com/${'a'.repeat(2001)}`]) {
    assert.equal(validateInput(bad).ok, false, bad);
  }
});

test('formatMs marks missing measurements', () => {
  assert.equal(formatMs(12.4), '12 ms');
  assert.equal(formatMs(null), 'Not measured');
  assert.equal(formatMs(undefined), 'Not measured');
});

test('reportToText includes the chain and headers', () => {
  const text = reportToText({ requestedUrl: 'http://a/', finalUrl: 'https://a/', status: 200, statusText: 'OK', protocol: 'h2', http3Advertised: false, checkedAt: 't', timing: { totalMs: 5 }, chain: [{ status: 301, url: 'http://a/', location: 'https://a/' }, { status: 200, url: 'https://a/', location: null }], headers: { server: 'x' } });
  assert.match(text, /1\. 301 http:\/\/a\/ -> https:\/\/a\//);
  assert.match(text, /server: x/);
  assert.match(text, /TLS: Not measured/);
});

test('describeTls distinguishes measured TLS, unmeasured https, and plain http', () => {
  assert.deepEqual(describeTls({ finalUrl: 'https://a/', tls: { protocol: 'TLSv1.3', cipher: 'TLS_AES_128_GCM_SHA256', issuer: 'R3', validTo: '2030-01-01T00:00:00.000Z', daysRemaining: 9 } }), {
    tls: 'TLSv1.3, TLS_AES_128_GCM_SHA256', certificate: 'R3, valid to 2030-01-01T00:00:00.000Z (9 days left)',
  });
  assert.deepEqual(describeTls({ finalUrl: 'https://a/', tls: null }), { tls: 'Not measured on this deployment', certificate: 'Not measured on this deployment' });
  assert.deepEqual(describeTls({ finalUrl: 'http://a/', tls: null }), { tls: 'Not used (plain HTTP)', certificate: 'Not applicable' });
});

test('serviceNotice explains availability and edge limitations', () => {
  assert.deepEqual(serviceNotice({ status: 'ok' }), { ok: true, text: 'The diagnostics service is available.' });
  const edge = serviceNotice({ status: 'ok', runtime: 'edge' });
  assert.equal(edge.ok, true);
  assert.match(edge.text, /^The diagnostics service is available\. Checks run from Cloudflare's network/);
  for (const down of [null, { status: 'down' }]) {
    const n = serviceNotice(down);
    assert.equal(n.ok, false);
    assert.match(n.text, /not reachable/);
  }
});
