import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import {
    createNotification,
    getNotificationPreferences,
    listUserNotifications,
    updateNotificationPreferences
} from '../services/notificationService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createNotificationsRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.get('/', async (req, res, next) => {
        try {
            const data = await listUserNotifications(req.user.userId, dbQuery);
            res.json(data);
        } catch (error) {
            next(error);
        }
    });

    router.post('/test', async (req, res, next) => {
        try {
            const item = await createNotification({
                userId: req.user.userId,
                title: String(req.body?.title || 'SkillBridge Reminder').slice(0, 140),
                message: String(req.body?.message || 'Your learning workspace check-in is ready.').slice(0, 500),
                category: 'system',
                dbQuery
            });
            res.status(201).json({ notification: item });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:id/read', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid notification identifier.');
            const updated = await dbQuery(
                'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2 RETURNING *',
                [req.params.id, req.user.userId]
            );
            if (!updated.rows.length) throw new NotFoundError('Notification');
            res.json({ notification: updated.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/read-all', async (req, res, next) => {
        try {
            await dbQuery('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE', [req.user.userId]);
            res.json({ ok: true });
        } catch (error) {
            next(error);
        }
    });

    router.get('/preferences', async (req, res, next) => {
        try {
            const preferences = await getNotificationPreferences(req.user.userId, dbQuery);
            res.json({ preferences });
        } catch (error) {
            next(error);
        }
    });

    router.put('/preferences', async (req, res, next) => {
        try {
            const preferences = await updateNotificationPreferences(req.user.userId, req.body || {}, dbQuery);
            res.json({ preferences });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const notificationsRouter = createNotificationsRouter();
export default notificationsRouter;
