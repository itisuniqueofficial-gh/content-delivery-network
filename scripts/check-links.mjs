#!/usr/bin/env node
// Checks every external URL in _data/providers.yml (websites, docs, pricing, API references),
// the URL builder examples, and the original_source URLs in _data/cdns.yml.
// Network dependent, so it runs on a schedule and on demand, not on every push.
// Usage: node scripts/check-links.mjs [--examples-only]
import fs from 'node:fs';
import { EXAMPLES, buildPublicUrl } from '../assets/js/lib/url-builder.js';

const providers = JSON.parse(fs.readFileSync(new URL('../_site/data/providers.json', import.meta.url), 'utf8'));
const examplesOnly = process.argv.includes('--examples-only');
const UA = 'Mozilla/5.0 (compatible; CDN-Directory-LinkCheck/1.0; +https://github.com/itisuniqueofficial-gh/content-delivery-network)';

/** @type {Map<string, string>} */
const urls = new Map();
if (!examplesOnly) {
  for (const p of providers) {
    for (const key of ['website', 'pricing_url', 'docs_url', 'integration_docs_url', 'api_url']) if (p[key]) urls.set(p[key], `${p.slug}.${key}`);
  }
  const cdns = fs.readFileSync(new URL('../_data/cdns.yml', import.meta.url), 'utf8');
  for (const m of cdns.matchAll(/^\s+original_source:\s+(\S+)/gm)) urls.set(m[1], 'cdns.yml original_source');
}
for (const ex of EXAMPLES) {
  const provider = providers.find((/** @type {any} */ p) => p.slug === ex.provider);
  const source = provider?.url_builder?.find((/** @type {any} */ s) => s.kind === ex.kind);
  if (!source) { console.error(`Example ${ex.label}: provider source not found`); process.exitCode = 1; continue; }
  const built = buildPublicUrl({ kind: ex.kind, base: source.base, ...ex.values });
  if (built.ok) urls.set(built.url, `example: ${ex.label}`);
  else { console.error(`Example ${ex.label} does not validate`); process.exitCode = 1; }
}

/** @param {string} url */
async function check(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, { method, redirect: 'follow', headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(20000) });
      if (r.ok) return { ok: true, status: r.status };
      // Bot protection pages are not evidence of a broken link.
      if ([401, 403, 429].includes(r.status) && method === 'GET') return { ok: true, status: r.status, note: 'blocked by bot protection' };
      if (method === 'GET') return { ok: false, status: r.status };
    } catch (error) {
      if (method === 'GET') return { ok: false, status: 0, note: /** @type {Error} */ (error).message };
    }
  }
  return { ok: false, status: 0 };
}

const entries = [...urls.entries()];
const results = [];
for (let i = 0; i < entries.length; i += 8) {
  results.push(...await Promise.all(entries.slice(i, i + 8).map(async ([url, where]) => ({ url, where, ...(await check(url)) }))));
}
const broken = results.filter((r) => !r.ok);
for (const r of results.filter((x) => x.note)) console.log(`note: ${r.status} ${r.url} (${r.where}) ${r.note}`);
for (const r of broken) console.error(`BROKEN ${r.status} ${r.url} (${r.where})${r.note ? ` ${r.note}` : ''}`);
console.log(`Checked ${results.length} URLs, ${broken.length} broken.`);
if (broken.length) process.exitCode = 1;
