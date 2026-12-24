import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { rateLimit } from '../middleware/rateLimiter.js';
import { logAudit } from '../services/audit.js';
import { NotFoundError } from '../middleware/errorHandler.js';
import {
    acknowledgeDriftAlert,
    assignInterventionToFaculty,
    createIntervention,
    getCohortReadinessDetail,
    getCohortReadinessOverview,
    getDriftAlertDetail,
    listDriftAlerts,
    listInterventions,
    resolveDriftAlert,
    updateIntervention
} from '../services/cohortReadinessService.js';
import {
    getCohortAuditRun,
    listCohortAuditRuns,
    triggerCohortAudit
} from '../services/cohortAuditWorker.js';

const auditLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    message: 'Too many cohort audit requests. Please wait a minute before retrying.'
});

/**
 * College Cohort Readiness, Skill Drift Alerts & Interventions API router (Module 5).
 * Mounted at `/api/college/me` ahead of `collegeRouter` (strictly role = `college`).
 */
export function createCohortReadinessRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });
    router.use(requireRole('college'));

    router.get('/cohort-readiness', async (req, res, next) => {
        try {
            const data = await getCohortReadinessOverview(req.user.userId, req.query || {}, dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/cohort-readiness/:cohortId', async (req, res, next) => {
        try {
            const data = await getCohortReadinessDetail(req.user.userId, req.params.cohortId, req.query || {}, dbQuery);
            res.json({ ok: true, cohort: data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/skill-coverage', async (req, res, next) => {
        try {
            const data = await getCohortReadinessOverview(req.user.userId, req.query || {}, dbQuery);
            res.json({
                ok: true,
                summary: data.summary,
                skillCoverage: data.skillCoverage,
                highestDemandSkills: data.highestDemandSkills,
                lowestCoverageCoreSkills: data.lowestCoverageCoreSkills,
                emergingSkills: data.emergingSkills,
                dataFreshness: data.dataFreshness,
                dataSources: data.dataSources
            });
        } catch (error) {
            next(error);
        }
    });

    router.get('/role-readiness', async (req, res, next) => {
        try {
            const data = await getCohortReadinessOverview(req.user.userId, req.query || {}, dbQuery);
            res.json({
                ok: true,
                roleReadiness: data.roleReadiness,
                upcomingDrives: data.upcomingDrives,
                dataFreshness: data.dataFreshness
            });
        } catch (error) {
            next(error);
        }
    });

    router.get('/drift-alerts', async (req, res, next) => {
        try {
            const data = await listDriftAlerts({ collegeUserId: req.user.userId, filters: req.query || {}, dbQuery });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/drift-alerts/:id', async (req, res, next) => {
        try {
            const data = await getDriftAlertDetail(req.user.userId, req.params.id, dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/drift-alerts/:id/acknowledge', async (req, res, next) => {
        try {
            const data = await acknowledgeDriftAlert({
                collegeUserId: req.user.userId,
                alertId: req.params.id,
                actorId: req.user.userId,
                note: req.body?.note || null,
                assignedTo: req.body?.assignedTo || null,
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'ACKNOWLEDGE',
                entityType: 'cohort_drift_alert',
                entityId: req.params.id,
                details: { assignedTo: req.body?.assignedTo || null },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/drift-alerts/:id/resolve', async (req, res, next) => {
        try {
            const data = await resolveDriftAlert({
                collegeUserId: req.user.userId,
                alertId: req.params.id,
                actorId: req.user.userId,
                note: req.body?.note || null,
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'RESOLVE',
                entityType: 'cohort_drift_alert',
                entityId: req.params.id,
                details: { note: req.body?.note || null },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/interventions', async (req, res, next) => {
        try {
            const data = await listInterventions({ collegeUserId: req.user.userId, filters: req.query || {}, dbQuery });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.post('/interventions', async (req, res, next) => {
        try {
            const data = await createIntervention({
                collegeUserId: req.user.userId,
                payload: req.body || {},
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'curriculum_intervention',
                entityId: data.intervention.id,
                details: { title: data.intervention.title, priority: data.intervention.priority },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.status(201).json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/interventions/:id', async (req, res, next) => {
        try {
            const data = await updateIntervention({
                collegeUserId: req.user.userId,
                actorId: req.user.userId,
                actorRole: 'college',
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
                details: { status: data.intervention.status, approvalStatus: data.intervention.approval_status },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.post('/interventions/:id/assign', async (req, res, next) => {
        try {
            const data = await assignInterventionToFaculty({
                collegeUserId: req.user.userId,
                interventionId: req.params.id,
                facultyUserId: req.body?.facultyUserId,
                createRemediationTasks: Boolean(req.body?.createRemediationTasks),
                actorId: req.user.userId,
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'ASSIGN',
                entityType: 'curriculum_intervention',
                entityId: req.params.id,
                details: { facultyUserId: req.body?.facultyUserId, remediationTasksCreated: data.remediationTasksCreated },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/faculty-mentors', async (req, res, next) => {
        try {
            const facRes = await dbQuery(
                `SELECT u.id, u.name, u.email, fp.department, fp.designation
                 FROM users u
                 INNER JOIN faculty_profiles fp ON fp.user_id = u.id
                 WHERE fp.college_user_id = $1 AND u.role = 'faculty' AND COALESCE(u.is_active, TRUE) = TRUE
                 ORDER BY u.name ASC`,
                [req.user.userId]
            );
            res.json({ ok: true, faculty: facRes.rows });
        } catch (error) {
            next(error);
        }
    });

    router.post('/cohort-audits', auditLimiter, async (req, res, next) => {
        try {
            const result = await triggerCohortAudit({
                collegeUserId: req.user.userId,
                cohortBranch: req.body?.branch || null,
                cohortYear: req.body?.cohortYear ?? null,
                targetRole: req.body?.targetRole || null,
                targetDriveId: req.body?.driveId || null,
                triggerType: 'manual',
                createdBy: req.user.userId,
                forceRun: Boolean(req.body?.forceRun),
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'RUN_AUDIT',
                entityType: 'cohort_audit_run',
                entityId: result.audit?.id || null,
                details: { queued: result.queued, backend: result.backend, alertsCreated: result.audit?.alerts_created ?? 0 },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.status(result.queued ? 202 : 200).json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.get('/cohort-audits', async (req, res, next) => {
        try {
            const data = await listCohortAuditRuns(req.user.userId, dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/cohort-audits/:id', async (req, res, next) => {
        try {
            const audit = await getCohortAuditRun(req.user.userId, req.params.id, dbQuery);
            if (!audit) throw new NotFoundError('Cohort audit run');
            res.json({ ok: true, audit });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const cohortReadinessRouter = createCohortReadinessRouter();
