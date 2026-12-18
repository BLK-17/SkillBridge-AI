import { EventEmitter } from 'node:events';
import { query as defaultQuery } from '../db.js';
import { generateAI as defaultGenerateAI } from '../ai/provider.js';
import { getLanguageSpec } from './languageRegistry.js';
import { CANONICAL_CONTESTS, CANONICAL_PROBLEMS } from './problemSeed.js';
import { executeCodeInSandboxAsync, sanitizeResultForStudent } from './codeExecutor.js';

export const submissionEvents = new EventEmitter();
submissionEvents.setMaxListeners(100);
const activeProgressMap = new Map();

export async function ensureCodingSeeded(dbQuery = defaultQuery) {
    for (const p of CANONICAL_PROBLEMS) {
        const publicCases = (p.testCases || []).filter((t) => !t.hidden);
        const inserted = await dbQuery(
            `INSERT INTO coding_problems
             (slug, title, difficulty, category, description, constraints, languages, starter_code, test_cases, points,
              version, topic_tags, input_format, output_format, sample_explanation, time_limit_ms, memory_limit_mb,
              entry_function, checker_mode, reference_solution, published, sql_schema, hints, editorial, companies, driver_code, problem_order)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10,
                     1, $11::jsonb, $12, $13, $14, $15, $16, $17, $18, $19::jsonb, TRUE, $20, $21::jsonb, $22::jsonb, $23::jsonb, $24::jsonb, $25)
             ON CONFLICT (slug) DO UPDATE SET
               languages = EXCLUDED.languages,
               starter_code = EXCLUDED.starter_code,
               test_cases = EXCLUDED.test_cases,
               topic_tags = EXCLUDED.topic_tags,
               input_format = EXCLUDED.input_format,
               output_format = EXCLUDED.output_format,
               sample_explanation = EXCLUDED.sample_explanation,
               time_limit_ms = EXCLUDED.time_limit_ms,
               memory_limit_mb = EXCLUDED.memory_limit_mb,
               entry_function = EXCLUDED.entry_function,
               checker_mode = EXCLUDED.checker_mode,
               reference_solution = EXCLUDED.reference_solution,
               sql_schema = EXCLUDED.sql_schema,
               hints = EXCLUDED.hints,
               editorial = EXCLUDED.editorial,
               companies = EXCLUDED.companies,
               driver_code = EXCLUDED.driver_code,
               problem_order = EXCLUDED.problem_order
             RETURNING id, version`,
            [
                p.slug,
                p.title,
                p.difficulty,
                p.category,
                p.description,
                p.constraints,
                JSON.stringify(p.languages),
                JSON.stringify(p.starterCode),
                JSON.stringify(publicCases),
                p.points,
                JSON.stringify(p.topicTags || []),
                p.inputFormat || null,
                p.outputFormat || null,
                p.sampleExplanation || null,
                p.timeLimitMs || 1500,
                p.memoryLimitMb || 64,
                p.entryFunction || 'solution',
                p.checkerMode || 'exact',
                JSON.stringify(p.referenceSolution || {}),
                p.sqlSchema || null,
                JSON.stringify(p.hints || []),
                JSON.stringify(p.editorial || {}),
                JSON.stringify(p.companies || []),
                JSON.stringify(p.driverCode || {}),
                p.order || 100
            ]
        );

        const probId = inserted?.rows?.[0]?.id;
        const probVersion = inserted?.rows?.[0]?.version || 1;
        if (probId) {
            for (let idx = 0; idx < p.testCases.length; idx += 1) {
                const tc = p.testCases[idx];
                await dbQuery(
                    `INSERT INTO coding_problem_test_cases
                     (problem_id, problem_version, case_index, is_hidden, category, is_mandatory, weight, seed, input_data, expected_output, sql_setup, published)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, TRUE)
                     ON CONFLICT (problem_id, problem_version, case_index) DO UPDATE SET
                       is_hidden = EXCLUDED.is_hidden,
                       category = EXCLUDED.category,
                       is_mandatory = EXCLUDED.is_mandatory,
                       weight = EXCLUDED.weight,
                       seed = EXCLUDED.seed,
                       input_data = EXCLUDED.input_data,
                       expected_output = EXCLUDED.expected_output,
                       sql_setup = EXCLUDED.sql_setup,
                       published = TRUE`,
                    [
                        probId,
                        probVersion,
                        idx + 1,
                        Boolean(tc.hidden),
                        tc.category || (tc.hidden ? 'private' : 'sample'),
                        tc.mandatory !== false,
                        Number(tc.weight || 1),
                        tc.seed ?? null,
                        JSON.stringify(tc.args || []),
                        JSON.stringify(tc.expected !== undefined ? tc.expected : null),
                        tc.sqlSetup || null
                    ]
                ).catch(() => {});
            }
        }
    }

    for (const c of CANONICAL_CONTESTS) {
        await dbQuery(
            `INSERT INTO coding_contests (slug, title, description, difficulty, duration_minutes, problem_slugs)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb)
             ON CONFLICT (slug) DO NOTHING`,
            [c.slug, c.title, c.description, c.difficulty, c.durationMinutes, JSON.stringify(c.problemSlugs)]
        );
    }
}

