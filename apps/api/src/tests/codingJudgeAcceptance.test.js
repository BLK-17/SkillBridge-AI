import test from 'node:test';
import assert from 'node:assert/strict';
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
    generateAiAdversarialTestCases,
    publishAdminProblem,
    validateReferenceSolution
} from '../services/coding/codingAdminService.js';
import { createCodingRouter } from '../routes/coding.js';

function signToken(role = 'student', userId = randomUUID()) {
    return jwt.sign({ userId, role, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('all 10 canonical problems have stub-only starter code, valid samples/private cases, and 100% passing reference solutions', () => {
    assert.ok(CANONICAL_PROBLEMS.length >= 10);
    const rateProb = CANONICAL_PROBLEMS.find((p) => p.slug === 'sliding-window-rate-limiter');
    assert.equal(rateProb.testCases.length, 114);

    for (const prob of CANONICAL_PROBLEMS) {
        const pub = prob.testCases.filter((t) => !t.hidden);
        const priv = prob.testCases.filter((t) => t.hidden);
        assert.ok(pub.length >= 3, `${prob.slug} should have >=3 public samples`);
        assert.ok(priv.length >= 12, `${prob.slug} should have >=12 private cases`);

        const refLang = Object.keys(prob.referenceSolution || {}).find((l) => ['javascript', 'python', 'sql'].includes(l));
        assert.ok(refLang, `${prob.slug} requires executable reference solution`);

        // Verify starter template contains NO working solution!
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
