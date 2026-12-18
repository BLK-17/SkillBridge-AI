import { query as defaultQuery } from '../db.js';
import { generateAI as defaultGenerateAI } from '../ai/provider.js';
import { SUPPORTED_LANGUAGES } from './languageRegistry.js';
import { executeCodeInSandboxAsync } from './codeExecutor.js';
import { CANONICAL_PROBLEMS } from './problemSeed.js';

export async function listAdminProblems(dbQuery = defaultQuery) {
    const probs = await dbQuery(
        `SELECT p.*,
                (SELECT COUNT(*)::int FROM coding_problem_test_cases t WHERE t.problem_id = p.id AND t.problem_version = p.version AND NOT t.is_hidden) AS public_cases_count,
                (SELECT COUNT(*)::int FROM coding_problem_test_cases t WHERE t.problem_id = p.id AND t.problem_version = p.version AND t.is_hidden) AS hidden_cases_count,
                (SELECT COUNT(*)::int FROM coding_submissions s WHERE s.problem_id = p.id) AS submissions_count
         FROM coding_problems p
         ORDER BY p.created_at DESC`
    );
    return probs.rows;
}

export async function getAdminProblemTestCases(slug, dbQuery = defaultQuery) {
    const probRes = await dbQuery('SELECT * FROM coding_problems WHERE slug = $1 LIMIT 1', [slug]);
    const prob = probRes.rows[0];
    if (!prob) {
        const err = new Error('Problem not found.');
        err.statusCode = 404;
        throw err;
    }

    const tcRes = await dbQuery(
        `SELECT * FROM coding_problem_test_cases
         WHERE problem_id = $1 AND problem_version = $2
         ORDER BY case_index ASC`,
        [prob.id, prob.version || 1]
    );
    return { problem: prob, testCases: tcRes.rows };
}

export async function createOrUpdateAdminProblem(payload = {}, dbQuery = defaultQuery) {
    const slug = String(payload.slug || '').trim().toLowerCase();
    const title = String(payload.title || '').trim();
    if (!/^[a-z0-9-]{3,80}$/.test(slug) || !title) {
        const err = new Error('Valid slug (lowercase alphanumeric + dashes) and title are required.');
        err.statusCode = 400;
        throw err;
    }

    const difficulty = ['easy', 'medium', 'hard'].includes(String(payload.difficulty).toLowerCase())
        ? String(payload.difficulty).toLowerCase()
        : 'medium';
    const languages = Array.isArray(payload.languages)
        ? payload.languages.filter((l) => SUPPORTED_LANGUAGES.includes(l))
        : ['javascript', 'python'];
    if (!languages.length) languages.push('javascript');

    const res = await dbQuery(
        `INSERT INTO coding_problems
         (slug, title, difficulty, category, description, constraints, languages, starter_code,
          points, version, topic_tags, input_format, output_format, sample_explanation,
          time_limit_ms, memory_limit_mb, entry_function, checker_mode, reference_solution,
          published, aggregate_only_results, sql_schema)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, 1, $10::jsonb, $11, $12, $13, $14, $15, $16, $17, $18::jsonb, FALSE, $19, $20)
         ON CONFLICT (slug) DO UPDATE SET
           title = EXCLUDED.title,
           difficulty = EXCLUDED.difficulty,
           category = EXCLUDED.category,
           description = EXCLUDED.description,
           constraints = EXCLUDED.constraints,
           languages = EXCLUDED.languages,
           starter_code = EXCLUDED.starter_code,
           points = EXCLUDED.points,
           topic_tags = EXCLUDED.topic_tags,
           input_format = EXCLUDED.input_format,
           output_format = EXCLUDED.output_format,
           sample_explanation = EXCLUDED.sample_explanation,
           time_limit_ms = EXCLUDED.time_limit_ms,
           memory_limit_mb = EXCLUDED.memory_limit_mb,
           entry_function = EXCLUDED.entry_function,
           checker_mode = EXCLUDED.checker_mode,
           reference_solution = EXCLUDED.reference_solution,
           aggregate_only_results = EXCLUDED.aggregate_only_results,
           sql_schema = EXCLUDED.sql_schema,
           version = CASE WHEN COALESCE(EXCLUDED.published, FALSE) = TRUE THEN coding_problems.version ELSE coding_problems.version + 1 END,
           updated_at = NOW()
         RETURNING *`,
        [
            slug,
            title,
            difficulty,
            String(payload.category || 'Algorithms'),
            String(payload.description || 'Solve the problem cleanly within time & memory limits.'),
            payload.constraints || null,
            JSON.stringify(languages),
            JSON.stringify(payload.starterCode || {}),
            Math.max(10, Math.min(2000, Number(payload.points || 100))),
            JSON.stringify(Array.isArray(payload.topicTags) ? payload.topicTags : []),
            payload.inputFormat || null,
            payload.outputFormat || null,
            payload.sampleExplanation || null,
            Math.max(200, Math.min(8000, Number(payload.timeLimitMs || 1500))),
            Math.max(16, Math.min(512, Number(payload.memoryLimitMb || 64))),
            String(payload.entryFunction || 'solution'),
            String(payload.checkerMode || 'exact'),
            JSON.stringify(payload.referenceSolution || {}),
            Boolean(payload.aggregateOnlyResults),
            payload.sqlSchema || null
        ]
    );
    return res.rows[0];
}