export function findCanonicalProblem(slug) {
    return CANONICAL_PROBLEMS.find((p) => p.slug === slug) || null;
}

export async function listProblems(userId, dbQuery = defaultQuery, filters = {}) {
    await ensureCodingSeeded(dbQuery).catch(() => {});
    const [problemsRes, solvedRes, statsRes] = await Promise.all([
        dbQuery(
            `SELECT id, slug, title, difficulty, category, points, version, topic_tags, languages, time_limit_ms, memory_limit_mb, problem_order
             FROM coding_problems
             WHERE COALESCE(published, TRUE) = TRUE
             ORDER BY COALESCE(problem_order, 100) ASC, points ASC, title ASC`
        ).catch(() => ({ rows: [] })),
        dbQuery(
            `SELECT DISTINCT problem_id FROM coding_submissions WHERE user_id = $1 AND status = 'accepted'`,
            [userId]
        ).catch(() => ({ rows: [] })),
        dbQuery(
            `SELECT problem_id,
                    COUNT(*)::int AS total_attempts,
                    COUNT(*) FILTER (WHERE status = 'accepted')::int AS accepted_attempts
             FROM coding_submissions
             GROUP BY problem_id`
        ).catch(() => ({ rows: [] }))
    ]);

    const solvedIds = new Set(solvedRes.rows.map((r) => r.problem_id));
    const statsByProb = new Map(statsRes.rows.map((r) => [r.problem_id, r]));

    let rows = problemsRes.rows.length
        ? problemsRes.rows.map((row) => {
            const st = statsByProb.get(row.id);
            const totalAttempts = Number(st?.total_attempts || 0);
            const acceptedAttempts = Number(st?.accepted_attempts || 0);
            return {
                id: row.id,
                slug: row.slug,
                title: row.title,
                difficulty: row.difficulty,
                category: row.category,
                points: row.points,
                version: row.version || 1,
                topicTags: row.topic_tags || [],
                languages: row.languages || ['javascript', 'python'],
                timeLimitMs: row.time_limit_ms || 1500,
                memoryLimitMb: row.memory_limit_mb || 64,
                totalAttempts,
                acceptanceRate: totalAttempts > 0 ? Math.round((acceptedAttempts / totalAttempts) * 100) : null,
                solved: solvedIds.has(row.id)
            };
        })
        : CANONICAL_PROBLEMS.map((p) => ({
            id: p.slug,
            slug: p.slug,
            title: p.title,
            difficulty: p.difficulty,
            category: p.category,
            points: p.points,
            version: 1,
            topicTags: p.topicTags || [],
            languages: p.languages,
            timeLimitMs: p.timeLimitMs || 1500,
            memoryLimitMb: p.memoryLimitMb || 64,
            totalAttempts: 0,
            acceptanceRate: null,
            solved: false
        }));

    if (filters.difficulty) {
        const diff = String(filters.difficulty).toLowerCase();
        rows = rows.filter((p) => String(p.difficulty).toLowerCase() === diff);
    }
    if (filters.language) {
        const lang = String(filters.language).toLowerCase();
        rows = rows.filter((p) => Array.isArray(p.languages) && p.languages.includes(lang));
    }
    if (filters.search) {
        const q = String(filters.search).toLowerCase();
        rows = rows.filter((p) => p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));
    }
    return rows;
}

