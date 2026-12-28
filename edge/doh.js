// DNS over HTTPS resolver for the Cloudflare Pages Function, which has no system resolver.
// Returns every A and AAAA answer so resolveSafe can reject a name when any record is blocked.

const DOH_ENDPOINT = 'https://cloudflare-dns.com/dns-query';
const QUERY_TIMEOUT_MS = 4000;
const RECORD_TYPES = /** @type {const} */ ([[1, 'A', 4], [28, 'AAAA', 6]]);

/**
 * @typedef {import('../server/target.js').Resolved} Resolved
 * @typedef {import('../server/target.js').Resolver} Resolver
 */

/**
 * @param {typeof fetch} fetchImpl
 * @returns {Resolver}
 */
export function createDohResolver(fetchImpl = fetch) {
  return async (host) => {
    const answers = await Promise.all(RECORD_TYPES.map(async ([type, name, family]) => {
      const url = `${DOH_ENDPOINT}?name=${encodeURIComponent(host)}&type=${name}`;
      const response = await fetchImpl(url, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(QUERY_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`DNS over HTTPS returned HTTP ${response.status}.`);
      const body = /** @type {{ Status?: number, Answer?: { type?: number, data?: unknown }[] }} */ (await response.json());
      // Status 0 is NOERROR, 3 is NXDOMAIN (no records). Anything else (SERVFAIL, REFUSED) fails closed.
      if (body.Status === 3) return [];
      if (body.Status !== 0) throw new Error(`DNS over HTTPS returned status ${body.Status}.`);
      return (body.Answer || [])
        .filter((a) => a.type === type && typeof a.data === 'string')
        .map((a) => /** @type {Resolved} */ ({ address: /** @type {string} */ (a.data), family }));
    }));
    return answers.flat();
  };
}
