/**
 * Rate Limiting Middleware
 * Pattern: QuizHub LoginRateLimitFilter → adapted for Express
 *
 * In-memory sliding-window rate limiter per IP and per user.
 * Protects auth endpoints from brute-force and AI endpoints from quota exhaustion.
 *
 * Usage:
 *   import { rateLimit } from './rateLimiter.js';
 *   router.post('/login', rateLimit({ windowMs: 60000, max: 20, keyBy: 'ip' }), handler);
 */

import { RateLimitError } from './errorHandler.js';

// ── In-Memory Store ──────────────────────────────────────────

const store = new Map(); // key → { count, resetAt }

// Cleanup stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of store) {
    if (entry.resetAt <= now) store.delete(key);
  }
}, 5 * 60 * 1000).unref();

// ── Rate Limit Middleware Factory ─────────────────────────────

/**
 * @param {Object} options
 * @param {number} options.windowMs - Time window in milliseconds (default 60000 = 1 min)
 * @param {number} options.max - Max requests per window (default 60)
 * @param {'ip'|'user'|'both'} options.keyBy - Rate limit key strategy (default 'ip')
 * @param {string} [options.prefix] - Optional prefix for the rate limit key
 */
export function rateLimit({ windowMs = 60000, max = 60, keyBy = 'ip', prefix = '' } = {}) {
  return (req, res, next) => {
    // Build rate limit key
    let key;
    if (keyBy === 'user' && req.user?.userId) {
      key = `${prefix}user:${req.user.userId}`;
    } else if (keyBy === 'both' && req.user?.userId) {
      key = `${prefix}user:${req.user.userId}`;
    } else {
      const ip = req.ip || req.socket?.remoteAddress || 'unknown';
      key = `${prefix}ip:${ip}`;
    }

    const now = Date.now();
    let entry = store.get(key);

    // New window or expired
    if (!entry || entry.resetAt <= now) {
      entry = { count: 1, resetAt: now + windowMs };
      store.set(key, entry);
    } else {
      entry.count++;
    }

    // Set rate limit headers
    const remaining = Math.max(0, max - entry.count);
    const retryAfterSeconds = Math.ceil((entry.resetAt - now) / 1000);
    res.set('X-RateLimit-Limit', String(max));
    res.set('X-RateLimit-Remaining', String(remaining));
    res.set('X-RateLimit-Reset', new Date(entry.resetAt).toISOString());

    // Check if limit exceeded
    if (entry.count > max) {
      return next(new RateLimitError(retryAfterSeconds));
    }

    next();
  };
}

// ── Pre-configured Limiters ──────────────────────────────────

/** Auth endpoints: 20 req/min per IP */
export const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  keyBy: 'ip',
  prefix: 'auth:',
});

/** Registration: 5 req/min per IP */
export const registerLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  keyBy: 'ip',
  prefix: 'register:',
});

/** AI endpoints: 60 req/min per user, enough for an active interview session */
export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyBy: 'user',
  prefix: 'ai:',
});

/** General write endpoints: 60 req/min per user */
export const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyBy: 'user',
  prefix: 'write:',
});