export async function getProblemDetail(slug, dbQuery = defaultQuery, userId = null) {
    await ensureCodingSeeded(dbQuery).catch(() => {});
    const canonical = findCanonicalProblem(slug);
    const dbRes = await dbQuery(
        `SELECT id, slug, title, difficulty, category, description, constraints, languages, starter_code, test_cases,
                points, version, topic_tags, input_format, output_format, sample_explanation, time_limit_ms,
                memory_limit_mb, entry_function, checker_mode, published, sql_schema, hints, editorial, companies
         FROM coding_problems
         WHERE slug = $1 AND COALESCE(published, TRUE) = TRUE
         LIMIT 1`,
        [slug]
    ).catch(() => ({ rows: [] }));
    const row = dbRes.rows[0];
    if (!row && !canonical) return null;

    let sampleTests = [];
    let totalTestCount = 0;
    let solved = false;
    if (row?.id) {
        const [tcRes, solvedCheck] = await Promise.all([
            dbQuery(
                `SELECT case_index, is_hidden, input_data, expected_output, sql_setup
                 FROM coding_problem_test_cases
                 WHERE problem_id = $1 AND problem_version = $2 AND published = TRUE
                 ORDER BY case_index ASC`,
                [row.id, row.version || 1]
            ).catch(() => ({ rows: [] })),
            userId
                ? dbQuery(
                    `SELECT 1 FROM coding_submissions WHERE problem_id = $1 AND user_id = $2 AND status = 'accepted' LIMIT 1`,
                    [row.id, userId]
                ).catch(() => ({ rows: [] }))
                : Promise.resolve({ rows: [] })
        ]);

        solved = solvedCheck.rows.length > 0;
        if (tcRes.rows.length) {
            totalTestCount = tcRes.rows.length;
            sampleTests = tcRes.rows
                .filter((t) => !t.is_hidden)
                .map((t) => ({
                    index: t.case_index,
                    args: t.input_data || [],
                    expected: t.expected_output,
                    sqlSetup: t.sql_setup || undefined
                }));
        }
    }

    if (!sampleTests.length && canonical) {
        sampleTests = (canonical.testCases || []).filter((t) => !t.hidden).map((t, i) => ({
            index: i + 1,
            args: t.args,
            expected: t.expected,
            sqlSetup: t.sqlSetup
        }));
        totalTestCount = (canonical.testCases || []).length;
    }

    // Never return referenceSolution, private test counts, or hidden flags to students.
    const rawEditorial = row?.editorial && Object.keys(row.editorial).length ? row.editorial : (canonical?.editorial || {});
    return {
        id: row?.id || canonical.slug,
        slug: row?.slug || canonical.slug,
        title: row?.title || canonical.title,
        difficulty: row?.difficulty || canonical.difficulty,
        category: row?.category || canonical.category,
        topicTags: row?.topic_tags || canonical?.topicTags || [],
        companies: row?.companies || canonical?.companies || [],
        description: row?.description || canonical.description,
        inputFormat: row?.input_format || canonical?.inputFormat || null,
        outputFormat: row?.output_format || canonical?.outputFormat || null,
        constraints: row?.constraints || canonical.constraints,
        sampleExplanation: row?.sample_explanation || canonical?.sampleExplanation || null,
        hints: Array.isArray(row?.hints) && row.hints.length ? row.hints : (canonical?.hints || []),
        editorial: solved ? rawEditorial : { locked: true, message: 'Complete an Accepted submission to unlock editorial complexity & walkthrough.' },
        solved,
        languages: row?.languages || canonical.languages,
        starterCode: row?.starter_code || canonical.starterCode,
        points: row?.points || canonical.points,
        version: row?.version || 1,
        timeLimitMs: row?.time_limit_ms || canonical?.timeLimitMs || 1500,
        memoryLimitMb: row?.memory_limit_mb || canonical?.memoryLimitMb || 64,
        checkerMode: row?.checker_mode || canonical?.checkerMode || 'exact',
        entryFunction: row?.entry_function || canonical?.entryFunction || 'solution',
        totalEvaluationCases: totalTestCount || sampleTests.length,
        sampleTests
    };
}

