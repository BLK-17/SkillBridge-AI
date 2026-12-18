import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/authMiddleware.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import { SUPPORTED_LANGUAGES, getLanguageCapabilities } from '../services/coding/languageRegistry.js';
import { getDurableQueueMetrics } from '../services/coding/codingQueueService.js';
import {
    cancelSubmissionForUser,
    ensureCodingSeeded,
    generateCodingHint,
    getCodingDraft,
    getCodingHubCatalog,
    getCodingLeaderboard,
    getProblemDetail,
    getSubmissionStatusForUser,
    listProblemFeedbackAdmin,
    listPublicSubmissions,
    retryCodingSubmission,
    runOrSubmitCode,
    saveCodingDraft,
    submissionEvents,
    submitProblemFeedback,
    toggleProblemBookmark,
    toggleProblemHelpful,
    toggleSubmissionShare
} from '../services/coding/codingService.js';
import {
    addAdminTestCase,
    createOrUpdateAdminProblem,
    deleteAdminTestCase,
    generateAiAdversarialTestCases,
    getAdminCodingAnalytics,
    getAdminProblemTestCases,
    listAdminProblems,
    publishAdminProblem,
    rejudgeProblemSubmissions,
    validateReferenceSolution
} from '../services/coding/codingAdminService.js';