export async function addAdminTestCase(slug, payload = {}, dbQuery = defaultQuery) {
    const probRes = await dbQuery('SELECT * FROM coding_problems WHERE slug = $1 LIMIT 1', [slug]);
    const prob = probRes.rows[0];
    if (!prob) {
        const err = new Error('Problem not found.');
        err.statusCode = 404;
        throw err;
    }

    const idxRes = await dbQuery(
        `SELECT COALESCE(MAX(case_index), 0)::int AS max_idx
         FROM coding_problem_test_cases
         WHERE problem_id = $1 AND problem_version = $2`,
        [prob.id, prob.version || 1]
    );
    const nextIndex = Number(idxRes.rows[0]?.max_idx || 0) + 1;

    const inserted = await dbQuery(
        `INSERT INTO coding_problem_test_cases
         (problem_id, problem_version, case_index, is_hidden, category, is_mandatory, weight, seed, input_data, expected_output, sql_setup, published)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12)
         RETURNING *`,
        [
            prob.id,
            prob.version || 1,
            nextIndex,
            payload.isHidden !== false,
            String(payload.category || (payload.isHidden === false ? 'sample' : 'edge')),
            payload.isMandatory !== false,
            Math.max(1, Math.min(10, Number(payload.weight || 1))),
            payload.seed ?? null,
            JSON.stringify(Array.isArray(payload.inputData) ? payload.inputData : []),
            JSON.stringify(payload.expectedOutput !== undefined ? payload.expectedOutput : null),
            payload.sqlSetup || null,
            payload.published !== false
        ]
    );

    if (payload.isHidden === false) {
        await syncPublicSampleCache(prob.id, prob.version || 1, dbQuery);
    }
    return inserted.rows[0];
}

export async function deleteAdminTestCase(slug, testCaseId, dbQuery = defaultQuery) {
    const probRes = await dbQuery('SELECT id, version FROM coding_problems WHERE slug = $1 LIMIT 1', [slug]);
    const prob = probRes.rows[0];
    if (!prob) {
        const err = new Error('Problem not found.');
        err.statusCode = 404;
        throw err;
    }
    const del = await dbQuery(
        `DELETE FROM coding_problem_test_cases
         WHERE id = $1 AND problem_id = $2
         RETURNING id, is_hidden`,
        [testCaseId, prob.id]
    );
    if (!del.rows.length) {
        const err = new Error('Test case not found.');
        err.statusCode = 404;
        throw err;
    }
    if (!del.rows[0].is_hidden) {
        await syncPublicSampleCache(prob.id, prob.version || 1, dbQuery);
    }
    return { deleted: true, id: testCaseId };
}

