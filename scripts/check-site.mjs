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
const GENERIC_LINK_TEXT = /^(click here|here|read more|learn more|more|link|this page)$/i;
const ALLOWED_LD_TYPES = new Set(['WebSite', 'Organization', 'BreadcrumbList', 'ListItem']);
const FORBIDDEN_LD_TYPES = new Set(['Product', 'Review', 'AggregateRating', 'Offer', 'Rating']);
const REDIRECT_SOURCES = new Set(fs.readFileSync(path.join(SITE, '_redirects'), 'utf8').split('\n')
  .map((line) => line.trim()).filter((line) => line && !line.startsWith('#')).map((line) => line.split(/\s+/)[0]));
/** Inbound internal links per sitemap page, to find orphans. @type {Map<string, Set<string>>} */
const inbound = new Map();
const sitemapXml = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8');
for (const m of sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)) if (m[1].startsWith(`${ORIGIN}/`)) inbound.set(m[1].slice(ORIGIN.length), new Set());

/**
 * Site-internal path of a link, without query or fragment, or null for external links.
 * @param {string} href
 */
function internalPath(href) {
  const value = decode(href);
  let p;
  if (value.startsWith(`${ORIGIN}/`)) p = value.slice(ORIGIN.length);
  else if (value.startsWith('/') && !value.startsWith('//')) p = value;
  else return null;
  return p.split('#')[0].split('?')[0] || '/';
}

/**
 * Structured data must use schema.org, only the types this site is allowed to publish, and
 * BreadcrumbList items must be numbered 1..n and point at existing pages.
 * @param {string} rel
 * @param {any} data
 * @param {string} page
 */