async function resolveExecutionProblemContext(slug, dbQuery) {
    const canonical = findCanonicalProblem(slug);
    const probRes = await dbQuery('SELECT * FROM coding_problems WHERE slug = $1 LIMIT 1', [slug]).catch(() => ({ rows: [] }));
    const row = probRes.rows[0];
    if (!row && !canonical) return null;

    let allCases = [];
    if (row?.id) {
        const tcRes = await dbQuery(
            `SELECT id, case_index, is_hidden, category, is_mandatory, weight, input_data, expected_output, sql_setup
             FROM coding_problem_test_cases
             WHERE problem_id = $1 AND problem_version = $2 AND published = TRUE
             ORDER BY case_index ASC`,
            [row.id, row.version || 1]
        ).catch(() => ({ rows: [] }));
        if (tcRes.rows.length) {
            allCases = tcRes.rows.map((tc) => ({
                id: tc.id,
                index: tc.case_index,
                hidden: Boolean(tc.is_hidden),
                category: tc.category || 'edge',
                mandatory: tc.is_mandatory !== false,
                weight: Number(tc.weight || 1),
                args: tc.input_data || [],
                expected: tc.expected_output,
                sqlSetup: tc.sql_setup || null
            }));
        }
    }

    if (!allCases.length && canonical) {
        allCases = canonical.testCases.map((tc, idx) => ({
            id: `${canonical.slug}-v1-${idx + 1}`,
            index: idx + 1,
            hidden: Boolean(tc.hidden),
            category: tc.category || (tc.hidden ? 'private' : 'sample'),
            mandatory: tc.mandatory !== false,
            weight: Number(tc.weight || 1),
            args: tc.args || [],
            expected: tc.expected,
            sqlSetup: tc.sqlSetup || null
        }));
    }

    return {
        problemId: row?.id || null,
        slug: row?.slug || canonical.slug,
        version: row?.version || 1,
        points: row?.points || canonical?.points || 100,
        entryFunction: row?.entry_function || canonical?.entryFunction || 'solution',
        timeLimitMs: row?.time_limit_ms || canonical?.timeLimitMs || 1500,
        memoryLimitMb: row?.memory_limit_mb || canonical?.memoryLimitMb || 64,
        checkerMode: row?.checker_mode || canonical?.checkerMode || 'exact',
        sqlSchema: row?.sql_schema || canonical?.sqlSchema || '',
        driverCode: row?.driver_code || canonical?.driverCode || {},
        allCases
    };
}

function broadcastSubmissionProgress(submissionId, payload) {
    if (!submissionId) return;
    activeProgressMap.set(submissionId, { ...payload, submissionId, updatedAt: new Date().toISOString() });
    submissionEvents.emit(`sub:${submissionId}`, { ...payload, submissionId });
}

export function getSubmissionSnapshot(submissionId) {
    return activeProgressMap.get(submissionId) || null;
}

