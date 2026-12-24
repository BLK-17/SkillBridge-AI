import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import {
    DRIVE_STATUSES,
    createPlacementDrive,
    createPlacementOffer,
    getCollegeDriveSummary,
    getCollegePlacementPolicy,
    listCollegeCompanies,
    listCollegeOffers,
    listDriveApplicants,
    listPlacementDrives,
    listPlacementDrivesFiltered,
    listStudentDrives,
    transitionApplicantStage,
    updatePlacementDrive,
    updatePlacementOffer,
    upsertCollegeCompany,
    upsertCollegePlacementPolicy
} from '../services/placementDriveService.js';
import { listEligibleStudentsForDrive } from '../services/placementEligibilityService.js';
import { logAudit } from '../services/audit.js';
import { notifyEligibleCohortAsync } from '../services/placementNotificationHelper.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createCollegeDrivesRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const isMockMode = Boolean(deps.query);

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    // ---- Static routes first (never shadowed by /:driveId) ----

    router.get('/companies', requireRole('college'), async (req, res, next) => {
        try {
            const companies = await listCollegeCompanies(req.user.userId, dbQuery);
            res.json({ companies });
        } catch (error) {
            next(error);
        }
    });

    router.post('/companies', requireRole('college'), async (req, res, next) => {
        try {
            const company = await upsertCollegeCompany({
                collegeId: req.user.userId,
                payload: req.body || {},
                dbQuery
            });
            res.status(201).json({ company });
        } catch (error) {
            next(error);
        }
    });

    router.get('/summary', requireRole('college'), async (req, res, next) => {
        try {
            const summary = await getCollegeDriveSummary(req.user.userId, dbQuery);
            res.json({ summary });
        } catch (error) {
            next(error);
        }
    });

    router.get('/policy', requireRole('college'), async (req, res, next) => {
        try {
            const policy = await getCollegePlacementPolicy(req.user.userId, dbQuery);
            res.json({ policy });
        } catch (error) {
            next(error);
        }
    });

    router.put('/policy', requireRole('college'), async (req, res, next) => {
        try {
            const policy = await upsertCollegePlacementPolicy({
                collegeId: req.user.userId,
                payload: req.body || {},
                dbQuery
            });
            res.json({ policy });
        } catch (error) {
            next(error);
        }
    });

    router.get('/offers', requireRole('college'), async (req, res, next) => {
        try {
            const offers = await listCollegeOffers(req.user.userId, dbQuery);
            res.json({ offers });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/offers/:offerId', requireRole('college'), async (req, res, next) => {
        try {
            const offer = await updatePlacementOffer({
                offerId: req.params.offerId,
                collegeId: req.user.userId,
                payload: req.body || {},
                actorId: req.user.userId,
                dbQuery
            });
            res.json({ offer });
        } catch (error) {
            next(error);
        }
    });

    // ---- Drives list & create ----

    router.get('/', requireRole('college', 'student'), async (req, res, next) => {
        try {
            if (req.user.role === 'college') {
                const hasFilters = Boolean(req.query.q || req.query.search || req.query.status || req.query.tier || req.query.branch || req.query.page || req.query.limit || req.query.sortBy);
                if (hasFilters && !isMockMode) {
                    const result = await listPlacementDrivesFiltered(req.user.userId, req.query, dbQuery);
                    return res.json(result);
                }
                const drives = await listPlacementDrives(req.user.userId, dbQuery);
                return res.json({ drives });
            }
            if (!isMockMode) {
                const drives = await listStudentDrives({ studentId: req.user.userId, queryParams: req.query, dbQuery });
                return res.json({ drives });
            }
            const drives = await dbQuery(
                `SELECT pd.*, cp.institution_name,
                        EXISTS(SELECT 1 FROM placement_drive_registrations r WHERE r.drive_id = pd.id AND r.student_id = $1) AS registered
                 FROM placement_drives pd
                 INNER JOIN college_enrollments ce ON ce.college_id = pd.college_user_id
                 LEFT JOIN college_profiles cp ON cp.user_id = pd.college_user_id
                 WHERE ce.student_id = $1 AND ce.status = 'approved' AND pd.status = 'open'
                 ORDER BY pd.drive_date ASC NULLS LAST`,
                [req.user.userId]
            );
            return res.json({ drives: drives.rows });
        } catch (error) {
            return next(error);
        }
    });

    router.post('/', requireRole('college'), async (req, res, next) => {
        try {
            const drive = await createPlacementDrive({
                collegeId: req.user.userId,
                payload: req.body || {},
                dbQuery,
                notify: !isMockMode
            });
            res.status(201).json({ drive });
        } catch (error) {
            next(error);
        }
    });

    // ---- Individual drive detail, update, status ----

    router.get('/:driveId', requireRole('college'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.driveId)) throw new ValidationError('Invalid drive identifier.');
            const resDrive = await dbQuery(
                'SELECT * FROM placement_drives WHERE id = $1 AND college_user_id = $2 LIMIT 1',
                [req.params.driveId, req.user.userId]
            );
            if (!resDrive.rows.length) throw new NotFoundError('Placement drive');
            res.json({ drive: resDrive.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.put('/:driveId', requireRole('college'), async (req, res, next) => {
        try {
            const drive = await updatePlacementDrive({
                driveId: req.params.driveId,
                collegeId: req.user.userId,
                payload: req.body || {},
                dbQuery
            });
            res.json({ drive });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:driveId/status', requireRole('college'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.driveId)) throw new ValidationError('Invalid drive identifier.');
            const status = String(req.body?.status || '').trim().toLowerCase();
            if (!DRIVE_STATUSES.includes(status)) {
                throw new ValidationError('Invalid drive status.');
            }
            let prevStatus = null;
            if (!isMockMode) {
                const prevRes = await dbQuery(
                    'SELECT status FROM placement_drives WHERE id = $1 AND college_user_id = $2 LIMIT 1',
                    [req.params.driveId, req.user.userId]
                );
                prevStatus = prevRes.rows[0]?.status || null;
            }
            const updated = await dbQuery(
                `UPDATE placement_drives
                 SET status = $3,
                     published_at = CASE WHEN $3 = 'open' AND published_at IS NULL THEN NOW() ELSE published_at END,
                     updated_at = NOW()
                 WHERE id = $1 AND college_user_id = $2
                 RETURNING *`,
                [req.params.driveId, req.user.userId, status]
            );
            if (!updated.rows.length) throw new NotFoundError('Placement drive');
            const drive = updated.rows[0];
            if (!isMockMode) {
                logAudit({
                    userId: req.user.userId,
                    userRole: 'college',
                    action: 'UPDATE',
                    entityType: 'placement_drive',
                    entityId: drive.id,
                    details: { previousStatus: prevStatus, status: drive.status }
                });
                if (prevStatus !== 'open' && drive.status === 'open') {
                    notifyEligibleCohortAsync({ drive, dbQuery });
                }
            }
            res.json({ drive });
        } catch (error) {
            next(error);
        }
    });

    // ---- Eligible students, applicants, stage transitions & offers ----

    router.get('/:driveId/eligible-students', requireRole('college'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.driveId)) throw new ValidationError('Invalid drive identifier.');
            const onlyEligible = req.query.onlyEligible === 'true';
            const data = await listEligibleStudentsForDrive({
                driveId: req.params.driveId,
                collegeId: req.user.userId,
                onlyEligible,
                dbQuery
            });
            res.json(data);
        } catch (error) {
            next(error);
        }
    });

    router.get('/:driveId/applicants', requireRole('college'), async (req, res, next) => {
        try {
            const stage = String(req.query.stage || '').trim().toLowerCase();
            const data = await listDriveApplicants({
                driveId: req.params.driveId,
                collegeId: req.user.userId,
                stage,
                dbQuery
            });
            res.json(data);
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:driveId/applicants/:studentId/stage', requireRole('college'), async (req, res, next) => {
        try {
            const updated = await transitionApplicantStage({
                driveId: req.params.driveId,
                studentId: req.params.studentId,
                collegeId: req.user.userId,
                toStage: req.body?.stage || req.body?.toStage,
                notes: req.body?.notes || req.body?.remarks || null
            });
            res.json({ registration: updated });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:driveId/offers', requireRole('college'), async (req, res, next) => {
        try {
            const offer = await createPlacementOffer({
                driveId: req.params.driveId,
                collegeId: req.user.userId,
                payload: req.body || {},
                actorId: req.user.userId
            });
            res.status(201).json({ offer });
        } catch (error) {
            next(error);
        }
    });

    // ---- Existing legacy register endpoint (preserved strictly for backward compat & Phase 2 tests) ----
    router.post('/:driveId/register', requireRole('student'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.driveId)) throw new ValidationError('Invalid drive identifier.');

            const driveRes = await dbQuery(
                `SELECT id, college_user_id, status, min_readiness, required_skills
                 FROM placement_drives
                 WHERE id = $1
                 LIMIT 1`,
                [req.params.driveId]
            );
            const drive = driveRes.rows[0];
            if (!drive) {
                throw new NotFoundError('Placement drive');
            }
            if (drive.status !== 'open') {
                return res.status(409).json({
                    error: 'This placement drive is not currently open for registration.',
                    code: 'DRIVE_NOT_OPEN'
                });
            }

            const enrollmentRes = await dbQuery(
                `SELECT id, status
                 FROM college_enrollments
                 WHERE college_id = $1 AND student_id = $2 AND status = 'approved'
                 LIMIT 1`,
                [drive.college_user_id, req.user.userId]
            );
            if (!enrollmentRes.rows.length) {
                return res.status(403).json({
                    error: 'You must have an approved enrollment with the hosting college to register for this drive.',
                    code: 'ENROLLMENT_REQUIRED'
                });
            }

            const existingRes = await dbQuery(
                `SELECT id, status
                 FROM placement_drive_registrations
                 WHERE drive_id = $1 AND student_id = $2
                 LIMIT 1`,
                [req.params.driveId, req.user.userId]
            );
            const existing = existingRes.rows[0];
            if (existing && existing.status !== 'withdrawn') {
                return res.status(409).json({
                    error: `Already registered for this drive (status: ${existing.status}).`,
                    code: 'ALREADY_REGISTERED'
                });
            }

            const minReadiness = drive.min_readiness == null ? 0 : Number(drive.min_readiness);
            const requiredSkills = Array.isArray(drive.required_skills)
                ? drive.required_skills.map((s) => String(s || '').trim()).filter(Boolean)
                : [];

            if (minReadiness > 0 || requiredSkills.length > 0) {
                const skillsRes = await dbQuery(
                    `SELECT s.name, us.current_level
                     FROM user_skills us
                     INNER JOIN skills s ON s.id = us.skill_id
                     WHERE us.user_id = $1`,
                    [req.user.userId]
                );
                const skillRows = skillsRes.rows || [];
                const levelBySkill = new Map(
                    skillRows.map((row) => [String(row.name || '').trim().toLowerCase(), Number(row.current_level || 0)])
                );

                const missingSkills = requiredSkills.filter(
                    (name) => !levelBySkill.has(name.toLowerCase()) || levelBySkill.get(name.toLowerCase()) <= 0
                );
                if (missingSkills.length > 0) {
                    return res.status(403).json({
                        error: `Missing required skills for this drive: ${missingSkills.join(', ')}.`,
                        code: 'DRIVE_INELIGIBLE',
                        missingSkills
                    });
                }

                if (minReadiness > 0) {
                    const scored = requiredSkills.length > 0
                        ? requiredSkills.map((name) => Math.max(0, Math.min(100, levelBySkill.get(name.toLowerCase()) || 0)))
                        : skillRows.map((row) => Math.max(0, Math.min(100, Number(row.current_level || 0))));
                    const avgReadiness = scored.length
                        ? Math.round(scored.reduce((sum, v) => sum + v, 0) / scored.length)
                        : 0;
                    if (avgReadiness < minReadiness) {
                        return res.status(403).json({
                            error: `Minimum readiness of ${Math.round(minReadiness)}% is required (current recorded readiness: ${avgReadiness}%).`,
                            code: 'DRIVE_INELIGIBLE',
                            readiness: avgReadiness,
                            minReadiness: Math.round(minReadiness)
                        });
                    }
                }
            }

            const saved = await dbQuery(
                `INSERT INTO placement_drive_registrations (drive_id, student_id, status)
                 VALUES ($1, $2, 'registered')
                 ON CONFLICT (drive_id, student_id)
                 DO UPDATE SET status = 'registered'
                 WHERE placement_drive_registrations.status = 'withdrawn'
                 RETURNING *`,
                [req.params.driveId, req.user.userId]
            );
            if (!saved.rows.length) {
                return res.status(409).json({
                    error: 'Registration already exists and cannot be overwritten.',
                    code: 'ALREADY_REGISTERED'
                });
            }
            res.status(201).json({ registration: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const collegeDrivesRouter = createCollegeDrivesRouter();
export default collegeDrivesRouter;
