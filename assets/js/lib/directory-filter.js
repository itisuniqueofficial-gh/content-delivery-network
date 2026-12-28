/**
 * Pure filtering, sorting, and query-string logic for the provider directory.
 * @typedef {{ q: string, category: string, status: string, sort: string, flags: Record<string, boolean> }} Criteria
 * @typedef {{ slug: string, name: string, category: string, categoryName: string, status: string, search: string,
 *   flags: Record<string, string>, score: number }} Row
 */

export const FLAG_NAMES = ['free', 'http3', 'ipv6', 'purge', 'image', 'api'];
export const SORT_MODES = ['name', 'category', 'features'];

/** @returns {Criteria} */
export function defaultCriteria() {
  return { q: '', category: 'all', status: 'operational', sort: 'name', flags: Object.fromEntries(FLAG_NAMES.map((f) => [f, false])) };
}

/**
 * @param {Row} row
 * @param {Criteria} criteria
 * @returns {boolean}
 */
export function matchesRow(row, criteria) {
  if (criteria.status !== 'all' && row.status !== criteria.status) return false;
  if (criteria.category !== 'all' && row.category !== criteria.category) return false;
  for (const name of FLAG_NAMES) {
    if (criteria.flags[name] && row.flags[name] !== 'true') return false;
  }
  const tokens = criteria.q.toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.every((token) => row.search.includes(token));
}

/**
 * Return a new sorted array. Ties fall back to name so the order is always stable.
 * @param {Row[]} rows
 * @param {string} mode
 * @returns {Row[]}
 */
export function sortRows(rows, mode) {
  const byName = (/** @type {Row} */ a, /** @type {Row} */ b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  const copy = rows.slice();
  if (mode === 'category') copy.sort((a, b) => a.categoryName.localeCompare(b.categoryName, 'en') || byName(a, b));
  else if (mode === 'features') copy.sort((a, b) => b.score - a.score || byName(a, b));
  else copy.sort(byName);
  return copy;
}

/**
 * @param {string} search Query string such as "?q=bunny&free=1".
 * @param {string[]} categories Valid category slugs.
 * @returns {Criteria}
 */
export function parseQuery(search, categories) {
  const params = new URLSearchParams(search);
  const criteria = defaultCriteria();
  criteria.q = (params.get('q') || '').slice(0, 100);
  const category = params.get('category') || 'all';
  if (category === 'all' || categories.includes(category)) criteria.category = category;
  if (params.get('status') === 'all') criteria.status = 'all';
  const sort = params.get('sort') || 'name';
  if (SORT_MODES.includes(sort)) criteria.sort = sort;
  for (const name of FLAG_NAMES) criteria.flags[name] = params.get(name) === '1';
  return criteria;
}

/**
 * Serialize only non-default values.
 * @param {Criteria} criteria
 * @returns {string} Query string without the leading "?".
 */
export function buildQuery(criteria) {
  const defaults = defaultCriteria();
  const params = new URLSearchParams();
  if (criteria.q.trim()) params.set('q', criteria.q.trim());
  if (criteria.category !== defaults.category) params.set('category', criteria.category);
  if (criteria.status !== defaults.status) params.set('status', criteria.status);
  if (criteria.sort !== defaults.sort) params.set('sort', criteria.sort);
  for (const name of FLAG_NAMES) if (criteria.flags[name]) params.set(name, '1');
  return params.toString();
}

/**
 * @param {number} count
 * @param {number} total
 * @returns {string}
 */
export function describeCount(count, total) {
  const noun = (/** @type {number} */ n) => (n === 1 ? 'provider' : 'providers');
  return count === total ? `${total} ${noun(total)}` : `${count} of ${total} ${noun(total)} match`;
}
