import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import {
    createPlacementDrive,
    listCollegeCompanies,
    listPlacementDrives,
    upsertCollegeCompany
} from '../services/placementDriveService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createCollegeDrivesRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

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

    router.get('/', requireRole('college', 'student'), async (req, res, next) => {
        try {
            if (req.user.role === 'college') {
                const drives = await listPlacementDrives(req.user.userId, dbQuery);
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
                dbQuery
            });
            res.status(201).json({ drive });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:driveId/status', requireRole('college'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.driveId)) throw new ValidationError('Invalid drive identifier.');
            const status = String(req.body?.status || '').trim().toLowerCase();
            if (!['planned', 'open', 'completed', 'cancelled'].includes(status)) {
                throw new ValidationError('Invalid drive status.');
            }
            const updated = await dbQuery(
                `UPDATE placement_drives
                 SET status = $3, updated_at = NOW()
                 WHERE id = $1 AND college_user_id = $2
                 RETURNING *`,
                [req.params.driveId, req.user.userId, status]
            );
            if (!updated.rows.length) throw new NotFoundError('Placement drive');
            res.json({ drive: updated.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:driveId/register', requireRole('student'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.driveId)) throw new ValidationError('Invalid drive identifier.');
            const saved = await dbQuery(
                `INSERT INTO placement_drive_registrations (drive_id, student_id, status)
                 VALUES ($1, $2, 'registered')
                 ON CONFLICT (drive_id, student_id) DO UPDATE SET status = 'registered'
                 RETURNING *`,
                [req.params.driveId, req.user.userId]
            );
            res.status(201).json({ registration: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const collegeDrivesRouter = createCollegeDrivesRouter();
export default collegeDrivesRouter;
