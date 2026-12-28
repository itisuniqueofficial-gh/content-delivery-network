// Runtime-neutral header helpers shared by the Node server and the Cloudflare Pages Function.

const MAX_HEADER_VALUE = 1000;
const MAX_HEADERS = 100;

/** Headers for API responses. Static files get theirs from the _headers file. */
export const API_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-site',
};

/**
 * @param {Record<string, string | string[] | number | undefined>} raw
 * @returns {Record<string, string>}
 */
export function sanitizeHeaders(raw) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [name, value] of Object.entries(raw)) {
    if (name.startsWith(':') || value === undefined) continue;
    if (Object.keys(out).length >= MAX_HEADERS) break;
    const lower = name.toLowerCase();
    const text = Array.isArray(value) ? value.join(', ') : String(value);
    out[lower] = lower === 'set-cookie' ? '[redacted]' : text.slice(0, MAX_HEADER_VALUE);
  }
  return out;
}

