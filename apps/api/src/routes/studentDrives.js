import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { checkDriveEligibility } from '../services/placementEligibilityService.js';
import {
    applyToDrive,
    getStudentDriveDetail,
    listStudentApplications,
    listStudentDrives,
    listStudentOffers,
    respondToPlacementOffer,
    withdrawApplication
} from '../services/placementDriveService.js';

/**
 * Student Placement Drives, Applications & Offers API router.
 * Mounted at `/api/student` (non-overlapping with existing `student.js` routes).
 */
export function createStudentDrivesRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });
    router.use(requireRole('student'));

    router.get('/drives', async (req, res, next) => {
        try {
            const drives = await listStudentDrives({
                studentId: req.user.userId,
                queryParams: req.query,
                dbQuery
            });
            res.json({ drives });
        } catch (error) {
            next(error);
        }
    });

    router.get('/drives/:id', async (req, res, next) => {
        try {
            const detail = await getStudentDriveDetail({
                driveId: req.params.id,
                studentId: req.user.userId,
                dbQuery
            });
            res.json(detail);
        } catch (error) {
            next(error);
        }
    });

    router.get('/drives/:id/eligibility', async (req, res, next) => {
        try {
            const result = await checkDriveEligibility({
                driveId: req.params.id,
                studentId: req.user.userId,
                dbQuery
            });
            res.json({ driveId: req.params.id, eligibility: result.eligibility });
        } catch (error) {
            next(error);
        }
    });

    router.post('/drives/:id/apply', async (req, res, next) => {
        try {
            const result = await applyToDrive({
                driveId: req.params.id,
                studentId: req.user.userId
            });
            res.status(201).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/drives/:id/withdraw', async (req, res, next) => {
        try {
            const result = await withdrawApplication({
                driveId: req.params.id,
                studentId: req.user.userId,
                reason: req.body?.reason || null
            });
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get('/applications', async (req, res, next) => {
        try {
            const applications = await listStudentApplications(req.user.userId, dbQuery);
            res.json({ applications });
        } catch (error) {
            next(error);
        }
    });

    router.get('/offers', async (req, res, next) => {
        try {
            const data = await listStudentOffers(req.user.userId, dbQuery);
            res.json(data);
        } catch (error) {
            next(error);
        }
    });

    router.post('/offers/:id/respond', async (req, res, next) => {
        try {
            const offer = await respondToPlacementOffer({
                offerId: req.params.id,
                studentId: req.user.userId,
                action: req.body?.action,
                remarks: req.body?.remarks || null
            });
            res.json({ offer });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const studentDrivesRouter = createStudentDrivesRouter();
export default studentDrivesRouter;
