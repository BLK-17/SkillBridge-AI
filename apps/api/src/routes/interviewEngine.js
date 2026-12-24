import { Router } from 'express';
import { query as defaultQuery, getClient as defaultGetClient } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import { SUPPORTED_LANGUAGES } from '../services/coding/languageRegistry.js';
import { runOrSubmitCode as defaultRunOrSubmitCode } from '../services/coding/codingService.js';
import { generateAI as defaultGenerateAI } from '../services/ai/provider.js';
import { logAudit } from '../services/audit.js';
import { refreshAdaptiveRoadmapForStudent } from './roadmap.js';
import { optionalInterviewEnrichment } from '../services/interviewFinalizationService.js';
import { getInterviewAnalyticsSummary } from '../services/interviewAnalyticsService.js';
import {
    INTERVIEW_MODES_META,
    STRUCTURED_DIFFICULTIES,
    STRUCTURED_DURATIONS_MIN,
    STRUCTURED_EXPERIENCE_LEVELS,
    STRUCTURED_INTERVIEW_MODES,
    aggregateSessionRubric,
    computeRubricScorecard,
    listAvailableRoles,
    listRubricTemplates,
    loadRubricTemplate,
    normalizeInterviewMode,
    updateRubricTemplate
} from '../services/interviewRubricService.js';
import {
    generateOpeningQuestion,
    generateRubricAnswerEvaluationAndFollowUp,
    pickCodingProblemForSession
} from '../services/interviewQuestionBankService.js';
import {
    DEFAULT_REMEDIATION_THRESHOLD_PCT,
    generateRemediationTasksFromInterview,
    listStudentRemediationTasks,
    updateStudentRemediationTask
} from '../services/interviewRemediationService.js';
import { dispatchPlacementNotification } from '../services/placementNotificationHelper.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_LANGUAGES = new Set(SUPPORTED_LANGUAGES);

function assertUuid(value, label = 'identifier') {
    if (typeof value !== 'string' || !UUID_RE.test(value)) {
        throw new ValidationError(`Invalid ${label}.`);
    }
    return value;
}

function parseDurationMinutes(raw) {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        return Math.max(5, Math.min(120, Math.round(raw)));
    }
    const str = String(raw || '').trim();
    const match = str.match(/(\d+)/);
    const num = match ? Number(match[1]) : 30;
    return STRUCTURED_DURATIONS_MIN.includes(num) ? num : Math.max(15, Math.min(60, num));
}

function sanitizeCodingProblem(problem) {
    if (!problem) return null;
    return {
        id: problem.id,
        slug: problem.slug,
        title: problem.title,
        difficulty: problem.difficulty,
        category: problem.category,
        description: problem.description,
        constraints: problem.constraints,
        languages: Array.isArray(problem.languages) ? problem.languages : [],
        starter_code: problem.starter_code || {},
        // Public sample tests only; never expose hidden test cases.
        test_cases: Array.isArray(problem.test_cases) ? problem.test_cases.filter((tc) => !tc?.hidden) : [],
        time_limit_ms: problem.time_limit_ms,
        memory_limit_mb: problem.memory_limit_mb,
        input_format: problem.input_format,
        output_format: problem.output_format,
        sample_explanation: problem.sample_explanation,
        topic_tags: Array.isArray(problem.topic_tags) ? problem.topic_tags : []
    };
}

