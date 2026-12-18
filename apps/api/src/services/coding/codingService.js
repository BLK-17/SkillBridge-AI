import { query as defaultQuery } from '../db.js';
import { generateAI as defaultGenerateAI } from '../ai/provider.js';
import { CANONICAL_CONTESTS, CANONICAL_PROBLEMS } from './problemSeed.js';
import { executeCodeInSandbox } from './codeExecutor.js';

export async function ensureCodingSeeded(dbQuery = defaultQuery) {
    for (const p of CANONICAL_PROBLEMS) {
        await dbQuery(
            `INSERT INTO coding_problems (slug, title, difficulty, category, description, constraints, languages, starter_code, test_cases, points)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10)
             ON CONFLICT (slug) DO NOTHING`,
            [
                p.slug,
                p.title,
                p.difficulty,
                p.category,
                p.description,
                p.constraints,
                JSON.stringify(p.languages),
                JSON.stringify(p.starterCode),
                JSON.stringify(p.testCases),
                p.points
            ]
        );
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

export async function listProblems(userId, dbQuery = defaultQuery) {
    await ensureCodingSeeded(dbQuery).catch(() => {});
    const [problemsRes, solvedRes] = await Promise.all([
        dbQuery('SELECT id, slug, title, difficulty, category, points FROM coding_problems ORDER BY points ASC, title ASC').catch(() => ({ rows: [] })),
        dbQuery(
            `SELECT DISTINCT problem_id FROM coding_submissions WHERE user_id = $1 AND status = 'accepted'`,
            [userId]
        ).catch(() => ({ rows: [] }))
    ]);

    const solvedIds = new Set(solvedRes.rows.map((r) => r.problem_id));
    if (!problemsRes.rows.length) {
        return CANONICAL_PROBLEMS.map((p) => ({
            id: p.slug,
            slug: p.slug,
            title: p.title,
            difficulty: p.difficulty,
            category: p.category,
            points: p.points,
            solved: false
        }));
    }

    return problemsRes.rows.map((row) => ({
        ...row,
        solved: solvedIds.has(row.id)
    }));
}

export async function getProblemDetail(slug, dbQuery = defaultQuery) {
    await ensureCodingSeeded(dbQuery).catch(() => {});
    const canonical = findCanonicalProblem(slug);
    const dbRes = await dbQuery('SELECT * FROM coding_problems WHERE slug = $1 LIMIT 1', [slug]).catch(() => ({ rows: [] }));
    const row = dbRes.rows[0];
    if (!row && !canonical) return null;

    const testCases = (row?.test_cases || canonical?.testCases || []).filter((t) => !t.hidden);
    return {
        id: row?.id || canonical.slug,
        slug: row?.slug || canonical.slug,
        title: row?.title || canonical.title,
        difficulty: row?.difficulty || canonical.difficulty,
        category: row?.category || canonical.category,
        description: row?.description || canonical.description,
        constraints: row?.constraints || canonical.constraints,
        languages: row?.languages || canonical.languages,
        starterCode: row?.starter_code || canonical.starterCode,
        points: row?.points || canonical.points,
        entryFunction: canonical?.entryFunction || 'solution',
        sampleTests: testCases
    };
}

export async function runOrSubmitCode({ userId, slug, language, code, submit = false, deps = {} }) {
    const dbQuery = deps.query || defaultQuery;
    const executor = deps.executeCodeInSandbox || executeCodeInSandbox;

    const canonical = findCanonicalProblem(slug);
    if (!canonical) {
        const err = new Error('Coding problem not found.');
        err.statusCode = 404;
        throw err;
    }

    const activeCases = submit ? canonical.testCases : canonical.testCases.filter((tc) => !tc.hidden);
    const execution = executor({
        language,
        code,
        entryFunction: canonical.entryFunction,
        testCases: activeCases
    });

    if (!submit) {
        return { mode: 'run', slug, language, ...execution };
    }

    const pointsEarned = execution.status === 'accepted' ? canonical.points : 0;
    const probRes = await dbQuery('SELECT id FROM coding_problems WHERE slug = $1 LIMIT 1', [slug]).catch(() => ({ rows: [] }));
    let submission = {
        slug,
        language,
        status: execution.status,
        passed_count: execution.passedCount,
        total_count: execution.totalCount,
        runtime_ms: execution.runtimeMs,
        points_earned: pointsEarned
    };

    if (probRes.rows.length) {
        const saved = await dbQuery(
            `INSERT INTO coding_submissions
             (user_id, problem_id, language, code, status, passed_count, total_count, runtime_ms, points_earned, test_results)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
             RETURNING id, status, passed_count, total_count, runtime_ms, points_earned, created_at`,
            [
                userId,
                probRes.rows[0].id,
                language,
                code,
                execution.status,
                execution.passedCount,
                execution.totalCount,
                execution.runtimeMs,
                pointsEarned,
                JSON.stringify(execution.testResults)
            ]
        );
        submission = { ...submission, ...saved.rows[0] };
    }

    return { mode: 'submit', submission, ...execution };
}

export async function generateCodingHint({ slug, language, code = '', deps = {} }) {
    const aiCall = deps.generateAI || defaultGenerateAI;
    const canonical = findCanonicalProblem(slug);
    if (!canonical) {
        const err = new Error('Coding problem not found.');
        err.statusCode = 404;
        throw err;
    }

    try {
        const res = await aiCall({
            system: 'You are a concise coding mentor. Provide 2 subtle hints about algorithm complexity and edge cases WITHOUT giving away full copy-paste code.',
            user: `Problem: ${canonical.title}\nDescription: ${canonical.description}\nLanguage: ${language}\nStudent code:\n${String(code).slice(0, 1500)}`,
            temperature: 0.2,
            maxTokens: 320,
            taskType: 'code'
        });
        return { source: 'ai', provider: res.provider, hint: res.content };
    } catch {
        const defaultHints = {
            'two-sum-indices': 'Use a hash map storing value -> index as you iterate once so lookup for (target - num) runs in O(1) time.',
            'valid-parentheses-stack': 'Push opening brackets onto a stack and verify each closing bracket matches the top element before popping.',
            'merge-overlapping-intervals': 'Sort intervals by start time ascending first, then merge when nextStart <= currentEnd.',
            'sliding-window-rate-limiter': 'Maintain a queue/pointer of accepted timestamps and advance the head while timestamp <= t - windowMs.'
        };
        return {
            source: 'fallback',
            provider: 'SkillBridge Guided Hint',
            hint: defaultHints[slug] || 'Identify the core data structure needed to bring lookup complexity from O(n^2) down to O(n) or O(n log n).'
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
