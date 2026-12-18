import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { ValidationError } from '../middleware/errorHandler.js';
import {
    applyToJob,
    listMarketplaceJobs,
    updateRecruiterApplicationStatus
} from '../services/jobPortalService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createJobsRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.get('/', async (req, res, next) => {
        try {
            const pageData = await listMarketplaceJobs({
                userId: req.user.userId,
                role: req.user.role,
                queryParams: req.query,
                dbQuery
            });
            res.json(pageData);
        } catch (error) {
            next(error);
        }
    });

    router.get('/my-applications', requireRole('student'), async (req, res, next) => {
        try {
            const rows = await dbQuery(
                `SELECT ja.*, jp.title AS job_title, jp.company_name, jp.employment_type, d.name AS district
                 FROM job_applications ja
                 INNER JOIN job_postings jp ON jp.id = ja.job_posting_id
                 LEFT JOIN districts d ON d.id = jp.district_id
                 WHERE ja.student_id = $1
                 ORDER BY ja.updated_at DESC`,
                [req.user.userId]
            );
            res.json({ applications: rows.rows });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:jobId/apply', requireRole('student'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.jobId)) throw new ValidationError('Invalid job posting identifier.');
            const body = req.body || {};
            const appRow = await applyToJob({
                studentId: req.user.userId,
                jobId: req.params.jobId,
                status: body.status || 'applied',
                coverNote: body.coverNote || '',
                resumeId: body.resumeId && UUID_RE.test(String(body.resumeId)) ? body.resumeId : null,
                dbQuery
            });
            res.status(201).json({ application: appRow });
        } catch (error) {
            next(error);
        }
    });

    router.get('/recruiter/applications', requireRole('industry'), async (req, res, next) => {
        try {
            const rows = await dbQuery(
                `SELECT ja.*, jp.title AS job_title, u.name AS student_name, u.email AS student_email,
                        sp.target_role
                 FROM job_applications ja
                 INNER JOIN job_postings jp ON jp.id = ja.job_posting_id
                 INNER JOIN users u ON u.id = ja.student_id
                 LEFT JOIN student_profiles sp ON sp.user_id = u.id
                 WHERE jp.industry_user_id = $1
                 ORDER BY ja.match_score DESC NULLS LAST, ja.updated_at DESC`,
                [req.user.userId]
            );
            res.json({ applications: rows.rows });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/applications/:applicationId/status', requireRole('industry'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.applicationId)) throw new ValidationError('Invalid application identifier.');
            const body = req.body || {};
            const updated = await updateRecruiterApplicationStatus({
                recruiterId: req.user.userId,
                applicationId: req.params.applicationId,
                status: String(body.status || '').trim().toLowerCase(),
                notes: body.notes || '',
                dbQuery
            });
            res.json({ application: updated });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const jobsRouter = createJobsRouter();
export default jobsRouter;
