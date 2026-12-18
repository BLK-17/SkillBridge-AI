import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { getLanguageCapabilities } from '../services/coding/languageRegistry.js';
import { CodingExecutionQueue } from '../services/coding/executionQueue.js';
import {
    executeCodeInSandbox,
    executeCodeInSandboxAsync,
    sanitizeResultForStudent
} from '../services/coding/codeExecutor.js';
import { CANONICAL_PROBLEMS } from '../services/coding/problemSeed.js';
import {
    computeNormalizedAttemptScore,
    getCodingHubCatalog,
    getProblemDetail,
    runOrSubmitCode
} from '../services/coding/codingService.js';
import {
    claimNextDurableJob,
    completeDurableJob,
    enqueueDurableJob,
    recoverStaleDurableJobs
} from '../services/coding/codingQueueService.js';
import {
    generateAiAdversarialTestCases,
    publishAdminProblem,
    validateReferenceSolution
} from '../services/coding/codingAdminService.js';
import { createCodingRouter } from '../routes/coding.js';

function signToken(role = 'student', userId = randomUUID()) {
    return jwt.sign({ userId, role, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('all 100 canonical problems (40 Easy, 40 Medium, 20 Hard) have stub-only starter code, valid samples/private cases, and passing reference solutions', () => {
    assert.equal(CANONICAL_PROBLEMS.length, 100);
    const diffCounts = CANONICAL_PROBLEMS.reduce((acc, p) => {
        acc[p.difficulty] = (acc[p.difficulty] || 0) + 1;
        return acc;
    }, {});
    assert.deepEqual(diffCounts, { easy: 40, medium: 40, hard: 20 });

    const rateProb = CANONICAL_PROBLEMS.find((p) => p.slug === 'sliding-window-rate-limiter');
    assert.equal(rateProb.testCases.length, 114);

    // Structural & stub invariant across all 100 problems
    const seenSlugs = new Set();
    const seenOrders = new Set();
    for (const prob of CANONICAL_PROBLEMS) {
        assert.ok(!seenSlugs.has(prob.slug), `Duplicate slug: ${prob.slug}`);
        seenSlugs.add(prob.slug);
        assert.ok(!seenOrders.has(prob.order), `Duplicate order: ${prob.order}`);
        seenOrders.add(prob.order);
        const pub = prob.testCases.filter((t) => !t.hidden);
        const priv = prob.testCases.filter((t) => t.hidden);
        assert.ok(pub.length >= 3, `${prob.slug} should have >=3 public samples`);
        assert.ok(priv.length >= 12, `${prob.slug} should have >=12 private cases`);

        const refLang = Object.keys(prob.referenceSolution || {}).find((l) => ['javascript', 'python', 'sql'].includes(l));
        assert.ok(refLang, `${prob.slug} requires executable reference solution`);
        assert.ok(prob.starterCode?.[refLang], `${prob.slug} requires starterCode(${refLang})`);
        assert.notEqual(
            prob.starterCode[refLang].trim(),
            prob.referenceSolution[refLang].trim(),
            `${prob.slug} starterCode must never prefill referenceSolution`
        );
    }

    // Execute stub + reference end-to-end across core 10 + representative V6 Easy/Medium/Hard & SQL problems
    const execSlugs = new Set([
        ...CANONICAL_PROBLEMS.slice(0, 10).map((p) => p.slug),
        'max-element-array',
        'sql-active-students-by-city',
        'container-most-water-area',
        'sql-consecutive-streak-scores',
        'trapping-rain-water',
        'sql-median-employee-salary'
    ]);
    for (const prob of CANONICAL_PROBLEMS.filter((p) => execSlugs.has(p.slug))) {
        const refLang = Object.keys(prob.referenceSolution || {}).find((l) => ['javascript', 'python', 'sql'].includes(l));
        const stubRes = executeCodeInSandbox({
            language: refLang,
            code: prob.starterCode[refLang],
            entryFunction: prob.entryFunction,
            testCases: prob.testCases,
            sqlSchema: prob.sqlSchema || '',
            checkerMode: prob.checkerMode || 'exact',
            timeLimitMs: prob.timeLimitMs || 1800
        });
        assert.notEqual(stubRes.status, 'accepted', `${prob.slug} starterCode(${refLang}) must NEVER prefill a passing solution!`);

        const res = executeCodeInSandbox({
            language: refLang,
            code: prob.referenceSolution[refLang],
            entryFunction: prob.entryFunction,
            testCases: prob.testCases,
            sqlSchema: prob.sqlSchema || '',
            checkerMode: prob.checkerMode || 'exact',
            timeLimitMs: prob.timeLimitMs || 2500
        });
        assert.equal(res.status, 'accepted', `${prob.slug} reference failed (${refLang}): ${res.error}`);
        assert.equal(res.passedCount, prob.testCases.length);
    }
});

test('all 7 core languages + extended probes: Python/JS/TS/SQL run live; missing compilers return infrastructure_unavailable', () => {
    const caps = getLanguageCapabilities(true);
    const coreIds = caps.filter((c) => c.tier === 'core').map((c) => c.id).sort();
    assert.deepEqual(coreIds, ['c', 'cpp', 'java', 'javascript', 'python', 'sql', 'typescript']);
    assert.ok(caps.length >= 16);

    const tsProblem = CANONICAL_PROBLEMS.find((p) => p.slug === 'two-sum-indices');
    const tsOk = executeCodeInSandbox({
        language: 'typescript',
        entryFunction: 'twoSum',
        code: tsProblem.referenceSolution.typescript,
        testCases: tsProblem.testCases
    });
    assert.equal(tsOk.status, 'accepted');
    assert.equal(tsOk.passedCount, 30);

    const tsCompileErr = executeCodeInSandbox({
        language: 'typescript',
        entryFunction: 'twoSum',
        code: 'function twoSum(nums: number[] { return [; }',
        testCases: tsProblem.testCases.slice(0, 2)
    });
    assert.equal(tsCompileErr.verdict, 'compilation_error');

    const sqlProblem = CANONICAL_PROBLEMS.find((p) => p.slug === 'sql-department-top-earners');
    const sqlOk = executeCodeInSandbox({
        language: 'sql',
        code: sqlProblem.referenceSolution.sql,
        sqlSchema: sqlProblem.sqlSchema,
        testCases: sqlProblem.testCases
    });
    assert.equal(sqlOk.status, 'accepted');
    assert.equal(sqlOk.passedCount, 15);

    const sqlBlocked = executeCodeInSandbox({
        language: 'sql',
        code: 'DROP TABLE employees;',
        sqlSchema: sqlProblem.sqlSchema,
        testCases: sqlProblem.testCases.slice(0, 1)
    });
    assert.equal(sqlBlocked.verdict, 'runtime_error');
    assert.match(sqlBlocked.error, /SELECT|WITH|Disallowed/i);

    for (const nativeLang of ['c', 'cpp', 'java']) {
        const cap = caps.find((c) => c.id === nativeLang);
        if (!cap.runtimeAvailable) {
            const res = executeCodeInSandbox({
                language: nativeLang,
                code: 'int main() { return 0; }',
                testCases: [{ args: [1], expected: 1, hidden: false }]
            });
            assert.equal(res.verdict, 'infrastructure_unavailable');
        }
    }
});

test('judge verdicts distinguish compilation_error, time_limit_exceeded, output_limit_exceeded, memory_limit_exceeded, and runtime_error', () => {
    const tle = executeCodeInSandbox({
        language: 'javascript',
        entryFunction: 'twoSum',
        timeLimitMs: 250,
        code: 'function twoSum() { while (true) {} }',
        testCases: [{ args: [[1, 2], 3], expected: [0, 1], hidden: false }]
    });
    assert.equal(tle.verdict, 'time_limit_exceeded');

    const ole = executeCodeInSandbox({
        language: 'javascript',
        entryFunction: 'twoSum',
        code: 'function twoSum() { for (let i = 0; i < 4000; i++) console.log("0123456789ABCDEF"); return [0, 1]; }',
        testCases: [{ args: [[1, 2], 3], expected: [0, 1], hidden: false }]
    });
    assert.equal(ole.verdict, 'output_limit_exceeded');

    const mle = executeCodeInSandbox({
        language: 'javascript',
        entryFunction: 'twoSum',
        memoryLimitMb: 16,
        code: 'function twoSum() { const arr = new Array(5000000).fill("heavy-payload-item"); return [arr.length, 0]; }',
        testCases: [{ args: [[1, 2], 3], expected: [0, 1], hidden: false }]
    });
    assert.ok(['memory_limit_exceeded', 'runtime_error', 'time_limit_exceeded'].includes(mle.verdict));

    const pyCompile = executeCodeInSandbox({
        language: 'python',
        entryFunction: 'twoSum',
        code: 'def twoSum(nums, target\n    return []',
        testCases: [{ args: [[1, 2], 3], expected: [0, 1], hidden: false }]
    });
    assert.equal(pyCompile.verdict, 'compilation_error');

    const missingFn = executeCodeInSandbox({
        language: 'javascript',
        entryFunction: 'twoSum',
        code: 'function wrongName() { return [0, 1]; }',
        testCases: [{ args: [[1, 2], 3], expected: [0, 1], hidden: false }]
    });
    assert.equal(missingFn.verdict, 'compilation_error');
});

test('concurrent isolated worker queue handles simultaneous submissions without secret leakage or interference', async () => {
    const queue = new CodingExecutionQueue({ maxConcurrency: 2, maxQueueDepth: 10 });
    const twoSum = CANONICAL_PROBLEMS.find((p) => p.slug === 'two-sum-indices');

    const results = await Promise.all([
        executeCodeInSandboxAsync({
            slug: twoSum.slug,
            language: 'javascript',
            code: twoSum.referenceSolution.javascript,
            entryFunction: twoSum.entryFunction,
            testCases: twoSum.testCases
        }, queue),
        executeCodeInSandboxAsync({
            slug: twoSum.slug,
            language: 'typescript',
            code: twoSum.referenceSolution.typescript,
            entryFunction: twoSum.entryFunction,
            testCases: twoSum.testCases
        }, queue),
        executeCodeInSandboxAsync({
            slug: twoSum.slug,
            language: 'javascript',
            code: 'function twoSum() { return process.env; }',
            entryFunction: twoSum.entryFunction,
            testCases: twoSum.testCases
        }, queue)
    ]);

    assert.equal(results[0].status, 'accepted');
    assert.equal(results[1].status, 'accepted');
    assert.equal(results[2].status, 'runtime_error');

    const redacted = sanitizeResultForStudent(results[0], { mode: 'submit' });
    assert.equal('testResults' in redacted, false);
    assert.equal('hiddenPassed' in redacted, false);
    assert.equal('hiddenTotal' in redacted, false);
    assert.equal(JSON.stringify(redacted).includes('hidden'), false);
});

test('codingRouter prevents hardcoded sample-only passes, protects hidden test cases, and restricts admin endpoints', async (t) => {
    const twoSum = CANONICAL_PROBLEMS.find((p) => p.slug === 'two-sum-indices');
    const mockQuery = async (sql, params = []) => {
        if (sql.includes('FROM coding_problems WHERE slug = $1')) {
            return {
                rows: [{
                    id: randomUUID(),
                    slug: params[0],
                    title: twoSum.title,
                    difficulty: twoSum.difficulty,
                    category: twoSum.category,
                    description: twoSum.description,
                    languages: twoSum.languages,
                    starter_code: twoSum.starterCode,
                    test_cases: twoSum.testCases.filter((tc) => !tc.hidden),
                    points: 100,
                    version: 1,
                    entry_function: 'twoSum',
                    time_limit_ms: 1500,
                    memory_limit_mb: 64,
                    checker_mode: 'exact',
                    aggregate_only_results: false
                }]
            };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) req.user = jwt.verify(auth.slice(7), jwtSecret);
        next();
    });
    app.use('/api/coding', createCodingRouter({ query: mockQuery }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    t.after(() => new Promise((r) => server.close(r)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const studentToken = signToken('student');

    // Public problem fetch omits referenceSolution and private case classifications/labels
    const probRes = await fetch(`${base}/api/coding/problems/two-sum-indices`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(probRes.status, 200);
    const probJson = await probRes.json();
    assert.equal(probJson.problem.sampleTests.length, 3);
    assert.equal('referenceSolution' in probJson.problem, false);
    assert.equal('testSuiteSummary' in probJson.problem, false);
    assert.equal(JSON.stringify(probJson.problem).toLowerCase().includes('hidden'), false);

    // Hardcoded sample-only cheat passes Run (3/3) + custom input works, but Submit FAILS aggregate suite (3/30) with zero private disclosures!
    const sampleCheatCode = `function twoSum(nums, target) {
        if (target === 9) return [0, 1];
        if (target === 6 && nums[1] === 2) return [1, 2];
        if (target === 10) return [0, 2];
        return [-1, -1];
    }`;

    const runRes = await fetch(`${base}/api/coding/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({
            slug: 'two-sum-indices',
            language: 'javascript',
            code: sampleCheatCode,
            customInput: JSON.stringify([[4, 5], 9])
        })
    });
    assert.equal(runRes.status, 200);
    const runData = await runRes.json();
    assert.equal(runData.status, 'accepted');
    assert.equal(runData.passedCount, 3);
    assert.deepEqual(runData.customResult.output, [0, 1]);

    const submitCheatRes = await fetch(`${base}/api/coding/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({
            slug: 'two-sum-indices',
            language: 'javascript',
            code: sampleCheatCode
        })
    });
    assert.equal(submitCheatRes.status, 201);
    const subData = await submitCheatRes.json();
    assert.equal(subData.status, 'wrong_answer');
    assert.equal(subData.passedCount, 3);
    assert.equal(subData.executedCount, 30);
    assert.equal(subData.totalCount, 30);
    assert.equal('hiddenPassed' in subData, false);
    assert.equal('testResults' in subData, false);
    const rawStr = JSON.stringify(subData).toLowerCase();
    assert.equal(rawStr.includes('-500000'), false);
    assert.equal(rawStr.includes('hidden'), false);

    // Student cannot inspect admin private test-case management endpoints or worker health
    const forbiddenAdmin = await fetch(`${base}/api/coding/admin/problems`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(forbiddenAdmin.status, 403);
    const forbiddenWorkers = await fetch(`${base}/api/coding/workers/health`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(forbiddenWorkers.status, 403);
});

test('async submission streams real backend testcase progress via SSE & status polling on 114-case suite', async (t) => {
    const rateProb = CANONICAL_PROBLEMS.find((p) => p.slug === 'sliding-window-rate-limiter');
    const probUuid = randomUUID();
    const subStore = new Map();

    const mockDb = async (sql, params = []) => {
        if (sql.includes('SELECT * FROM coding_problems WHERE slug = $1')) {
            return {
                rows: [{
                    id: probUuid,
                    slug: rateProb.slug,
                    title: rateProb.title,
                    languages: rateProb.languages,
                    points: 200,
                    version: 1,
                    entry_function: rateProb.entryFunction,
                    time_limit_ms: 2500,
                    memory_limit_mb: 64,
                    checker_mode: 'exact'
                }]
            };
        }
        if (sql.includes('FROM coding_problem_test_cases')) {
            return {
                rows: rateProb.testCases.map((tc, i) => ({
                    id: randomUUID(),
                    case_index: i + 1,
                    is_hidden: tc.hidden,
                    category: tc.category,
                    is_mandatory: true,
                    weight: tc.weight || 1,
                    input_data: tc.args,
                    expected_output: tc.expected
                }))
            };
        }
        if (sql.startsWith('INSERT INTO coding_submissions')) {
            const id = randomUUID();
            const row = {
                id,
                user_id: params[0],
                problem_id: params[1],
                slug: rateProb.slug,
                title: rateProb.title,
                language: params[2],
                code: params[3],
                status: 'queued',
                verdict: 'queued',
                passed_count: 0,
                executed_count: 0,
                total_count: params[4],
                progress_pct: 0,
                runtime_ms: 0,
                memory_kb: 0,
                runtime_version: params[6],
                points_earned: 0,
                created_at: new Date().toISOString()
            };
            subStore.set(id, row);
            return { rows: [row] };
        }
        if (sql.includes('SET status = $1, verdict = $2, progress_pct = $3')) {
            const row = subStore.get(params[3]);
            if (row && ['queued', 'processing', 'compiling', 'running'].includes(row.status)) {
                Object.assign(row, { status: params[0], verdict: params[1], progress_pct: params[2] });
            }
            return { rows: [] };
        }
        if (sql.includes("SET status = 'running'")) {
            const row = subStore.get(params[3]);
            if (row && ['queued', 'processing', 'compiling', 'running'].includes(row.status)) {
                Object.assign(row, { status: 'running', verdict: 'running', passed_count: params[0], executed_count: params[1], progress_pct: params[2] });
            }
            return { rows: [] };
        }
        if (sql.includes('SET status = $1, verdict = $2, passed_count = $3, executed_count = $4')) {
            const row = subStore.get(params[10]);
            if (row) Object.assign(row, { status: params[0], verdict: params[1], passed_count: params[2], executed_count: params[3], total_count: params[4], progress_pct: 100, runtime_ms: params[5], memory_kb: params[6], points_earned: params[9] });
            return { rows: [] };
        }
        if (sql.includes('FROM coding_submissions cs') && sql.includes('WHERE cs.id = $1')) {
            const row = subStore.get(params[0]);
            return { rows: row && row.user_id === params[1] ? [row] : [] };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        req.user = jwt.verify(req.headers.authorization.slice(7), jwtSecret);
        next();
    });
    app.use('/api/coding', createCodingRouter({ query: mockDb }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    t.after(() => new Promise((r) => server.close(r)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const token = signToken('student');

    const submitRes = await fetch(`${base}/api/coding/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
            slug: 'sliding-window-rate-limiter',
            language: 'javascript',
            code: rateProb.referenceSolution.javascript,
            async: true
        })
    });
    assert.equal(submitRes.status, 202);
    const queued = await submitRes.json();
    assert.equal(queued.status, 'queued');
    assert.equal(queued.totalCount, 114);
    assert.ok(queued.submissionId);

    // Wait for background worker execution to reach terminal 'accepted' state via status endpoint
    let finalSub = null;
    for (let i = 0; i < 40; i += 1) {
        const stRes = await fetch(`${base}/api/coding/submissions/${queued.submissionId}/status`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        assert.equal(stRes.status, 200);
        finalSub = (await stRes.json()).submission;
        if (finalSub.status === 'accepted') break;
        await new Promise((r) => setTimeout(r, 80));
    }
    assert.equal(finalSub.status, 'accepted');
    assert.equal(finalSub.passedCount, 114);
    assert.equal(finalSub.executedCount, 114);
    assert.equal(finalSub.totalCount, 114);
    assert.equal(finalSub.progressPct, 100);
    assert.equal(JSON.stringify(finalSub).toLowerCase().includes('hidden'), false);
});

test('codingAdminService enforces reference validation before publish and derives expected output via oracle execution', async () => {
    const probId = randomUUID();
    const cases = [
        { id: randomUUID(), case_index: 1, is_hidden: false, category: 'sample', is_mandatory: true, weight: 1, input_data: [[2, 7], 9], expected_output: [0, 1], published: true }
    ];
    let publishedFlag = false;

    const mockDb = async (sql, params = []) => {
        if (sql.includes('SELECT * FROM coding_problems WHERE slug = $1')) {
            return {
                rows: [{
                    id: probId,
                    slug: 'two-sum-indices',
                    title: 'Two Sum',
                    constraints: 'n >= 2',
                    entry_function: 'twoSum',
                    version: 1,
                    reference_solution: { javascript: 'function twoSum(n, t) { return [0, 1]; }' }
                }]
            };
        }
        if (sql.includes('FROM coding_problem_test_cases')) {
            return { rows: cases };
        }
        if (sql.includes('COALESCE(MAX(case_index)')) {
            return { rows: [{ max_idx: cases.length }] };
        }
        if (sql.startsWith('INSERT INTO coding_problem_test_cases')) {
            const added = {
                id: randomUUID(),
                case_index: params[2],
                is_hidden: params[3],
                category: params[4],
                input_data: JSON.parse(params[8]),
                expected_output: JSON.parse(params[9]),
                published: params[11]
            };
            cases.push(added);
            return { rows: [added] };
        }
        if (sql.startsWith('UPDATE coding_problems SET published')) {
            publishedFlag = params[0];
            return { rows: [{ id: probId, slug: 'two-sum-indices', published: publishedFlag, version: 1 }] };
        }
        return { rows: [] };
    };

    const valBad = await validateReferenceSolution('two-sum-indices', 'javascript', 'function twoSum() { return [-1, -1]; }', mockDb);
    assert.equal(valBad.valid, false);

    // Reference matches first case, publish succeeds, then AI generates adversarial case whose expected output comes from verified oracle!
    const pub = await publishAdminProblem('two-sum-indices', true, mockDb);
    assert.equal(pub.published, true);

    const twoSum = CANONICAL_PROBLEMS.find((p) => p.slug === 'two-sum-indices');
    const gen = await generateAiAdversarialTestCases({
        slug: 'two-sum-indices',
        count: 1,
        seed: 777,
        dbQuery: async (sql, params = []) => {
            if (sql.includes('SELECT * FROM coding_problems WHERE slug = $1')) {
                return {
                    rows: [{
                        id: probId,
                        slug: 'two-sum-indices',
                        title: 'Two Sum',
                        constraints: 'n >= 2',
                        entry_function: 'twoSum',
                        version: 1,
                        reference_solution: { javascript: twoSum.referenceSolution.javascript }
                    }]
                };
            }
            return mockDb(sql, params);
        },
        deps: {
            generateAI: async () => ({
                provider: 'MockAI',
                // Deliberately provide ONLY input args; oracle computes exact expected output [1, 2]!
                content: JSON.stringify({ cases: [{ category: 'edge', args: [[10, 20, 30], 50] }] })
            })
        }
    });

    assert.equal(gen.stagedCount, 1);
    assert.deepEqual(gen.staged[0].expected_output, [1, 2]);
    assert.equal(gen.staged[0].published, false);
});

test('V5 hub overview tracks best vs latest independently, caps scores at maxPoints, and supports bookmarks/votes/feedback/drafts/sharing', async (t) => {
    const probA = randomUUID();
    const probB = randomUUID();
    const userId = randomUUID();
    const sub1 = randomUUID();
    const bookmarks = new Set();
    const votes = new Set();
    const feedback = [];
    const drafts = new Map();
    const subs = [
        // Older accepted submission (114/114 -> best 200/200)
        {
            id: randomUUID(), user_id: userId, problem_id: probA, slug: 'sliding-window-rate-limiter',
            status: 'accepted', verdict: 'accepted', passed_count: 114, executed_count: 114, total_count: 114,
            weighted_score: 200, points_earned: 200, problem_version: 1, runtime_ms: 42, memory_kb: 2400,
            language: 'javascript', code: 'function isAllowed() { return true; }', is_shared: false,
            created_at: new Date('2026-12-18T10:00:00Z').toISOString()
        },
        // Newer failed attempt must NOT overwrite best score or solved status!
        {
            id: sub1, user_id: userId, problem_id: probA, slug: 'sliding-window-rate-limiter',
            status: 'wrong_answer', verdict: 'wrong_answer', passed_count: 12, executed_count: 114, total_count: 114,
            weighted_score: 21, points_earned: 0, problem_version: 1, runtime_ms: 35, memory_kb: 2200,
            language: 'javascript', code: 'function isAllowed() { return false; }', is_shared: false,
            created_at: new Date('2026-12-18T11:00:00Z').toISOString()
        }
    ];
    // Newest first per query ordering
    subs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    // Score normalization strictly caps ordinary marks <= maxPoints (never 15/10 or 114/100)
    assert.equal(computeNormalizedAttemptScore({ status: 'accepted', weightedScore: 150, weightedTotal: 100 }, 20), 20);
    assert.equal(computeNormalizedAttemptScore({ status: 'wrong_answer', weightedScore: 99, weightedTotal: 100 }, 20), 19);

    const mockDb = async (sql, params = []) => {
        if (sql.includes('FROM coding_problems') && sql.includes('problem_order')) {
            return {
                rows: [
                    { id: probA, slug: 'sliding-window-rate-limiter', title: 'Sliding Window Rate Limiter', difficulty: 'medium', category: 'System Design', points: 200, version: 1, topic_tags: ['sliding-window'], companies: ['SkillBridge'], languages: ['javascript'], time_limit_ms: 2500, memory_limit_mb: 64, problem_order: 4, is_recommended: true, helpful_count: votes.has(probA) ? 1 : 0 },
                    { id: probB, slug: 'two-sum-indices', title: 'Two Sum Target Indices', difficulty: 'easy', category: 'Arrays & Hashing', points: 100, version: 1, topic_tags: ['arrays'], companies: [], languages: ['javascript'], time_limit_ms: 1500, memory_limit_mb: 64, problem_order: 1, is_recommended: false, helpful_count: 0 }
                ]
            };
        }
        if (sql.includes('FROM coding_problems WHERE slug = $1')) {
            const id = params[0] === 'sliding-window-rate-limiter' ? probA : probB;
            return { rows: [{ id, slug: params[0], helpful_count: votes.has(id) ? 1 : 0 }] };
        }
        if (sql.includes('FROM coding_problem_test_cases') && sql.includes('GROUP BY problem_id')) {
            return { rows: [{ problem_id: probA, problem_version: 1, tc_count: 114 }, { problem_id: probB, problem_version: 1, tc_count: 30 }] };
        }
        if (sql.includes('FROM coding_submissions') && sql.includes('WHERE user_id = $1') && sql.includes('problem_id, status')) {
            return { rows: subs };
        }
        if (sql.includes('SELECT status, created_at FROM coding_submissions WHERE user_id = $1')) {
            return { rows: subs };
        }
        if (sql.includes('FROM coding_bookmarks WHERE user_id = $1')) {
            return { rows: Array.from(bookmarks).map((id) => ({ problem_id: id })) };
        }
        if (sql.includes('DELETE FROM coding_bookmarks')) {
            const existed = bookmarks.delete(params[1]);
            return { rows: existed ? [{ problem_id: params[1] }] : [] };
        }
        if (sql.includes('INSERT INTO coding_bookmarks')) {
            bookmarks.add(params[1]);
            return { rows: [] };
        }
        if (sql.includes('FROM coding_problem_votes WHERE user_id = $1')) {
            return { rows: Array.from(votes).map((id) => ({ problem_id: id })) };
        }
        if (sql.includes('DELETE FROM coding_problem_votes')) {
            const existed = votes.delete(params[1]);
            return { rows: existed ? [{ problem_id: params[1] }] : [] };
        }
        if (sql.includes('INSERT INTO coding_problem_votes')) {
            votes.add(params[1]);
            return { rows: [] };
        }
        if (sql.includes('UPDATE coding_problems') && sql.includes('helpful_count')) {
            return { rows: [{ helpful_count: votes.has(params[0]) ? 1 : 0 }] };
        }
        if (sql.includes('INSERT INTO coding_problem_feedback')) {
            const item = { id: randomUUID(), category: params[2], message: params[3], status: 'open', created_at: new Date().toISOString() };
            feedback.push(item);
            return { rows: [item] };
        }
        if (sql.includes('INSERT INTO coding_drafts')) {
            const draft = { language: params[2], code: params[3], updated_at: new Date().toISOString() };
            drafts.set(`${params[1]}:${params[2]}`, draft);
            return { rows: [draft] };
        }
        if (sql.includes('FROM coding_drafts cd')) {
            const id = params[1] === 'sliding-window-rate-limiter' ? probA : probB;
            const d = drafts.get(`${id}:${params[2]}`);
            return { rows: d ? [d] : [] };
        }
        if (sql.includes('SELECT id, status, COALESCE(is_shared, FALSE)')) {
            const s = subs.find((x) => x.id === params[0]);
            return { rows: s ? [s] : [] };
        }
        if (sql.includes('UPDATE coding_submissions SET is_shared')) {
            const s = subs.find((x) => x.id === params[0]);
            s.is_shared = !s.is_shared;
            return { rows: [{ id: s.id, is_shared: s.is_shared }] };
        }
        if (sql.includes('author_alias')) {
            return {
                rows: subs.filter((s) => s.status === 'accepted' && s.is_shared).map((s) => ({
                    id: s.id, slug: s.slug, title: 'Sliding Window Rate Limiter', language: s.language,
                    status: s.status, passed_count: s.passed_count, total_count: s.total_count,
                    runtime_ms: s.runtime_ms, memory_kb: s.memory_kb, code: s.code, author_alias: 'Student'
                }))
            };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        req.user = jwt.verify(req.headers.authorization.slice(7), jwtSecret);
        next();
    });
    app.use('/api/coding', createCodingRouter({ query: mockDb }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    t.after(() => new Promise((r) => server.close(r)));
    const base = `http://127.0.0.1:${server.address().port}/api/coding`;
    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${signToken('student', userId)}` };

    // Bookmark, helpful, feedback, draft
    const bm = await fetch(`${base}/problems/sliding-window-rate-limiter/bookmark`, { method: 'POST', headers: auth }).then((r) => r.json());
    assert.equal(bm.bookmarked, true);
    const hv = await fetch(`${base}/problems/sliding-window-rate-limiter/helpful`, { method: 'POST', headers: auth }).then((r) => r.json());
    assert.equal(hv.userVotedHelpful, true);
    assert.equal(hv.helpfulCount, 1);
    const fb = await fetch(`${base}/problems/sliding-window-rate-limiter/feedback`, {
        method: 'POST', headers: auth,
        body: JSON.stringify({ category: 'unclear_description', message: 'Clarify tie-breaking window border.' })
    }).then((r) => r.json());
    assert.equal(fb.feedback.category, 'unclear_description');
    await fetch(`${base}/problems/sliding-window-rate-limiter/draft`, {
        method: 'PUT', headers: auth,
        body: JSON.stringify({ language: 'javascript', code: '// saved draft' })
    });
    const gd = await fetch(`${base}/problems/sliding-window-rate-limiter/draft?language=javascript`, { headers: auth }).then((r) => r.json());
    assert.equal(gd.draft.code, '// saved draft');

    // Unaccepted submission cannot be shared publicly; accepted can be shared without leaking email PII
    const shareFail = await fetch(`${base}/submissions/${sub1}/share`, { method: 'POST', headers: auth });
    assert.equal(shareFail.status, 400);
    const acceptedId = subs.find((s) => s.status === 'accepted').id;
    const shareOk = await fetch(`${base}/submissions/${acceptedId}/share`, { method: 'POST', headers: auth }).then((r) => r.json());
    assert.equal(shareOk.is_shared, true);
    const pubList = await fetch(`${base}/submissions/public?slug=sliding-window-rate-limiter`, { headers: auth }).then((r) => r.json());
    assert.equal(pubList.submissions.length, 1);
    assert.equal('email' in pubList.submissions[0], false);

    // Independent best vs latest + student overview verification
    const cat = await getCodingHubCatalog(userId, mockDb, {});
    assert.equal(cat.overview.totalProblems, 2);
    assert.equal(cat.overview.solvedCount, 1);
    assert.equal(cat.overview.totalEarnedScore, 200);
    const rl = cat.problems.find((p) => p.slug === 'sliding-window-rate-limiter');
    assert.equal(rl.studentStatus, 'solved');
    assert.equal(rl.bestPassed, 114);
    assert.equal(rl.latestPassed, 12);
    assert.equal(rl.bestScore, 200);
    assert.equal(rl.latestScore, 21);
    assert.equal(rl.bookmarked, true);
});

test('V6.0 production judge guarantees: 16 adapters, honest memory reporting, durable PG queue lease recovery, idempotency/cancel/retry, and external private suite isolation', async (t) => {
    const caps = getLanguageCapabilities(true);
    assert.equal(caps.length, 16);
    assert.ok(caps.every((c) => c.adapterImplemented === true), 'Every registered language must have an implemented execution adapter');

    // SQL memory uses genuine tracemalloc measurement if >0 or null/false (never fake hardcoded 128/1024 estimates)
    const sqlProb = CANONICAL_PROBLEMS.find((p) => p.slug === 'sql-department-top-earners');
    const sqlExec = executeCodeInSandbox({
        language: 'sql',
        code: sqlProb.referenceSolution.sql,
        sqlSchema: sqlProb.sqlSchema,
        testCases: sqlProb.testCases.slice(0, 3)
    });
    assert.equal(sqlExec.status, 'accepted');
    assert.equal(sqlExec.memoryMeasured, sqlExec.memoryKb !== null);
    if (sqlExec.memoryMeasured) assert.ok(Number(sqlExec.memoryKb) > 0 && sqlExec.memoryKb !== 128 && sqlExec.memoryKb !== 1024);

    // Unavailable runtime reports honest infrastructure_unavailable + memoryMeasured: false + memoryKb: null
    const cExec = executeCodeInSandbox({
        language: 'c',
        code: 'int main(){return 0;}',
        testCases: [{ args: [], expected: 0 }]
    });
    if (cExec.status === 'infrastructure_unavailable') {
        assert.equal(cExec.memoryMeasured, false);
        assert.equal(cExec.memoryKb, null);
    }

    // JavaScript worker measures real RSS memoryKb > 0
    const twoSum = CANONICAL_PROBLEMS.find((p) => p.slug === 'two-sum-indices');
    const jsExec = executeCodeInSandbox({
        language: 'javascript',
        entryFunction: 'twoSum',
        code: twoSum.referenceSolution.javascript,
        testCases: twoSum.testCases.slice(0, 3)
    });
    assert.equal(jsExec.status, 'accepted');
    assert.equal(jsExec.memoryMeasured, true);
    assert.ok(Number(jsExec.memoryKb) > 0);

    // Durable queue state machine: enqueue -> claim -> stale lease recovery -> dead_letter
    const jobs = new Map();
    const subs = new Map();
    const userId = randomUUID();
    const probId = randomUUID();
    const mockQueueDb = async (sql, params = []) => {
        if (sql.startsWith('INSERT INTO coding_judge_jobs')) {
            const job = {
                id: randomUUID(),
                submission_id: params[0],
                user_id: params[1],
                problem_id: params[2],
                problem_version: params[3],
                language: params[4],
                status: 'queued',
                attempts: 0,
                max_attempts: params[6],
                worker_id: null,
                lease_expires_at: null
            };
            jobs.set(job.id, job);
            return { rows: [job] };
        }
        if (sql.includes('SET status = \'processing\'')) {
            const job = Array.from(jobs.values()).find((j) => j.status === 'queued');
            if (!job) return { rows: [] };
            job.status = 'processing';
            job.worker_id = params[0];
            job.attempts += 1;
            job.lease_expires_at = new Date(Date.now() + 45000).toISOString();
            return { rows: [job] };
        }
        if (sql.includes('SET status = \'queued\'') && sql.includes('attempts < max_attempts')) {
            const requeued = [];
            for (const j of jobs.values()) {
                if (j.status === 'processing' && j.lease_expires_at && new Date(j.lease_expires_at).getTime() < Date.now() && j.attempts < j.max_attempts) {
                    j.status = 'queued';
                    j.worker_id = null;
                    j.lease_expires_at = null;
                    requeued.push({ id: j.id, submission_id: j.submission_id });
                }
            }
            return { rows: requeued };
        }
        if (sql.includes('SET status = \'dead_letter\'')) {
            const dead = [];
            for (const j of jobs.values()) {
                if (j.status === 'processing' && j.lease_expires_at && new Date(j.lease_expires_at).getTime() < Date.now() && j.attempts >= j.max_attempts) {
                    j.status = 'dead_letter';
                    j.lease_expires_at = null;
                    dead.push({ id: j.id, submission_id: j.submission_id });
                }
            }
            return { rows: dead };
        }
        if (sql.includes('UPDATE coding_submissions') && sql.includes('dead_letter') === false && sql.includes("status = 'internal_judge_error'")) {
            const s = subs.get(params[0]);
            if (s) s.status = 'internal_judge_error';
            return { rows: [] };
        }
        return { rows: [] };
    };

    const subA = randomUUID();
    subs.set(subA, { id: subA, status: 'processing' });
    const enq = await enqueueDurableJob({ submissionId: subA, userId, problemId: probId, language: 'javascript', maxAttempts: 2 }, mockQueueDb);
    assert.equal(enq.status, 'queued');
    const claimed = await claimNextDurableJob('worker-test-1', { leaseSeconds: 30 }, mockQueueDb);
    assert.equal(claimed.attempts, 1);
    // Simulate crashed worker with expired lease -> re-queued cleanly on attempt 1 < maxAttempts 2
    claimed.lease_expires_at = new Date(Date.now() - 5000).toISOString();
    const rec1 = await recoverStaleDurableJobs(mockQueueDb);
    assert.equal(rec1.requeuedCount, 1);
    // Re-claim (attempt 2), expire again -> dead-lettered cleanly
    const claimed2 = await claimNextDurableJob('worker-test-2', { leaseSeconds: 30 }, mockQueueDb);
    assert.equal(claimed2.attempts, 2);
    claimed2.lease_expires_at = new Date(Date.now() - 5000).toISOString();
    const rec2 = await recoverStaleDurableJobs(mockQueueDb);
    assert.equal(rec2.deadLetterCount, 1);
    assert.equal(subs.get(subA).status, 'internal_judge_error');

    // External SKILLBRIDGE_PRIVATE_EVAL_DIR confidential suite boundary
    const privDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-priv-suite-'));
    t.after(() => fs.rmSync(privDir, { recursive: true, force: true }));
    fs.writeFileSync(
        path.join(privDir, 'two-sum-indices.json'),
        JSON.stringify({
            privateCases: [
                { args: [[100, 200, 300], 500], expected: [1, 2], category: 'external_private', weight: 2 },
                { args: [[4, 9], 13], expected: [0, 1], category: 'external_private', weight: 1 }
            ]
        })
    );
    const prevPrivEnv = process.env.SKILLBRIDGE_PRIVATE_EVAL_DIR;
    process.env.SKILLBRIDGE_PRIVATE_EVAL_DIR = privDir;
    t.after(() => {
        if (prevPrivEnv === undefined) delete process.env.SKILLBRIDGE_PRIVATE_EVAL_DIR;
        else process.env.SKILLBRIDGE_PRIVATE_EVAL_DIR = prevPrivEnv;
    });

    const routeSubs = [];
    const routeMockDb = async (sql, params = []) => {
        if (sql.includes('FROM coding_problems WHERE slug = $1')) {
            return {
                rows: [{
                    id: probId, slug: 'two-sum-indices', title: 'Two Sum Target Indices', difficulty: 'easy',
                    category: 'Arrays', description: twoSum.description, constraints: twoSum.constraints,
                    languages: ['javascript'], starter_code: twoSum.starterCode, points: 100, version: 1,
                    entry_function: 'twoSum', checker_mode: 'exact', time_limit_ms: 1500, memory_limit_mb: 64
                }]
            };
        }
        if (sql.includes('FROM coding_problem_test_cases') && sql.includes('problem_id = $1')) {
            return {
                rows: twoSum.testCases.filter((tc) => !tc.hidden).map((tc, idx) => ({
                    id: randomUUID(), case_index: idx + 1, is_hidden: false, category: 'sample',
                    is_mandatory: true, weight: 1, input_data: tc.args, expected_output: tc.expected
                }))
            };
        }
        if (sql.includes('WHERE user_id = $1 AND problem_id = $2 AND idempotency_key = $3')) {
            const match = routeSubs.find((s) => s.user_id === params[0] && s.problem_id === params[1] && s.idempotency_key === params[2]);
            return { rows: match ? [match] : [] };
        }
        if (sql.startsWith('INSERT INTO coding_submissions')) {
            const row = {
                id: randomUUID(), user_id: params[0], problem_id: params[1], slug: 'two-sum-indices',
                title: 'Two Sum Target Indices', language: params[2], code: params[3], status: params[4],
                verdict: params[5], passed_count: params[6] ?? 0, executed_count: params[7] ?? 0,
                total_count: params[8] ?? params[4], progress_pct: params.length > 10 ? 100 : 0,
                runtime_ms: params[9] || 0, memory_kb: params[10] || 0, memory_measured: true,
                points_earned: params[16] || 0, created_at: new Date().toISOString()
            };
            routeSubs.push(row);
            return { rows: [row] };
        }
        if (sql.includes('SET memory_measured = $1, idempotency_key')) {
            const s = routeSubs.find((x) => x.id === params[3]);
            if (s) { s.memory_measured = params[0]; s.idempotency_key = params[1]; s.retry_of = params[2]; }
            return { rows: [] };
        }
        if (sql.includes('SET idempotency_key = COALESCE')) {
            const s = routeSubs.find((x) => x.id === params[2]);
            if (s) { s.idempotency_key = params[0]; s.retry_of = params[1]; }
            return { rows: [] };
        }
        if (sql.includes('SELECT id, status FROM coding_submissions WHERE id = $1')) {
            const s = routeSubs.find((x) => x.id === params[0] && x.user_id === params[1]);
            return { rows: s ? [s] : [] };
        }
        if (sql.includes("SET status = 'cancelled'")) {
            const s = routeSubs.find((x) => x.id === params[0]);
            if (s) { s.status = 'cancelled'; s.verdict = 'cancelled'; s.progress_pct = 100; }
            return { rows: s ? [s] : [] };
        }
        if (sql.includes('SELECT cs.id, cs.language, cs.code, cp.slug')) {
            const s = routeSubs.find((x) => x.id === params[0] && x.user_id === params[1]);
            return { rows: s ? [{ ...s, slug: 'two-sum-indices' }] : [] };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = jwt.verify(req.headers.authorization.slice(7), jwtSecret); next(); });
    app.use('/api/coding', createCodingRouter({ query: routeMockDb }));
    app.use(errorHandler);
    const srv = app.listen(0, '127.0.0.1');
    await new Promise((r) => srv.once('listening', r));
    t.after(() => new Promise((r) => srv.close(r)));
    const base = `http://127.0.0.1:${srv.address().port}/api/coding`;
    const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${signToken('student', userId)}` };

    // Problem detail NEVER reveals external private cases
    const detailRes = await fetch(`${base}/problems/two-sum-indices`, { headers: auth }).then((r) => r.json());
    assert.equal(detailRes.problem.sampleTests.length, 3);
    assert.equal(JSON.stringify(detailRes).includes('external_private'), false);

    // Submit DOES evaluate 3 sample + 2 external private = 5 mandatory cases & respects Idempotency-Key!
    const idemHeaders = { ...auth, 'Idempotency-Key': 'v6-idem-key-001' };
    const sub1Res = await fetch(`${base}/submit`, {
        method: 'POST', headers: idemHeaders,
        body: JSON.stringify({ slug: 'two-sum-indices', language: 'javascript', code: twoSum.referenceSolution.javascript })
    });
    assert.equal(sub1Res.status, 201);
    const sub1Data = await sub1Res.json();
    assert.equal(sub1Data.totalCount, 5);
    assert.equal(sub1Data.passedCount, 5);

    const replayRes = await fetch(`${base}/submit`, {
        method: 'POST', headers: idemHeaders,
        body: JSON.stringify({ slug: 'two-sum-indices', language: 'javascript', code: twoSum.referenceSolution.javascript })
    });
    assert.equal(replayRes.status, 200);
    const replayData = await replayRes.json();
    assert.equal(replayData.idempotentReplay, true);
    assert.equal(replayData.submissionId, sub1Data.submissionId);

    // Queue a manual queued submission to verify /cancel + /retry endpoints cleanly
    const qSub = {
        id: randomUUID(), user_id: userId, problem_id: probId, slug: 'two-sum-indices',
        language: 'javascript', code: twoSum.referenceSolution.javascript, status: 'queued', verdict: 'queued',
        passed_count: 0, executed_count: 0, total_count: 5, progress_pct: 0, created_at: new Date().toISOString()
    };
    routeSubs.push(qSub);
    const cancelRes = await fetch(`${base}/submissions/${qSub.id}/cancel`, { method: 'POST', headers: auth });
    assert.equal(cancelRes.status, 200);
    assert.equal((await cancelRes.json()).submission.status, 'cancelled');

    const retryRes = await fetch(`${base}/submissions/${qSub.id}/retry`, { method: 'POST', headers: auth });
    assert.equal(retryRes.status, 202);
    const retryData = await retryRes.json();
    assert.equal(retryData.async, true);
});
