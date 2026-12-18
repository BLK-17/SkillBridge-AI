import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { executeCodeInSandbox } from '../services/coding/codeExecutor.js';
import { generateCodingHint } from '../services/coding/codingService.js';
import { createCodingRouter } from '../routes/coding.js';

function signStudent() {
    return jwt.sign({ userId: randomUUID(), role: 'student', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('executeCodeInSandbox executes JavaScript safely and blocks process/require access', () => {
    const ok = executeCodeInSandbox({
        language: 'javascript',
        entryFunction: 'twoSum',
        code: 'function twoSum(nums, target) { const m = new Map(); for (let i=0;i<nums.length;i++){ if(m.has(target-nums[i])) return [m.get(target-nums[i]),i]; m.set(nums[i],i);} return []; }',
        testCases: [
            { args: [[2, 7, 11, 15], 9], expected: [0, 1], hidden: false },
            { args: [[3, 3], 6], expected: [0, 1], hidden: true }
        ]
    });
    assert.equal(ok.status, 'accepted');
    assert.equal(ok.passedCount, 2);

    const blocked = executeCodeInSandbox({
        language: 'javascript',
        entryFunction: 'twoSum',
        code: 'function twoSum() { return process.env; }',
        testCases: [{ args: [[1, 2], 3], expected: [0, 1] }]
    });
    assert.equal(blocked.status, 'runtime_error');
    assert.match(blocked.error, /Disallowed/);
});

test('executeCodeInSandbox executes isolated Python when py launcher is present', () => {
    const pyRes = executeCodeInSandbox({
        language: 'python',
        entryFunction: 'isValidBrackets',
        code: 'def isValidBrackets(s):\n    pairs={")":"(","}":"{","]":"["}\n    st=[]\n    for c in s:\n        if c in pairs:\n            if not st or st.pop()!=pairs[c]: return False\n        else: st.append(c)\n    return len(st)==0',
        testCases: [{ args: ['()[]'], expected: true, hidden: false }]
    });
    assert.equal(pyRes.status, 'accepted');
    assert.equal(pyRes.passedCount, 1);

    const blockedPy = executeCodeInSandbox({
        language: 'python',
        entryFunction: 'isValidBrackets',
        code: 'import os\ndef isValidBrackets(s): return True',
        testCases: [{ args: ['()'], expected: true }]
    });
    assert.equal(blockedPy.status, 'runtime_error');
});

test('generateCodingHint uses fallback when AI provider is offline and codingRouter handles run/submit', async (t) => {
    const hint = await generateCodingHint({
        slug: 'two-sum-indices',
        language: 'javascript',
        deps: { generateAI: async () => { throw new Error('offline'); } }
    });
    assert.equal(hint.source, 'fallback');
    assert.match(hint.hint, /hash map/i);

    const submissions = [];
    const mockQuery = async (sql, params = []) => {
        if (sql.includes('FROM coding_problems WHERE slug = $1')) {
            return { rows: [{ id: randomUUID(), slug: params[0], title: 'Two Sum', difficulty: 'easy', category: 'Arrays', description: 'desc', languages: ['javascript'], starter_code: {}, test_cases: [], points: 100 }] };
        }
        if (sql.startsWith('INSERT INTO coding_submissions')) {
            const sub = { id: randomUUID(), status: params[4], passed_count: params[5], total_count: params[6], runtime_ms: params[7], points_earned: params[8] };
            submissions.push(sub);
            return { rows: [sub] };
        }
        if (sql.includes('FROM coding_submissions cs')) {
            return { rows: submissions };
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
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const token = signStudent();

    const submitRes = await fetch(`${base}/api/coding/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
            slug: 'two-sum-indices',
            language: 'javascript',
            code: 'function twoSum(nums, target) { const m = new Map(); for (let i=0;i<nums.length;i++){ if(m.has(target-nums[i])) return [m.get(target-nums[i]),i]; m.set(nums[i],i);} return []; }'
        })
    });
    assert.equal(submitRes.status, 201);
    const data = await submitRes.json();
    assert.equal(data.status, 'accepted');
    assert.equal(data.passedCount, 15);
    assert.equal(data.publicPassed, 3);
    assert.equal(data.hiddenPassed, 12);
    assert.equal(data.hiddenTestsConfidential, true);
    assert.equal(data.testResults.filter((t) => t.hidden).every((t) => !('input' in t) && !('expected' in t) && !('actual' in t)), true);
});
