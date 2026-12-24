import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { logAudit } from '../services/audit.js';
import {
    assignFacultyRemediationTask,
    createAnnotation,
    createFacultyFeedback,
    getFacultyDashboardSummary,
    getFacultyProfileContext,
    getFacultyStudentReviewDetail,
    listAssignedStudents,
    listFacultyAnnotations,
    listFacultyRemediationTasks,
    reviewRemediationTaskCompletion,
    setAnnotationStatus,
    updateAnnotation,
    updateFacultyRemediationTask
} from '../services/facultyReviewService.js';
import {
    listDriftAlerts,
    listInterventions,
    updateIntervention
} from '../services/cohortReadinessService.js';

/**
 * Faculty & Mentor Portal router (Module 4: Faculty Review & Office Hours).
 * Preserves Phase 4 foundation endpoints GET /me and GET /status.
 */
export function createFacultyRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });
    router.use(requireRole('faculty'));

    router.get('/me', async (req, res, next) => {
        try {
            const profile = await getFacultyProfileContext(req.user.userId, dbQuery);
            if (!profile) {
                return res.status(404).json({ error: 'Faculty profile not found' });
            }
            res.json({ ok: true, profile });
        } catch (error) {
            next(error);
        }
    });

    router.get('/status', (_req, res) => {
        res.json({
            ok: true,
            role: 'faculty',
            foundationReady: true,
            moduleStatus: 'active_module_4'
        });
    });

    router.get('/dashboard', async (req, res, next) => {
        try {
            const summary = await getFacultyDashboardSummary(req.user.userId, dbQuery);
            res.json({ ok: true, ...summary });
        } catch (error) {
            next(error);
        }
    });

    router.get('/students', async (req, res, next) => {
        try {
            const result = await listAssignedStudents(req.user.userId, req.query, dbQuery);
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.get('/students/:studentId', async (req, res, next) => {
        try {
            const detail = await getFacultyStudentReviewDetail(req.user.userId, req.params.studentId, dbQuery);
            res.json({ ok: true, ...detail });
        } catch (error) {
            next(error);
        }
    });

    router.post('/students/:studentId/feedback', async (req, res, next) => {
        try {
            const feedback = await createFacultyFeedback({
                facultyUserId: req.user.userId,
                studentId: req.params.studentId,
                payload: req.body || {},
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'faculty_feedback',
                entityId: feedback.id,
                details: {
                    studentId: req.params.studentId,
                    category: feedback.category,
                    visibility: feedback.visibility,
                    status: feedback.status
                },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.status(201).json({ ok: true, feedback });
        } catch (error) {
            next(error);
        }
    });

    router.get('/annotations', async (req, res, next) => {
        try {
            const result = await listFacultyAnnotations(req.user.userId, req.query, dbQuery);
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/annotations', async (req, res, next) => {
        try {
            const annotation = await createAnnotation({
                facultyUserId: req.user.userId,
                payload: req.body || {},
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'mentor_annotation',
                entityId: annotation.id,
                details: {
                    studentId: annotation.student_id,
                    targetType: annotation.target_type,
                    visibility: annotation.visibility
                },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.status(201).json({ ok: true, annotation });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/annotations/:id', async (req, res, next) => {
        try {
            const annotation = await updateAnnotation({
                facultyUserId: req.user.userId,
                annotationId: req.params.id,
                payload: req.body || {},
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'UPDATE',
                entityType: 'mentor_annotation',
                entityId: annotation.id,
                details: { visibility: annotation.visibility, severity: annotation.severity },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, annotation });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/annotations/:id/status', async (req, res, next) => {
        try {
            const annotation = await setAnnotationStatus({
                facultyUserId: req.user.userId,
                annotationId: req.params.id,
                status: req.body?.status,
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'UPDATE_STATUS',
                entityType: 'mentor_annotation',
                entityId: annotation.id,
                details: { status: annotation.status },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, annotation });
        } catch (error) {
            next(error);
        }
    });

    router.post('/remediation-tasks', async (req, res, next) => {
        try {
            const task = await assignFacultyRemediationTask({
                facultyUserId: req.user.userId,
                payload: req.body || {},
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'remediation_task',
                entityId: task.id,
                details: { studentId: task.student_id, priority: task.priority, sourceType: task.source_type },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.status(201).json({ ok: true, task });
        } catch (error) {
            next(error);
        }
    });

    router.get('/remediation-tasks', async (req, res, next) => {
        try {
            const result = await listFacultyRemediationTasks(req.user.userId, req.query, dbQuery);
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/remediation-tasks/:id', async (req, res, next) => {
        try {
            const task = await updateFacultyRemediationTask({
                facultyUserId: req.user.userId,
                taskId: req.params.id,
                payload: req.body || {},
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'UPDATE',
                entityType: 'remediation_task',
                entityId: task.id,
                details: { status: task.status, priority: task.priority },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, task });
        } catch (error) {
            next(error);
        }
    });

    router.post('/remediation-tasks/:id/review', async (req, res, next) => {
        try {
            const task = await reviewRemediationTaskCompletion({
                facultyUserId: req.user.userId,
                taskId: req.params.id,
                decision: req.body?.decision,
                facultyFeedback: req.body?.facultyFeedback || null,
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'REVIEW',
                entityType: 'remediation_task',
                entityId: task.id,
                details: { decision: req.body?.decision, verificationStatus: task.verification_status },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, task });
        } catch (error) {
            next(error);
        }
    });

    router.get('/drift-alerts', async (req, res, next) => {
        try {
            const result = await listDriftAlerts({ assignedTo: req.user.userId, filters: req.query || {}, dbQuery });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.get('/interventions', async (req, res, next) => {
        try {
            const result = await listInterventions({ ownerId: req.user.userId, filters: req.query || {}, dbQuery });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/interventions/:id', async (req, res, next) => {
        try {
            const result = await updateIntervention({
                actorId: req.user.userId,
                actorRole: 'faculty',
                interventionId: req.params.id,
                payload: req.body || {},
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'UPDATE',
                entityType: 'curriculum_intervention',
                entityId: req.params.id,
                details: { status: result.intervention.status },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const facultyRouter = createFacultyRouter();
