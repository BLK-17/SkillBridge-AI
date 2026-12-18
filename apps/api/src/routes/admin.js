import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import {
    getAdminAiUsageReport,
    getAdminPlatformOverview,
    listPlatformUsers
} from '../services/adminService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createAdminRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const overviewLoader = deps.getAdminPlatformOverview || getAdminPlatformOverview;
    const usersLoader = deps.listPlatformUsers || listPlatformUsers;
    const aiUsageLoader = deps.getAdminAiUsageReport || getAdminAiUsageReport;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });
    router.use(requireRole('admin'));

    router.get('/overview', async (_req, res, next) => {
        try {
            const overview = await overviewLoader(dbQuery);
            res.json({ ok: true, overview });
        } catch (error) {
            next(error);
        }
    });

    router.get('/users', async (req, res, next) => {
        try {
            const data = await usersLoader(req.query, dbQuery);
            res.json(data);
        } catch (error) {
            next(error);
        }
    });

    router.patch('/users/:userId/status', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.userId)) throw new ValidationError('Invalid user identifier.');
            if (req.params.userId === req.user.userId) {
                throw new ValidationError('Administrators cannot deactivate their own account.');
            }
            const isActive = Boolean(req.body?.isActive);
            const updated = await dbQuery(
                'UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1 RETURNING id, name, email, role, is_active',
                [req.params.userId, isActive]
            );
            if (!updated.rows.length) throw new NotFoundError('User');
            res.json({ user: updated.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/colleges/:collegeId/verify', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.collegeId)) throw new ValidationError('Invalid college identifier.');
            const ref = String(req.body?.reference || `admin-verified-${new Date().toISOString().slice(0, 10)}`).slice(0, 160);
            const saved = await dbQuery(
                `INSERT INTO college_verifications (college_id, verified_by, verification_reference)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (college_id) DO UPDATE SET verified_by = EXCLUDED.verified_by, verification_reference = EXCLUDED.verification_reference
                 RETURNING *`,
                [req.params.collegeId, req.user.email || 'admin', ref]
            );
            res.status(201).json({ verification: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/skills', async (req, res, next) => {
        try {
            const name = String(req.body?.name || '').trim().slice(0, 100);
            const category = String(req.body?.category || 'Technical').trim().slice(0, 80);
            if (!name) throw new ValidationError('Skill name is required.');
            const saved = await dbQuery(
                `INSERT INTO skills (name, category, description)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (name) DO UPDATE SET category = EXCLUDED.category
                 RETURNING *`,
                [name, category, String(req.body?.description || '').slice(0, 400)]
            );
            res.status(201).json({ skill: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/announcements', async (req, res, next) => {
        try {
            const title = String(req.body?.title || '').trim().slice(0, 200);
            const body = String(req.body?.body || '').trim().slice(0, 2000);
            const targetRole = ['all', 'student', 'college', 'industry'].includes(req.body?.targetRole)
                ? req.body.targetRole
                : 'all';
            if (!title || !body) throw new ValidationError('Announcement title and body are required.');
            const saved = await dbQuery(
                `INSERT INTO platform_announcements (created_by, title, body, target_role)
                 VALUES ($1, $2, $3, $4)
                 RETURNING *`,
                [req.user.userId, title, body, targetRole]
            );
            res.status(201).json({ announcement: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.get('/ai-usage', async (req, res, next) => {
        try {
            const days = Math.max(1, Math.min(365, Math.round(Number(req.query?.days || 30))));
            const usage = await aiUsageLoader(days);
            res.json({ ok: true, ...usage });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const adminRouter = createAdminRouter();
export default adminRouter;
