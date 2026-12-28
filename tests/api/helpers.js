import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';

/**
 * @param {import('node:http').Server} server
 * @returns {Promise<number>}
 */
export function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(/** @type {import('node:net').AddressInfo} */ (server.address()).port)));
}

/** @param {import('node:http').Server} server */
export function close(server) {
  return new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve(undefined)); });
}

/**
 * Start the API with test-only diagnostics options that allow a local upstream.
 * @param {{ env?: Record<string, string>, diagnoseOptions?: import('../../server/diagnose.js').DiagnoseOptions, upstreamPort?: number }} [opts]
 */
export async function startApp({ env = {}, diagnoseOptions, upstreamPort } = {}) {
  const config = loadConfig({ LOG_LEVEL: 'silent', ...env });
  const options = diagnoseOptions || {
    resolver: async () => [{ address: '127.0.0.1', family: /** @type {4} */ (4) }],
    isBlocked: () => false,
    allowedPorts: new Set([upstreamPort ?? 0]),
    totalTimeoutMs: 3000,
    connectTimeoutMs: 1000,
  };
  const server = createApp(config, { diagnoseOptions: options });
  const port = await listen(server);
  return { server, base: `http://127.0.0.1:${port}`, port };
}

/**
 * @param {string} url
 * @param {{ method?: string, body?: unknown, headers?: Record<string, string>, raw?: string }} [init]
 */
export async function call(url, { method = 'POST', body, headers = {}, raw } = {}) {
  const response = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await response.text();
  /** @type {any} */
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: response.status, headers: response.headers, json, text };
}
