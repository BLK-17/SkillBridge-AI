import express from 'express';
import { randomUUID } from 'node:crypto';
import { authenticateToken } from '../../middleware/authMiddleware.js';
import { authRouter } from '../../routes/auth.js';
import { rateLimit } from '../../middleware/rateLimiter.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import { runSharedGeneration, cleanupSecurityState } from '../../services/sharedSecurityStore.js';
import { closeDatabase, pool } from '../../services/db.js';
import { readinessHandler, serverLifecycle } from '../../services/serverLifecycle.js';

if (process.env.NODE_ENV !== 'test' || !/^skillbridge_security_[a-f0-9]{32}$/.test(process.env.DB_NAME || '') || !process.send) {
    throw new Error('This fixture requires a disposable test database and an IPC parent.');
}
const app = express(); app.use(express.json());
app.use('/auth', authRouter);
app.get('/private', authenticateToken, (_req, res) => res.json({ ok: true }));
app.get('/limited', authenticateToken, rateLimit({ max: 3, prefix: process.env.TEST_LIMIT_PREFIX, keyBy: 'user', backend: 'postgres' }), (_req, res) => res.json({ ok: true }));
app.post('/generate', authenticateToken, async (req, res, next) => {
    try {
        if (!/^[a-f0-9]{64}$/.test(req.body.key || '')) return res.sendStatus(400);
        const result = await runSharedGeneration(req.body.key, async () => {
            await new Promise(resolve => setTimeout(resolve, 250));
            return { processId: process.pid, generationId: randomUUID() };
        });
        res.json(result);
    } catch (error) { next(error); }
});
let lifecycle;
let databaseClosed = false;
async function closeStore() {
    if (!databaseClosed) { databaseClosed = true; await closeDatabase(); }
}
app.get('/ready', readinessHandler({ pool, isDraining: () => lifecycle?.isDraining() || false }));
app.get('/pool', (_req, res) => res.json({ total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount }));
app.use(errorHandler);
const server = app.listen(0, '127.0.0.1', () => process.send({ ready: true, port: server.address().port, processId: process.pid }));
lifecycle = serverLifecycle({ server, closeDatabase: closeStore, logger: { log() {}, error() {} } });
process.on('message', async message => {
    if (message === 'cleanup') { await cleanupSecurityState(); process.send({ cleanup: true }); }
    if (message === 'outage') { await closeStore(); process.send({ outage: true }); }
    if (message === 'shutdown') lifecycle.shutdown('test IPC');
});
process.on('disconnect', () => lifecycle.shutdown('parent disconnected'));
