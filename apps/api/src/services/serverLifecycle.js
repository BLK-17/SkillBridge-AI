export function readinessHandler({ pool, isDraining = () => false }) {
    return async (_req, res) => {
        res.set('Cache-Control', 'no-store');
        if (isDraining()) return res.status(503).json({ ok: false, status: 'draining' });
        try {
            await pool.query({ text: 'SELECT 1', query_timeout: 2000 });
            return res.json({ ok: true, status: 'ready' });
        } catch {
            res.set('Retry-After', '5');
            return res.status(503).json({ ok: false, status: 'dependency_unavailable' });
        }
    };
}

export function serverLifecycle({ server, closeDatabase, onShutdown = () => {},
    timeoutMs = 10000, exit = code => process.exit(code), logger = console }) {
    let draining = false;
    // Bound slow HTTP clients independently of the AI transport timeout.
    server.requestTimeout = 120000;
    server.headersTimeout = 30000;
    server.keepAliveTimeout = 5000;
    function shutdown(signal) {
        if (draining) return;
        draining = true;
        onShutdown();
        logger.log(`Received ${signal}. Draining active HTTP requests.`);
        const deadline = setTimeout(() => {
            logger.error('Graceful shutdown deadline exceeded.');
            server.closeAllConnections?.();
            exit(1);
        }, timeoutMs);
        deadline.unref();
        server.close(async () => {
            try {
                await closeDatabase();
                clearTimeout(deadline);
                logger.log('HTTP requests drained and database pool closed.');
                exit(0);
            } catch {
                clearTimeout(deadline);
                logger.error('Database pool closure failed.');
                exit(1);
            }
        });
        server.closeIdleConnections?.();
    }
    return { shutdown, isDraining: () => draining };
}
