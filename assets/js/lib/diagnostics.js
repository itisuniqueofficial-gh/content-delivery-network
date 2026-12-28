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
 * TLS and certificate rows. A null `tls` on an https URL means the deployment could not measure
 * it (the Cloudflare Pages Function), not that TLS was absent.
 * @param {Record<string, any>} r Diagnostics API response.
 * @returns {{ tls: string, certificate: string }}
 */
export function describeTls(r) {
  if (r.tls) {
    const days = r.tls.daysRemaining != null ? ` (${r.tls.daysRemaining} days left)` : '';
    return { tls: `${r.tls.protocol}, ${r.tls.cipher}`, certificate: `${r.tls.issuer || 'Unknown issuer'}, valid to ${r.tls.validTo || 'unknown'}${days}` };
  }
  if (typeof r.finalUrl === 'string' && r.finalUrl.startsWith('https:')) return { tls: 'Not measured on this deployment', certificate: 'Not measured on this deployment' };
  return { tls: 'Not used (plain HTTP)', certificate: 'Not applicable' };
}

/**
 * Service notice after the health check.
 * @param {{ status?: string, runtime?: string } | null} health
 * @returns {{ ok: boolean, text: string }}
 */
export function serviceNotice(health) {
  if (!health || health.status !== 'ok') {
    return { ok: false, text: 'The diagnostics service is not reachable right now. Try again later, or run the Node.js server from this repository. See the Diagnostics API documentation.' };
  }
  if (health.runtime === 'edge') {
    return { ok: true, text: "The diagnostics service is available. Checks run from Cloudflare's network, so the HTTP version, TLS details, server address, and connection timings are not measured here." };
  }
  return { ok: true, text: 'The diagnostics service is available.' };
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