const VALID_LANGUAGES = new Set(SUPPORTED_LANGUAGES);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createCodingRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.get('/languages', (_req, res) => {
        res.json({ languages: getLanguageCapabilities() });
    });

    router.get('/queue/status', async (_req, res, next) => {
        try {
            const metrics = await getDurableQueueMetrics(dbQuery);
            res.json({ queue: metrics.inMemoryQueue, durableJobs: metrics.durableJobs, activeWorkers: metrics.activeWorkers });
        } catch (error) {
            next(error);
        }
    });

    router.get('/problems', async (req, res, next) => {
        try {
            const catalog = await getCodingHubCatalog(req.user.userId, dbQuery, {
                difficulty: req.query.difficulty,
                language: req.query.language,
                topic: req.query.topic,
                status: req.query.status,
                company: req.query.company,
                bookmarked: req.query.bookmarked,
                recommended: req.query.recommended,
                sort: req.query.sort,
                search: req.query.search,
                page: req.query.page,
                limit: req.query.limit
            });
            res.json(catalog);
        } catch (error) {
            next(error);
        }
    });

    router.get('/problems/:slug', async (req, res, next) => {
        try {
            const problem = await getProblemDetail(req.params.slug, dbQuery, req.user.userId);
            if (!problem) throw new NotFoundError('Coding problem');
            res.json({ problem });
        } catch (error) {
            next(error);
        }
    });

    router.post('/problems/:slug/bookmark', async (req, res, next) => {
        try {
            const result = await toggleProblemBookmark(req.user.userId, req.params.slug, dbQuery);
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/problems/:slug/helpful', async (req, res, next) => {
        try {
            const result = await toggleProblemHelpful(req.user.userId, req.params.slug, dbQuery);
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/problems/:slug/feedback', async (req, res, next) => {
        try {
            const { category = 'other', message = '' } = req.body || {};
            const result = await submitProblemFeedback({
                userId: req.user.userId,
                slug: req.params.slug,
                category,
                message
            }, dbQuery);
            res.status(201).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get('/problems/:slug/draft', async (req, res, next) => {
        try {
            const normLang = String(req.query.language || 'javascript').toLowerCase();
            if (!VALID_LANGUAGES.has(normLang)) throw new ValidationError('Invalid draft language.');
            const draft = await getCodingDraft({
                userId: req.user.userId,
                slug: req.params.slug,
                language: normLang
            }, dbQuery);
            res.json({ draft });
        } catch (error) {
            next(error);
        }
    });

    router.put('/problems/:slug/draft', async (req, res, next) => {
        try {
            const { language = 'javascript', code = '' } = req.body || {};
            const normLang = String(language).toLowerCase();
            if (!VALID_LANGUAGES.has(normLang)) throw new ValidationError('Invalid draft language.');
            const draft = await saveCodingDraft({
                userId: req.user.userId,
                slug: req.params.slug,
                language: normLang,
                code
            }, dbQuery);
            res.json({ draft });
        } catch (error) {
            next(error);
        }
    });

    router.post('/run', async (req, res, next) => {
        try {
            const { slug, language = 'javascript', code = '', customInput = null } = req.body || {};
            const normLang = String(language).toLowerCase();
            if (!slug || !VALID_LANGUAGES.has(normLang)) {
                throw new ValidationError(`Valid problem slug and supported language (${SUPPORTED_LANGUAGES.join('|')}) are required.`);
            }
            const result = await runOrSubmitCode({
                userId: req.user.userId,
                slug: String(slug).trim(),
                language: normLang,
                code: String(code || ''),
                submit: false,
                customInput: typeof customInput === 'string' ? customInput : null,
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
            const { slug, language = 'javascript', code = '', async: asyncFlag = false, mode = null } = req.body || {};
            const normLang = String(language).toLowerCase();
            if (!slug || !VALID_LANGUAGES.has(normLang)) {
                throw new ValidationError(`Valid problem slug and supported language (${SUPPORTED_LANGUAGES.join('|')}) are required.`);
            }
            const isAsync = Boolean(asyncFlag || mode === 'async');
            const idempotencyKey = req.headers['idempotency-key'] || req.body?.idempotencyKey || null;
            const result = await runOrSubmitCode({
                userId: req.user.userId,
                slug: String(slug).trim(),
                language: normLang,
                code: String(code || ''),
                submit: true,
                asyncMode: isAsync,
                idempotencyKey,
                deps: { query: dbQuery, ...(deps.executeCodeInSandbox ? { executeCodeInSandbox: deps.executeCodeInSandbox } : {}) }
            });
            res.status(result.idempotentReplay ? 200 : (isAsync ? 202 : 201)).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get('/submissions', async (req, res, next) => {
        try {
            const rows = await dbQuery(
                `SELECT cs.id, cp.slug, cp.title, cp.points AS max_points, cs.language, cs.status, cs.verdict,
                        cs.passed_count, cs.executed_count, cs.total_count, cs.progress_pct,
                        cs.runtime_ms, cs.memory_kb, COALESCE(cs.memory_measured, cs.memory_kb > 0) AS memory_measured,
                        cs.weighted_score, cs.problem_version, cs.retry_of, cs.worker_id,
                        cs.runtime_version, cs.points_earned, COALESCE(cs.is_shared, FALSE) AS is_shared,
                        cs.created_at
                 FROM coding_submissions cs
                 INNER JOIN coding_problems cp ON cp.id = cs.problem_id
                 WHERE cs.user_id = $1
                 ORDER BY cs.created_at DESC
                 LIMIT 60`,
                [req.user.userId]
            ).catch(async () => dbQuery(
                `SELECT cs.id, cp.slug, cp.title, cp.points AS max_points, cs.language, cs.status, cs.verdict,
                        cs.passed_count, cs.executed_count, cs.total_count, cs.progress_pct,
                        cs.runtime_ms, cs.memory_kb, cs.weighted_score, cs.problem_version,
                        cs.runtime_version, cs.points_earned, COALESCE(cs.is_shared, FALSE) AS is_shared,
                        cs.created_at
                 FROM coding_submissions cs
                 INNER JOIN coding_problems cp ON cp.id = cs.problem_id
                 WHERE cs.user_id = $1
                 ORDER BY cs.created_at DESC
                 LIMIT 60`,
                [req.user.userId]
            ));
            const submissions = rows.rows.map((r) => {
                const measured = 'memory_measured' in r ? Boolean(r.memory_measured) : Number(r.memory_kb || 0) > 0;
                return {
                    ...r,
                    memory_measured: measured,
                    memory_kb: measured && Number(r.memory_kb || 0) > 0 ? Number(r.memory_kb) : null
                };
            });
            res.json({ submissions });
        } catch (error) {
            next(error);
        }
    });

    router.post('/submissions/:id/cancel', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid submission identifier.');
            const cancelled = await cancelSubmissionForUser(req.params.id, req.user.userId, dbQuery);
            res.json({ submission: cancelled });
        } catch (error) {
            next(error);
        }
    });

    router.post('/submissions/:id/retry', async (req, res, next) => {
        try {
            if (req.user.role !== 'student') {
                return res.status(403).json({ error: 'Only students can retry coding submissions.' });
            }
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid submission identifier.');
            const idempotencyKey = req.headers['idempotency-key'] || req.body?.idempotencyKey || null;
            const retried = await retryCodingSubmission({
                submissionId: req.params.id,
                userId: req.user.userId,
                idempotencyKey,
                deps: { query: dbQuery, ...(deps.executeCodeInSandbox ? { executeCodeInSandbox: deps.executeCodeInSandbox } : {}) }
            });
            res.status(retried.idempotentReplay ? 200 : 202).json(retried);
        } catch (error) {
            next(error);
        }
    });

    router.get('/submissions/public', async (req, res, next) => {
        try {
            const submissions = await listPublicSubmissions({
                slug: req.query.slug || null,
                language: req.query.language || null
            }, dbQuery);
            res.json({ submissions });
        } catch (error) {
            next(error);
        }
    });

    router.post('/submissions/:id/share', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid submission identifier.');
            const result = await toggleSubmissionShare(req.params.id, req.user.userId, dbQuery);
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get('/submissions/:id/status', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid submission identifier.');
            const snapshot = await getSubmissionStatusForUser(req.params.id, req.user.userId, dbQuery);
            if (!snapshot) throw new NotFoundError('Coding submission');
            res.json({ submission: snapshot });
        } catch (error) {
            next(error);
        }
    });

    router.get('/submissions/:id/stream', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid submission identifier.');
            const initial = await getSubmissionStatusForUser(req.params.id, req.user.userId, dbQuery);
            if (!initial) throw new NotFoundError('Coding submission');

            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            res.flushHeaders?.();

            const write = (eventName, data) => {
                if (!res.writableEnded) res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
            };
            write('progress', initial);

            const isTerminal = !['queued', 'processing', 'compiling', 'running'].includes(initial.status);
            if (isTerminal) {
                write('done', initial);
                return res.end();
            }

            const eventKey = `sub:${req.params.id}`;
            const onUpdate = (payload) => {
                write(payload.terminal ? 'done' : 'progress', payload);
                if (payload.terminal) {
                    cleanup();
                    if (!res.writableEnded) res.end();
                }
            };
            const cleanup = () => {
                submissionEvents.off(eventKey, onUpdate);
                clearTimeout(safetyTimer);
            };
            const safetyTimer = setTimeout(() => { cleanup(); if (!res.writableEnded) res.end(); }, 20000);
            submissionEvents.on(eventKey, onUpdate);
            req.once('close', cleanup);
        } catch (error) {
            next(error);
        }
    });

    router.post('/problems/:slug/hint', async (req, res, next) => {
        try {
            const { language = 'javascript', code = '', uiLanguage = 'en' } = req.body || {};
            const hint = await generateCodingHint({
                slug: req.params.slug,
                language: String(language).toLowerCase(),
                code: String(code || ''),
                uiLanguage,
                deps: deps.generateAI ? { generateAI: deps.generateAI } : {}
            });
            res.json(hint);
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

    // Strict Admin Coding Problem, Workers & Private Test Suite Management
    const adminGuard = requireRole('admin');

    router.get('/workers/health', adminGuard, async (_req, res, next) => {
        try {
            const metrics = await getDurableQueueMetrics(dbQuery);
            res.json({
                queue: metrics.inMemoryQueue,
                durableJobs: metrics.durableJobs,
                activeWorkers: metrics.activeWorkers,
                languages: getLanguageCapabilities(),
                timestamp: new Date().toISOString()
            });
        } catch (error) {
            next(error);
        }
    });

    router.get('/admin/problems', adminGuard, async (_req, res, next) => {
        try {
            await ensureCodingSeeded(dbQuery).catch(() => {});
            const problems = await listAdminProblems(dbQuery);
            res.json({ problems });
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/problems', adminGuard, async (req, res, next) => {
        try {
            const problem = await createOrUpdateAdminProblem(req.body || {}, dbQuery);
            res.status(201).json({ problem });
        } catch (error) {
            next(error);
        }
    });

    router.get('/admin/problems/:slug/test-cases', adminGuard, async (req, res, next) => {
        try {
            const details = await getAdminProblemTestCases(req.params.slug, dbQuery);
            res.json(details);
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/problems/:slug/test-cases', adminGuard, async (req, res, next) => {
        try {
            const testCase = await addAdminTestCase(req.params.slug, req.body || {}, dbQuery);
            res.status(201).json({ testCase });
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/problems/:slug/bulk-test-cases', adminGuard, async (req, res, next) => {
        try {
            const list = Array.isArray(req.body?.cases) ? req.body.cases : [];
            if (!list.length || list.length > 250) {
                throw new ValidationError('Provide 1 to 250 test cases in cases[].');
            }
            const added = [];
            for (const item of list) {
                added.push(await addAdminTestCase(req.params.slug, item, dbQuery));
            }
            res.status(201).json({ importedCount: added.length, testCases: added });
        } catch (error) {
            next(error);
        }
    });

    router.delete('/admin/problems/:slug/test-cases/:id', adminGuard, async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid test case ID.');
            const result = await deleteAdminTestCase(req.params.slug, req.params.id, dbQuery);
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/problems/:slug/validate-reference', adminGuard, async (req, res, next) => {
        try {
            const { language = null, code = null } = req.body || {};
            const result = await validateReferenceSolution(req.params.slug, language, code, dbQuery);
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/problems/:slug/publish', adminGuard, async (req, res, next) => {
        try {
            const { published = true } = req.body || {};
            const problem = await publishAdminProblem(req.params.slug, published, dbQuery);
            res.json({ problem });
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/problems/:slug/generate-tests', adminGuard, async (req, res, next) => {
        try {
            const { count = 4, seed = 909 } = req.body || {};
            const generated = await generateAiAdversarialTestCases({
                slug: req.params.slug,
                count,
                seed,
                dbQuery,
                deps: deps.generateAI ? { generateAI: deps.generateAI } : {}
            });
            res.json(generated);
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/problems/:slug/rejudge', adminGuard, async (req, res, next) => {
        try {
            const result = await rejudgeProblemSubmissions(req.params.slug, dbQuery);
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.post('/admin/contests', adminGuard, async (req, res, next) => {
        try {
            const { slug, title, description = '', difficulty = 'intermediate', durationMinutes = 60, problemSlugs = [] } = req.body || {};
            if (!slug || !title) throw new ValidationError('Contest slug and title are required.');
            const saved = await dbQuery(
                `INSERT INTO coding_contests (slug, title, description, difficulty, duration_minutes, problem_slugs)
                 VALUES ($1, $2, $3, $4, $5, $6::jsonb)
                 ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description, problem_slugs = EXCLUDED.problem_slugs
                 RETURNING *`,
                [slug, title, description, difficulty, Number(durationMinutes) || 60, JSON.stringify(problemSlugs)]
            );
            res.status(201).json({ contest: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.get('/admin/analytics', adminGuard, async (_req, res, next) => {
        try {
            const analytics = await getAdminCodingAnalytics(dbQuery);
            res.json(analytics);
        } catch (error) {
            next(error);
        }
    });

    router.get('/admin/feedback', adminGuard, async (_req, res, next) => {
        try {
            const feedback = await listProblemFeedbackAdmin(dbQuery);
            res.json({ feedback });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const codingRouter = createCodingRouter();
export default codingRouter;
