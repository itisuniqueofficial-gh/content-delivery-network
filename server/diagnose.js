import http from 'node:http';
import http2 from 'node:http2';
import net from 'node:net';
import tls from 'node:tls';
import { analyzeCache } from './cache-analysis.js';
import { ApiError } from './errors.js';
import { isBlockedAddress } from './ip.js';
import { ALLOWED_PORTS, hostnameOf, parseTarget, resolveSafe, systemResolver } from './target.js';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_HEADER_VALUE = 1000;
const MAX_HEADERS = 100;

/**
 * @typedef {import('./target.js').Resolver} Resolver
 * @typedef {{
 *   resolver?: Resolver, isBlocked?: (ip: string) => boolean, allowedPorts?: Set<number>,
 *   maxRedirects?: number, connectTimeoutMs?: number, totalTimeoutMs?: number,
 *   userAgent?: string, tlsOptions?: tls.ConnectionOptions
 * }} DiagnoseOptions
 */

const DEFAULTS = {
  resolver: systemResolver,
  isBlocked: isBlockedAddress,
  allowedPorts: ALLOWED_PORTS,
  maxRedirects: 5,
  connectTimeoutMs: 5000,
  totalTimeoutMs: 12000,
  userAgent: 'CDN-Directory-Diagnostics/1.0',
  tlsOptions: /** @type {tls.ConnectionOptions} */ ({}),
};

const now = () => performance.now();

/**
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @returns {Promise<T>}
 */