async function syncPublicSampleCache(problemId, version, dbQuery) {
    const pub = await dbQuery(
        `SELECT input_data AS args, expected_output AS expected, category, sql_setup
         FROM coding_problem_test_cases
         WHERE problem_id = $1 AND problem_version = $2 AND is_hidden = FALSE AND published = TRUE
         ORDER BY case_index ASC`,
        [problemId, version]
    );
    await dbQuery('UPDATE coding_problems SET test_cases = $1::jsonb WHERE id = $2', [JSON.stringify(pub.rows), problemId]);
}

export async function validateReferenceSolution(slug, overrideLanguage = null, overrideCode = null, dbQuery = defaultQuery, executor = executeCodeInSandboxAsync) {
    const { problem, testCases } = await getAdminProblemTestCases(slug, dbQuery);
    const canonical = CANONICAL_PROBLEMS.find((p) => p.slug === slug);
    const refMap = { ...(canonical?.referenceSolution || {}), ...(problem.reference_solution || {}) };

    const targetLang = overrideLanguage
        || Object.keys(refMap).find((lang) => ['javascript', 'python', 'sql', 'typescript'].includes(lang))
        || 'javascript';
    const refCode = overrideCode || refMap[targetLang];

    if (!refCode) {
        return {
            valid: false,
            language: targetLang,
            reason: `No reference solution registered for language "${targetLang}".`,
            passedCount: 0,
            totalCount: testCases.length
        };
    }

    if (!testCases.length) {
        return {
            valid: false,
            language: targetLang,
            reason: 'At least one mandatory test case is required before validation.',
            passedCount: 0,
            totalCount: 0
        };
    }

    const mappedCases = testCases.map((tc) => ({
        id: tc.id,
        index: tc.case_index,
        hidden: Boolean(tc.is_hidden),
        category: tc.category,
        weight: tc.weight,
        args: tc.input_data || [],
        expected: tc.expected_output,
        sqlSetup: tc.sql_setup || null
    }));

    const exec = await Promise.resolve(executor({
        slug,
        language: targetLang,
        code: refCode,
        entryFunction: problem.entry_function || 'solution',
        testCases: mappedCases,
        timeLimitMs: problem.time_limit_ms || 1500,
        memoryLimitMb: problem.memory_limit_mb || 64,
        checkerMode: problem.checker_mode || 'exact',
        sqlSchema: problem.sql_schema || ''
    }));

    return {
        valid: exec.status === 'accepted' && exec.passedCount === mappedCases.length,
        language: targetLang,
        status: exec.status,
        passedCount: exec.passedCount,
        totalCount: mappedCases.length,
        runtimeMs: exec.runtimeMs,
        memoryKb: exec.memoryMeasured ? exec.memoryKb : null,
        memoryMeasured: Boolean(exec.memoryMeasured),
        error: exec.error || null
    };
}

export async function publishAdminProblem(slug, published = true, dbQuery = defaultQuery) {
    if (published) {
        const { problem, testCases } = await getAdminProblemTestCases(slug, dbQuery);
        if ('description' in (problem || {}) && !String(problem.description || '').trim()) {
            const err = new Error(`Cannot publish "${slug}" without a problem description.`);
            err.statusCode = 400;
            throw err;
        }
        const publicCount = testCases.filter((tc) => !tc.is_hidden && tc.published !== false).length;
        if (publicCount < 1) {
            const err = new Error(`Cannot publish "${slug}" without at least 1 public sample test case.`);
            err.statusCode = 400;
            throw err;
        }
        const validation = await validateReferenceSolution(slug, null, null, dbQuery);
        if (!validation.valid) {
            const err = new Error(`Cannot publish "${slug}" until reference solution passes all mandatory tests (${validation.passedCount}/${validation.totalCount}). ${validation.reason || validation.error || ''}`.trim());
            err.statusCode = 400;
            throw err;
        }
    }
    const updated = await dbQuery(
        `UPDATE coding_problems SET published = $1, updated_at = NOW() WHERE slug = $2 RETURNING id, slug, title, published, version`,
        [Boolean(published), slug]
    );
    return updated.rows[0];
}

