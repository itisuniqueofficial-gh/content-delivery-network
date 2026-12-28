import dns from 'node:dns/promises';

/** @typedef {import('./target.js').Resolver} Resolver */

/**
 * Resolve with the operating system resolver and return every address, so callers can reject a
 * name when any record points to a blocked range.
 * @type {Resolver}
 */
export async function systemResolver(host) {
  const results = await dns.lookup(host, { all: true, verbatim: true });
  return results.map((r) => ({ address: r.address, family: /** @type {4 | 6} */ (r.family) }));
}
