/**
 * Pure comparison logic. Input is the provider dataset published at /data/providers.json.
 * @typedef {Record<string, any>} Provider
 * @typedef {{ id: string, label: string, values: string[], differs: boolean }} CompareRow
 * @typedef {{ title: string, rows: CompareRow[] }} CompareGroup
 * @typedef {{ providers: Provider[], groups: CompareGroup[] }} Comparison
 */

export const MAX_PROVIDERS = 5;
export const UNVERIFIED = 'Not verified';

/**
 * @param {boolean | null | undefined} value
 * @returns {string}
 */
export function tri(value) {
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  return UNVERIFIED;
}

/**
 * @param {string[] | null | undefined} list
 * @returns {string}
 */
function joined(list) {
  return Array.isArray(list) && list.length > 0 ? list.join(', ') : UNVERIFIED;
}

/**
 * @param {string | null | undefined} text
 * @returns {string}
 */
function text(text) {
  return typeof text === 'string' && text.trim() ? text.trim() : UNVERIFIED;
}

/**
 * @param {Provider} p
 * @param {string} key
 * @param {string} noteKey
 * @returns {string}
 */
function withNote(p, key, noteKey) {
  const base = tri(p[key]);
  return p[noteKey] ? `${base}. ${p[noteKey]}` : base;
}

/**
 * @param {Record<string, string>} categories Category slug to display name.
 */
function definitions(categories) {
  /** @type {{ title: string, rows: { id: string, label: string, get: (p: Provider) => string }[] }[]} */
  const defs = [
    { title: 'Overview', rows: [
      { id: 'category', label: 'Category', get: (p) => categories[p.category] || p.category },
      { id: 'status', label: 'Service status', get: (p) => (p.status === 'operational' ? 'Operational' : 'Discontinued') },
      { id: 'delivery', label: 'Delivery URLs', get: (p) => (p.account_specific === true ? 'Account-specific' : p.account_specific === false ? 'Public, shared' : UNVERIFIED) },
    ] },
    { title: 'Pricing', rows: [
      { id: 'pricing', label: 'Pricing model', get: (p) => text(p.pricing_model) },
      { id: 'free', label: 'Free tier', get: (p) => withNote(p, 'free_tier', 'free_tier_note') },
    ] },
    { title: 'Delivery and protocols', rows: [
      { id: 'coverage', label: 'Geographic coverage', get: (p) => text(p.coverage) },
      { id: 'protocols', label: 'Supported protocols', get: (p) => joined(p.protocols) },
      { id: 'http2', label: 'HTTP/2', get: (p) => tri(p.http2) },
      { id: 'http3', label: 'HTTP/3', get: (p) => tri(p.http3) },
      { id: 'ipv6', label: 'IPv6', get: (p) => tri(p.ipv6) },
      { id: 'tls', label: 'TLS / HTTPS', get: (p) => withNote(p, 'tls', 'tls_note') },
    ] },
    { title: 'Caching and media', rows: [
      { id: 'cache', label: 'Cache configuration', get: (p) => text(p.cache) },
      { id: 'purge', label: 'Cache purging', get: (p) => withNote(p, 'purge', 'purge_note') },
      { id: 'image', label: 'Image optimization', get: (p) => withNote(p, 'image_optimization', 'image_optimization_note') },
    ] },
    { title: 'Security', rows: [
      { id: 'security', label: 'Security features', get: (p) => joined(p.security) },
    ] },
    { title: 'Developer experience', rows: [
      { id: 'api', label: 'API available', get: (p) => tri(p.api) },
      { id: 'docs', label: 'Documentation', get: (p) => text(p.docs_url) },
      { id: 'integration', label: 'Integration guide', get: (p) => text(p.integration_docs_url) },
    ] },
  ];
  return defs;
}

/**
 * Parse a comma separated list of slugs, keep known, unique ones, and cap the count.
 * @param {string | null | undefined} raw
 * @param {Provider[]} providers
 * @returns {string[]}
 */
export function parseSelection(raw, providers) {
  const known = new Set(providers.map((p) => p.slug));
  const seen = new Set();
  for (const part of String(raw || '').split(',')) {
    const slug = part.trim();
    if (known.has(slug)) seen.add(slug);
    if (seen.size >= MAX_PROVIDERS) break;
  }
  return [...seen];
}

/**
 * @param {Provider[]} all
 * @param {string[]} slugs
 * @param {Record<string, string>} categories
 * @returns {Comparison}
 */
export function buildComparison(all, slugs, categories) {
  const chosen = slugs.map((slug) => all.find((p) => p.slug === slug)).filter((p) => p !== undefined);
  const groups = definitions(categories).map((group) => ({
    title: group.title,
    rows: group.rows.map((row) => {
      const values = chosen.map((p) => row.get(p));
      return { id: row.id, label: row.label, values, differs: new Set(values).size > 1 };
    }),
  }));
  return { providers: chosen, groups };
}

/**
 * @param {Comparison} comparison
 * @param {boolean} [onlyDifferences]
 * @returns {Comparison}
 */
export function filterDifferences(comparison, onlyDifferences = true) {
  if (!onlyDifferences) return comparison;
  return {
    providers: comparison.providers,
    groups: comparison.groups
      .map((g) => ({ title: g.title, rows: g.rows.filter((r) => r.differs) }))
      .filter((g) => g.rows.length > 0),
  };
}

/**
 * @param {string} value
 * @returns {string}
 */
function cell(value) {
  return value.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
}

/**
 * @param {Comparison} comparison
 * @returns {string}
 */
export function toMarkdown(comparison) {
  const head = ['Attribute', ...comparison.providers.map((p) => cell(p.name))];
  const lines = [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`];
  for (const group of comparison.groups) {
    for (const row of group.rows) {
      lines.push(`| ${[row.label, ...row.values.map(cell)].join(' | ')} |`);
    }
  }
  return lines.join('\n');
}

/**
 * @param {Comparison} comparison
 * @returns {string}
 */
export function toText(comparison) {
  const out = [`CDN comparison: ${comparison.providers.map((p) => p.name).join(' vs ')}`];
  for (const group of comparison.groups) {
    out.push('', group.title.toUpperCase());
    for (const row of group.rows) {
      out.push(`${row.label}${row.differs ? ' (differs)' : ''}`);
      row.values.forEach((value, i) => out.push(`  ${comparison.providers[i].name}: ${value}`));
    }
  }
  return out.join('\n');
}
