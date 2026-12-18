const MAX_SAMPLES = 200;

function percentile(sorted, p) {
    if (!sorted.length) return 0;
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Number(sorted[idx].toFixed(2));
}

function normalizeRouteKey(req) {
    const method = req.method || 'GET';
    const rawPath = req.baseUrl ? `${req.baseUrl}${req.route?.path || ''}` : (req.path || '/');
    return `${method} ${rawPath.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id')}`;
}

/**
 * Express middleware that measures per-request latency, exposes `X-Response-Time`
 * safely on headers before writeHead, and aggregates bounded p50/p95/avg metrics.
 */
export function responseTimingMiddleware(options = {}) {
    const slowRequestMs = Number.isFinite(Number(options.slowRequestMs)) ? Number(options.slowRequestMs) : 1000;
    const endpointStats = new Map();

    function recordMetric(routeKey, durationMs, statusCode) {
        let entry = endpointStats.get(routeKey);
        if (!entry) {
            if (endpointStats.size >= 200) {
                const oldestKey = endpointStats.keys().next().value;
                if (oldestKey) endpointStats.delete(oldestKey);
            }
            entry = { count: 0, errors: 0, totalMs: 0, maxMs: 0, samples: [] };
            endpointStats.set(routeKey, entry);
        }
        entry.count += 1;
        entry.totalMs += durationMs;
        if (durationMs > entry.maxMs) entry.maxMs = durationMs;
        if (statusCode >= 500) entry.errors += 1;
        entry.samples.push(durationMs);
        if (entry.samples.length > MAX_SAMPLES) {
            entry.samples.shift();
        }
    }

    function middleware(req, res, next) {
        const startNs = process.hrtime.bigint();
        const originalWriteHead = res.writeHead;
        let recorded = false;

        res.writeHead = function patchedWriteHead(...args) {
            const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
            if (!res.headersSent) {
                res.setHeader('X-Response-Time', `${elapsedMs.toFixed(2)}ms`);
            }
            return originalWriteHead.apply(this, args);
        };

        res.on('finish', () => {
            if (recorded) return;
            recorded = true;
            const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
            const routeKey = normalizeRouteKey(req);
            recordMetric(routeKey, elapsedMs, res.statusCode);
            if (elapsedMs >= slowRequestMs) {
                console.warn(`[Slow HTTP] ${routeKey} ${res.statusCode} took ${elapsedMs.toFixed(1)}ms`);
            }
        });

        next();
    }

    middleware.getMetricsSnapshot = () => {
        const routes = {};
        for (const [key, entry] of endpointStats.entries()) {
            const sorted = [...entry.samples].sort((a, b) => a - b);
            routes[key] = {
                count: entry.count,
                errors: entry.errors,
                avgMs: entry.count > 0 ? Number((entry.totalMs / entry.count).toFixed(2)) : 0,
                p50Ms: percentile(sorted, 50),
                p95Ms: percentile(sorted, 95),
                maxMs: Number(entry.maxMs.toFixed(2))
            };
        }
        return routes;
    };

    middleware.reset = () => endpointStats.clear();

    return middleware;
}

/**
 * Sets safe `Cache-Control` headers for read-only public or private GET endpoints.
 */
export function cacheControlMiddleware(maxAgeSeconds = 60, { isPrivate = true } = {}) {
    const ttl = Math.max(0, Math.floor(Number(maxAgeSeconds) || 0));
    return (req, res, next) => {
        if (req.method === 'GET' || req.method === 'HEAD') {
            if (ttl <= 0) {
                res.setHeader('Cache-Control', 'no-store');
            } else {
                const scope = isPrivate ? 'private' : 'public';
                res.setHeader('Cache-Control', `${scope}, max-age=${ttl}, stale-while-revalidate=${Math.min(300, ttl * 2)}`);
            }
        } else {
            res.setHeader('Cache-Control', 'no-store');
        }
        next();
    };
}
