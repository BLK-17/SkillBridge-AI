import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { logAudit } from '../services/audit.js';
import {
    listStudentActionQueue,
    listStudentPublishedFeedback,
    submitStudentRemediationEvidence
} from '../services/facultyReviewService.js';
import { getStudentSkillGapsAndRecommendations } from '../services/cohortReadinessService.js';

/**
 * Student-facing Faculty Mentoring & Combined Action Queue API router (Module 4).
 * Mounted at `/api/students/me` ahead of `studentRouter`.
 */
export function createStudentMentoringRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });
    router.use(requireRole('student'));

    router.get('/faculty-feedback', async (req, res, next) => {
        try {
            const payload = await listStudentPublishedFeedback(req.user.userId, dbQuery);
            res.json({ ok: true, ...payload });
        } catch (error) {
            next(error);
        }
    });

    router.get('/remediation-tasks', async (req, res, next) => {
        try {
            const payload = await listStudentActionQueue(req.user.userId, dbQuery);
            res.json({ ok: true, ...payload });
        } catch (error) {
            next(error);
        }
    });

    router.get('/action-queue', async (req, res, next) => {
        try {
            const payload = await listStudentActionQueue(req.user.userId, dbQuery);
            res.json({ ok: true, ...payload });
        } catch (error) {
            next(error);
        }
    });

    router.post('/remediation-tasks/:id/evidence', async (req, res, next) => {
        try {
            const task = await submitStudentRemediationEvidence({
                studentId: req.user.userId,
                taskId: req.params.id,
                evidence: req.body?.evidence,
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'SUBMIT_EVIDENCE',
                entityType: 'remediation_task',
                entityId: task.id,
                details: { verificationStatus: task.verification_status },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, task });
        } catch (error) {
            next(error);
        }
    });

    router.get('/skill-gaps', async (req, res, next) => {
        try {
            const payload = await getStudentSkillGapsAndRecommendations(req.user.userId, dbQuery);
            res.json({ ok: true, ...payload });
        } catch (error) {
            next(error);
        }
    });

    router.get('/learning-recommendations', async (req, res, next) => {
        try {
            const payload = await getStudentSkillGapsAndRecommendations(req.user.userId, dbQuery);
            res.json({
                ok: true,
                targetRole: payload.targetRole,
                dataFreshness: payload.dataFreshness,
                recommendations: payload.recommendations,
                activeTasks: payload.activeTasks
            });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const studentMentoringRouter = createStudentMentoringRouter();
