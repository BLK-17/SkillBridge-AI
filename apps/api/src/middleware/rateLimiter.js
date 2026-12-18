/**
 * Rate Limiting Middleware
 * Pattern: QuizHub LoginRateLimitFilter → adapted for Express
 *
 * Atomic fixed-window limiter per IP and per user. PostgreSQL shares state
 * across deployments; the bounded memory backend is for development/tests.
 * Protects auth endpoints from brute-force and AI endpoints from quota exhaustion.
 *
 * Usage:
 *   import { rateLimit } from './rateLimiter.js';
 *   router.post('/login', rateLimit({ windowMs: 60000, max: 20, keyBy: 'ip' }), handler);
 */

import { RateLimitError, AppError } from './errorHandler.js';
import { consumeSharedLimit, sharedSecurityEnabled } from '../services/sharedSecurityStore.js';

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
export function rateLimit({ windowMs = 60000, max = 60, keyBy = 'ip', prefix = '', backend } = {}) {
  if (!Number.isInteger(windowMs) || windowMs < 1 || !Number.isInteger(max) || max < 1) throw new RangeError('Invalid rate limit configuration');
  return async (req, res, next) => {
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
    if (backend === 'postgres' || backend !== 'memory' && sharedSecurityEnabled()) {
      try { entry = await consumeSharedLimit(key, windowMs, max); }
      catch { return next(new AppError('Security checks are temporarily unavailable. Retry shortly.', 503, 'SECURITY_STORE_UNAVAILABLE')); }
    } else if (!entry || entry.resetAt <= now) {
      if (store.size >= 10000) return next(new AppError('Rate limit capacity reached.', 503, 'SECURITY_STORE_BUSY'));
      entry = { count: 1, resetAt: now + windowMs };
      store.set(key, entry);
    } else {
      entry.count = Math.min(max + 1, entry.count + 1);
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
  max: Math.max(10, Math.min(300, Number(process.env.AI_USER_REQUESTS_PER_MINUTE) || 30)),
  keyBy: 'user',
  prefix: 'ai:',
});
export const aiIpLimiter = rateLimit({ windowMs: 60000, max: 90, keyBy: 'ip', prefix: 'ai-ip:' });

/** General write endpoints: 60 req/min per user */
export const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyBy: 'user',
  prefix: 'write:',
});