export async function generateAiAdversarialTestCases({
    slug,
    count = 4,
    seed = 909,
    dbQuery = defaultQuery,
    deps = {}
}) {
    const aiCall = deps.generateAI || defaultGenerateAI;
    const executor = deps.executeCodeInSandbox || executeCodeInSandboxAsync;
    const { problem } = await getAdminProblemTestCases(slug, dbQuery);
    const canonical = CANONICAL_PROBLEMS.find((p) => p.slug === slug);
    const refMap = { ...(canonical?.referenceSolution || {}), ...(problem.reference_solution || {}) };

    const refLang = Object.keys(refMap).find((l) => ['javascript', 'python', 'typescript'].includes(l));
    if (!refLang || !refMap[refLang]) {
        const err = new Error('An executable reference solution (javascript, python, or typescript) is required to verify generated test outputs.');
        err.statusCode = 400;
        throw err;
    }

    const boundedCount = Math.max(1, Math.min(8, Number(count) || 4));
    let rawInputs = [];
    let aiSource = 'ai';
    let aiProvider = null;

    try {
        const aiRes = await aiCall({
            system: 'Generate adversarial test-case arguments matching the exact problem function signature and constraints. Return strict JSON: {"cases":[{"category":"edge|boundary|stress|negative|duplicate","args":[...]}]}. NEVER guess expected outputs.',
            user: `Problem: ${problem.title}\nEntry: ${problem.entry_function}(...)\nConstraints: ${problem.constraints}\nSeed: ${seed}\nGenerate ${boundedCount} distinct argument arrays.`,
            temperature: 0.1,
            maxTokens: 1200,
            jsonMode: true,
            taskType: 'test_generation'
        });
        aiProvider = aiRes.provider;
        const parsed = JSON.parse(String(aiRes.content).replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim());
        rawInputs = Array.isArray(parsed?.cases) ? parsed.cases : [];
    } catch {
        aiSource = 'unavailable';
    }

    if (!rawInputs.length) {
        return {
            source: aiSource,
            provider: aiProvider || 'AI Providers Unavailable',
            staged: [],
            message: 'AI test input synthesis unavailable right now. Add test cases manually or retry when AI providers recover.'
        };
    }

    const validDrafts = [];
    for (let i = 0; i < Math.min(rawInputs.length, boundedCount); i += 1) {
        const item = rawInputs[i];
        if (!item || !Array.isArray(item.args)) continue;
        // Oracle verification: run verified reference solution to derive ground truth expected output!
        const oracleExec = await Promise.resolve(executor({
            slug,
            language: refLang,
            code: refMap[refLang],
            entryFunction: problem.entry_function || 'solution',
            testCases: [{ args: [], expected: null, hidden: false }],
            customInput: JSON.stringify(item.args),
            timeLimitMs: problem.time_limit_ms || 1500
        }));

        if (!oracleExec?.customResult?.ok) continue;

        const saved = await addAdminTestCase(slug, {
            isHidden: true,
            category: String(item.category || 'ai_generated'),
            isMandatory: true,
            weight: 1,
            seed: Number(seed) + i,
            inputData: item.args,
            expectedOutput: oracleExec.customResult.output,
            published: false // Requires explicit admin review before publishing!
        }, dbQuery);
        validDrafts.push(saved);
    }

    return {
        source: aiSource,
        provider: aiProvider,
        oracleLanguage: refLang,
        stagedCount: validDrafts.length,
        staged: validDrafts
    };
}

