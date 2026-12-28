/**
 * Read configuration from environment variables with safe defaults.
 * @param {NodeJS.ProcessEnv} env
 */
export function loadConfig(env = process.env) {
  const int = (/** @type {string | undefined} */ value, /** @type {number} */ fallback, /** @type {number} */ min, /** @type {number} */ max) => {
    const n = Number.parseInt(value ?? '', 10);
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  };
  return {
    port: int(env.PORT, 8080, 1, 65535),
    host: env.HOST || '0.0.0.0',
    staticDir: env.STATIC_DIR || '',
    corsOrigins: (env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    rateLimitPerMinute: int(env.RATE_LIMIT_PER_MINUTE, 20, 1, 10000),
    maxConcurrent: int(env.MAX_CONCURRENT_DIAGNOSTICS, 20, 1, 1000),
    trustProxy: env.TRUST_PROXY === 'true',
    logLevel: env.LOG_LEVEL === 'silent' ? 'silent' : 'info',
  };
}