export function createInterviewEngineRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const getClient = deps.getClient || defaultGetClient;
    const generateAI = deps.generateAI || defaultGenerateAI;
    const runOrSubmitCode = deps.runOrSubmitCode || defaultRunOrSubmitCode;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    // ---------------------------------------------------------
    // Configuration & Rubric Templates
    // ---------------------------------------------------------

    router.get('/config', async (_req, res, next) => {
        try {
            const [roles, rubrics] = await Promise.all([
                listAvailableRoles(dbQuery),
                listRubricTemplates(null, dbQuery).catch(() => [])
            ]);
            res.json({
                modes: STRUCTURED_INTERVIEW_MODES.map((m) => INTERVIEW_MODES_META[m]),
                roles,
                difficulties: STRUCTURED_DIFFICULTIES,
                durationsMinutes: STRUCTURED_DURATIONS_MIN,
                questionCounts: [3, 4, 5, 6, 7],
                experienceLevels: STRUCTURED_EXPERIENCE_LEVELS,
                supportedLanguages: SUPPORTED_LANGUAGES,
                remediationThresholdPct: DEFAULT_REMEDIATION_THRESHOLD_PCT,
                rubrics
            });
        } catch (error) {
            next(error);
        }
    });

    router.get('/rubrics', async (req, res, next) => {
        try {
            const rubrics = await listRubricTemplates(req.query.type || null, dbQuery);
            res.json({ rubrics });
        } catch (error) {
            next(error);
        }
    });

    router.put('/rubrics/:id', requireRole('admin'), async (req, res, next) => {
        try {
            const id = assertUuid(req.params.id, 'rubric identifier');
            const updated = await updateRubricTemplate({
                id,
                criteria: req.body?.criteria,
                isActive: req.body?.isActive,
                dbQuery
            });
            if (!updated) throw new NotFoundError('Rubric template');
            logAudit({
                userId: req.user.userId,
                userRole: req.user.role,
                action: 'UPDATE',
                entityType: 'interview_rubric_template',
                entityId: id,
                details: { interviewType: updated.interview_type, targetRole: updated.target_role }
            });
            res.json({ rubric: updated });
        } catch (error) {
            next(error);
        }
    });

    router.get('/coding-problems', requireRole('student'), async (req, res, next) => {
        try {
            const difficulty = String(req.query.difficulty || '').trim().toLowerCase();
            const topic = String(req.query.topic || '').trim();
            const params = [];
            const where = ['published = TRUE'];
            if (['easy', 'medium', 'hard'].includes(difficulty)) {
                params.push(difficulty);
                where.push(`LOWER(difficulty) = $${params.length}`);
            }
            if (topic) {
                params.push(`%${topic}%`);
                where.push(`(category ILIKE $${params.length} OR title ILIKE $${params.length})`);
            }
            const result = await dbQuery(
                `SELECT id, slug, title, difficulty, category, languages, topic_tags, time_limit_ms, memory_limit_mb
                 FROM coding_problems
                 WHERE ${where.join(' AND ')}
                 ORDER BY is_recommended DESC, problem_order ASC, title ASC
                 LIMIT 40`,
                params
            );
            res.json({ problems: result.rows });
        } catch (error) {
            next(error);
        }
    });

    // ---------------------------------------------------------
    // Student Analytics & Remediation Queue
    // ---------------------------------------------------------

    router.get('/analytics', requireRole('student'), async (req, res, next) => {
        try {
            const summary = await getInterviewAnalyticsSummary(req.user.userId, dbQuery);
            res.json({ ok: true, summary });
        } catch (error) {
            next(error);
        }
    });

    router.get('/remediation-tasks', requireRole('student'), async (req, res, next) => {
        try {
            const tasks = await listStudentRemediationTasks(req.user.userId, {
                status: req.query.status,
                sourceType: req.query.sourceType,
                sessionId: req.query.sessionId
            }, dbQuery);
            res.json({ tasks });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/remediation-tasks/:taskId', requireRole('student'), async (req, res, next) => {
        try {
            const taskId = assertUuid(req.params.taskId, 'remediation task identifier');
            const task = await updateStudentRemediationTask({
                taskId,
                studentId: req.user.userId,
                status: req.body?.status,
                dbQuery
            });
            logAudit({
                userId: req.user.userId,
                userRole: 'student',
                action: 'UPDATE',
                entityType: 'remediation_task',
                entityId: taskId,
                details: { status: task.status }
            });
            res.json({ task });
        } catch (error) {
            next(error);
        }
    });

    // ---------------------------------------------------------
    // Structured Timed Interview Sessions
    // ---------------------------------------------------------

    router.get('/sessions', requireRole('student'), async (req, res, next) => {
        try {
            const status = String(req.query.status || '').trim().toLowerCase();
            const typeFilter = normalizeInterviewMode(req.query.mode || req.query.interviewType);
            const params = [req.user.userId];
            const where = ['s.user_id = $1'];
            if (['in_progress', 'completed', 'terminated'].includes(status)) {
                params.push(status);
                where.push(`s.status = $${params.length}`);
            }
            if (typeFilter) {
                params.push(typeFilter);
                where.push(`LOWER(s.interview_type) = LOWER($${params.length})`);
            }
            const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit || '25', 10) || 25));
            params.push(limit);

            const result = await dbQuery(
                `SELECT s.id, s.target_role, s.interview_type, s.difficulty, s.duration,
                        s.duration_minutes, s.target_question_count, s.preferred_language,
                        s.status, s.overall_score, s.dsa_score, s.system_design_score,
                        s.code_efficiency_score, s.tradeoff_score, s.communication_score,
                        s.rubric_version, s.assessment_verification_level, s.is_proctored,
                        s.expires_at, s.created_at, s.ended_at,
                        (SELECT COUNT(*)::int FROM interview_responses r WHERE r.session_id = s.id) AS answers_count
                 FROM interview_sessions s
                 WHERE ${where.join(' AND ')}
                 ORDER BY s.created_at DESC
                 LIMIT $${params.length}`,
                params
            );
            res.json({ sessions: result.rows });
        } catch (error) {
            next(error);
        }
    });

    router.post('/sessions', requireRole('student'), async (req, res, next) => {
        try {
            const body = req.body || {};
            const mode = normalizeInterviewMode(body.interviewType || body.mode);
            if (!mode) {
                throw new ValidationError('Select a valid interview mode: DSA, System Design, or Behavioral.');
            }
            const targetRole = String(body.targetRole || '').trim().slice(0, 160);
            if (!targetRole) {
                throw new ValidationError('Target job role is required.');
            }
            const difficulty = STRUCTURED_DIFFICULTIES.includes(body.difficulty) ? body.difficulty : 'Medium';
            const experienceLevel = STRUCTURED_EXPERIENCE_LEVELS.includes(body.experienceLevel) ? body.experienceLevel : 'Student';
            const experienceContext = String(body.experienceContext || '').trim().slice(0, 2000);
            const durationMinutes = parseDurationMinutes(body.durationMinutes ?? body.duration ?? 30);
            const rawCount = Number.parseInt(body.questionCount ?? 3, 10);
            const questionCount = Number.isFinite(rawCount) ? Math.max(1, Math.min(7, rawCount)) : 3;
            const preferredLanguageRaw = String(body.preferredLanguage || 'javascript').trim().toLowerCase();
            const preferredLanguage = VALID_LANGUAGES.has(preferredLanguageRaw) ? preferredLanguageRaw : 'javascript';
            const topicHint = body.topic ? String(body.topic).trim().slice(0, 100) : null;

            const rubricTemplate = await loadRubricTemplate(mode, targetRole, dbQuery);
            let codingProblem = null;
            if (mode === 'DSA') {
                if (body.codingProblemSlug) {
                    const probRes = await dbQuery(
                        `SELECT id, slug, title, difficulty, category, description, constraints,
                                languages, starter_code, test_cases, time_limit_ms, memory_limit_mb,
                                input_format, output_format, sample_explanation, topic_tags
                         FROM coding_problems WHERE slug = $1 AND published = TRUE LIMIT 1`,
                        [String(body.codingProblemSlug).trim()]
                    );
                    codingProblem = probRes.rows?.[0] || null;
                }
                if (!codingProblem) {
                    codingProblem = await pickCodingProblemForSession({
                        difficulty,
                        preferredLanguage,
                        topic: topicHint,
                        dbQuery
                    });
                }
            }

            const opening = await generateOpeningQuestion({
                mode,
                targetRole,
                difficulty,
                experienceLevel,
                codingProblem,
                generateAI
            });

            const client = await getClient();
            let session;
            let firstQuestion;
            try {
                await client.query('BEGIN');
                const startedRes = await client.query(
                    `INSERT INTO interview_sessions
                        (user_id, target_role, interview_type, difficulty, duration, duration_minutes,
                         target_question_count, preferred_language, coding_problem_id, experience_level,
                         experience_context, rubric_version, assessment_verification_level, is_proctored,
                         expires_at, status)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'ai_assisted', FALSE,
                             NOW() + make_interval(mins => $6::int), 'in_progress')
                     RETURNING id, user_id, target_role, interview_type, difficulty, duration, duration_minutes,
                               target_question_count, preferred_language, coding_problem_id, status,
                               rubric_version, assessment_verification_level, is_proctored,
                               created_at, expires_at, statement_timestamp() AS server_now`,
                    [
                        req.user.userId,
                        targetRole,
                        mode,
                        difficulty,
                        `${durationMinutes} min`,
                        durationMinutes,
                        questionCount,
                        mode === 'DSA' ? preferredLanguage : null,
                        codingProblem?.id || null,
                        experienceLevel,
                        experienceContext,
                        rubricTemplate.version
                    ]
                );
                session = startedRes.rows[0];

                const qRes = await client.query(
                    `INSERT INTO interview_questions
                        (session_id, question_text, category, order_index, generation_source,
                         question_type, coding_problem_slug, topic)
                     VALUES ($1, $2, $3, 0, $4, $5, $6, $7)
                     RETURNING id, question_text, category, order_index, generation_source, question_type, coding_problem_slug, topic`,
                    [
                        session.id,
                        opening.question,
                        `${mode} · ${opening.topic} · ${opening.difficulty}`,
                        opening.generationSource,
                        opening.questionType,
                        opening.codingProblemSlug || null,
                        opening.topic
                    ]
                );
                firstQuestion = qRes.rows[0];
                await client.query('COMMIT');
            } catch (err) {
                await client.query('ROLLBACK');
                throw err;
            } finally {
                client.release();
            }

            const remainingSeconds = session.expires_at
                ? Math.max(0, Math.floor((new Date(session.expires_at).getTime() - new Date(session.server_now).getTime()) / 1000))
                : durationMinutes * 60;

            res.status(201).json({
                session,
                timer: {
                    serverNow: new Date(session.server_now).toISOString(),
                    startedAt: new Date(session.created_at).toISOString(),
                    expiresAt: session.expires_at ? new Date(session.expires_at).toISOString() : null,
                    remainingSeconds,
                    isExpired: remainingSeconds <= 0
                },
                rubricTemplate,
                codingProblem: sanitizeCodingProblem(codingProblem),
                currentQuestion: firstQuestion,
                questions: [firstQuestion],
                responses: []
            });
        } catch (error) {
            next(error);
        }
    });

    router.get('/sessions/:sessionId', requireRole('student'), async (req, res, next) => {
        try {
            const sessionId = assertUuid(req.params.sessionId, 'session identifier');
            const sessionRes = await dbQuery(
                `SELECT s.*, statement_timestamp() AS server_now
                 FROM interview_sessions s
                 WHERE s.id = $1 AND s.user_id = $2
                 LIMIT 1`,
                [sessionId, req.user.userId]
            );
            const session = sessionRes.rows?.[0];
            if (!session) throw new NotFoundError('Interview session');

            const questionsRes = await dbQuery(
                `SELECT id, question_text, category, order_index, generation_source, question_type, coding_problem_slug, topic, created_at
                 FROM interview_questions WHERE session_id = $1 ORDER BY order_index ASC`,
                [sessionId]
            );
            const responsesRes = await dbQuery(
                `SELECT r.id, r.question_id, r.response_text, r.feedback, r.score, r.weak_skills,
                        r.evaluation, r.rubric_scores, r.code_submission, r.code_language,
                        r.coding_submission_id, r.time_complexity, r.space_complexity, r.generation_source, r.created_at
                 FROM interview_responses r
                 WHERE r.session_id = $1
                 ORDER BY r.created_at ASC`,
                [sessionId]
            );

            let codingProblem = null;
            if (session.coding_problem_id) {
                const probRes = await dbQuery(
                    `SELECT id, slug, title, difficulty, category, description, constraints,
                            languages, starter_code, test_cases, time_limit_ms, memory_limit_mb,
                            input_format, output_format, sample_explanation, topic_tags
                     FROM coding_problems WHERE id = $1 LIMIT 1`,
                    [session.coding_problem_id]
                );
                codingProblem = sanitizeCodingProblem(probRes.rows?.[0] || null);
            }

            const rubricTemplate = await loadRubricTemplate(session.interview_type, session.target_role, dbQuery);
            const remediationTasks = await listStudentRemediationTasks(req.user.userId, { sessionId }, dbQuery).catch(() => []);

            const answeredIds = new Set(responsesRes.rows.map((r) => r.question_id));
            const currentQuestion = questionsRes.rows.find((q) => !answeredIds.has(q.id)) || null;
            const expiresMs = session.expires_at ? new Date(session.expires_at).getTime() : null;
            const serverMs = new Date(session.server_now).getTime();
            const remainingSeconds = expiresMs != null ? Math.max(0, Math.floor((expiresMs - serverMs) / 1000)) : null;

            res.json({
                session,
                timer: {
                    serverNow: new Date(serverMs).toISOString(),
                    startedAt: session.created_at ? new Date(session.created_at).toISOString() : null,
                    expiresAt: expiresMs != null ? new Date(expiresMs).toISOString() : null,
                    remainingSeconds,
                    isExpired: expiresMs != null ? serverMs >= expiresMs : false
                },
                rubricTemplate,
                codingProblem,
                currentQuestion,
                questions: questionsRes.rows,
                responses: responsesRes.rows,
                remediationTasks
            });
        } catch (error) {
            next(error);
        }
    });

    // ---------------------------------------------------------
    // DSA Isolated Coding Judge Delegation (Never runs untrusted code in API!)
    // ---------------------------------------------------------

    async function handleSessionCodeAction(req, res, next, submit) {
        try {
            const sessionId = assertUuid(req.params.sessionId, 'session identifier');
            const sessionRes = await dbQuery(
                `SELECT s.id, s.status, s.expires_at, s.coding_problem_id, statement_timestamp() AS server_now,
                        cp.slug AS problem_slug
                 FROM interview_sessions s
                 LEFT JOIN coding_problems cp ON cp.id = s.coding_problem_id
                 WHERE s.id = $1 AND s.user_id = $2
                 LIMIT 1`,
                [sessionId, req.user.userId]
            );
            const session = sessionRes.rows?.[0];
            if (!session) throw new NotFoundError('Interview session');
            if (session.status !== 'in_progress') {
                throw new ConflictError('This interview session is no longer active.');
            }
            if (session.expires_at && new Date(session.server_now).getTime() >= new Date(session.expires_at).getTime()) {
                throw new AppError('Interview time limit has expired. Finalize your session to view feedback.', 409, 'INTERVIEW_TIME_EXPIRED');
            }
            const slug = String(req.body?.slug || session.problem_slug || '').trim();
            const language = String(req.body?.language || 'javascript').trim().toLowerCase();
            const code = String(req.body?.code || '');
            if (!slug || !VALID_LANGUAGES.has(language)) {
                throw new ValidationError('Valid coding problem slug and supported language are required.');
            }
            const judgeResult = await runOrSubmitCode({
                userId: req.user.userId,
                slug,
                language,
                code,
                submit,
                customInput: typeof req.body?.customInput === 'string' ? req.body.customInput : null,
                deps: { query: dbQuery, ...(deps.executeCodeInSandbox ? { executeCodeInSandbox: deps.executeCodeInSandbox } : {}) }
            });
            res.status(submit ? 201 : 200).json(judgeResult);
        } catch (error) {
            next(error);
        }
    }

    router.post('/sessions/:sessionId/code/run', requireRole('student'), (req, res, next) => handleSessionCodeAction(req, res, next, false));
    router.post('/sessions/:sessionId/code/submit', requireRole('student'), (req, res, next) => handleSessionCodeAction(req, res, next, true));

    // ---------------------------------------------------------
    // Transactional Answer Submission (Server Timer + Duplicate Guard + Adaptive Follow-Up)
    // ---------------------------------------------------------

    router.post('/sessions/:sessionId/answer', requireRole('student'), async (req, res, next) => {
        try {
            const sessionId = assertUuid(req.params.sessionId, 'session identifier');
            const questionId = assertUuid(String(req.body?.questionId || ''), 'question identifier');
            const answerText = String(req.body?.answerText || '').trim().slice(0, 12000);
            const codeSubmission = req.body?.codeSubmission ? String(req.body.codeSubmission).slice(0, 40000) : null;
            const codeLanguageRaw = req.body?.codeLanguage ? String(req.body.codeLanguage).trim().toLowerCase() : null;
            const codeLanguage = codeLanguageRaw && VALID_LANGUAGES.has(codeLanguageRaw) ? codeLanguageRaw : null;
            const timeComplexity = req.body?.timeComplexity ? String(req.body.timeComplexity).trim().slice(0, 120) : null;
            const spaceComplexity = req.body?.spaceComplexity ? String(req.body.spaceComplexity).trim().slice(0, 120) : null;
            const codingSubmissionId = req.body?.codingSubmissionId && UUID_RE.test(String(req.body.codingSubmissionId))
                ? String(req.body.codingSubmissionId)
                : null;

            if (!answerText && !codeSubmission) {
                throw new ValidationError('Provide an explanation or code submission before submitting.');
            }
            const storedAnswerText = answerText || 'Submitted code solution for automated evaluation.';

            // Check idempotent replay before calling AI provider
            const replayRes = await dbQuery(
                `SELECT r.*, q.order_index
                 FROM interview_responses r
                 INNER JOIN interview_questions q ON q.id = r.question_id
                 INNER JOIN interview_sessions s ON s.id = r.session_id
                 WHERE r.session_id = $1 AND s.user_id = $2 AND r.question_id = $3
                 LIMIT 1`,
                [sessionId, req.user.userId, questionId]
            );
            if (replayRes.rows?.length) {
                const existing = replayRes.rows[0];
                if (existing.response_text !== storedAnswerText) {
                    throw new AppError('This question already has a different confirmed answer.', 409, 'ANSWER_CONFLICT');
                }
                const nextQ = await dbQuery(
                    `SELECT id, question_text, category, order_index, generation_source, question_type, coding_problem_slug, topic
                     FROM interview_questions WHERE session_id = $1 AND order_index = $2 LIMIT 1`,
                    [sessionId, Number(existing.order_index) + 1]
                );
                return res.json({
                    alreadySaved: true,
                    response: existing,
                    rubricScorecard: existing.rubric_scores,
                    nextQuestion: nextQ.rows?.[0] || null
                });
            }

            const sessionRes = await dbQuery(
                `SELECT s.*, statement_timestamp() AS server_now
                 FROM interview_sessions s
                 WHERE s.id = $1 AND s.user_id = $2
                 LIMIT 1`,
                [sessionId, req.user.userId]
            );
            const session = sessionRes.rows?.[0];
            if (!session) throw new NotFoundError('Interview session');
            if (session.status !== 'in_progress') {
                throw new ConflictError('This interview session is no longer active.');
            }
            if (session.expires_at && new Date(session.server_now).getTime() >= new Date(session.expires_at).getTime()) {
                throw new AppError('Interview time limit has expired. Please finalize to receive feedback.', 409, 'INTERVIEW_TIME_EXPIRED');
            }

            const questionRes = await dbQuery(
                'SELECT * FROM interview_questions WHERE id = $1 AND session_id = $2 LIMIT 1',
                [questionId, sessionId]
            );
            const currentQ = questionRes.rows?.[0];
            if (!currentQ) throw new NotFoundError('Interview question');

            const askedRes = await dbQuery(
                'SELECT question_text FROM interview_questions WHERE session_id = $1 ORDER BY order_index ASC',
                [sessionId]
            );
            const askedQuestions = askedRes.rows.map((r) => r.question_text);
            const nextIndex = Number(currentQ.order_index) + 1;
            const targetCount = Number(session.target_question_count || 5);
            const needFollowUp = nextIndex < targetCount;

            // Load trusted coding judge submission record ONLY from DB scoped to this student!
            let judgeResult = null;
            if (codingSubmissionId) {
                const jRes = await dbQuery(
                    `SELECT id, status, verdict, passed_count, total_count, runtime_ms, language
                     FROM coding_submissions
                     WHERE id = $1 AND user_id = $2
                     LIMIT 1`,
                    [codingSubmissionId, req.user.userId]
                );
                judgeResult = jRes.rows?.[0] || null;
            }

            const rubricTemplate = await loadRubricTemplate(session.interview_type, session.target_role, dbQuery);
            const aiOutcome = await generateRubricAnswerEvaluationAndFollowUp({
                mode: session.interview_type,
                targetRole: session.target_role,
                difficulty: session.difficulty,
                question: currentQ.question_text,
                answerText: storedAnswerText,
                timeComplexity,
                spaceComplexity,
                codingJudgeResult: judgeResult,
                rubricTemplate,
                askedQuestions,
                needFollowUp,
                generateAI
            });

            const rubricScorecard = computeRubricScorecard({
                interviewType: session.interview_type,
                rubricTemplate,
                rawCriteriaScores: aiOutcome.criteriaScores,
                codingJudgeResult: judgeResult,
                answerText: `${storedAnswerText}\n${codeSubmission || ''}\n${timeComplexity || ''} ${spaceComplexity || ''}`,
                questionText: currentQ.question_text,
                source: aiOutcome.source
            });

            const evaluationPayload = {
                score: rubricScorecard.overallScore,
                source: rubricScorecard.source,
                verificationLevel: 'ai_assisted',
                isProctored: false,
                scoreExplanation: aiOutcome.feedback,
                strengths: [...new Set([...(aiOutcome.strengths || []), ...rubricScorecard.strengths])].slice(0, 8),
                missingConcepts: [...new Set([...(aiOutcome.weakAreas || []), ...rubricScorecard.weaknesses])].slice(0, 8),
                improvementAdvice: aiOutcome.improvementAdvice || [],
                rubric: rubricScorecard,
                judgeVerdict: judgeResult ? {
                    id: judgeResult.id,
                    verdict: judgeResult.verdict || judgeResult.status,
                    passedCount: judgeResult.passed_count,
                    totalCount: judgeResult.total_count,
                    runtimeMs: judgeResult.runtime_ms
                } : null,
                disclaimer: rubricScorecard.confidenceNote
            };

            const client = await getClient();
            let savedResponse;
            let savedNextQuestion = null;
            try {
                await client.query('BEGIN');
                const lockRes = await client.query(
                    `SELECT status, expires_at, statement_timestamp() AS server_now
                     FROM interview_sessions WHERE id = $1 AND user_id = $2 FOR UPDATE`,
                    [sessionId, req.user.userId]
                );
                const locked = lockRes.rows[0];
                if (!locked || locked.status !== 'in_progress') {
                    throw new ConflictError('Interview session is no longer active.');
                }
                if (locked.expires_at && new Date(locked.server_now).getTime() >= new Date(locked.expires_at).getTime()) {
                    throw new AppError('Interview time limit has expired. Please finalize your session.', 409, 'INTERVIEW_TIME_EXPIRED');
                }
                const dupCheck = await client.query(
                    'SELECT id, response_text FROM interview_responses WHERE session_id = $1 AND question_id = $2 LIMIT 1',
                    [sessionId, questionId]
                );
                if (dupCheck.rows.length) {
                    if (dupCheck.rows[0].response_text !== storedAnswerText) {
                        throw new AppError('This question already has a different confirmed answer.', 409, 'ANSWER_CONFLICT');
                    }
                    await client.query('COMMIT');
                    const qAgain = await dbQuery('SELECT * FROM interview_questions WHERE session_id = $1 AND order_index = $2 LIMIT 1', [sessionId, nextIndex]);
                    return res.json({ alreadySaved: true, response: dupCheck.rows[0], rubricScorecard, nextQuestion: qAgain.rows?.[0] || null });
                }

                const insRes = await client.query(
                    `INSERT INTO interview_responses
                        (session_id, question_id, response_text, feedback, score, weak_skills,
                         evaluation, rubric_scores, code_submission, code_language, coding_submission_id,
                         time_complexity, space_complexity, generation_source, follow_up_parent_id)
                     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, $14, $15)
                     RETURNING *`,
                    [
                        sessionId,
                        questionId,
                        storedAnswerText,
                        aiOutcome.feedback,
                        rubricScorecard.overallScore,
                        JSON.stringify(rubricScorecard.weaknesses),
                        JSON.stringify(evaluationPayload),
                        JSON.stringify(rubricScorecard),
                        codeSubmission,
                        codeLanguage,
                        judgeResult?.id || null,
                        timeComplexity,
                        spaceComplexity,
                        rubricScorecard.source,
                        currentQ.order_index > 0 ? currentQ.id : null
                    ]
                );
                savedResponse = insRes.rows[0];

                if (needFollowUp && aiOutcome.nextQuestion) {
                    const nextRes = await client.query(
                        `INSERT INTO interview_questions
                            (session_id, question_text, category, order_index, generation_source, question_type, topic)
                         VALUES ($1, $2, $3, $4, $5, 'follow_up', $6)
                         RETURNING id, question_text, category, order_index, generation_source, question_type, topic`,
                        [
                            sessionId,
                            aiOutcome.nextQuestion.question,
                            `${session.interview_type} · ${aiOutcome.nextQuestion.topic} · ${session.difficulty}`,
                            nextIndex,
                            aiOutcome.nextQuestion.generationSource,
                            aiOutcome.nextQuestion.topic
                        ]
                    );
                    savedNextQuestion = nextRes.rows[0];
                }
                await client.query('COMMIT');
            } catch (err) {
                await client.query('ROLLBACK');
                throw err;
            } finally {
                client.release();
            }

            return res.json({
                alreadySaved: false,
                response: savedResponse,
                rubricScorecard,
                evaluation: evaluationPayload,
                nextQuestion: savedNextQuestion,
                isReadyForFinalize: !savedNextQuestion,
                progressPct: Math.min(100, Math.round((nextIndex / targetCount) * 100))
            });
        } catch (error) {
            return next(error);
        }
    });

    // ---------------------------------------------------------
    // Transactional Finalization + Rubric Aggregation + Direct Roadmap Remediation Loop
    // ---------------------------------------------------------

    router.post('/sessions/:sessionId/finalize', requireRole('student'), async (req, res, next) => {
        try {
            const sessionId = assertUuid(req.params.sessionId, 'session identifier');
            const reason = req.body?.reason === 'TIME_LIMIT' ? 'TIME_LIMIT' : null;
            const thresholdPct = Number.isFinite(Number(req.body?.remediationThresholdPct))
                ? Math.max(10, Math.min(95, Number(req.body.remediationThresholdPct)))
                : DEFAULT_REMEDIATION_THRESHOLD_PCT;

            const client = await getClient();
            let report;
            let remediationResult = { thresholdPct, weakCriteriaCount: 0, createdTasks: [], skippedDuplicates: [] };
            let targetRole = '';
            let interviewType = '';
            let alreadyCompleted = false;

            try {
                await client.query('BEGIN');
                const sessRes = await client.query(
                    'SELECT * FROM interview_sessions WHERE id = $1 AND user_id = $2 FOR UPDATE',
                    [sessionId, req.user.userId]
                );
                const session = sessRes.rows[0];
                if (!session) throw new NotFoundError('Interview session');
                targetRole = session.target_role;
                interviewType = session.interview_type;

                if (session.status === 'completed' && session.evaluation_report) {
                    alreadyCompleted = true;
                    report = session.evaluation_report;
                    await client.query('COMMIT');
                } else {
                    const txQuery = (text, params) => client.query(text, params);
                    const respRes = await client.query(
                        `SELECT r.*, q.question_text, q.topic, q.order_index
                         FROM interview_responses r
                         INNER JOIN interview_questions q ON q.id = r.question_id
                         WHERE r.session_id = $1
                         ORDER BY q.order_index ASC`,
                        [sessionId]
                    );
                    const responseRows = respRes.rows;
                    if (responseRows.length === 0 && reason !== 'TIME_LIMIT') {
                        throw new AppError('Submit at least one answer before finalizing the interview.', 409, 'INTERVIEW_INCOMPLETE');
                    }

                    const rubricTemplate = await loadRubricTemplate(session.interview_type, session.target_role, txQuery);
                    const sessionRubric = aggregateSessionRubric({
                        interviewType: session.interview_type,
                        rubricTemplate,
                        responseRows
                    });

                    const summary = responseRows.length === 0
                        ? 'Interview ended when time expired before any answers were recorded. No proficiency score is inferred.'
                        : `${session.interview_type} practice session for ${session.target_role} completed (${responseRows.length} answer(s) evaluated). Weighted score: ${sessionRubric.overallScore}/100. ${sessionRubric.weaknesses.length ? `Focus areas below ${thresholdPct}%: ${sessionRubric.weaknesses.join(', ')}.` : 'All evaluated criteria met the target threshold.'}`;

                    remediationResult = responseRows.length > 0
                        ? await optionalInterviewEnrichment(
                            client,
                            'interview_remediation',
                            () => generateRemediationTasksFromInterview({
                                studentId: req.user.userId,
                                sessionId,
                                interviewType: session.interview_type,
                                targetRole: session.target_role,
                                rubricScorecard: sessionRubric,
                                thresholdPct,
                                dbQuery: txQuery
                            }),
                            { thresholdPct, weakCriteriaCount: sessionRubric.weaknesses.length, createdTasks: [], skippedDuplicates: [] }
                        )
                        : { thresholdPct, weakCriteriaCount: 0, createdTasks: [], skippedDuplicates: [] };

                    const roadmapImpact = responseRows.length > 0 && sessionRubric.weaknesses.length
                        ? await optionalInterviewEnrichment(
                            client,
                            'interview_roadmap',
                            async () => ({ refreshed: true, ...await refreshAdaptiveRoadmapForStudent(req.user.userId, 'system', client) }),
                            { refreshed: false, reason: 'Roadmap refresh unavailable.' }
                        )
                        : { refreshed: false, reason: responseRows.length === 0 ? 'No answers submitted before timeout.' : 'No weak criteria below threshold.' };

                    report = {
                        sessionId,
                        overallScore: sessionRubric.overallScore,
                        aiGenerated: sessionRubric.source === 'ai',
                        generationSource: sessionRubric.source,
                        verificationLevel: 'ai_assisted',
                        isProctored: false,
                        feedbackSummary: summary,
                        strengths: sessionRubric.strengths,
                        weakAreas: sessionRubric.weaknesses,
                        technicalSkillsToImprove: sessionRubric.weaknesses,
                        rubricBreakdown: sessionRubric,
                        remediationTasksCreated: remediationResult.createdTasks.length,
                        remediationThresholdPct: thresholdPct,
                        roadmapImpact,
                        timedOut: reason === 'TIME_LIMIT',
                        scoreDisclaimer: 'AI-assisted practice assessment — NOT formally proctored, human-certified, or a hiring decision.',
                        responses: responseRows
                    };

                    await client.query(
                        `UPDATE interview_sessions
                         SET status = 'completed',
                             overall_score = $1,
                             feedback_summary = $2,
                             weak_skills = $3::jsonb,
                             evaluation_report = $4::jsonb,
                             rubric_version = $5,
                             rubric_breakdown = $6::jsonb,
                             dsa_score = $7,
                             system_design_score = $8,
                             code_efficiency_score = $9,
                             tradeoff_score = $10,
                             communication_score = $11,
                             assessment_verification_level = 'ai_assisted',
                             is_proctored = FALSE,
                             termination_reason = COALESCE($12, termination_reason),
                             ended_at = COALESCE(ended_at, NOW()),
                             updated_at = NOW()
                         WHERE id = $13 AND user_id = $14`,
                        [
                            sessionRubric.overallScore,
                            summary,
                            JSON.stringify(sessionRubric.weaknesses),
                            JSON.stringify(report),
                            sessionRubric.rubricVersion,
                            JSON.stringify(sessionRubric),
                            sessionRubric.rollups.dsaScore,
                            sessionRubric.rollups.systemDesignScore,
                            sessionRubric.rollups.codeEfficiencyScore,
                            sessionRubric.rollups.tradeoffScore,
                            sessionRubric.rollups.communicationScore,
                            reason,
                            sessionId,
                            req.user.userId
                        ]
                    );

                    await client.query('COMMIT');
                }
            } catch (err) {
                await client.query('ROLLBACK');
                throw err;
            } finally {
                client.release();
            }

            if (!alreadyCompleted) {
                logAudit({
                    userId: req.user.userId,
                    userRole: 'student',
                    action: 'UPDATE',
                    entityType: 'interview_session_finalized',
                    entityId: sessionId,
                    details: { interviewType, targetRole, overallScore: report.overallScore, remediationCreated: remediationResult.createdTasks.length }
                });
                dispatchPlacementNotification({
                    userId: req.user.userId,
                    title: `Interview Report Ready: ${interviewType}`,
                    message: `Your ${targetRole} mock interview scored ${report.overallScore}/100.${remediationResult.createdTasks.length ? ` ${remediationResult.createdTasks.length} targeted 60-min remediation task(s) added to your action queue.` : ''}`,
                    link: '/student/interview',
                    category: 'interviews',
                    eventType: 'interview_evaluated',
                    metadata: { sessionId }
                });
            }

            const tasks = await listStudentRemediationTasks(req.user.userId, { sessionId }, dbQuery).catch(() => []);
            return res.json({ alreadyCompleted, report, remediation: remediationResult, remediationTasks: tasks });
        } catch (error) {
            return next(error);
        }
    });

    return router;
}

export const interviewEngineRouter = createInterviewEngineRouter();
export default interviewEngineRouter;