export async function rejudgeProblemSubmissions(slug, dbQuery = defaultQuery, executor = executeCodeInSandboxAsync) {
    const { problem, testCases } = await getAdminProblemTestCases(slug, dbQuery);
    const activeCases = testCases
        .filter((tc) => tc.published && tc.is_mandatory)
        .map((tc) => ({
            id: tc.id,
            index: tc.case_index,
            hidden: Boolean(tc.is_hidden),
            category: tc.category,
            weight: tc.weight,
            args: tc.input_data || [],
            expected: tc.expected_output,
            sqlSetup: tc.sql_setup || null
        }));

    const subs = await dbQuery(
        `SELECT id, user_id, language, code
         FROM coding_submissions
         WHERE problem_id = $1
         ORDER BY created_at ASC
         LIMIT 100`,
        [problem.id]
    );

    let updatedCount = 0;
    for (const sub of subs.rows) {
        const exec = await Promise.resolve(executor({
            slug,
            language: sub.language,
            code: sub.code,
            entryFunction: problem.entry_function || 'solution',
            testCases: activeCases,
            timeLimitMs: problem.time_limit_ms || 1500,
            memoryLimitMb: problem.memory_limit_mb || 64,
            checkerMode: problem.checker_mode || 'exact',
            sqlSchema: problem.sql_schema || ''
        }));
        const pubPassed = (exec.testResults || []).filter((r) => !r.hidden && r.passed).length;
        const pubTotal = activeCases.filter((tc) => !tc.hidden).length;
        const hidPassed = (exec.testResults || []).filter((r) => r.hidden && r.passed).length;
        const hidTotal = activeCases.filter((tc) => tc.hidden).length;
        await dbQuery(
            `UPDATE coding_submissions
             SET status = $1, verdict = $2, passed_count = $3, executed_count = $4, total_count = $5,
                 progress_pct = 100, public_passed = $6, public_total = $7, hidden_passed = $8, hidden_total = $9,
                 runtime_ms = $10, memory_kb = $11, weighted_score = $12, problem_version = $13, updated_at = NOW()
             WHERE id = $14`,
            [
                exec.status,
                exec.verdict || exec.status,
                exec.passedCount,
                exec.executedCount || exec.totalCount,
                exec.totalCount,
                pubPassed,
                pubTotal,
                hidPassed,
                hidTotal,
                exec.runtimeMs || 0,
                exec.memoryKb || 0,
                exec.weightedScore || 0,
                problem.version || 1,
                sub.id
            ]
        );
        updatedCount += 1;
    }

    return { slug, version: problem.version || 1, rejudgedSubmissions: updatedCount };
}

export async function getAdminCodingAnalytics(dbQuery = defaultQuery) {
    const [totals, byLanguage] = await Promise.all([
        dbQuery(
            `SELECT
                COUNT(*)::int AS total_submissions,
                COUNT(*) FILTER (WHERE status = 'accepted')::int AS accepted_submissions,
                COUNT(*) FILTER (WHERE status = 'wrong_answer')::int AS wrong_answers,
                COUNT(*) FILTER (WHERE status = 'time_limit_exceeded')::int AS tle_count,
                ROUND(AVG(NULLIF(runtime_ms, 0)))::int AS avg_runtime_ms
             FROM coding_submissions`
        ),
        dbQuery(
            `SELECT language, COUNT(*)::int AS count,
                    COUNT(*) FILTER (WHERE status = 'accepted')::int AS accepted
             FROM coding_submissions
             GROUP BY language
             ORDER BY count DESC`
        )
    ]);

    return {
        summary: totals.rows[0] || { total_submissions: 0, accepted_submissions: 0, wrong_answers: 0, tle_count: 0, avg_runtime_ms: 0 },
        byLanguage: byLanguage.rows
    };
}
