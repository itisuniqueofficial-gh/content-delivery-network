import http from 'node:http';
import { diagnose } from './diagnose.js';
import { ApiError } from './errors.js';
import { RateLimiter } from './rate-limit.js';
import { createStaticHandler } from './static.js';

const MAX_BODY_BYTES = 2048;

/** Headers for API responses. Static files get theirs from the _headers file. */
const API_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-site',
};

/**
 * @typedef {ReturnType<typeof import('./config.js').loadConfig>} Config
 * @typedef {import('./diagnose.js').DiagnoseOptions} DiagnoseOptions
 */

/**
 * Create the HTTP server. Diagnostics options are injectable so tests can reach local servers.
 * Production code never passes them.
 * @param {Config} config
 * @param {{ diagnoseOptions?: DiagnoseOptions, now?: () => number, log?: (entry: Record<string, unknown>) => void }} [deps]
 */
export function createApp(config, { diagnoseOptions = {}, now = Date.now, log } = {}) {
  const limiter = new RateLimiter({ limit: config.rateLimitPerMinute, windowMs: 60000, now });
  const sweeper = setInterval(() => limiter.sweep(), 60000);
  sweeper.unref();
  const staticHandler = config.staticDir ? createStaticHandler(config.staticDir) : null;
  let active = 0;
  const write = log || ((/** @type {Record<string, unknown>} */ entry) => { if (config.logLevel !== 'silent') process.stdout.write(`${JSON.stringify(entry)}\n`); });

  /** @param {http.IncomingMessage} req */
  function clientKey(req) {
    if (config.trustProxy) {
      const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
      if (forwarded.length > 0) return forwarded[forwarded.length - 1];
    }
    return req.socket.remoteAddress || 'unknown';
  }

  /** @param {http.IncomingMessage} req */
  function corsHeaders(req) {
    const origin = req.headers.origin;
    /** @type {Record<string, string>} */
    const headers = { vary: 'Origin' };
    if (origin && config.corsOrigins.includes(origin)) {
      headers['access-control-allow-origin'] = origin;
      headers['access-control-allow-methods'] = 'POST, GET, OPTIONS';
      headers['access-control-allow-headers'] = 'content-type';
      headers['access-control-max-age'] = '600';
    }
    return headers;
  }

  /**
   * An Origin header must be the site itself or an allowed origin. This stops cross-site form posts.
   * @param {http.IncomingMessage} req
   */
  function assertOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return;
    if (config.corsOrigins.includes(origin)) return;
    let host = '';
    try { host = new URL(origin).host; } catch { /* invalid origin */ }
    if (host && host === req.headers.host) return;
    throw new ApiError(403, 'forbidden_origin', 'This origin is not allowed to use the API.');
  }

  /** @param {http.IncomingMessage} req @returns {Promise<unknown>} */
  function readJson(req) {
    return new Promise((resolve, reject) => {
      const type = String(req.headers['content-type'] || '');
      if (!/^application\/json\b/i.test(type)) {
        reject(new ApiError(415, 'unsupported_media_type', 'Send the request as application/json.'));
        return;
      }
      /** @type {Buffer[]} */
      const chunks = [];
      let size = 0;
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          reject(new ApiError(413, 'payload_too_large', 'The request body is too large.'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new ApiError(400, 'invalid_json', 'The request body is not valid JSON.')); }
      });
      req.on('error', () => reject(new ApiError(400, 'invalid_request', 'The request could not be read.')));
    });
  }

  /**
   * @param {http.ServerResponse} res
   * @param {number} status
   * @param {unknown} body
   * @param {Record<string, string>} [extra]
   */
  function sendJson(res, status, body, extra = {}) {
    const payload = JSON.stringify(body);
    res.writeHead(status, { ...API_HEADERS, ...extra, 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) });
    res.end(payload);
  }

  /** @param {http.IncomingMessage} req @param {http.ServerResponse} res @param {URL} url */
  async function handleApi(req, res, url) {
    const cors = corsHeaders(req);
    if (req.method === 'OPTIONS') {
      assertOrigin(req);
      res.writeHead(204, { ...API_HEADERS, ...cors });
      res.end();
      return;
    }
    if (url.pathname === '/api/health') {
      sendJson(res, 200, { status: 'ok' }, cors);
      return;
    }
    if (url.pathname !== '/api/diagnose') throw new ApiError(404, 'not_found', 'Unknown API endpoint.');
    if (req.method !== 'POST') throw new ApiError(405, 'method_not_allowed', 'Use POST.', { allow: 'POST, OPTIONS' });
    assertOrigin(req);
    const verdict = limiter.take(clientKey(req));
    if (!verdict.allowed) {
      throw new ApiError(429, 'rate_limited', 'Too many diagnostics requests. Wait a moment and try again.', { 'retry-after': String(verdict.retryAfterSeconds) });
    }
    if (active >= config.maxConcurrent) throw new ApiError(429, 'busy', 'The service is busy. Try again shortly.', { 'retry-after': '5' });
    const body = await readJson(req);
    const target = body && typeof body === 'object' && 'url' in body ? body.url : undefined;
    active += 1;
    try {
      sendJson(res, 200, await diagnose(/** @type {string} */ (target), diagnoseOptions), cors);
    } finally {
      active -= 1;
    }
  }

  const server = http.createServer(async (req, res) => {
    const started = now();
    const url = new URL(req.url || '/', 'http://localhost');
    /** @param {number} status @param {Record<string, string>} headers */
    const writeHead = (status, headers) => res.writeHead(status, headers);
    res.on('finish', () => write({ ts: new Date().toISOString(), method: req.method, path: url.pathname, status: res.statusCode, ms: now() - started }));
    try {
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else if (staticHandler) {
        staticHandler(req, res, url, writeHead);
      } else {
        throw new ApiError(404, 'not_found', 'Not found.');
      }
    } catch (error) {
      if (res.headersSent) { res.destroy(); return; }
      if (error instanceof ApiError) {
        sendJson(res, error.status, { ok: false, error: { code: error.code, message: error.message } }, { ...corsHeaders(req), ...error.headers });
      } else {
        write({ ts: new Date().toISOString(), level: 'error', message: error instanceof Error ? error.message : 'unknown error' });
        sendJson(res, 500, { ok: false, error: { code: 'internal_error', message: 'Something went wrong.' } });
      }
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  server.on('close', () => clearInterval(sweeper));
  return server;
}
