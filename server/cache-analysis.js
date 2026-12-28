/**
 * Interpret cache-related response headers. Results are hints taken from headers and are not
 * proof of where a response was served.
 */

/** Headers that commonly carry a cache result, in priority order. */
const STATUS_HEADERS = ['cf-cache-status', 'x-cache', 'x-cache-status', 'cdn-cache', 'x-vercel-cache', 'x-nf-cache', 'x-served-by-cache', 'cache-status', 'x-proxy-cache'];
const STATUS_WORDS = ['HIT', 'MISS', 'EXPIRED', 'STALE', 'BYPASS', 'REVALIDATED', 'DYNAMIC', 'UPDATING', 'PRERENDER'];

/** Header or value signatures that suggest a CDN. Hints only. */
const SIGNATURES = /** @type {{ name: string, test: (h: Record<string, string>) => boolean }[]} */ ([
  { name: 'Cloudflare', test: (h) => 'cf-ray' in h || /cloudflare/i.test(h.server || '') },
  { name: 'Amazon CloudFront', test: (h) => 'x-amz-cf-id' in h || /cloudfront/i.test(h.via || '') },
  { name: 'Fastly', test: (h) => 'x-fastly-request-id' in h || /^cache-/.test(h['x-served-by'] || '') },
  { name: 'Akamai', test: (h) => /akamai/i.test(h.server || '') || Object.keys(h).some((k) => k.startsWith('x-akamai-')) },
  { name: 'Bunny CDN', test: (h) => /bunnycdn/i.test(h.server || '') || 'cdn-pullzone' in h },
  { name: 'Vercel', test: (h) => 'x-vercel-id' in h || /vercel/i.test(h.server || '') },
  { name: 'Netlify', test: (h) => 'x-nf-request-id' in h || /netlify/i.test(h.server || '') },
  { name: 'Azure Front Door', test: (h) => 'x-azure-ref' in h },
  { name: 'Google Cloud CDN or Google Frontend', test: (h) => /google frontend|gws|esf/i.test(h.server || '') || /google/i.test(h.via || '') },
  { name: 'GitHub Pages', test: (h) => /github\.com/i.test(h.server || '') },
]);

/**
 * @param {string} value
 * @returns {string | null}
 */
function findStatusWord(value) {
  const upper = value.toUpperCase();
  for (const word of STATUS_WORDS) if (new RegExp(`\\b${word}\\b`).test(upper)) return word;
  return null;
}

/**
 * @param {Record<string, string>} headers Lowercased header names.
 */
export function analyzeCache(headers) {
  /** @type {string | null} */
  let status = null;
  /** @type {string | null} */
  let statusHeader = null;
  for (const name of STATUS_HEADERS) {
    if (!(name in headers)) continue;
    const word = findStatusWord(headers[name]);
    if (word) {
      status = word;
      statusHeader = name;
      break;
    }
  }
  const age = headers.age !== undefined && /^\d+$/.test(headers.age) ? Number(headers.age) : null;
  return {
    status,
    statusHeader,
    cacheControl: headers['cache-control'] ?? null,
    age,
    expires: headers.expires ?? null,
    etag: headers.etag ?? null,
    lastModified: headers['last-modified'] ?? null,
    vary: headers.vary ?? null,
    hints: SIGNATURES.filter((s) => s.test(headers)).map((s) => s.name),
  };
}
