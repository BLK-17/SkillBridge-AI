import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { rateLimit } from '../middleware/rateLimiter.js';
import { attachJobEventStream } from '../services/queue/jobEventsService.js';
import {
    abandonDeadLetterJob,
    cancelUnifiedJob,
    getOperationalWorkerMetrics,
    getUnifiedJobDetail,
    getUnifiedJobHistory,
    listDeadLetterJobs,
    listUnifiedJobs,
    requeueDeadLetterJob,
    resolveActorContext,
    retryUnifiedJob
} from '../services/queue/jobTrackingService.js';

function getReqMeta(req) {
    return {
        requestId: req.requestId || req.headers?.['x-request-id'] || null,
        ipAddress: req.ip || req.socket?.remoteAddress || null,
        userAgent: req.headers?.['user-agent'] || null
    };
}

export function createJobsQueueRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const retryLimiter = rateLimit({ windowMs: 60 * 1000, max: 20, keyBy: 'user', prefix: 'job-retry:' });
    const dlqLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, keyBy: 'user', prefix: 'job-dlq:' });

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    // Real-time Server-Sent Events stream (authenticated, role/owner-scoped)
    router.get('/events', async (req, res, next) => {
        try {
            const actorCtx = await resolveActorContext(req.user, dbQuery);
            attachJobEventStream({ req, res, actor: actorCtx });
        } catch (error) {
            next(error);
        }
    });

    // Admin operational queue & worker endpoints (declared BEFORE /:id)
    router.get('/admin/metrics', requireRole('admin'), async (_req, res, next) => {
        try {
            const metrics = await getOperationalWorkerMetrics({
                dbQuery,
                queueHealthFn: deps.queueHealthFn
            });
            res.json({ ok: true, ...metrics });
        } catch (error) {
            next(error);
        }
    });

    router.get('/admin/dead-letter', requireRole('admin'), async (req, res, next) => {
        try {
            const data = await listDeadLetterJobs({ filters: req.query, dbQuery });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/dead-letter/:id/requeue', requireRole('admin'), dlqLimiter, async (req, res, next) => {
        try {
            const result = await requeueDeadLetterJob({
                jobId: req.params.id,
                actor: req.user,
                notes: req.body?.notes || req.body?.reason || null,
                idempotencyKey: req.body?.idempotencyKey || req.headers?.['idempotency-key'] || null,
                reqMeta: getReqMeta(req),
                dbQuery,
                enqueueFn: deps.enqueueFn
            });
            res.status(result.duplicate ? 200 : 202).json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/dead-letter/:id/abandon', requireRole('admin'), dlqLimiter, async (req, res, next) => {
        try {
            const result = await abandonDeadLetterJob({
                jobId: req.params.id,
                actor: req.user,
                notes: req.body?.notes || req.body?.reason || null,
                reqMeta: getReqMeta(req),
                dbQuery
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    // Unified authenticated job list (BullMQ projection + Coding Arena PG queue)
    router.get('/', async (req, res, next) => {
        try {
            const data = await listUnifiedJobs({
                actor: req.user,
                filters: req.query,
                dbQuery
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id', async (req, res, next) => {
        try {
            const data = await getUnifiedJobDetail({
                jobId: req.params.id,
                actor: req.user,
                dbQuery
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id/history', async (req, res, next) => {
        try {
            const data = await getUnifiedJobHistory({
                jobId: req.params.id,
                actor: req.user,
                dbQuery
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:id/retry', retryLimiter, async (req, res, next) => {
        try {
            const result = await retryUnifiedJob({
                jobId: req.params.id,
                actor: req.user,
                reason: req.body?.reason || null,
                idempotencyKey: req.body?.idempotencyKey || req.headers?.['idempotency-key'] || null,
                reqMeta: getReqMeta(req),
                dbQuery,
                enqueueFn: deps.enqueueFn
            });
            res.status(result.duplicate ? 200 : 202).json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:id/cancel', retryLimiter, async (req, res, next) => {
        try {
            const result = await cancelUnifiedJob({
                jobId: req.params.id,
                actor: req.user,
                reqMeta: getReqMeta(req),
                dbQuery
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const jobsQueueRouter = createJobsQueueRouter();
