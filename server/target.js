import dns from 'node:dns/promises';
import net from 'node:net';
import { ApiError } from './errors.js';
import { isBlockedAddress } from './ip.js';

export const ALLOWED_PORTS = new Set([80, 443]);
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.lan', '.intranet', '.corp'];
export const MAX_URL_LENGTH = 2000;

/**
 * Parse and statically validate a user supplied URL. No network access happens here.
 * @param {unknown} input
 * @param {Set<number>} [allowedPorts] Overridden only by tests.
 * @returns {URL}
 */
export function parseTarget(input, allowedPorts = ALLOWED_PORTS) {
  if (typeof input !== 'string' || input.trim() === '') throw new ApiError(400, 'invalid_url', 'Enter a URL to inspect.');
  const text = input.trim();
  if (text.length > MAX_URL_LENGTH) throw new ApiError(400, 'invalid_url', 'The URL is too long.');
  let url;
  try {
    url = new URL(text);
  } catch (error) {
    throw new ApiError(400, 'invalid_url', 'Enter a full URL that starts with http:// or https://.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ApiError(400, 'invalid_url', 'Only http:// and https:// URLs are supported.');
  if (url.username || url.password) throw new ApiError(400, 'invalid_url', 'URLs with a username or password are not supported.');
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  if (!allowedPorts.has(port)) throw new ApiError(400, 'invalid_url', 'Only ports 80 and 443 are allowed.');
  const host = hostnameOf(url);
  if (!net.isIP(host)) {
    const lower = host.toLowerCase();
    if (!lower.includes('.') || BLOCKED_SUFFIXES.some((s) => lower.endsWith(s))) {
      throw new ApiError(403, 'blocked_target', 'That hostname is not a public internet name.');
    }
  }
  return url;
}

/**
 * @param {URL} url
 * @returns {string} Hostname without IPv6 brackets or a trailing dot.
 */
export function hostnameOf(url) {
  return url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

/**
 * @typedef {{ address: string, family: 4 | 6 }} Resolved
 * @typedef {(host: string) => Promise<Resolved[]>} Resolver
 */

/** @type {Resolver} */
export async function systemResolver(host) {
  const results = await dns.lookup(host, { all: true, verbatim: true });
  return results.map((r) => ({ address: r.address, family: /** @type {4 | 6} */ (r.family) }));
}

/**
 * Resolve a hostname and return an address that is safe to contact. Every resolved address must
 * be allowed. If any record points to a blocked range, the whole name is rejected.
 * @param {URL} url
 * @param {{ resolver?: Resolver, isBlocked?: (ip: string) => boolean }} [options]
 * @returns {Promise<Resolved>}
 */
export async function resolveSafe(url, { resolver = systemResolver, isBlocked = isBlockedAddress } = {}) {
  const host = hostnameOf(url);
  /** @type {Resolved[]} */
  let records;
  if (net.isIP(host)) {
    records = [{ address: host, family: net.isIPv6(host) ? 6 : 4 }];
  } else {
    try {
      records = await resolver(host);
    } catch (error) {
      throw new ApiError(502, 'upstream_error', 'The hostname could not be resolved.');
    }
  }
  if (records.length === 0) throw new ApiError(502, 'upstream_error', 'The hostname has no address records.');
  if (records.some((r) => isBlocked(r.address))) {
    throw new ApiError(403, 'blocked_target', 'That address is private, reserved, or otherwise not allowed.');
  }
  return records[0];
}
