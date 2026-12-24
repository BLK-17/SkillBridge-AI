import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { authenticateToken, requireRole } from '../middleware/authMiddleware.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import {
    buildCertificatePdfBuffer,
    issueDigitalCertificate,
    listEligibleCertificateSources,
    listUserCertificates,
    verifyCertificatePublic
} from '../services/certificateService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createCertificatesRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    // Public QR verification endpoint (sanitized — returns no PII/email)
    router.get('/verify/:code', async (req, res, next) => {
        try {
            const verification = await verifyCertificatePublic(req.params.code, dbQuery);
            if (!verification) {
                return res.status(404).json({ valid: false, error: 'Certificate not found or invalid verification code.' });
            }
            return res.json(verification);
        } catch (error) {
            return next(error);
        }
    });

    router.use((req, res, next) => (req.user?.userId ? next() : authenticateToken(req, res, next)));

    router.get('/', requireRole('student'), async (req, res, next) => {
        try {
            const certificates = await listUserCertificates(req.user.userId, dbQuery);
            res.json({ certificates });
        } catch (error) {
            next(error);
        }
    });

    router.get('/eligible', requireRole('student'), async (req, res, next) => {
        try {
            const eligible = await listEligibleCertificateSources(req.user.userId, dbQuery);
            res.json({ eligible });
        } catch (error) {
            next(error);
        }
    });

    router.post('/issue', requireRole('student'), async (req, res, next) => {
        try {
            const body = req.body || {};
            const certificate = await issueDigitalCertificate({
                userId: req.user.userId,
                evidenceType: body.evidenceType,
                evidenceId: body.evidenceId,
                title: body.title || null,
                dbQuery
            });
            res.status(201).json({ certificate });
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id/pdf', requireRole('student'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid certificate identifier.');
            const pdf = await buildCertificatePdfBuffer(req.params.id, req.user.userId, dbQuery);
            if (!pdf) throw new NotFoundError('Certificate');
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="skillbridge-certificate-${req.params.id.slice(0, 8)}.pdf"`);
            res.setHeader('Cache-Control', 'no-store');
            res.status(200).send(pdf);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const certificatesRouter = createCertificatesRouter();
export default certificatesRouter;