function checkJsonLd(rel, data, page) {
  if (data['@context'] !== 'https://schema.org') fail(`${rel}: JSON-LD @context must be https://schema.org`);
  /** @param {any} node */
  const visit = (node) => {
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (!node || typeof node !== 'object') return;
    const type = node['@type'];
    if (type !== undefined) {
      if (FORBIDDEN_LD_TYPES.has(type)) fail(`${rel}: JSON-LD type ${type} is not allowed`);
      else if (!ALLOWED_LD_TYPES.has(type)) fail(`${rel}: unexpected JSON-LD type ${type}`);
    }
    if (type === 'BreadcrumbList') {
      const items = node.itemListElement || [];
      items.forEach((/** @type {any} */ item, /** @type {number} */ i) => {
        if (item.position !== i + 1) fail(`${rel}: breadcrumb position ${item.position} should be ${i + 1}`);
        if (!item.name) fail(`${rel}: breadcrumb item ${i + 1} has no name`);
        const last = i === items.length - 1;
        if (!last && (typeof item.item !== 'string' || !item.item.startsWith(`${ORIGIN}/`) || !exists(item.item.slice(ORIGIN.length)))) fail(`${rel}: breadcrumb item ${i + 1} has no valid URL`);
      });
    }
    if ((type === 'WebSite' || type === 'Organization') && page !== '/') fail(`${rel}: ${type} JSON-LD belongs on the home page only`);
    Object.values(node).forEach(visit);
  };
  visit(data);
}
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
  for (const [label, re] of [['<title>', '<title>'], ['meta description', '<meta name="description"'], ['canonical', '<link rel="canonical"'], ['robots meta', '<meta name="robots"'], ['og:url', 'property="og:url"']]) {
    if (all(html, re).length > 1) fail(`${rel}: more than one ${label}`);
  }
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1];
  const ogUrl = html.match(/<meta property="og:url" content="([^"]+)"/i)?.[1];
  if (canonical && ogUrl && decode(ogUrl) !== decode(canonical)) fail(`${rel}: og:url ${ogUrl} differs from canonical ${canonical}`);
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
    let data;
    try { data = JSON.parse(m[2]); } catch (e) { fail(`${rel}: invalid JSON in script block: ${/** @type {Error} */ (e).message}`); continue; }
    if (m[1]) checkJsonLd(rel, data, page);
  }
  for (const m of all(html, '<a\\b([^>]*)>([\\s\\S]*?)</a>')) {
    const href = m[1].match(/\shref="([^"]+)"/)?.[1];
    if (!href) { fail(`${rel}: <a> without href`); continue; }
    const text = decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const named = /aria-label="[^"]+"/.test(m[1]) || /<img\b[^>]*alt="[^"]+"/.test(m[2]);
    if (!text && !named) fail(`${rel}: link to ${href} has no text`);
    if (GENERIC_LINK_TEXT.test(text) && !named) fail(`${rel}: link to ${href} has generic text "${text}"`);
    const target = internalPath(href);
    if (target === null) continue;
    if (REDIRECT_SOURCES.has(target)) fail(`${rel}: link to ${href} goes through a redirect; link to the destination`);
    if (target !== page) inbound.get(target)?.add(page);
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

for (const [target, sources] of inbound) if (target !== '/' && sources.size === 0) fail(`orphan page: ${target} has no internal links from other pages`);

const llms = fs.existsSync(path.join(SITE, 'llms.txt')) ? fs.readFileSync(path.join(SITE, 'llms.txt'), 'utf8') : '';
if (!llms.startsWith('# ')) fail('llms.txt: missing or does not start with an H1 title');
if (!/^> .+/m.test(llms)) fail('llms.txt: missing the summary blockquote');
if (/\{\{|\{%/.test(llms)) fail('llms.txt: unrendered Liquid');
for (const m of llms.matchAll(/\]\(([^)]+)\)/g)) {
  const target = internalPath(m[1]);
  if (target === null) fail(`llms.txt: link ${m[1]} is not on ${ORIGIN}`);
  else if (!exists(target)) fail(`llms.txt: link ${m[1]} does not exist`);
}

await checkOpenApi();

/** The OpenAPI document must parse and match what the code actually returns. */
async function checkOpenApi() {
  const file = path.join(SITE, 'docs', 'openapi.json');
  /** @type {any} */
  let spec;
  try { spec = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { fail(`openapi.json: ${/** @type {Error} */ (e).message}`); return; }
  if (!String(spec.openapi).startsWith('3.1')) fail('openapi.json: expected OpenAPI 3.1');
  const paths = Object.keys(spec.paths || {}).sort().join(',');
  if (paths !== '/api/diagnose,/api/health') fail(`openapi.json: paths are ${paths}, expected /api/diagnose and /api/health`);
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const codes = new Set();
  for (const dir of ['server', 'edge']) {
    for (const name of fs.readdirSync(path.join(root, dir))) {
      if (!name.endsWith('.js')) continue;
      const src = fs.readFileSync(path.join(root, dir, name), 'utf8');
      for (const m of src.matchAll(/ApiError\(\d+, '([a-z_]+)'/g)) codes.add(m[1]);
      for (const m of src.matchAll(/code: '([a-z_]+)'/g)) codes.add(m[1]);
    }
  }
  const documented = new Set(spec.components?.schemas?.Error?.properties?.error?.properties?.code?.enum || []);
  for (const code of codes) if (!documented.has(code)) fail(`openapi.json: error code ${code} is returned by the code but not documented`);
  for (const code of documented) if (!codes.has(code)) fail(`openapi.json: error code ${code} is documented but never returned`);
  const { diagnoseEdge } = await import(path.join(root, 'edge', 'diagnose.js'));
  const result = await diagnoseEdge('https://example.com/', {
    fetch: async () => new Response(null, { status: 200 }),
    resolver: async () => [{ address: '93.184.216.34', family: 4 }],
  });
  const schema = spec.components?.schemas?.Diagnosis || {};
  const declared = new Set(Object.keys(schema.properties || {}));
  for (const key of Object.keys(result)) if (!declared.has(key)) fail(`openapi.json: Diagnosis is missing property ${key}`);
  for (const key of schema.required || []) if (!(key in result)) fail(`openapi.json: required property ${key} is not returned`);
  for (const key of Object.keys(result.timing)) if (!(key in (schema.properties?.timing?.properties || {}))) fail(`openapi.json: timing.${key} is not documented`);
  for (const key of Object.keys(result.cache)) if (!(key in (schema.properties?.cache?.properties || {}))) fail(`openapi.json: cache.${key} is not documented`);
}

const sitemap = sitemapXml;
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
if (!/^User-agent: \*$/m.test(robots)) fail('robots.txt: missing "User-agent: *"');
for (const m of robots.matchAll(/^Disallow:\s*(\S*)/gm)) {
  if (m[1] !== '/api/') fail(`robots.txt: unexpected Disallow ${m[1] || '(empty)'}; only /api/ is blocked`);
}
if (!/^<\?xml version="1.0" encoding="UTF-8"\?>\s*<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/.test(sitemap.trim())) fail('sitemap.xml: missing XML declaration or urlset namespace');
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
