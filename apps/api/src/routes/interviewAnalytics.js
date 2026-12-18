import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import {
    buildInterviewSessionPdfReport,
    getInterviewAnalyticsSummary
} from '../services/interviewAnalyticsService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createInterviewAnalyticsRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const getSummary = deps.getInterviewAnalyticsSummary || getInterviewAnalyticsSummary;
    const buildPdf = deps.buildInterviewSessionPdfReport || buildInterviewSessionPdfReport;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        if (req.user.role !== 'student') return res.status(403).json({ error: 'Student account required.' });
        return next();
    });

    router.get('/summary', async (req, res, next) => {
        try {
            const summary = await getSummary(req.user.userId, dbQuery);
            res.json({ ok: true, summary });
        } catch (error) {
            next(error);
        }
    });

    router.get('/sessions/:sessionId/report', async (req, res, next) => {
        try {
            const { sessionId } = req.params;
            if (!UUID_RE.test(sessionId)) {
                throw new ValidationError('Invalid interview session identifier.');
            }
            const pdf = await buildPdf(sessionId, req.user.userId, dbQuery);
            if (!pdf) {
                throw new NotFoundError('Interview session');
            }
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="skillbridge-interview-${sessionId.slice(0, 8)}.pdf"`);
            res.setHeader('Cache-Control', 'no-store');
            res.status(200).send(pdf);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const interviewAnalyticsRouter = createInterviewAnalyticsRouter();
export default interviewAnalyticsRouter;
