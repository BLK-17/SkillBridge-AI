import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { AppError } from '../middleware/errorHandler.js';
import { logAudit } from '../services/audit.js';
import {
    addCandidateToShortlist,
    createShortlist,
    discoverTalentAdvanced,
    getTalentCandidateDetail,
    listShortlists,
    removeCandidateFromShortlist
} from '../services/recruiterTalentService.js';

/**
 * Recruiter Candidate Discovery & Cross-Org Shortlists API router.
 * Mounted at `/api/industry` ahead of legacy `industry.js` (zero route conflicts).
 */
export function createIndustryTalentRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    // Candidate discovery (strictly opted-in talent_visible = TRUE)
    router.get('/talent', requireRole('industry', 'admin'), async (req, res, next) => {
        try {
            const result = await discoverTalentAdvanced(req.query, dbQuery);
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get('/talent/:studentId', requireRole('industry', 'college', 'admin'), async (req, res, next) => {
        try {
            if (req.user.role === 'college') {
                const enrollCheck = await dbQuery(
                    `SELECT id FROM college_enrollments WHERE college_id = $1 AND student_id = $2 AND status = 'approved' LIMIT 1`,
                    [req.user.userId, req.params.studentId]
                );
                if (!enrollCheck.rows.length) {
                    throw new AppError('Student is not enrolled and approved at your institution.', 403, 'ENROLLMENT_REQUIRED');
                }
            }
            const evidence = await getTalentCandidateDetail(req.params.studentId, req.user.role, dbQuery);
            res.json({ candidate: evidence });
        } catch (error) {
            next(error);
        }
    });

    // Organization-scoped recruiter shortlists
    router.get('/shortlists', requireRole('industry'), async (req, res, next) => {
        try {
            const shortlists = await listShortlists(req.user.userId, dbQuery);
            res.json({ shortlists });
        } catch (error) {
            next(error);
        }
    });

    router.post('/shortlists', requireRole('industry'), async (req, res, next) => {
        try {
            const shortlist = await createShortlist(req.user.userId, req.body || {}, dbQuery);
            logAudit({
                userId: req.user.userId,
                userRole: 'industry',
                action: 'CREATE',
                entityType: 'recruiter_shortlist',
                entityId: shortlist.id,
                details: { name: shortlist.name, targetRole: shortlist.target_role }
            });
            res.status(201).json({ shortlist });
        } catch (error) {
            next(error);
        }
    });

    router.post('/shortlists/:id/candidates', requireRole('industry'), async (req, res, next) => {
        try {
            const entry = await addCandidateToShortlist(req.user.userId, req.params.id, req.body || {}, dbQuery);
            res.status(201).json({ candidate: entry });
        } catch (error) {
            next(error);
        }
    });

    router.delete('/shortlists/:id/candidates/:studentId', requireRole('industry'), async (req, res, next) => {
        try {
            const result = await removeCandidateFromShortlist(req.user.userId, req.params.id, req.params.studentId, dbQuery);
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const industryTalentRouter = createIndustryTalentRouter();
export default industryTalentRouter;
