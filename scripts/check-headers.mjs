#!/usr/bin/env node
// Enforces the security header policy. Without arguments it checks the repository: _headers (as
// Cloudflare Pages and the Node server apply it), the API headers in server/headers.js, the built
// HTML in _site (when present), and the site JavaScript. With --url <origin> it checks real HTTP
// responses from a deployment instead. Exits non-zero on any problem. See AGENTS.md, Security.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { API_HEADERS } from '../server/headers.js';
import { headersFor, parseHeadersFile } from '../server/static.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** @type {string[]} */
const errors = [];
const fail = (/** @type {string} */ msg) => errors.push(msg);

/** Paths whose content is public and meant for cross-origin reuse. */
const PUBLIC_PATHS = ['/cdn/jquery/3.7.1/jquery.min.js', '/data/providers.json', '/docs/openapi.json', '/llms.txt'];
const SITE_PATHS = ['/', '/providers/cloudflare/', '/diagnostics/', '/assets/js/main.js', '/assets/css/main.css'];
const FORBIDDEN_HEADERS = ['x-xss-protection', 'expect-ct', 'x-powered-by', 'x-aspnet-version', 'x-aspnetmvc-version'];
const REFERRER_POLICIES = new Set(['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin']);
const REQUIRED_PERMISSIONS = ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()', 'usb=()', 'clipboard-read=()'];

/**
 * @param {string} csp
 * @returns {Map<string, string[]>}
 */
function parseCsp(csp) {
  const map = new Map();
  for (const part of csp.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (!name) continue;
    if (map.has(name.toLowerCase())) fail(`CSP repeats directive ${name}`);
    map.set(name.toLowerCase(), values);
  }
  return map;
}

/**
 * The page CSP: deny by default, allow only same-origin resources this site uses, no unsafe sources.
 * @param {string} label
 * @param {string | undefined} csp
 */
function checkPageCsp(label, csp) {
  if (!csp) { fail(`${label}: missing Content-Security-Policy`); return; }
  const d = parseCsp(csp);
  const exact = /** @type {Record<string, string>} */ ({
    'default-src': "'none'", 'object-src': "'none'", 'base-uri': "'none'", 'frame-ancestors': "'none'", 'frame-src': "'none'",
    'worker-src': "'none'", 'require-trusted-types-for': "'script'", 'trusted-types': "'none'",
  });
  for (const [name, value] of Object.entries(exact)) {
    if ((d.get(name) || []).join(' ') !== value) fail(`${label}: CSP ${name} must be ${value}, found "${(d.get(name) || []).join(' ') || '(missing)'}"`);
  }
  for (const name of ['script-src', 'style-src', 'img-src', 'connect-src', 'font-src', 'media-src', 'manifest-src', 'form-action']) {
    if (!d.has(name)) fail(`${label}: CSP is missing ${name}`);
  }
  for (const [name, values] of d) {
    for (const v of values) {
      if (/^'unsafe-(inline|eval|hashes)'$|^'wasm-unsafe-eval'$/.test(v)) fail(`${label}: CSP ${name} allows ${v}`);
      if (v === '*' || /^(https?|data|blob|filesystem):$/.test(v) || v.includes('*')) fail(`${label}: CSP ${name} allows the broad source ${v}`);
    }
  }
  const script = d.get('script-src') || [];
  if (script.some((v) => v !== "'self'" && !/^'(sha256|sha384|sha512)-[A-Za-z0-9+/=]+'$/.test(v) && !/^'nonce-[A-Za-z0-9+/=_-]{16,}'$/.test(v))) {
    fail(`${label}: script-src may contain only 'self', hashes, or nonces; found ${script.join(' ')}`);
  }
}

/**
 * @param {string} label
 * @param {Record<string, string>} h Lowercased header names.
 * @param {{ isPublic: boolean }} kind
 */
