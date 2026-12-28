// Diagnostics for the Cloudflare Pages Function. Same request and response contract as
// server/diagnose.js, measured with fetch() instead of raw sockets.
//
// Protections:
// - parseTarget: http and https only, ports 80 and 443, no credentials, no internal names.
// - Every hostname is resolved over DNS over HTTPS and every A and AAAA answer is checked
//   (resolveSafe), on the first request and on every redirect.
// - Redirects are followed manually, up to 5, each destination validated again.
// - The Workers runtime cannot pin the connection to the checked address. Cloudflare's edge
//   independently refuses fetch() to private, loopback, link-local, and internal Cloudflare
//   addresses and to IP literals, which covers a DNS change between check and connect.
// - Total timeout, body never read, headers sanitized and Set-Cookie redacted.
//
// Not measurable in Workers, so returned as null: HTTP version, TLS details, server address,
// DNS, connect, and TLS timings.
import { analyzeCache } from '../server/cache-analysis.js';
import { ApiError } from '../server/errors.js';
import { sanitizeHeaders } from '../server/headers.js';
import { isIP } from '../server/ip.js';
import { ALLOWED_PORTS, hostnameOf, parseTarget, resolveSafe } from '../server/target.js';
import { createDohResolver } from './doh.js';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * @typedef {{
 *   fetch?: typeof fetch, resolver?: import('../server/target.js').Resolver,
 *   maxRedirects?: number, totalTimeoutMs?: number, userAgent?: string, now?: () => number
 * }} EdgeDiagnoseOptions
 */

/**
 * @param {unknown} error
 * @returns {ApiError}
 */
function toApiError(error) {
  if (error instanceof ApiError) return error;
  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return new ApiError(502, 'upstream_error', 'The request timed out.');
  return new ApiError(502, 'upstream_error', 'The request failed.');
}

/**
 * Inspect a public URL from the Cloudflare edge.
 * @param {string} rawUrl
 * @param {EdgeDiagnoseOptions} [options]
 */
export async function diagnoseEdge(rawUrl, options = {}) {
  const fetchImpl = options.fetch || fetch;
  const resolver = options.resolver || createDohResolver(fetchImpl);
  const maxRedirects = options.maxRedirects ?? 5;
  const now = options.now || (() => performance.now());
  const userAgent = options.userAgent || 'CDN-Directory-Diagnostics/1.0';
  const totalTimeoutMs = options.totalTimeoutMs ?? 12000;

  const requested = parseTarget(rawUrl, ALLOWED_PORTS);
  const startedAt = now();
  // Whole milliseconds: AbortSignal.timeout() rejects fractional delays.
  const remaining = () => Math.max(Math.ceil(startedAt + totalTimeoutMs - now()), 1);
  /** @type {{ url: string, status: number, protocol: null, location: string | null }[]} */
  const chain = [];
  let url = requested;

  for (let hop = 0; ; hop += 1) {
    try {
      await resolveSafe(url, { resolver });
    } catch (error) {
      if (hop > 0 && error instanceof ApiError) throw new ApiError(error.status, error.code, `A redirect destination was rejected. ${error.message}`);
      throw error;
    }
    if (isIP(hostnameOf(url))) {
      throw new ApiError(400, 'invalid_url', 'This deployment checks hostnames only. Cloudflare Workers cannot fetch IP addresses directly.');
    }

    const hopStart = now();
    /** @type {Response} */
    let response;
    try {
      response = await fetchImpl(url.href, {
        method: 'GET',
        redirect: 'manual',
        cache: 'no-store',
        headers: { 'user-agent': userAgent, accept: '*/*' },
        signal: AbortSignal.timeout(remaining()),
      });
    } catch (error) {
      throw toApiError(error);
    }
    const ttfbMs = now() - hopStart;
    // Headers only: release the body without reading it.
    response.body?.cancel().catch(() => {});
    const headers = sanitizeHeaders(Object.fromEntries(response.headers));
    const location = headers.location || null;
    chain.push({ url: url.href, status: response.status, protocol: null, location });

    if (REDIRECT_STATUSES.has(response.status) && location) {
      if (hop >= maxRedirects) throw new ApiError(502, 'upstream_error', `Too many redirects (more than ${maxRedirects}).`);
      try {
        url = parseTarget(new URL(location, url).href, ALLOWED_PORTS);
      } catch (error) {
        const blocked = error instanceof ApiError && error.status === 403;
        const detail = error instanceof ApiError ? error.message : 'The Location header is not a valid URL.';
        throw new ApiError(blocked ? 403 : 502, blocked ? 'blocked_target' : 'upstream_error', `A redirect destination was rejected. ${detail}`);
      }
      continue;
    }

    const length = headers['content-length'];
    return {
      ok: true,
      runtime: 'edge',
      requestedUrl: requested.href,
      finalUrl: url.href,
      status: response.status,
      statusText: response.statusText || '',
      protocol: null,
      http3Advertised: /\bh3(-\d+)?\s*=/.test(headers['alt-svc'] || ''),
      tls: null,
      address: null,
      timing: { dnsMs: null, connectMs: null, tlsMs: null, ttfbMs: Math.round(ttfbMs), totalMs: Math.round(ttfbMs) },
      contentType: headers['content-type'] || null,
      contentLength: length && /^\d+$/.test(length) ? Number(length) : null,
      chain,
      headers,
      cache: analyzeCache(headers),
      checkedAt: new Date().toISOString(),
      elapsedMs: Math.round(now() - startedAt),
    };
  }
}