async function computeEarnedPoints(userId, problemId, defaultPoints, status, dbQuery) {
    if (status !== 'accepted') return 0;
    if (!problemId) return Number(defaultPoints || 100);
    const priorRes = await dbQuery(
        `SELECT COALESCE(MAX(points_earned), 0)::int AS max_points FROM coding_submissions WHERE user_id = $1 AND problem_id = $2`,
        [userId, problemId]
    ).catch(() => ({ rows: [{ max_points: 0 }] }));
    const prevMax = Number(priorRes.rows?.[0]?.max_points || 0);
    return Math.max(0, Number(defaultPoints) - prevMax);
}

export async function runOrSubmitCode({
    userId,
    slug,
    language,
    code,
    submit = false,
    asyncMode = false,
    customInput = null,
    deps = {}
}) {
    const dbQuery = deps.query || defaultQuery;
    const executor = deps.executeCodeInSandbox || ((opts) => executeCodeInSandboxAsync(opts));

    const ctx = await resolveExecutionProblemContext(slug, dbQuery);
    if (!ctx) {
        const err = new Error('Coding problem not found.');
        err.statusCode = 404;
        throw err;
    }

    const activeCases = submit
        ? ctx.allCases.filter((tc) => tc.mandatory !== false)
        : ctx.allCases.filter((tc) => !tc.hidden);
    const langSpec = getLanguageSpec(language);
    const totalCount = activeCases.length;

    if (!submit) {
        const rawExec = await Promise.resolve(executor({
            slug: ctx.slug,
            language,
            code,
            entryFunction: ctx.entryFunction,
            testCases: activeCases,
            timeLimitMs: ctx.timeLimitMs,
            memoryLimitMb: ctx.memoryLimitMb,
            checkerMode: ctx.checkerMode,
            sqlSchema: ctx.sqlSchema,
            driverCode: ctx.driverCode,
            customInput
        }));
        const execution = sanitizeResultForStudent(rawExec, { mode: 'run' });
        return {
            mode: 'run',
            slug: ctx.slug,
            language,
            runtimeVersion: rawExec.runtimeVersion || langSpec?.version || null,
            problemVersion: ctx.version,
            ...execution
        };
    }

    // Async background submission creation: immediately persist real queued row & process asynchronously.
    if (asyncMode) {
        if (!ctx.problemId) {
            const err = new Error('Problem persistence record required for asynchronous queue submission.');
            err.statusCode = 500;
            throw err;
        }
        const queuedRes = await dbQuery(
            `INSERT INTO coding_submissions
             (user_id, problem_id, language, code, status, verdict, passed_count, executed_count, total_count,
              progress_pct, runtime_ms, memory_kb, weighted_score, problem_version, runtime_version, points_earned, test_results)
             VALUES ($1, $2, $3, $4, 'queued', 'queued', 0, 0, $5, 0, 0, 0, 0, $6, $7, 0, '[]'::jsonb)
             RETURNING id, status, verdict, passed_count, executed_count, total_count, progress_pct, runtime_ms, memory_kb, runtime_version, problem_version, points_earned, created_at`,
            [userId, ctx.problemId, language, code, totalCount, ctx.version, langSpec?.version || null]
        );
        const subRow = queuedRes.rows[0];
        const submissionId = subRow.id;
        broadcastSubmissionProgress(submissionId, {
            status: 'queued',
            verdict: 'queued',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 0,
            runtimeMs: 0,
            memoryKb: 0,
            runtimeVersion: langSpec?.version || null,
            slug: ctx.slug,
            language
        });

        setImmediate(async () => {
            let dbSyncChain = Promise.resolve();
            const enqueueDbUpdate = (fn) => {
                dbSyncChain = dbSyncChain.then(fn).catch(() => {});
                return dbSyncChain;
            };
            try {
                const rawExec = await Promise.resolve(executor({
                    slug: ctx.slug,
                    language,
                    code,
                    entryFunction: ctx.entryFunction,
                    testCases: activeCases,
                    timeLimitMs: ctx.timeLimitMs,
                    memoryLimitMb: ctx.memoryLimitMb,
                    checkerMode: ctx.checkerMode,
                    sqlSchema: ctx.sqlSchema,
                    driverCode: ctx.driverCode,
                    onStage: (stage) => {
                        const stPayload = {
                            status: stage,
                            verdict: stage,
                            passedCount: 0,
                            executedCount: 0,
                            totalCount,
                            progressPct: stage === 'compiling' ? 5 : 10,
                            runtimeVersion: langSpec?.version || null,
                            slug: ctx.slug,
                            language
                        };
                        broadcastSubmissionProgress(submissionId, stPayload);
                        enqueueDbUpdate(() => dbQuery(
                            `UPDATE coding_submissions
                             SET status = $1, verdict = $2, progress_pct = $3, updated_at = NOW()
                             WHERE id = $4 AND status IN ('queued', 'processing', 'compiling', 'running')`,
                            [stage, stage, stPayload.progressPct, submissionId]
                        ));
                    },
                    onProgress: (prog) => {
                        const pct = Math.min(99, Math.round((prog.executedCount / Math.max(1, totalCount)) * 100));
                        broadcastSubmissionProgress(submissionId, {
                            status: 'running',
                            verdict: 'running',
                            passedCount: prog.passedCount,
                            executedCount: prog.executedCount,
                            totalCount,
                            progressPct: pct,
                            runtimeVersion: langSpec?.version || null,
                            slug: ctx.slug,
                            language
                        });
                        enqueueDbUpdate(() => dbQuery(
                            `UPDATE coding_submissions
                             SET status = 'running', verdict = 'running', passed_count = $1, executed_count = $2, progress_pct = $3, updated_at = NOW()
                             WHERE id = $4 AND status IN ('queued', 'processing', 'compiling', 'running')`,
                            [prog.passedCount, prog.executedCount, pct, submissionId]
                        ));
                    }
                }));

                await dbSyncChain;
                const execution = sanitizeResultForStudent(rawExec, { mode: 'submit' });
                const earned = await computeEarnedPoints(userId, ctx.problemId, ctx.points, execution.status, dbQuery);
                await dbQuery(
                    `UPDATE coding_submissions
                     SET status = $1, verdict = $2, passed_count = $3, executed_count = $4, total_count = $5,
                         progress_pct = 100, runtime_ms = $6, memory_kb = $7, weighted_score = $8,
                         compile_output = $9, points_earned = $10, updated_at = NOW()
                     WHERE id = $11`,
                    [
                        execution.status,
                        execution.verdict,
                        execution.passedCount,
                        execution.executedCount,
                        execution.totalCount,
                        execution.runtimeMs || 0,
                        execution.memoryKb || 0,
                        execution.weightedScore || 0,
                        execution.error || null,
                        earned,
                        submissionId
                    ]
                );
                broadcastSubmissionProgress(submissionId, {
                    ...execution,
                    pointsEarned: earned,
                    progressPct: 100,
                    slug: ctx.slug,
                    language,
                    terminal: true
                });
                setTimeout(() => activeProgressMap.delete(submissionId), 120000).unref?.();
            } catch (err) {
                await dbQuery(
                    `UPDATE coding_submissions SET status = 'internal_judge_error', verdict = 'internal_judge_error', progress_pct = 100, compile_output = $1, updated_at = NOW() WHERE id = $2`,
                    [String(err?.message || 'Judge failure').slice(0, 300), submissionId]
                ).catch(() => {});
                broadcastSubmissionProgress(submissionId, {
                    status: 'internal_judge_error',
                    verdict: 'internal_judge_error',
                    passedCount: 0,
                    executedCount: 0,
                    totalCount,
                    progressPct: 100,
                    error: 'Internal judge error',
                    terminal: true
                });
            }
        });

        return {
            mode: 'submit',
            async: true,
            submissionId,
            submission: { ...subRow, slug: ctx.slug, language },
            status: 'queued',
            verdict: 'queued',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 0,
            runtimeVersion: langSpec?.version || null
        };
    }

    // Synchronous execution path (used by direct REST callers & existing integration checks).
    const rawExec = await Promise.resolve(executor({
        slug: ctx.slug,
        language,
        code,
        entryFunction: ctx.entryFunction,
        testCases: activeCases,
        timeLimitMs: ctx.timeLimitMs,
        memoryLimitMb: ctx.memoryLimitMb,
        checkerMode: ctx.checkerMode,
        sqlSchema: ctx.sqlSchema,
        driverCode: ctx.driverCode
    }));

    const execution = sanitizeResultForStudent(rawExec, { mode: 'submit' });
    const pointsEarned = await computeEarnedPoints(userId, ctx.problemId, ctx.points, execution.status, dbQuery);

    let submission = {
        slug: ctx.slug,
        language,
        status: execution.status,
        verdict: execution.verdict,
        passed_count: execution.passedCount,
        executed_count: execution.executedCount,
        total_count: execution.totalCount,
        progress_pct: 100,
        runtime_ms: execution.runtimeMs,
        memory_kb: execution.memoryKb || 0,
        weighted_score: execution.weightedScore || 0,
        problem_version: ctx.version,
        runtime_version: execution.runtimeVersion || langSpec?.version || null,
        queue_wait_ms: execution.queueWaitMs || 0,
        points_earned: pointsEarned
    };

    if (ctx.problemId) {
        const saved = await dbQuery(
            `INSERT INTO coding_submissions
             (user_id, problem_id, language, code, status, verdict, passed_count, executed_count, total_count,
              progress_pct, runtime_ms, memory_kb, weighted_score, problem_version, queue_wait_ms, runtime_version,
              compile_output, points_earned, test_results)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 100, $10, $11, $12, $13, $14, $15, $16, $17, '[]'::jsonb)
             RETURNING id, status, verdict, passed_count, executed_count, total_count, progress_pct, runtime_ms, memory_kb,
                       weighted_score, problem_version, queue_wait_ms, runtime_version, points_earned, created_at`,
            [
                userId,
                ctx.problemId,
                language,
                code,
                execution.status,
                execution.verdict,
                execution.passedCount,
                execution.executedCount,
                execution.totalCount,
                execution.runtimeMs || 0,
                execution.memoryKb || 0,
                execution.weightedScore || 0,
                ctx.version,
                execution.queueWaitMs || 0,
                execution.runtimeVersion || langSpec?.version || null,
                execution.error || null,
                pointsEarned
            ]
        );
        submission = { ...submission, ...saved.rows[0] };
    }

    return {
        mode: 'submit',
        submissionId: submission.id || null,
        submission,
        problemVersion: ctx.version,
        pointsEarned,
        ...execution
    };
}