function withTimeout(promise, ms) {
  /** @type {NodeJS.Timeout} */
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new ApiError(502, 'upstream_error', 'The request timed out.')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * @param {unknown} error
 * @returns {ApiError}
 */
function toApiError(error) {
  if (error instanceof ApiError) return error;
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return new ApiError(502, 'upstream_error', 'The hostname could not be resolved.');
  if (code === 'ECONNREFUSED') return new ApiError(502, 'upstream_error', 'The server refused the connection.');
  if (code === 'ECONNRESET') return new ApiError(502, 'upstream_error', 'The connection was reset by the server.');
  if (code === 'ETIMEDOUT' || code === 'ERR_SOCKET_CONNECTION_TIMEOUT') return new ApiError(502, 'upstream_error', 'The connection timed out.');
  if (/^(CERT_|DEPTH_ZERO|UNABLE_TO|SELF_SIGNED|ERR_TLS_CERT|HOSTNAME_MISMATCH|ERR_TLS)/.test(code)) {
    return new ApiError(502, 'upstream_error', `The TLS certificate could not be verified (${code}).`);
  }
  return new ApiError(502, 'upstream_error', 'The request failed.');
}

/**
 * @param {Record<string, string | string[] | number | undefined>} raw
 * @returns {Record<string, string>}
 */
function sanitizeHeaders(raw) {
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

/**
 * @typedef {{ status: number, statusText: string, headers: Record<string, string>, protocol: 'h2' | 'http/1.1',
 *   tls: Record<string, any> | null, connectMs: number, tlsMs: number | null, ttfbMs: number }} HopResult
 */

/**
 * Perform one request with the connection pinned to an already validated address.
 * The response body is never read. The connection is closed once headers arrive.
 * @param {URL} url
 * @param {import('./target.js').Resolved} resolved
 * @param {typeof DEFAULTS} o
 * @param {number} remainingMs
 * @returns {Promise<HopResult>}
 */
function requestHop(url, resolved, o, remainingMs) {
  return new Promise((resolve, reject) => {
    const host = hostnameOf(url);
    const secure = url.protocol === 'https:';
    const port = url.port ? Number(url.port) : secure ? 443 : 80;
    const path = `${url.pathname}${url.search}`;
    const headers = { 'user-agent': o.userAgent, accept: '*/*', 'accept-encoding': 'gzip, deflate, br' };
    /** @type {net.Socket | tls.TLSSocket | undefined} */
    let socket;
    let settled = false;

    /** @param {(value: any) => void} fn @param {any} value */
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket?.destroy();
      fn(value);
    };
    const timer = setTimeout(() => settle(reject, new ApiError(502, 'upstream_error', 'The request timed out.')), remainingMs);

    // Pin the connection to the address we validated, so DNS cannot change between check and connect.
    /** @type {any} */
    const lookup = (/** @type {string} */ _host, /** @type {any} */ options, /** @type {any} */ cb) => {
      if (options && options.all) cb(null, [{ address: resolved.address, family: resolved.family }]);
      else cb(null, resolved.address, resolved.family);
    };

    const started = now();
    let connectedAt = 0;
    let secureAt = 0;
    let requestAt = 0;

    /** @param {Record<string, any>} raw @param {number} status @param {string} statusText @param {'h2'|'http/1.1'} protocol */
    const finish = (raw, status, statusText, protocol) => {
      const responseAt = now();
      /** @type {Record<string, any> | null} */
      let tlsInfo = null;
      if (secure && socket instanceof tls.TLSSocket) {
        const cert = socket.getPeerCertificate();
        const validTo = cert && cert.valid_to ? new Date(cert.valid_to) : null;
        tlsInfo = {
          protocol: socket.getProtocol() || null,
          cipher: socket.getCipher()?.name || null,
          issuer: cert?.issuer?.O || cert?.issuer?.CN || null,
          subject: cert?.subject?.CN || null,
          validFrom: cert?.valid_from ? new Date(cert.valid_from).toISOString() : null,
          validTo: validTo && !Number.isNaN(validTo.getTime()) ? validTo.toISOString() : null,
          daysRemaining: validTo && !Number.isNaN(validTo.getTime()) ? Math.floor((validTo.getTime() - Date.now()) / 86400000) : null,
        };
      }
      settle(resolve, {
        status, statusText, headers: sanitizeHeaders(raw), protocol, tls: tlsInfo,
        connectMs: connectedAt - started,
        tlsMs: secure ? secureAt - connectedAt : null,
        ttfbMs: responseAt - requestAt,
      });
    };

    /** @param {unknown} error */
    const fail = (error) => settle(reject, toApiError(error));

    /** @param {net.Socket} s */
    const sendHttp1 = (s) => {
      requestAt = now();
      // An agent that hands out the pre-connected, address-pinned socket.
      const agent = new http.Agent({ keepAlive: false });
      agent.createConnection = () => s;
      const req = http.request({
        agent, method: 'GET', path, maxHeaderSize: 16384,
        headers: { ...headers, host: url.host, connection: 'close' },
      }, (res) => finish(res.headers, res.statusCode || 0, res.statusMessage || '', 'http/1.1'));
      req.on('error', fail);
      req.end();
    };

    try {
      if (!secure) {
        socket = net.connect({ host, port, lookup });
        socket.setTimeout(o.connectTimeoutMs, () => fail(Object.assign(new Error('connect timeout'), { code: 'ETIMEDOUT' })));
        socket.once('connect', () => { connectedAt = now(); socket?.setTimeout(0); });
        socket.on('error', fail);
        sendHttp1(socket);
        return;
      }
      socket = tls.connect({
        host, port, lookup, servername: net.isIP(host) ? undefined : host, ALPNProtocols: ['h2', 'http/1.1'],
        minVersion: 'TLSv1.2', ...o.tlsOptions,
      });
      socket.setTimeout(o.connectTimeoutMs, () => fail(Object.assign(new Error('connect timeout'), { code: 'ETIMEDOUT' })));
      socket.once('connect', () => { connectedAt = now(); });
      socket.on('error', fail);
      socket.once('secureConnect', () => {
        secureAt = now();
        socket?.setTimeout(0);
        const tlsSocket = /** @type {tls.TLSSocket} */ (socket);
        if (tlsSocket.alpnProtocol !== 'h2') {
          sendHttp1(tlsSocket);
          return;
        }
        requestAt = now();
        const session = http2.connect(`https://${url.host}`, { createConnection: () => tlsSocket });
        session.on('error', fail);
        const stream = session.request({ ':method': 'GET', ':path': path, ...headers });
        stream.on('error', fail);
        stream.on('response', (h) => {
          const status = Number(h[':status']);
          stream.close();
          session.destroy();
          finish(h, status, '', 'h2');
        });
        stream.end();
      });
    } catch (error) {
      fail(error);
    }
  });
}

/**
 * Inspect a public URL and return what a client would receive. Follows redirects manually and
 * validates every destination.
 * @param {string} rawUrl
 * @param {DiagnoseOptions} [options]
 */
export async function diagnose(rawUrl, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const requested = parseTarget(rawUrl, o.allowedPorts);
  const deadline = now() + o.totalTimeoutMs;
  const remaining = () => Math.max(deadline - now(), 1);
  /** @type {{ url: string, status: number, protocol: string, location: string | null }[]} */
  const chain = [];
  let url = requested;
  const startedAt = now();

  for (let hop = 0; ; hop += 1) {
    const dnsStart = now();
    /** @type {import('./target.js').Resolved} */
    let resolved;
    try {
      resolved = await withTimeout(resolveSafe(url, { resolver: o.resolver, isBlocked: o.isBlocked }), remaining());
    } catch (error) {
      if (hop > 0 && error instanceof ApiError) throw new ApiError(error.status, error.code, `A redirect destination was rejected. ${error.message}`);
      throw error;
    }
    const dnsMs = net.isIP(hostnameOf(url)) ? null : now() - dnsStart;
    const hopStart = now();
    const result = await requestHop(url, resolved, o, remaining());
    const location = result.headers.location || null;
    chain.push({ url: url.href, status: result.status, protocol: result.protocol, location });

    if (REDIRECT_STATUSES.has(result.status) && location) {
      if (hop >= o.maxRedirects) throw new ApiError(502, 'upstream_error', `Too many redirects (more than ${o.maxRedirects}).`);
      try {
        url = parseTarget(new URL(location, url).href, o.allowedPorts);
      } catch (error) {
        const detail = error instanceof ApiError ? error.message : 'The Location header is not a valid URL.';
        throw new ApiError(error instanceof ApiError && error.status === 403 ? 403 : 502, error instanceof ApiError && error.status === 403 ? 'blocked_target' : 'upstream_error', `A redirect destination was rejected. ${detail}`);
      }
      continue;
    }

    const length = result.headers['content-length'];
    return {
      ok: true,
      requestedUrl: requested.href,
      finalUrl: url.href,
      status: result.status,
      statusText: result.statusText,
      protocol: result.protocol,
      http3Advertised: /\bh3(-\d+)?\s*=/.test(result.headers['alt-svc'] || ''),
      tls: result.tls,
      address: resolved.address,
      timing: {
        dnsMs: dnsMs === null ? null : Math.round(dnsMs),
        connectMs: Math.round(result.connectMs),
        tlsMs: result.tlsMs === null ? null : Math.round(result.tlsMs),
        ttfbMs: Math.round(result.ttfbMs),
        totalMs: Math.round(now() - hopStart + (dnsMs ?? 0)),
      },
      contentType: result.headers['content-type'] || null,
      contentLength: length && /^\d+$/.test(length) ? Number(length) : null,
      chain,
      headers: result.headers,
      cache: analyzeCache(result.headers),
      checkedAt: new Date().toISOString(),
      elapsedMs: Math.round(now() - startedAt),
    };
  }
}
