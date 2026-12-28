// Runtime-neutral header helpers shared by the Node server and the Cloudflare Pages Function.

const MAX_HEADER_VALUE = 1000;
const MAX_HEADERS = 100;

/**
 * Headers for API responses (Pages Functions and the Node API). Cloudflare Pages does not apply
 * _headers to Function responses, so these are the complete set. JSON is never rendered or
 * framed, so the CSP allows nothing.
 */
export const API_HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'strict-transport-security': 'max-age=31536000',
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