export async function getSubmissionStatusForUser(submissionId, userId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT cs.id, cs.user_id, cp.slug, cp.title, cs.language, cs.code, cs.status, cs.verdict,
                cs.passed_count, cs.executed_count, cs.total_count, cs.progress_pct, cs.runtime_ms,
                cs.memory_kb, cs.weighted_score, cs.problem_version, cs.runtime_version,
                cs.compile_output AS error, cs.points_earned, cs.created_at, cs.updated_at
         FROM coding_submissions cs
         INNER JOIN coding_problems cp ON cp.id = cs.problem_id
         WHERE cs.id = $1 AND cs.user_id = $2
         LIMIT 1`,
        [submissionId, userId]
    );
    const row = res.rows[0];
    if (!row) return null;

    const mem = getSubmissionSnapshot(submissionId);
    const dbTerminal = ['accepted', 'wrong_answer', 'compilation_error', 'runtime_error', 'time_limit_exceeded', 'memory_limit_exceeded', 'output_limit_exceeded', 'presentation_error', 'internal_judge_error', 'infrastructure_unavailable', 'cancelled'].includes(row.status);
    if (mem && !dbTerminal) {
        return {
            submissionId: row.id,
            slug: row.slug,
            title: row.title,
            language: row.language,
            code: row.code,
            status: mem.status || row.status,
            verdict: mem.verdict || row.verdict,
            passedCount: mem.passedCount ?? row.passed_count,
            executedCount: mem.executedCount ?? row.executed_count,
            totalCount: mem.totalCount ?? row.total_count,
            progressPct: mem.progressPct ?? row.progress_pct,
            runtimeMs: mem.runtimeMs ?? row.runtime_ms,
            memoryKb: mem.memoryKb ?? row.memory_kb,
            runtimeVersion: mem.runtimeVersion ?? row.runtime_version,
            error: mem.error ?? row.error,
            pointsEarned: mem.pointsEarned ?? row.points_earned,
            createdAt: row.created_at
        };
    }

    return {
        submissionId: row.id,
        slug: row.slug,
        title: row.title,
        language: row.language,
        code: row.code,
        status: row.status,
        verdict: row.verdict,
        passedCount: row.passed_count,
        executedCount: row.executed_count || row.total_count,
        totalCount: row.total_count,
        progressPct: row.progress_pct ?? (dbTerminal ? 100 : 0),
        runtimeMs: row.runtime_ms,
        memoryKb: row.memory_kb,
        runtimeVersion: row.runtime_version,
        error: row.error,
        pointsEarned: row.points_earned,
        createdAt: row.created_at
    };
}

export async function generateCodingHint({ slug, language, code = '', uiLanguage = 'en', deps = {} }) {
    const aiCall = deps.generateAI || defaultGenerateAI;
    const canonical = findCanonicalProblem(slug);
    if (!canonical) {
        const err = new Error('Coding problem not found.');
        err.statusCode = 404;
        throw err;
    }

    const langLabel = { en: 'English', te: 'Telugu', hi: 'Hindi', mr: 'Marathi' }[String(uiLanguage || 'en').toLowerCase()] || 'English';
    try {
        const res = await aiCall({
            system: `You are a concise competitive programming mentor writing in ${langLabel}. Provide 2 progressive hints on algorithm choice and edge cases WITHOUT giving copy-paste code or leaking any private evaluation cases.`,
            user: `Problem: ${canonical.title}\nDescription: ${canonical.description}\nConstraints: ${canonical.constraints}\nLanguage: ${language}\nStudent code:\n${String(code).slice(0, 1500)}`,
            temperature: 0.2,
            maxTokens: 350,
            taskType: 'coding_hint'
        });
        return { source: 'ai', provider: res.provider, model: res.model || null, hint: res.content };
    } catch {
        return {
            source: 'fallback',
            provider: 'SkillBridge Hint Guidance (AI Unavailable)',
            hint: (canonical.hints && canonical.hints[0]) || 'Focus on the optimal data structure and edge inputs (empty, duplicates, boundaries).'
        };
    }
}

export async function getCodingLeaderboard(dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT u.id AS user_id,
                u.name,
                COUNT(DISTINCT CASE WHEN cs.status = 'accepted' THEN cs.problem_id END)::int AS solved_count,
                COUNT(cs.id)::int AS total_submissions,
                COALESCE(SUM(DISTINCT_BEST.best_points), 0)::int AS total_points,
                COALESCE(ROUND(AVG(NULLIF(cs.runtime_ms, 0)))::int, 0) AS avg_runtime_ms
         FROM users u
         INNER JOIN coding_submissions cs ON cs.user_id = u.id
         LEFT JOIN LATERAL (
             SELECT problem_id, MAX(points_earned) AS best_points
             FROM coding_submissions sub
             WHERE sub.user_id = u.id
             GROUP BY problem_id
         ) DISTINCT_BEST ON TRUE
         WHERE u.role = 'student'
         GROUP BY u.id, u.name
         ORDER BY total_points DESC, solved_count DESC, avg_runtime_ms ASC
         LIMIT 25`
    ).catch(() => ({ rows: [] }));
    return res.rows;
}
