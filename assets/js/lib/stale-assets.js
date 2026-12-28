/**
 * Recovery from stale cached modules. Asset URLs are not versioned, so a browser can hold an old
 * module next to a new one after a deploy, and the import then fails to link. These helpers pick
 * the files to re-download and guard against reload loops. Pure functions; DOM code is in main.js.
 */

export const RETRY_KEY = 'asset-refresh-attempted';

/**
 * Same-origin script and style URLs under /assets/ that the page loaded, plus any extra paths.
 * @param {{ name: string }[]} entries Resource timing entries (performance.getEntriesByType('resource')).
 * @param {string} origin location.origin
 * @param {string[]} [extra] Additional same-origin paths, such as the module that failed.
 * @returns {string[]} Absolute URLs without query or fragment, de-duplicated and sorted.
 */
export function assetUrlsToRefresh(entries, origin, extra = []) {
  const urls = new Set();
  for (const raw of [...entries.map((e) => e.name), ...extra.map((p) => new URL(p, origin).href)]) {
    let url;
    try { url = new URL(raw); } catch { continue; }
    if (url.origin !== origin || !url.pathname.startsWith('/assets/') || !/\.(js|css)$/.test(url.pathname)) continue;
    urls.add(`${url.origin}${url.pathname}`);
  }
  return [...urls].sort();
}

/**
 * Whether a failed import should trigger one refresh-and-reload. Only once per tab session, and
 * only when storage works (otherwise a loop could not be prevented).
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} storage
 * @returns {boolean}
 */
export function shouldRetry(storage) {
  if (!storage) return false;
  try {
    if (storage.getItem(RETRY_KEY)) return false;
    storage.setItem(RETRY_KEY, '1');
    return storage.getItem(RETRY_KEY) === '1';
  } catch {
    return false;
  }
}
