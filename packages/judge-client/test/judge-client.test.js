import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ALL_LANGUAGES,
    SUPPORTED_LANGUAGES,
    SkillBridgeJudgeClient,
    formatVerdictSummary,
    redactHiddenTestCases
} from '../src/index.js';

test('judge-client enforces 7 languages, hidden redaction, and verdict formatting', () => {
    assert.equal(SUPPORTED_LANGUAGES.length, 7);
    assert.equal(ALL_LANGUAGES.length, 16);
    const cleaned = redactHiddenTestCases({
        verdict: 'wrong_answer',
        passedCount: 3,
        totalCount: 15,
        publicPassed: 3,
        publicTotal: 3,
        hiddenPassed: 0,
        hiddenTotal: 12,
        testResults: [
            { index: 1, hidden: false, passed: true, verdict: 'accepted', input: [[1, 2], 3], expected: [0, 1] },
            { index: 4, hidden: true, passed: false, verdict: 'wrong_answer', input: [[99, 1], 100], expected: [0, 1] }
        ]
    });
    assert.equal('input' in cleaned.testResults[1], false);
    assert.equal('expected' in cleaned.testResults[1], false);
    assert.match(formatVerdictSummary(cleaned), /Public 3\/3 · Hidden 0\/12 · Total 3\/15/);
});

test('SkillBridgeJudgeClient supports async submit, status polling, and worker health', async () => {
    const calls = [];
    const client = new SkillBridgeJudgeClient({
        baseUrl: 'http://localhost:4000/api/coding/',
        token: 'tok-123',
        fetchImpl: async (url, init = {}) => {
            calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
            if (url.endsWith('/submit')) {
                return {
                    ok: true,
                    json: async () => ({ id: 'sub-42', submissionId: 'sub-42', status: 'queued', passedCount: 0, totalCount: 114 })
                };
            }
            if (url.endsWith('/submissions/sub-42/status')) {
                return {
                    ok: true,
                    json: async () => ({ id: 'sub-42', status: 'accepted', passedCount: 114, executedCount: 114, totalCount: 114, progressPct: 100 })
                };
            }
            return {
                ok: true,
                json: async () => ({ activeJobs: 0, supportedLanguages: 7 })
            };
        }
    });

    const queued = await client.submitSolution({ slug: 'sliding-window-rate-limiter', language: 'javascript', code: 'function solution(){}', async: true });
    assert.equal(queued.status, 'queued');
    assert.equal(calls[0].body.async, true);

    const status = await client.getSubmissionStatus('sub-42');
    assert.equal(status.passedCount, 114);
    assert.equal(status.progressPct, 100);

    const health = await client.getWorkerHealth();
    assert.equal(health.supportedLanguages, 7);

    await client.listProblems('difficulty=easy');
    await client.toggleBookmark('two-sum-indices');
    await client.saveDraft({ slug: 'two-sum-indices', language: 'javascript', code: '// draft' });
    await client.getDraft('two-sum-indices', 'javascript');
    await client.shareSubmission('sub-42');
    await client.listPublicSubmissions({ slug: 'two-sum-indices', language: 'javascript' });
    await client.cancelSubmission('sub-42');
    await client.retrySubmission('sub-42', { idempotencyKey: 'retry-k1' });
    assert.ok(calls.some((c) => c.url.endsWith('/problems?difficulty=easy')));
    assert.ok(calls.some((c) => c.url.endsWith('/problems/two-sum-indices/bookmark') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.endsWith('/submissions/public?slug=two-sum-indices&language=javascript')));
    assert.ok(calls.some((c) => c.url.endsWith('/submissions/sub-42/cancel') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.endsWith('/submissions/sub-42/retry') && c.method === 'POST' && c.body?.idempotencyKey === 'retry-k1'));
});
