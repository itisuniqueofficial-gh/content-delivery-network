#!/usr/bin/env node
// Validates the built site in _site: SEO metadata, headings, internal links, images,
// structured data, sitemap coverage, and third-party resource use. Exits non-zero on failure.
import fs from 'node:fs';
import path from 'node:path';

const SITE = path.resolve(process.argv[2] || '_site');
const ORIGIN = (process.env.SITE_ORIGIN || 'https://cdn.itisuniqueofficial.com').replace(/\/$/, '');
/** @type {string[]} */
const errors = [];
const fail = (/** @type {string} */ msg) => errors.push(msg);

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'cdn' ? [] : walk(full);
    return e.name.endsWith('.html') ? [full] : [];
  });
}

/** @param {string} html @param {string} re */
const all = (html, re) => [...html.matchAll(new RegExp(re, 'gi'))];
/** @param {string} s */
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** @param {string} urlPath */
function exists(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath.split('#')[0].split('?')[0]); } catch { return false; }
  const target = path.join(SITE, p);
  if (!target.startsWith(SITE)) return false;
  if (fs.existsSync(target) && fs.statSync(target).isFile()) return true;
  return fs.existsSync(path.join(target, 'index.html'));
}

if (!fs.existsSync(SITE)) {
  console.error(`Build output not found at ${SITE}. Run the Jekyll build first.`);
  process.exit(1);
}

const files = walk(SITE);
const titles = new Map();
const descriptions = new Map();
const canonicals = new Map();
const indexable = new Set();

