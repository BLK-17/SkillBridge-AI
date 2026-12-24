import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { rateLimit } from '../middleware/rateLimiter.js';
import { logAudit } from '../services/audit.js';
import {
    createCalendarFeed,
    listCalendarFeeds,
    resolveCalendarFeedIcs,
    revokeCalendarFeed,
    rotateCalendarFeedToken
} from '../services/icalFeedService.js';

const feedAccessLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    message: 'Too many calendar feed requests. Please retry shortly.'
});

/**
 * Combined Calendar Feeds router mounted at `/api/calendar`.
 * - `GET /feeds/:token.ics` is public read-only authenticated strictly by hashed scoped token.
 * - `POST /feeds`, `GET /feeds`, `POST /feeds/:id/rotate`, `DELETE /feeds/:id` require JWT auth.
 */
export function createCalendarFeedsRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const authMw = deps.authenticateToken || authenticateToken;

    router.get('/feeds/:tokenFile', feedAccessLimiter, async (req, res, next) => {
        try {
            const rawParam = String(req.params.tokenFile || '');
            if (!rawParam.endsWith('.ics')) return next();
            const rawToken = rawParam.slice(0, -4);
            const result = await resolveCalendarFeedIcs(rawToken, dbQuery);
            if (!result.ok) {
                return res.status(result.httpStatus).json({ error: result.error });
            }
            res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
            res.setHeader('Content-Disposition', 'inline; filename="skillbridge-schedule.ics"');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            return res.status(200).send(result.ics);
        } catch (error) {
            return next(error);
        }
    });

    router.use('/feeds', authMw);

    router.get('/feeds', async (req, res, next) => {
        try {
            const result = await listCalendarFeeds(req.user.userId, dbQuery);
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/feeds', async (req, res, next) => {
        try {
            const role = req.user.role;
            if (!['student', 'college', 'faculty'].includes(role)) {
                return res.status(403).json({ error: 'Calendar feeds are available for student, college, and faculty accounts.' });
            }
            const result = await createCalendarFeed({
                userId: req.user.userId,
                scope: role,
                label: req.body?.label || null,
                expiryDays: req.body?.expiryDays || 180,
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'calendar_feed_token',
                entityId: result.feed.id,
                details: { scope: role, expiresAt: result.feed.expires_at },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.status(201).json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/feeds/:id/rotate', async (req, res, next) => {
        try {
            const result = await rotateCalendarFeedToken(req.user.userId, req.params.id, dbQuery);
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'ROTATE_TOKEN',
                entityType: 'calendar_feed_token',
                entityId: req.params.id,
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.delete('/feeds/:id', async (req, res, next) => {
        try {
            const result = await revokeCalendarFeed(req.user.userId, req.params.id, dbQuery);
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'REVOKE',
                entityType: 'calendar_feed_token',
                entityId: req.params.id,
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const calendarFeedsRouter = createCalendarFeedsRouter();
