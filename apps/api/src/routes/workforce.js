import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { discoverVisibleTalent, getWorkforceAnalytics } from '../services/workforceAnalyticsService.js';

export function createWorkforceRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.get('/analytics', requireRole('industry', 'college'), async (_req, res, next) => {
        try {
            const analytics = await getWorkforceAnalytics(dbQuery);
            res.json({ ok: true, analytics });
        } catch (error) {
            next(error);
        }
    });

    router.get('/talent', requireRole('industry'), async (req, res, next) => {
        try {
            const talent = await discoverVisibleTalent(req.query, dbQuery);
            res.json(talent);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const workforceRouter = createWorkforceRouter();
export default workforceRouter;