for (const file of files) {
  const rel = `/${path.relative(SITE, file).replace(/\\/g, '/')}`;
  const html = fs.readFileSync(file, 'utf8');
  const page = rel.replace(/index\.html$/, '');
  const isRedirectStub = /http-equiv="refresh"/i.test(html);
  if (isRedirectStub) continue;

  if (!/^<!doctype html>/i.test(html.trim())) fail(`${rel}: missing doctype`);
  if (!/<html lang="[a-z]{2}/i.test(html)) fail(`${rel}: missing html lang`);
  const title = html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim();
  if (!title) fail(`${rel}: missing <title>`);
  else if (title.length > 70) fail(`${rel}: title longer than 70 characters (${title.length})`);
  const desc = html.match(/<meta name="description" content="([^"]*)"/i)?.[1];
  if (!desc) fail(`${rel}: missing meta description`);
  else if (desc.length < 50 || desc.length > 170) fail(`${rel}: meta description length ${desc.length} is outside 50-170`);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1];
  if (!canonical) fail(`${rel}: missing canonical`);
  else if (!canonical.startsWith(`${ORIGIN}/`)) fail(`${rel}: canonical ${canonical} is not on ${ORIGIN}`);
  const robots = html.match(/<meta name="robots" content="([^"]+)"/i)?.[1] || '';
  const noindex = robots.includes('noindex');
  for (const prop of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type']) if (!html.includes(`property="${prop}"`)) fail(`${rel}: missing ${prop}`);
  for (const name of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) if (!html.includes(`name="${name}"`)) fail(`${rel}: missing ${name}`);

  if (!noindex) {
    indexable.add(canonical);
    if (title) titles.set(title, [...(titles.get(title) || []), rel]);
    if (desc) descriptions.set(desc, [...(descriptions.get(desc) || []), rel]);
    if (canonical) canonicals.set(canonical, [...(canonicals.get(canonical) || []), rel]);
    if (canonical && rel !== '/404.html' && canonical !== `${ORIGIN}${page}`) fail(`${rel}: canonical ${canonical} does not match page URL ${page}`);
  }

  const h1s = all(html, '<h1[\\s>]').length;
  if (h1s !== 1) fail(`${rel}: expected exactly one <h1>, found ${h1s}`);
  let previous = 1;
  for (const m of all(html, '<h([1-6])[\\s>]')) {
    const level = Number(m[1]);
    if (level > previous + 1) fail(`${rel}: heading level jumps from h${previous} to h${level}`);
    previous = level;
  }

  for (const m of all(html, '<img\\b[^>]*>')) {
    if (!/\salt="/.test(m[0])) fail(`${rel}: <img> without alt: ${m[0].slice(0, 80)}`);
    if (!/\swidth="\d+"/.test(m[0]) || !/\sheight="\d+"/.test(m[0])) fail(`${rel}: <img> without width and height`);
  }
  for (const m of all(html, '<(script|link)\\b[^>]*(src|href)="(https?:)?//[^"]+"[^>]*>')) {
    if (/rel="canonical"/.test(m[0])) continue;
    if (/<link/.test(m[0]) && !/rel="(stylesheet|preload|modulepreload|icon)"/.test(m[0])) continue;
    fail(`${rel}: third-party resource is not allowed: ${m[0].slice(0, 120)}`);
  }
  for (const m of all(html, '<a\\b[^>]*target="_blank"[^>]*>')) {
    if (!/rel="[^"]*noopener/.test(m[0])) fail(`${rel}: target=_blank link without rel=noopener`);
  }
  for (const m of all(html, '\\shref="([^"]+)"')) {
    const href = decode(m[1]);
    if (href.startsWith('#')) {
      const id = href.slice(1);
      if (id && !new RegExp(`id="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(html)) fail(`${rel}: fragment link ${href} has no target`);
      continue;
    }
    if (/^(mailto:|https?:)/.test(href)) {
      if (href.startsWith(`${ORIGIN}/`) && !exists(href.slice(ORIGIN.length))) fail(`${rel}: link to missing page ${href}`);
      continue;
    }
    if (href.startsWith('/')) { if (!exists(href)) fail(`${rel}: broken internal link ${href}`); continue; }
    fail(`${rel}: unexpected relative or unsafe link ${href}`);
  }
  for (const m of all(html, '\\ssrc="([^"]+)"')) {
    if (m[1].startsWith('/') && !exists(m[1])) fail(`${rel}: missing resource ${m[1]}`);
  }
  for (const m of all(html, '<script type="application/(ld\\+)?json"[^>]*>([\\s\\S]*?)</script>')) {
    try { JSON.parse(m[2]); } catch (e) { fail(`${rel}: invalid JSON in script block: ${/** @type {Error} */ (e).message}`); }
  }
  const ids = all(html, '\\sid="([^"]+)"').map((m) => m[1]);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length) fail(`${rel}: duplicate id values: ${[...new Set(dupes)].join(', ')}`);
  for (const m of all(html, '<(input|select|textarea)\\b[^>]*>')) {
    if (/type="(hidden|submit|reset|button)"/.test(m[0])) continue;
    const id = m[0].match(/\sid="([^"]+)"/)?.[1];
    const labelled = /aria-label="/.test(m[0]) || (id && new RegExp(`<label[^>]*for="${id}"`).test(html)) || /type="(checkbox|radio)"/.test(m[0]);
    if (!labelled) fail(`${rel}: form control without a label: ${m[0].slice(0, 80)}`);
  }
}

for (const [map, label] of [[titles, 'title'], [descriptions, 'meta description'], [canonicals, 'canonical']]) {
  for (const [value, pages] of /** @type {Map<string, string[]>} */ (map)) if (pages.length > 1) fail(`Duplicate ${label} "${value}" on ${pages.join(', ')}`);
}

const sitemap = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
for (const loc of locs) {
  if (!loc.startsWith(`${ORIGIN}/`)) fail(`sitemap: ${loc} is not on ${ORIGIN}`);
  else if (!exists(loc.slice(ORIGIN.length))) fail(`sitemap: ${loc} does not exist`);
  if (!indexable.has(loc)) fail(`sitemap: ${loc} is not an indexable canonical page`);
}
for (const canonical of indexable) if (canonical && !locs.includes(canonical) && !canonical.endsWith('/404.html')) fail(`sitemap: missing ${canonical}`);
if (new Set(locs).size !== locs.length) fail('sitemap: duplicate URLs');

const robots = fs.readFileSync(path.join(SITE, 'robots.txt'), 'utf8');
if (!robots.includes(`Sitemap: ${ORIGIN}/sitemap.xml`)) fail('robots.txt: missing Sitemap line');
const notFound = fs.readFileSync(path.join(SITE, '404.html'), 'utf8');
if (!/noindex/.test(notFound)) fail('404.html: must be noindex');

const providers = JSON.parse(fs.readFileSync(path.join(SITE, 'data', 'providers.json'), 'utf8'));
for (const p of providers) if (!exists(`/providers/${p.slug}/`)) fail(`provider page missing for ${p.slug}`);

if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`\n${errors.length} problem(s) found in ${files.length} pages.`);
  process.exit(1);
}
console.log(`Site check passed: ${files.length} pages, ${locs.length} sitemap URLs.`);
