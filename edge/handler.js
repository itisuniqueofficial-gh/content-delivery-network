// Request handling for the diagnostics API on Cloudflare Pages Functions. Mirrors server/app.js:
// same-origin only, JSON body of at most 2 KB, per-client rate limit, and a concurrency cap.
// The in-memory limits apply per Workers isolate; the zone's WAF rate limiting rule on
// /api/diagnose is the shared limit (see docs/diagnostics-api.md).
import { ApiError } from '../server/errors.js';
import { API_HEADERS } from '../server/headers.js';
import { RateLimiter } from '../server/rate-limit.js';
import { diagnoseEdge } from './diagnose.js';

const MAX_BODY_BYTES = 2048;
const MAX_CONCURRENT = 20;
const MAX_TRACKED_CLIENTS = 5000;

/**
 * @param {number} status
 * @param {unknown} body
 * @param {Record<string, string>} [extra]
 */
export function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...API_HEADERS, ...extra, 'content-type': 'application/json; charset=utf-8' } });
}

/** @param {unknown} error */
function errorResponse(error) {
  if (error instanceof ApiError) return json(error.status, { ok: false, error: { code: error.code, message: error.message } }, error.headers);
  console.error(JSON.stringify({ level: 'error', message: error instanceof Error ? error.message : 'unknown error' }));
  return json(500, { ok: false, error: { code: 'internal_error', message: 'Something went wrong.' } });
}

/**
 * An Origin header, when present, must be this site. This stops cross-site form posts.
 * @param {Request} request
 */
function assertOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return;
  let host = '';
  try { host = new URL(origin).host; } catch { /* invalid origin */ }
  if (host && host === new URL(request.url).host) return;
  throw new ApiError(403, 'forbidden_origin', 'This origin is not allowed to use the API.');
}

/**
 * @param {Request} request
 * @returns {Promise<unknown>}
 */
async function readJson(request) {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) {
    throw new ApiError(415, 'unsupported_media_type', 'Send the request as application/json.');
  }
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_BODY_BYTES) throw new ApiError(413, 'payload_too_large', 'The request body is too large.');
  const reader = request.body?.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let size = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new ApiError(413, 'payload_too_large', 'The request body is too large.');
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) { bytes.set(c, offset); offset += c.byteLength; }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ApiError(400, 'invalid_json', 'The request body is not valid JSON.');
  }
}

/**
 * @typedef {{ limiter?: RateLimiter, diagnose?: typeof diagnoseEdge, maxConcurrent?: number }} HandlerDeps
 */

/**
 * Build the POST /api/diagnose handler. State (rate limit windows, active count) lives per isolate.
 * Dependencies are injectable for tests only.
 * @param {HandlerDeps} [deps]
 * @returns {(request: Request) => Promise<Response>}
 */
export function createDiagnoseHandler({ limiter = new RateLimiter({ limit: 20, windowMs: 60000 }), diagnose = diagnoseEdge, maxConcurrent = MAX_CONCURRENT } = {}) {
  let active = 0;
  return async (request) => {
    try {
      if (request.method !== 'POST') throw new ApiError(405, 'method_not_allowed', 'Use POST.', { allow: 'POST' });
      assertOrigin(request);
      if (limiter.hits.size > MAX_TRACKED_CLIENTS) limiter.sweep();
      // Cloudflare sets CF-Connecting-IP and clients cannot override it.
      const verdict = limiter.take(request.headers.get('cf-connecting-ip') || 'unknown');
      if (!verdict.allowed) {
        throw new ApiError(429, 'rate_limited', 'Too many diagnostics requests. Wait a moment and try again.', { 'retry-after': String(verdict.retryAfterSeconds) });
      }
      if (active >= maxConcurrent) throw new ApiError(429, 'busy', 'The service is busy. Try again shortly.', { 'retry-after': '5' });
      const body = await readJson(request);
      const target = body && typeof body === 'object' && 'url' in body ? body.url : undefined;
      active += 1;
      try {
        return json(200, await diagnose(/** @type {string} */ (target)));
      } finally {
        active -= 1;
      }
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** GET /api/health. `runtime` lets the page explain what this deployment cannot measure. */
export function healthResponse() {
  return json(200, { status: 'ok', runtime: 'edge' });
}
