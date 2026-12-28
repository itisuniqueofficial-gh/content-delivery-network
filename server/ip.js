/**
 * IP classification for SSRF protection. An address is allowed only when it is a
 * globally routable unicast address. Everything else is blocked.
 *
 * Runtime-neutral: no Node.js built-ins, so the Node server and the Cloudflare Pages Function
 * share the same checks.
 */

const V4_PART = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const V4_RE = new RegExp(`^${V4_PART}(\\.${V4_PART}){3}$`);
const HEX_GROUP = /^[0-9a-f]{1,4}$/i;

/**
 * Dotted-quad IPv4 without leading zeros, matching `net.isIPv4`.
 * @param {string} ip
 */
export function isIPv4(ip) {
  return V4_RE.test(ip);
}

/**
 * IPv6 text form, optionally with an embedded IPv4 tail or a zone ID, matching `net.isIPv6`.
 * @param {string} ip
 */
export function isIPv6(ip) {
  const zone = ip.indexOf('%');
  const text = zone === -1 ? ip : ip.slice(0, zone);
  if (zone !== -1 && zone === ip.length - 1) return false;
  const halves = text.split('::');
  if (halves.length > 2) return false;
  /** @param {string} part */
  const groups = (part) => (part === '' ? [] : part.split(':'));
  const left = groups(halves[0]);
  const right = halves.length === 2 ? groups(halves[1]) : [];
  const all = [...left, ...right];
  let count = all.length;
  const last = all[all.length - 1];
  if (last !== undefined && last.includes('.')) {
    // The IPv4 tail must end the address, so it cannot sit before a trailing '::'.
    if (!isIPv4(last) || text.endsWith(':')) return false;
    all.pop();
    count += 1; // an IPv4 tail fills two groups
  }
  if (!all.every((g) => HEX_GROUP.test(g))) return false;
  return halves.length === 2 ? count <= 7 : count === 8;
}

/**
 * @param {string} ip
 * @returns {0 | 4 | 6} Same contract as `net.isIP`.
 */
export function isIP(ip) {
  return isIPv4(ip) ? 4 : isIPv6(ip) ? 6 : 0;
}

/** IPv4 ranges as [network, prefix length]. */
const BLOCKED_V4 = /** @type {[string, number][]} */ ([
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local and cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // deprecated 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved and broadcast
]);

/** IPv6 ranges as [network, prefix length]. Embedded-IPv4 forms are handled separately. */
const BLOCKED_V6 = /** @type {[string, number][]} */ ([
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  ['100::', 64], // discard-only
  ['2001::', 32], // Teredo
  ['2001:db8::', 32], // documentation
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['fec0::', 10], // deprecated site-local
  ['ff00::', 8], // multicast
]);

/**
 * @param {string} ip
 * @returns {number | null} Unsigned 32-bit value.
 */
export function ipv4ToInt(ip) {
  if (!isIPv4(ip)) return null;
  return ip.split('.').reduce((acc, part) => acc * 256 + Number(part), 0);
}

/**
 * @param {string} ip
 * @returns {bigint | null} 128-bit value, or null when the text is not a plain IPv6 address.
 */
export function ipv6ToBigInt(ip) {
  if (ip.includes('%') || !isIPv6(ip)) return null;
  let text = ip;
  const tail = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (tail) {
    const v4 = ipv4ToInt(tail[1]);
    if (v4 === null) return null;
    text = text.slice(0, -tail[1].length) + ((v4 >>> 16) & 0xffff).toString(16) + ':' + (v4 & 0xffff).toString(16);
  }
  const [head, rest] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = rest === undefined ? [] : rest ? rest.split(':') : [];
  const missing = 8 - left.length - right.length;
  const groups = rest === undefined ? left : [...left, ...Array(missing).fill('0'), ...right];
  if (groups.length !== 8) return null;
  return groups.reduce((acc, g) => (acc << 16n) | BigInt(parseInt(g || '0', 16)), 0n);
}

/**
 * @param {number} value
 * @param {string} network
 * @param {number} prefix
 */
function inV4(value, network, prefix) {
  const base = /** @type {number} */ (ipv4ToInt(network));
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return ((value & mask) >>> 0) === ((base & mask) >>> 0);
}

/**
 * @param {bigint} value
 * @param {string} network
 * @param {number} prefix
 */
function inV6(value, network, prefix) {
  const base = /** @type {bigint} */ (ipv6ToBigInt(network));
  const shift = BigInt(128 - prefix);
  return (value >> shift) === (base >> shift);
}

/**
 * @param {string} ip
 * @returns {boolean} True when the address must not be contacted.
 */
export function isBlockedAddress(ip) {
  const v4 = ipv4ToInt(ip);
  if (v4 !== null) return BLOCKED_V4.some(([network, prefix]) => inV4(v4, network, prefix));

  const v6 = ipv6ToBigInt(ip);
  if (v6 === null) return true; // not a valid address: fail closed

  const low32 = Number(v6 & 0xffffffffn);
  // ::/96 IPv4-compatible (deprecated, never routable): block
  if (v6 >> 32n === 0n) return true;
  // ::ffff:0:0/96 IPv4-mapped: judge the embedded IPv4 address
  if (v6 >> 32n === 0xffffn) return isBlockedAddress(intToIpv4(low32));
  // 64:ff9b::/96 NAT64: judge the embedded IPv4 address
  if (inV6(v6, '64:ff9b::', 96)) return isBlockedAddress(intToIpv4(low32));
  // 64:ff9b:1::/48 local-use NAT64
  if (inV6(v6, '64:ff9b:1::', 48)) return true;
  // 2002::/16 6to4: judge the embedded IPv4 address
  if (inV6(v6, '2002::', 16)) return isBlockedAddress(intToIpv4(Number((v6 >> 80n) & 0xffffffffn)));
  return BLOCKED_V6.some(([network, prefix]) => inV6(v6, network, prefix));
}

/**
 * @param {number} value
 * @returns {string}
 */
function intToIpv4(value) {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join('.');
}
