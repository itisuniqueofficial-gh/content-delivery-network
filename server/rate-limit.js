/**
 * Fixed-window rate limiter held in memory. Suitable for a single instance. Run a shared
 * limiter at the proxy or CDN when you scale out.
 */
export class RateLimiter {
  /**
   * @param {{ limit: number, windowMs: number, now?: () => number }} options
   */
  constructor({ limit, windowMs, now = Date.now }) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    /** @type {Map<string, { count: number, resetAt: number }>} */
    this.hits = new Map();
  }

  /**
   * Record a hit and report whether it is allowed.
   * @param {string} key
   * @returns {{ allowed: boolean, retryAfterSeconds: number }}
   */
  take(key) {
    const now = this.now();
    let entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + this.windowMs };
      this.hits.set(key, entry);
    }
    entry.count += 1;
    return { allowed: entry.count <= this.limit, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }

  /** Drop expired windows so memory stays bounded. */
  sweep() {
    const now = this.now();
    for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
  }
}
