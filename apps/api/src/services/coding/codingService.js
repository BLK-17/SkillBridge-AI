import { query as defaultQuery } from '../db.js';
import { generateAI as defaultGenerateAI } from '../ai/provider.js';
import { CANONICAL_CONTESTS, CANONICAL_PROBLEMS } from './problemSeed.js';
import { executeCodeInSandboxAsync, sanitizeResultForStudent } from './codeExecutor.js';

export async function ensureCodingSeeded(dbQuery = defaultQuery) {
    for (const p of CANONICAL_PROBLEMS) {
        const publicCases = (p.testCases || []).filter((t) => !t.hidden);
        const inserted = await dbQuery(
            `INSERT INTO coding_problems
             (slug, title, difficulty, category, description, constraints, languages, starter_code, test_cases, points,
              version, topic_tags, input_format, output_format, sample_explanation, time_limit_ms, memory_limit_mb,
              entry_function, checker_mode, reference_solution, published, sql_schema)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10,
                     1, $11::jsonb, $12, $13, $14, $15, $16, $17, $18, $19::jsonb, TRUE, $20)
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
               sql_schema = EXCLUDED.sql_schema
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
                p.sqlSchema || null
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
                     ON CONFLICT (problem_id, problem_version, case_index) DO NOTHING`,
                    [
                        probId,
                        probVersion,
                        idx + 1,
                        Boolean(tc.hidden),
                        tc.category || (tc.hidden ? 'hidden' : 'sample'),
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
            `SELECT id, slug, title, difficulty, category, points, version, topic_tags, languages, time_limit_ms, memory_limit_mb
             FROM coding_problems
             WHERE COALESCE(published, TRUE) = TRUE
             ORDER BY points ASC, title ASC`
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

export async function getProblemDetail(slug, dbQuery = defaultQuery) {
    await ensureCodingSeeded(dbQuery).catch(() => {});
    const canonical = findCanonicalProblem(slug);
    const dbRes = await dbQuery(
        `SELECT id, slug, title, difficulty, category, description, constraints, languages, starter_code, test_cases,
                points, version, topic_tags, input_format, output_format, sample_explanation, time_limit_ms,
                memory_limit_mb, entry_function, checker_mode, aggregate_only_results, published, sql_schema
         FROM coding_problems
         WHERE slug = $1 AND COALESCE(published, TRUE) = TRUE
         LIMIT 1`,
        [slug]
    ).catch(() => ({ rows: [] }));
    const row = dbRes.rows[0];
    if (!row && !canonical) return null;

    let sampleTests = [];
    let totalTestCount = 0;
    let hiddenTestCount = 0;
    if (row?.id) {
        const tcRes = await dbQuery(
            `SELECT id, case_index, is_hidden, category, weight, input_data, expected_output, sql_setup
             FROM coding_problem_test_cases
             WHERE problem_id = $1 AND problem_version = $2 AND published = TRUE
             ORDER BY case_index ASC`,
            [row.id, row.version || 1]
        ).catch(() => ({ rows: [] }));

        if (tcRes.rows.length) {
            totalTestCount = tcRes.rows.length;
            hiddenTestCount = tcRes.rows.filter((t) => t.is_hidden).length;
            sampleTests = tcRes.rows
                .filter((t) => !t.is_hidden)
                .map((t) => ({
                    index: t.case_index,
                    args: t.input_data || [],
                    expected: t.expected_output,
                    sqlSetup: t.sql_setup || undefined,
                    category: t.category || 'sample',
                    hidden: false
                }));
        }
    }

    if (!sampleTests.length && canonical) {
        sampleTests = (canonical.testCases || []).filter((t) => !t.hidden).map((t, i) => ({
            index: i + 1,
            args: t.args,
            expected: t.expected,
            sqlSetup: t.sqlSetup,
            category: t.category || 'sample',
            hidden: false
        }));
        totalTestCount = (canonical.testCases || []).length;
        hiddenTestCount = (canonical.testCases || []).filter((t) => t.hidden).length;
    }

    // Never include reference_solution or hidden test cases in student responses.
    return {
        id: row?.id || canonical.slug,
        slug: row?.slug || canonical.slug,
        title: row?.title || canonical.title,
        difficulty: row?.difficulty || canonical.difficulty,
        category: row?.category || canonical.category,
        topicTags: row?.topic_tags || canonical?.topicTags || [],
        description: row?.description || canonical.description,
        inputFormat: row?.input_format || canonical?.inputFormat || null,
        outputFormat: row?.output_format || canonical?.outputFormat || null,
        constraints: row?.constraints || canonical.constraints,
        sampleExplanation: row?.sample_explanation || canonical?.sampleExplanation || null,
        languages: row?.languages || canonical.languages,
        starterCode: row?.starter_code || canonical.starterCode,
        points: row?.points || canonical.points,
        version: row?.version || 1,
        timeLimitMs: row?.time_limit_ms || canonical?.timeLimitMs || 1500,
        memoryLimitMb: row?.memory_limit_mb || canonical?.memoryLimitMb || 64,
        checkerMode: row?.checker_mode || canonical?.checkerMode || 'exact',
        aggregateOnlyResults: Boolean(row?.aggregate_only_results),
        entryFunction: row?.entry_function || canonical?.entryFunction || 'solution',
        sampleTests,
        testSuiteSummary: {
            publicCount: sampleTests.length,
            hiddenCount: hiddenTestCount,
            totalCount: totalTestCount || sampleTests.length
        }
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
            category: tc.category || (tc.hidden ? 'hidden' : 'sample'),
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
        aggregateOnlyResults: Boolean(row?.aggregate_only_results),
        sqlSchema: row?.sql_schema || canonical?.sqlSchema || '',
        languages: row?.languages || canonical?.languages || ['javascript', 'python'],
        allCases
    };
}

export async function runOrSubmitCode({
    userId,
    slug,
    language,
    code,
    submit = false,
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
        customInput: submit ? null : customInput
    }));

    const execution = sanitizeResultForStudent(rawExec, {
        aggregateOnly: submit && ctx.aggregateOnlyResults,
        includeHiddenDetails: false
    });

    if (!submit) {
        return {
            mode: 'run',
            slug: ctx.slug,
            language,
            problemVersion: ctx.version,
            ...execution
        };
    }

    // Check prior acceptance to prevent duplicate leaderboard score farming.
    let pointsEarned = 0;
    if (ctx.problemId && execution.status === 'accepted') {
        const priorRes = await dbQuery(
            `SELECT COALESCE(MAX(points_earned), 0)::int AS max_points
             FROM coding_submissions
             WHERE user_id = $1 AND problem_id = $2`,
            [userId, ctx.problemId]
        ).catch(() => ({ rows: [{ max_points: 0 }] }));
        const prevMax = Number(priorRes.rows?.[0]?.max_points || 0);
        pointsEarned = Math.max(0, Number(ctx.points) - prevMax);
    } else if (!ctx.problemId && execution.status === 'accepted') {
        pointsEarned = Number(ctx.points);
    }

    const publicTotal = activeCases.filter((tc) => !tc.hidden).length;
    const hiddenTotal = activeCases.filter((tc) => tc.hidden).length;
    const publicPassed = execution.publicPassed ?? (execution.testResults || []).filter((r) => !r.hidden && r.passed).length;
    const hiddenPassed = execution.hiddenPassed ?? (execution.testResults || []).filter((r) => r.hidden && r.passed).length;

    let submission = {
        slug: ctx.slug,
        language,
        status: execution.status,
        verdict: execution.verdict || execution.status,
        passed_count: execution.passedCount,
        total_count: execution.totalCount,
        public_passed: publicPassed,
        public_total: publicTotal,
        hidden_passed: hiddenPassed,
        hidden_total: hiddenTotal,
        runtime_ms: execution.runtimeMs,
        memory_kb: execution.memoryKb || 0,
        weighted_score: execution.weightedScore || 0,
        problem_version: ctx.version,
        queue_wait_ms: execution.queueWaitMs || 0,
        points_earned: pointsEarned
    };

    if (ctx.problemId) {
        const saved = await dbQuery(
            `INSERT INTO coding_submissions
             (user_id, problem_id, language, code, status, verdict, passed_count, total_count,
              public_passed, public_total, hidden_passed, hidden_total, runtime_ms, memory_kb,
              weighted_score, problem_version, queue_wait_ms, points_earned, test_results)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19::jsonb)
             RETURNING id, status, verdict, passed_count, total_count, public_passed, public_total,
                       hidden_passed, hidden_total, runtime_ms, memory_kb, weighted_score,
                       problem_version, queue_wait_ms, points_earned, created_at`,
            [
                userId,
                ctx.problemId,
                language,
                code,
                execution.status,
                execution.verdict || execution.status,
                execution.passedCount,
                execution.totalCount,
                publicPassed,
                publicTotal,
                hiddenPassed,
                hiddenTotal,
                execution.runtimeMs || 0,
                execution.memoryKb || 0,
                execution.weightedScore || 0,
                ctx.version,
                execution.queueWaitMs || 0,
                pointsEarned,
                JSON.stringify(execution.testResults || [])
            ]
        );
        submission = { ...submission, ...saved.rows[0] };
    }

    return {
        mode: 'submit',
        submission,
        problemVersion: ctx.version,
        publicPassed,
        publicTotal,
        hiddenPassed,
        hiddenTotal,
        ...execution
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
            system: `You are a concise competitive programming mentor writing in ${langLabel}. Provide 2 hints on algorithm choice, complexity, and edge cases WITHOUT giving copy-paste code or leaking any hidden test inputs.`,
            user: `Problem: ${canonical.title}\nDescription: ${canonical.description}\nConstraints: ${canonical.constraints}\nLanguage: ${language}\nStudent code:\n${String(code).slice(0, 1500)}`,
            temperature: 0.2,
            maxTokens: 350,
            taskType: 'coding_hint'
        });
        return { source: 'ai', provider: res.provider, model: res.model || null, hint: res.content };
    } catch {
        const defaultHints = {
            'two-sum-indices': 'Store value -> index in a hash map during one linear pass so lookup for (target - num) is O(1).',
            'valid-parentheses-stack': 'Push opening brackets onto a LIFO stack and verify exact bracket type pairing on every closing character and emptiness at the end.',
            'merge-overlapping-intervals': 'Sort intervals by start time ascending first, then merge whenever nextStart <= currentEnd.',
            'sliding-window-rate-limiter': 'Keep a sliding queue of accepted timestamps and advance the head pointer while oldest <= current - windowMs.',
            'coin-change-min-ways': 'Initialize dp[0] = 0 and dp[1..amount] = Infinity; transition dp[a] = min(dp[a], dp[a - coin] + 1).',
            'binary-search-rotated': 'At each step in binary search, one half of [l..r] is strictly sorted; check whether target lies inside that sorted range.',
            'sql-department-top-earners': 'Use GROUP BY department with COUNT(*) and MAX(salary), then sort with ORDER BY department ASC.',
            'sql-student-placement-funnel': 'LEFT JOIN applications onto students, aggregate conditional SUM for offered rows, and count COUNT(DISTINCT student.id).'
        };
        return {
            source: 'fallback',
            provider: 'SkillBridge Fallback Hint (AI Unavailable)',
            hint: defaultHints[slug] || 'Focus on the optimal data structure needed for boundary inputs (empty, duplicates, and large arrays).'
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
