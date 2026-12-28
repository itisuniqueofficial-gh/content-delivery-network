import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMs, reportToText, validateInput } from '../../assets/js/lib/diagnostics.js';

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