function checkSiteHeaders(label, h, { isPublic }) {
  if (h['x-content-type-options'] !== 'nosniff') fail(`${label}: X-Content-Type-Options must be nosniff`);
  if (!isPublic) {
    checkPageCsp(label, h['content-security-policy']);
    if (h['x-frame-options'] !== 'DENY') fail(`${label}: X-Frame-Options must be DENY (matches frame-ancestors 'none'), found ${h['x-frame-options']}`);
    if (!REFERRER_POLICIES.has(h['referrer-policy'] || '')) fail(`${label}: Referrer-Policy ${h['referrer-policy']} is not strict`);
    for (const p of REQUIRED_PERMISSIONS) if (!(h['permissions-policy'] || '').split(/,\s*/).includes(p)) fail(`${label}: Permissions-Policy is missing ${p}`);
    if (h['cross-origin-opener-policy'] !== 'same-origin') fail(`${label}: Cross-Origin-Opener-Policy must be same-origin`);
    if (h['cross-origin-embedder-policy'] !== 'require-corp') fail(`${label}: Cross-Origin-Embedder-Policy must be require-corp`);
    if (h['cross-origin-resource-policy'] !== 'same-origin') fail(`${label}: Cross-Origin-Resource-Policy must be same-origin, found ${h['cross-origin-resource-policy']}`);
    if (h['access-control-allow-origin']) fail(`${label}: Access-Control-Allow-Origin must not be sent on site pages and assets`);
  } else {
    if (h['access-control-allow-origin'] !== '*') fail(`${label}: public file should send Access-Control-Allow-Origin: *`);
    if (h['cross-origin-resource-policy'] !== 'cross-origin') fail(`${label}: public file should send Cross-Origin-Resource-Policy: cross-origin`);
  }
  const hsts = /max-age=(\d+)/.exec(h['strict-transport-security'] || '');
  if (!hsts || Number(hsts[1]) < 15552000) fail(`${label}: Strict-Transport-Security needs max-age of at least 15552000 (180 days)`);
  for (const name of FORBIDDEN_HEADERS) if (h[name] !== undefined) fail(`${label}: remove ${name} (${h[name]})`);
}

/**
 * @param {string} label
 * @param {Record<string, string>} h
 */
function checkApiHeaders(label, h) {
  const d = parseCsp(h['content-security-policy'] || '');
  if ((d.get('default-src') || []).join(' ') !== "'none'" || (d.get('frame-ancestors') || []).join(' ') !== "'none'") fail(`${label}: API CSP must be default-src 'none' with frame-ancestors 'none'`);
  if (h['cache-control'] !== 'no-store') fail(`${label}: API responses must be no-store`);
  if (h['x-content-type-options'] !== 'nosniff') fail(`${label}: API responses need nosniff`);
  if (h['x-frame-options'] !== 'DENY') fail(`${label}: API responses need X-Frame-Options: DENY`);
  if (h['cross-origin-resource-policy'] !== 'same-origin') fail(`${label}: API responses need Cross-Origin-Resource-Policy: same-origin`);
  if (!REFERRER_POLICIES.has(h['referrer-policy'] || '')) fail(`${label}: API Referrer-Policy is not strict`);
  if (h['access-control-allow-origin'] === '*') fail(`${label}: API must not allow every origin`);
  for (const name of FORBIDDEN_HEADERS) if (h[name] !== undefined) fail(`${label}: remove ${name}`);
}

/** HTML must not need any CSP allowance: no inline code, inline styles, or javascript: URLs. */
function checkBuiltHtml() {
  const site = path.join(ROOT, '_site');
  if (!fs.existsSync(site)) return 0;
  /** @param {string} dir @returns {string[]} */
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'cdn' ? [] : walk(full);
    return e.name.endsWith('.html') ? [full] : [];
  });
  const files = walk(site);
  for (const file of files) {
    const rel = path.relative(site, file);
    const html = fs.readFileSync(file, 'utf8');
    for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
      const attrs = m[1];
      if (/\ssrc="\/[^"]*"/.test(attrs)) continue;
      if (/\stype="application\/(ld\+)?json"/.test(attrs)) continue;
      fail(`${rel}: inline or third-party <script${attrs}>`);
    }
    if (/<style[\s>]/i.test(html)) fail(`${rel}: <style> element (style-src does not allow inline styles)`);
    if (/\sstyle="/i.test(html)) fail(`${rel}: style attribute (style-src does not allow inline styles)`);
    const handler = html.match(/<[a-z][^>]*\son[a-z]+=/i);
    if (handler) fail(`${rel}: inline event handler ${handler[0].slice(0, 60)}`);
    if (/(href|src|action)="\s*javascript:/i.test(html)) fail(`${rel}: javascript: URL`);
    if (/<meta[^>]+http-equiv="Content-Security-Policy"/i.test(html)) fail(`${rel}: CSP in a <meta> tag; set it in _headers`);
  }
  return files.length;
}

