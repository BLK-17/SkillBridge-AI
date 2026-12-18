import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import {
    ensureCodingSeeded,
    generateCodingHint,
    getCodingLeaderboard,
    getProblemDetail,
    listProblems,
    runOrSubmitCode
} from '../services/coding/codingService.js';

const VALID_LANGUAGES = new Set(['javascript', 'python']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createCodingRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.get('/problems', async (req, res, next) => {
        try {
            const problems = await listProblems(req.user.userId, dbQuery);
            res.json({ problems });
        } catch (error) {
            next(error);
        }
    });

    router.get('/problems/:slug', async (req, res, next) => {
        try {
            const problem = await getProblemDetail(req.params.slug, dbQuery);
            if (!problem) throw new NotFoundError('Coding problem');
            res.json({ problem });
        } catch (error) {
            next(error);
        }
    });

    router.post('/run', async (req, res, next) => {
        try {
            const { slug, language = 'javascript', code = '' } = req.body || {};
            if (!slug || !VALID_LANGUAGES.has(String(language).toLowerCase())) {
                throw new ValidationError('Valid problem slug and supported language (javascript|python) are required.');
            }
            const result = await runOrSubmitCode({
                userId: req.user.userId,
                slug: String(slug).trim(),
                language: String(language).toLowerCase(),
                code: String(code || ''),
                submit: false,
                deps: { query: dbQuery, ...(deps.executeCodeInSandbox ? { executeCodeInSandbox: deps.executeCodeInSandbox } : {}) }
            });
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/submit', async (req, res, next) => {
        try {
            if (req.user.role !== 'student') {
                return res.status(403).json({ error: 'Only students can record coding submissions.' });
            }
            const { slug, language = 'javascript', code = '' } = req.body || {};
            if (!slug || !VALID_LANGUAGES.has(String(language).toLowerCase())) {
                throw new ValidationError('Valid problem slug and supported language (javascript|python) are required.');
            }
            const result = await runOrSubmitCode({
                userId: req.user.userId,
                slug: String(slug).trim(),
                language: String(language).toLowerCase(),
                code: String(code || ''),
                submit: true,
                deps: { query: dbQuery, ...(deps.executeCodeInSandbox ? { executeCodeInSandbox: deps.executeCodeInSandbox } : {}) }
            });
            res.status(201).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/problems/:slug/hint', async (req, res, next) => {
        try {
            const { language = 'javascript', code = '' } = req.body || {};
            const hint = await generateCodingHint({
                slug: req.params.slug,
                language: String(language).toLowerCase(),
                code: String(code || ''),
                deps: deps.generateAI ? { generateAI: deps.generateAI } : {}
            });
            res.json(hint);
        } catch (error) {
            next(error);
        }
    });

    router.get('/submissions', async (req, res, next) => {
        try {
            const rows = await dbQuery(
                `SELECT cs.id, cp.slug, cp.title, cs.language, cs.status,
                        cs.passed_count, cs.total_count, cs.runtime_ms, cs.points_earned, cs.created_at
                 FROM coding_submissions cs
                 INNER JOIN coding_problems cp ON cp.id = cs.problem_id
                 WHERE cs.user_id = $1
                 ORDER BY cs.created_at DESC
                 LIMIT 30`,
                [req.user.userId]
            );
            res.json({ submissions: rows.rows });
        } catch (error) {
            next(error);
        }
    });

    router.get('/contests', async (req, res, next) => {
        try {
            await ensureCodingSeeded(dbQuery).catch(() => {});
            const contests = await dbQuery(
                `SELECT c.*,
                        EXISTS(SELECT 1 FROM coding_contest_entries e WHERE e.contest_id = c.id AND e.user_id = $1) AS joined
                 FROM coding_contests c
                 ORDER BY c.starts_at DESC`,
                [req.user.userId]
            );
            res.json({ contests: contests.rows });
        } catch (error) {
            next(error);
        }
    });

    router.post('/contests/:id/join', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid contest identifier.');
            const saved = await dbQuery(
                `INSERT INTO coding_contest_entries (contest_id, user_id, score)
                 VALUES ($1, $2, 0)
                 ON CONFLICT (contest_id, user_id) DO UPDATE SET contest_id = EXCLUDED.contest_id
                 RETURNING *`,
                [req.params.id, req.user.userId]
            );
            res.status(201).json({ entry: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.get('/leaderboard', async (_req, res, next) => {
        try {
            const leaderboard = await getCodingLeaderboard(dbQuery);
            res.json({ leaderboard });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const codingRouter = createCodingRouter();
export default codingRouter;
