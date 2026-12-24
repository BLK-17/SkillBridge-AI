import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { rateLimit } from '../middleware/rateLimiter.js';
import { logAudit } from '../services/audit.js';
import {
    WEBHOOK_EVENTS,
    createWebhookEndpoint,
    deleteWebhookEndpoint,
    getWebhookEndpoint,
    listWebhookDeliveries,
    listWebhookEndpoints,
    retryWebhookDelivery,
    rotateWebhookSecret,
    sendTestWebhookDelivery,
    updateWebhookEndpoint
} from '../services/webhooks/webhookService.js';

const testPingLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 15,
    message: 'Too many webhook test/retry requests. Please wait a minute.'
});

/**
 * Outbound Webhook Registry & Delivery Monitoring API router (Module 6).
 * Mounted at `/api/webhooks` (college/admin scoped; strictly owner-isolated).
 */
export function createWebhooksRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const allowLocalHttp = deps.allowLocalHttp;
    const lookupFn = deps.lookupFn;
    const httpPostFn = deps.httpPostFn;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });
    router.use(requireRole('college', 'admin'));

    router.get('/events', (_req, res) => {
        res.json({ ok: true, events: WEBHOOK_EVENTS });
    });

    router.get('/deliveries', async (req, res, next) => {
        try {
            const result = await listWebhookDeliveries({
                ownerUserId: req.user.userId,
                filters: req.query || {},
                dbQuery
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/deliveries/:id/retry', testPingLimiter, async (req, res, next) => {
        try {
            const result = await retryWebhookDelivery({
                ownerUserId: req.user.userId,
                deliveryId: req.params.id,
                dbQuery,
                allowLocalHttp,
                lookupFn,
                httpPostFn
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'RETRY',
                entityType: 'webhook_delivery',
                entityId: req.params.id,
                details: { delivered: result.delivered, status: result.delivery?.status },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.get('/', async (req, res, next) => {
        try {
            const result = await listWebhookEndpoints(req.user.userId, dbQuery);
            res.json({ ok: true, supportedEvents: WEBHOOK_EVENTS, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/', async (req, res, next) => {
        try {
            const result = await createWebhookEndpoint({
                ownerUserId: req.user.userId,
                payload: req.body || {},
                dbQuery,
                allowLocalHttp
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'webhook_endpoint',
                entityId: result.endpoint.id,
                details: { events: result.endpoint.events, maxRetries: result.endpoint.max_retries },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.status(201).json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id', async (req, res, next) => {
        try {
            const endpoint = await getWebhookEndpoint(req.user.userId, req.params.id, dbQuery);
            res.json({ ok: true, endpoint });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:id', async (req, res, next) => {
        try {
            const result = await updateWebhookEndpoint({
                ownerUserId: req.user.userId,
                endpointId: req.params.id,
                payload: req.body || {},
                dbQuery,
                allowLocalHttp
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'UPDATE',
                entityType: 'webhook_endpoint',
                entityId: req.params.id,
                details: { isActive: result.endpoint.is_active, events: result.endpoint.events },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.delete('/:id', async (req, res, next) => {
        try {
            const result = await deleteWebhookEndpoint(req.user.userId, req.params.id, dbQuery);
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'DELETE',
                entityType: 'webhook_endpoint',
                entityId: req.params.id,
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:id/rotate-secret', async (req, res, next) => {
        try {
            const result = await rotateWebhookSecret(req.user.userId, req.params.id, dbQuery);
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'ROTATE_SECRET',
                entityType: 'webhook_endpoint',
                entityId: req.params.id,
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:id/test', testPingLimiter, async (req, res, next) => {
        try {
            const result = await sendTestWebhookDelivery({
                ownerUserId: req.user.userId,
                endpointId: req.params.id,
                dbQuery,
                allowLocalHttp,
                lookupFn,
                httpPostFn
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'TEST_PING',
                entityType: 'webhook_endpoint',
                entityId: req.params.id,
                details: { delivered: result.delivered, httpStatus: result.delivery?.http_status },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id/deliveries', async (req, res, next) => {
        try {
            const result = await listWebhookDeliveries({
                ownerUserId: req.user.userId,
                endpointId: req.params.id,
                filters: req.query || {},
                dbQuery
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const webhooksRouter = createWebhooksRouter();
