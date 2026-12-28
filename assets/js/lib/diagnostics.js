/**
 * Client helpers for the diagnostics page. The server performs the authoritative validation.
 */

/**
 * @param {string} value
 * @returns {{ ok: true, url: string } | { ok: false, error: string }}
 */
export function validateInput(value) {
  const text = value.trim();
  if (!text) return { ok: false, error: 'Enter a URL to inspect.' };
  if (text.length > 2000) return { ok: false, error: 'The URL is too long. Use 2000 characters or fewer.' };
  let url;
  try {
    url = new URL(text);
  } catch (error) {
    return { ok: false, error: 'Enter a full URL that starts with http:// or https://.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, error: 'Only http:// and https:// URLs are supported.' };
  if (url.username || url.password) return { ok: false, error: 'Remove the username and password from the URL.' };
  return { ok: true, url: url.href };
}

/**
 * @param {number | null | undefined} ms
 * @returns {string}
 */
export function formatMs(ms) {
  return typeof ms === 'number' && Number.isFinite(ms) ? `${Math.round(ms)} ms` : 'Not measured';
}

/**
 * Plain text report for copying.
 * @param {Record<string, any>} r Diagnostics API response.
 * @returns {string}
 */
export function reportToText(r) {
  const lines = [
    `URL: ${r.requestedUrl}`,
    `Final URL: ${r.finalUrl}`,
    `Status: ${r.status} ${r.statusText || ''}`.trim(),
    `Protocol: ${r.protocol || 'Not measured'}`,
    `HTTP/3 advertised via Alt-Svc: ${r.http3Advertised ? 'yes' : 'no'}`,
    `Content type: ${r.contentType || 'Not provided'}`,
    `Checked at: ${r.checkedAt}`,
    '',
    'Timing (from the diagnostics server)',
    `  DNS: ${formatMs(r.timing?.dnsMs)}`,
    `  Connect: ${formatMs(r.timing?.connectMs)}`,
    `  TLS: ${formatMs(r.timing?.tlsMs)}`,
    `  First byte: ${formatMs(r.timing?.ttfbMs)}`,
    `  Total: ${formatMs(r.timing?.totalMs)}`,
    '',
    'Redirect chain',
    ...(r.chain || []).map((/** @type {Record<string, any>} */ hop, /** @type {number} */ i) => `  ${i + 1}. ${hop.status} ${hop.url}${hop.location ? ` -> ${hop.location}` : ''}`),
    '',
    'Response headers',
    ...Object.entries(r.headers || {}).map(([k, v]) => `  ${k}: ${v}`),
  ];
  return lines.join('\n');
}