/** Site JavaScript must work under Trusted Types with no policies and without eval. */
function checkJavaScript() {
  const dir = path.join(ROOT, 'assets', 'js');
  /** @param {string} d @returns {string[]} */
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
  const sinks = /\.(innerHTML|outerHTML)\s*[+]?=|insertAdjacentHTML\(|document\.write(ln)?\(|\beval\(|new Function\(|set(Timeout|Interval)\(\s*['"`]|createContextualFragment\(|\.srcdoc\s*=|setAttribute\(\s*['"](on[a-z]+|style|srcdoc)['"]/;
  for (const file of walk(dir)) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => { if (sinks.test(line)) fail(`${path.relative(ROOT, file)}:${i + 1}: code that Trusted Types or the CSP would block: ${line.trim().slice(0, 100)}`); });
  }
}

/** @param {string} origin */
async function checkDeployment(origin) {
  /** @param {Response} r */
  const headersOf = (r) => Object.fromEntries([...r.headers].map(([k, v]) => [k.toLowerCase(), v]));
  for (const p of SITE_PATHS) checkSiteHeaders(`${origin}${p}`, headersOf(await fetch(`${origin}${p}`)), { isPublic: false });
  const missing = await fetch(`${origin}/no-such-page-${Date.now()}/`);
  if (missing.status !== 404) fail(`${origin}: unknown page returned ${missing.status}, expected 404`);
  checkSiteHeaders(`${origin} 404 page`, headersOf(missing), { isPublic: false });
  for (const p of PUBLIC_PATHS) checkSiteHeaders(`${origin}${p}`, headersOf(await fetch(`${origin}${p}`)), { isPublic: true });
  checkApiHeaders(`${origin}/api/health`, headersOf(await fetch(`${origin}/api/health`)));
  const rejected = await fetch(`${origin}/api/diagnose`, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' });
  if (rejected.status !== 403) fail(`${origin}/api/diagnose: a foreign Origin returned ${rejected.status}, expected 403`);
  checkApiHeaders(`${origin}/api/diagnose (403)`, headersOf(rejected));
}

const urlIndex = process.argv.indexOf('--url');
if (urlIndex !== -1) {
  const origin = (process.argv[urlIndex + 1] || '').replace(/\/$/, '');
  if (!/^https:\/\//.test(origin)) { console.error('Usage: node scripts/check-headers.mjs --url https://host'); process.exit(2); }
  await checkDeployment(origin);
  if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} header problem(s) on ${origin}.`); process.exit(1); }
  console.log(`Production header check passed for ${origin}.`);
} else {
  const rules = parseHeadersFile(fs.readFileSync(path.join(ROOT, '_headers'), 'utf8'));
  for (const p of SITE_PATHS) checkSiteHeaders(`_headers ${p}`, headersFor(rules, p), { isPublic: false });
  for (const p of PUBLIC_PATHS) checkSiteHeaders(`_headers ${p}`, headersFor(rules, p), { isPublic: true });
  checkApiHeaders('server/headers.js API_HEADERS', API_HEADERS);
  checkJavaScript();
  const pages = checkBuiltHtml();
  if (errors.length) { console.error(errors.join('\n')); console.error(`\n${errors.length} header problem(s).`); process.exit(1); }
  console.log(`Header check passed: _headers, API headers, site JavaScript${pages ? `, and ${pages} built pages` : ' (no _site build found, HTML not checked)'}.`);
}
