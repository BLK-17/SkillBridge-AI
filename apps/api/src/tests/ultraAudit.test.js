import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import pool, { query, closeDatabase } from '../services/db.js';
import { jwtSecret } from '../config/env.js';
import { authenticateToken, requireRole } from '../middleware/authMiddleware.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { studentRouter } from '../routes/student.js';
import { aiRouter } from '../routes/ai.js';
import { projectReviewRouter } from '../routes/projectReviews.js';
import { preserveRoadmapProgress } from '../services/roadmapStateService.js';
import { saveStudentSkill } from '../services/studentSkillService.js';
import { resetProviderHealth } from '../services/ai/provider.js';
import { finalizeInterviewReport } from '../services/interviewFinalizationService.js';

const student = randomUUID(), college = randomUUID(), skill = randomUUID();
const skillName = `Audit skill ${skill}`;
let server, base;
const token = (id = student, role = 'student') => jwt.sign({ userId: id, role }, jwtSecret, { expiresIn: '1h' });
async function request(path, body, auth = token()) {
    const response = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
}
async function liveRequest(sessionId, auth = token()) {
    const response = await fetch(`${base}/ai/mock-interview/session/${sessionId}/live`, {
        headers: auth ? { Authorization: `Bearer ${auth}` } : {}
    });
    return { status: response.status, cacheControl: response.headers.get('cache-control'), data: await response.json() };
}
async function sessionWithAnswers(count = 0, status = 'in_progress') {
    const id = (await query("INSERT INTO interview_sessions(user_id,target_role,interview_type,status) VALUES($1,'Backend Developer','Technical',$2) RETURNING id", [student, status])).rows[0].id;
    for (let index = 0; index < Math.max(1, count); index++) {
        const question = (await query("INSERT INTO interview_questions(session_id,question_text,order_index) VALUES($1,'Explain a transaction.', $2) RETURNING id", [id, index])).rows[0].id;
        if (index < count) await query("INSERT INTO interview_responses(session_id,question_id,response_text,feedback,score) VALUES($1,$2,'I do not know.','Insufficient detail to assess.',10)", [id, question]);
    }
    return id;
}
test.before(async () => {
    for (const provider of ['GROQ', 'GEMINI', 'OPENROUTER', 'NVIDIA']) process.env[`${provider}_API_KEY`] = '';
    for (const [id, role] of [[student, 'student'], [college, 'college']]) await query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)', [id, 'Ultra audit fixture', `${id}@example.invalid`, 'test-only', role]);
    await query('INSERT INTO skills(id,name,category,description) VALUES($1,$2,\'Original\',\'Shared catalog description\')', [skill, skillName]);
    const app = express();
    app.use(express.json(), authenticateToken);
    app.use('/students', requireRole('student'), studentRouter);
    app.use('/ai', aiRouter);
    app.use('/college', projectReviewRouter);
    app.use(errorHandler);
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
});

test('personal skill updates cannot rewrite shared catalog metadata or attest their own source', async () => {
    const response = await request('/students/me/skills', { name: skillName.toUpperCase(), category: 'Forged', description: 'Changed by another student', have: 50, need: 80, source: 'verified' });
    assert.equal(response.status, 201);
    const catalog = (await query('SELECT id,category,description FROM skills WHERE lower(name)=lower($1)', [skillName])).rows;
    assert.equal(catalog.length, 1, 'case variations must resolve the existing canonical skill');
    assert.equal(catalog[0].category, 'Original');
    assert.equal(catalog[0].description, 'Shared catalog description');
    assert.equal(response.data.skill.source, 'self_reported');
});

test('a proficiency estimate alone never marks learning activity completed', () => {
    const output = preserveRoadmapProgress([
        { key: 'first', title: 'First', currentLevel: 100, targetLevel: 80, prerequisites: [] },
        { key: 'second', title: 'Second', currentLevel: 0, targetLevel: 80, prerequisites: ['first'] }
    ], []);
    assert.equal(output[0].status, 'available');
    assert.equal(output[0].progress, 0);
    assert.equal(output[1].status, 'locked');
});

test('live interview heartbeat returns only owned confirmed progress and original server timing without writes', async () => {
    const id = await sessionWithAnswers(2);
    const pending = (await query("INSERT INTO interview_questions(session_id,question_text,order_index) VALUES($1,'Private pending question',2) RETURNING id", [id])).rows[0].id;
    await query("UPDATE interview_sessions SET duration='15 min',created_at='2026-12-03T10:00:00Z' WHERE id=$1", [id]);
    const before = (await query('SELECT status,updated_at FROM interview_sessions WHERE id=$1', [id])).rows[0];
    const live = await liveRequest(id);
    assert.equal(live.status, 200);
    assert.equal(live.cacheControl, 'no-store');
    assert.deepEqual(Object.keys(live.data).sort(), ['sessionId','status','serverNow','startedAt','expiresAt','confirmedAnswers','totalQuestions','currentQuestionId','reportAvailable'].sort());
    assert.equal(live.data.sessionId, id);
    assert.equal(live.data.status, 'in_progress');
    assert.equal(live.data.confirmedAnswers, 2);
    assert.equal(live.data.totalQuestions, 5);
    assert.equal(live.data.currentQuestionId, pending);
    assert.equal(live.data.reportAvailable, false);
    assert.equal(live.data.startedAt, '2026-12-03T10:00:00.000Z');
    assert.equal(live.data.expiresAt, '2026-12-03T10:15:00.000Z');
    assert.ok(Math.abs(Date.now() - Date.parse(live.data.serverNow)) < 5000);
    assert.deepEqual((await query('SELECT status,updated_at FROM interview_sessions WHERE id=$1', [id])).rows[0], before, 'Heartbeat must not terminate expired sessions or update activity');
    assert.equal((await liveRequest(id)).data.expiresAt, live.data.expiresAt);
});

test('live heartbeat enforces student role, ownership and indistinguishable missing-session errors', async () => {
    const id = await sessionWithAnswers();
    const other = randomUUID();
    await query("INSERT INTO users(id,name,email,password_hash,role) VALUES($1,'Other live fixture',$2,'test-only','student')", [other, `${other}@example.invalid`]);
    try {
        const forbidden = await liveRequest(id, token(college, 'college'));
        assert.equal(forbidden.status, 403);
        assert.equal(forbidden.data.code, 'STUDENT_REQUIRED');
        const ownedByAnother = await liveRequest(id, token(other));
        const absent = await liveRequest(randomUUID(), token(other));
        assert.equal(ownedByAnother.status, 404);
        assert.deepEqual(ownedByAnother.data, absent.data);
    } finally { await query('DELETE FROM users WHERE id=$1', [other]); }
});

test('live heartbeat reflects completed and terminated sessions without exposing report or answer content', async () => {
    for (const status of ['completed', 'terminated']) {
        const id = await sessionWithAnswers(5);
        await query('UPDATE interview_sessions SET status=$1,evaluation_report=$2 WHERE id=$3', [status, status === 'completed' ? JSON.stringify({ privateFeedback: 'private saved report' }) : null, id]);
        const live = await liveRequest(id);
        assert.equal(live.status, 200);
        assert.equal(live.data.status, status);
        assert.equal(live.data.confirmedAnswers, 5);
        assert.equal(live.data.currentQuestionId, null);
        assert.equal(live.data.reportAvailable, status === 'completed');
        assert.doesNotMatch(JSON.stringify(live.data), /private saved report|I do not know|question_text|response_text|evaluation_report/);
    }
});

test('live heartbeat rejects malformed identifiers and unauthenticated access', async () => {
    assert.equal((await liveRequest('not-a-uuid')).status, 400);
    assert.equal((await liveRequest(randomUUID(), null)).status, 401);
});

test('unknown end actions cannot complete an unanswered interview', async () => {
    const id = await sessionWithAnswers();
    const response = await request('/ai/mock-interview/end', { sessionId: id, action: 'complete' });
    assert.equal(response.status, 400);
    assert.equal((await query('SELECT status FROM interview_sessions WHERE id=$1', [id])).rows[0].status, 'in_progress');
});

test('early termination reports recorded evidence without invented praise or AI attribution', async () => {
    const id = await sessionWithAnswers(1);
    const response = await request('/ai/mock-interview/end', { sessionId: id, action: 'terminate' });
    assert.equal(response.status, 200);
    assert.equal(response.data.aiGenerated, false);
    assert.deepEqual(response.data.strengths, []);
    assert.deepEqual(response.data.technicalSkillsToImprove, []);
    assert.equal(response.data.overallScore, 10);
    assert.equal(response.data.questionsAttempted, 1);
});

test('evaluation never revives a terminated interview even when five responses exist', async () => {
    const id = await sessionWithAnswers(5, 'terminated');
    assert.equal((await request('/ai/mock-interview/evaluate', { sessionId: id })).status, 409);
    assert.equal((await query('SELECT status FROM interview_sessions WHERE id=$1', [id])).rows[0].status, 'terminated');
});

test('interview operations enforce student permissions inside the AI router', async () => {
    const response = await request('/ai/mock-interview/start', { targetRole: 'Backend Developer', interviewType: 'Technical', difficulty: 'Medium', duration: '15 min' }, token(college, 'college'));
    assert.equal(response.status, 403);
});

test('invalid faculty reviews receive a client error through the actual production handler', async () => {
    const response = await request(`/college/project-reviews/${student}/capstone`, { decision: 'approved' }, token(college, 'college'));
    assert.equal(response.status, 400);
});

test('five-question fallback interview completes, reloads saved feedback and denies another student', async () => {
    const started = await request('/ai/mock-interview/start', { targetRole: 'Backend Developer', interviewType: 'Technical', difficulty: 'Medium', duration: '15 min' });
    assert.equal(started.status, 200);
    const id = started.data.sessionId;
    for (let index = 0; index < 5; index++) {
        const answer = await request('/ai/mock-interview/answer', { sessionId: id, answerText: 'I inspect the logs, reproduce the issue with a failing test, use a database transaction and verify rollback before deployment.' });
        assert.equal(answer.status, 200);
        assert.equal(answer.data.isComplete, index === 4);
    }
    assert.equal(Number((await query('SELECT count(*) FROM interview_questions WHERE session_id=$1', [id])).rows[0].count), 5);
    const evaluated = await request('/ai/mock-interview/evaluate', { sessionId: id });
    assert.equal(evaluated.status, 200);
    assert.equal(evaluated.data.generationSource, 'fallback');
    const repeated = await request('/ai/mock-interview/evaluate', { sessionId: id });
    assert.deepEqual(repeated.data, evaluated.data);
    const reloaded = await fetch(base + `/ai/mock-interview/session/${id}`, { headers: { Authorization: `Bearer ${token()}` } });
    assert.deepEqual((await reloaded.json()).report, evaluated.data);
    assert.ok((await query('SELECT ended_at FROM interview_sessions WHERE id=$1', [id])).rows[0].ended_at);
    assert.equal((await request('/ai/mock-interview/evaluate', { sessionId: id }, token(randomUUID()))).status, 404);
    assert.equal((await request('/ai/mock-interview/end', { sessionId: id, action: 'terminate' })).status, 409);
});

test('concurrent tab warnings serialize into one warning and one termination', async () => {
    const id = await sessionWithAnswers();
    const results = await Promise.all([1, 2].map(() => request('/ai/mock-interview/end', { sessionId: id, action: 'tab_warning' })));
    assert.deepEqual(results.map(result => result.status), [200, 200]);
    assert.equal(results.filter(result => result.data.warningShown).length, 1);
    assert.equal(results.filter(result => result.data.terminated).length, 1);
    const saved = (await query('SELECT status,tab_switch_count FROM interview_sessions WHERE id=$1', [id])).rows[0];
    assert.equal(saved.status, 'terminated');
    assert.equal(saved.tab_switch_count, 2);
});

test('failed personal skill writes roll back a newly inserted catalog entry', async () => {
    const name = `Rollback ${randomUUID()}`;
    await assert.rejects(saveStudentSkill(randomUUID(), { name, currentLevel: 50, targetLevel: 80, confidence: 40 }), { code: '23503' });
    assert.equal((await query('SELECT id FROM skills WHERE name=$1', [name])).rows.length, 0);
});

test('interview identifiers and pagination reject invalid input and history excludes full reports', async () => {
    assert.equal((await request('/ai/mock-interview/evaluate', { sessionId: 'invalid' })).status, 400);
    const get = path => fetch(base + path, { headers: { Authorization: `Bearer ${token()}` } });
    assert.equal((await get('/ai/mock-interview/session/invalid')).status, 400);
    assert.equal((await get('/ai/mock-interview/history?limit=10001')).status, 400);
    const page = await (await get('/ai/mock-interview/history?limit=2')).json();
    const next = await (await get('/ai/mock-interview/history?limit=2&offset=2')).json();
    assert.equal(page.length, 2);
    assert.ok(page.every(row => row.user_id === student && !('evaluation_report' in row)));
    assert.ok(next.every(row => !page.some(first => first.id === row.id)));
});

test('mocked summary cannot invent weakness evidence and repeat evaluation spends no extra call', async t => {
    const id = await sessionWithAnswers(5);
    await query('INSERT INTO user_skills(user_id,skill_id,current_level,target_level) VALUES($1,$2,30,80) ON CONFLICT DO NOTHING', [student, skill]);
    const nativeFetch = globalThis.fetch;
    let calls = 0;
    process.env.GROQ_API_KEY = 'fixture-key-for-mocked-transport';
    process.env.AI_PROVIDER_ROTATION = 'groq';
    resetProviderHealth();
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (String(url).startsWith(base)) return nativeFetch(url, options);
        calls++;
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ summary: 'Fixture summary from mocked provider.', strengths: 'invalid array', weakAreas: [123], technicalSkillsToImprove: [skillName], recommendedPractice: {} }) } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    try {
        const first = await request('/ai/mock-interview/evaluate', { sessionId: id });
        assert.equal(first.status, 200);
        assert.deepEqual(first.data.technicalSkillsToImprove, []);
        assert.deepEqual(first.data.strengths, []);
        assert.deepEqual(first.data.weakAreas, []);
        assert.deepEqual((await request('/ai/mock-interview/evaluate', { sessionId: id })).data, first.data);
        assert.equal(calls, 1, 'completed feedback must be read from persistence');
    } finally { process.env.GROQ_API_KEY = ''; delete process.env.AI_PROVIDER_ROTATION; resetProviderHealth(); }
});

test('Copilot labels compact guidance as fallback when AI text is removed during formatting', async t => {
    await query("INSERT INTO student_profiles(user_id,target_role,hours_per_week) VALUES($1,'Backend Developer',10) ON CONFLICT(user_id) DO NOTHING", [student]);
    const nativeFetch = globalThis.fetch;
    let calls = 0;
    process.env.GROQ_API_KEY = 'fixture-key-for-mocked-transport';
    process.env.AI_PROVIDER_ROTATION = 'groq';
    resetProviderHealth();
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (String(url).startsWith(base)) return nativeFetch(url, options);
        calls++;
        return new Response(JSON.stringify({ choices: [{ message: { content: 'Sure!' } }], model: 'mocked-ai-model' }), { status: 200 });
    });
    try {
        const result = await request('/ai/student-copilot', { message: 'What should I learn next?' });
        assert.equal(result.status, 200);
        assert.ok(result.data.answer.trim());
        assert.notEqual(result.data.answer, 'Sure!');
        assert.equal(result.data.source, 'SkillBridge grounded guidance (no AI generation)');
        assert.equal(result.data.model, 'skillbridge-grounded-guidance');
        assert.equal(calls, 1, 'The mocked AI response must reach the formatting path');
    } finally {
        process.env.GROQ_API_KEY = '';
        delete process.env.AI_PROVIDER_ROTATION;
        resetProviderHealth();
    }
});

test('malformed AI summaries use persisted fallback feedback and never claim AI provenance', async t => {
    const nativeFetch = globalThis.fetch;
    let content, calls = 0;
    process.env.GROQ_API_KEY = 'fixture-key-for-mocked-transport';
    process.env.AI_PROVIDER_ROTATION = 'groq';
    resetProviderHealth();
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (String(url).startsWith(base)) return nativeFetch(url, options);
        calls++;
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 });
    });
    try {
        for (content of [{}, { summary: 42 }, { summary: '   ' }]) {
            const id = await sessionWithAnswers(5);
            const result = await request('/ai/mock-interview/evaluate', { sessionId: id });
            assert.equal(result.status, 200);
            assert.equal(result.data.aiGenerated, false); assert.equal(result.data.generationSource, 'fallback');
            assert.match(result.data.feedbackSummary, /recorded response evaluations/);
            const beforeReplay = calls;
            assert.deepEqual((await request('/ai/mock-interview/evaluate', { sessionId: id })).data, result.data);
            assert.equal(calls, beforeReplay, 'saved fallback feedback must not spend another provider call');
            const saved = (await query('SELECT status,evaluation_report FROM interview_sessions WHERE id=$1', [id])).rows[0];
            assert.equal(saved.status, 'completed'); assert.deepEqual(saved.evaluation_report, result.data);
        }
        assert.equal(calls, 3, 'one mocked generation per malformed summary');
    } finally { process.env.GROQ_API_KEY = ''; delete process.env.AI_PROVIDER_ROTATION; resetProviderHealth(); }
});

test('termination while a mocked evaluation is pending wins without reviving the interview', { timeout: 5000 }, async t => {
    const id = await sessionWithAnswers(5);
    const nativeFetch = globalThis.fetch;
    let entered, release;
    const providerEntered = new Promise(resolve => { entered = resolve; });
    const providerRelease = new Promise(resolve => { release = resolve; });
    process.env.GROQ_API_KEY = 'fixture-key-for-mocked-transport';
    process.env.AI_PROVIDER_ROTATION = 'groq';
    resetProviderHealth();
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (String(url).startsWith(base)) return nativeFetch(url, options);
        entered();
        await providerRelease;
        return new Response(JSON.stringify({ choices: [{ message: { content: '{"summary":"Mocked race test summary."}' } }] }), { status: 200 });
    });
    try {
        const evaluation = request('/ai/mock-interview/evaluate', { sessionId: id });
        await providerEntered;
        assert.equal((await request('/ai/mock-interview/end', { sessionId: id, action: 'terminate' })).status, 200);
        release();
        assert.equal((await evaluation).status, 409);
        const saved = (await query('SELECT status,evaluation_report FROM interview_sessions WHERE id=$1', [id])).rows[0];
        assert.equal(saved.status, 'terminated');
        assert.equal(saved.evaluation_report, null);
    } finally { release(); process.env.GROQ_API_KEY = ''; delete process.env.AI_PROVIDER_ROTATION; resetProviderHealth(); }
});

test('concurrent finalization exposes only one complete report and commits all fields together', { timeout: 5000 }, async () => {
    const id = await sessionWithAnswers(5);
    let entered, release, buildCalls = 0;
    const enteredTransaction = new Promise(resolve => { entered = resolve; });
    const continueTransaction = new Promise(resolve => { release = resolve; });
    const report = { feedbackSummary: 'Complete fixture report.', skillImpact: [], jobImpact: { job: null, before: null, after: null },
        roadmapImpact: { refreshed: false, reason: 'No weakness.' }, copilotContextUpdated: false, copilotContext: null };
    try {
        const first = finalizeInterviewReport(student, id, async client => {
            buildCalls++;
            await client.query("UPDATE interview_sessions SET status='completed' WHERE id=$1", [id]);
            entered();
            await continueTransaction;
            return report;
        });
        await enteredTransaction;
        const visible = (await query('SELECT status,evaluation_report FROM interview_sessions WHERE id=$1', [id])).rows[0];
        assert.equal(visible.status, 'in_progress', 'uncommitted completion must remain invisible');
        assert.equal(visible.evaluation_report, null);
        const second = finalizeInterviewReport(student, id, async () => { buildCalls++; throw new Error('A retry must read the saved report.'); });
        release();
        const reports = await Promise.all([first, second]);
        assert.equal(buildCalls, 1);
        assert.deepEqual(reports[0], report);
        assert.deepEqual(reports[1], report);
        const saved = (await query('SELECT status,evaluation_report FROM interview_sessions WHERE id=$1', [id])).rows[0];
        assert.equal(saved.status, 'completed');
        assert.deepEqual(saved.evaluation_report, report);
    } finally { release(); }
});

test('an identical final answer retry replays its saved confirmation when evaluation finishes during generation', { timeout: 5000 }, async t => {
    const id = await sessionWithAnswers(4);
    const questionId = (await query("INSERT INTO interview_questions(session_id,question_text,order_index) VALUES($1,'How would you verify the change?',4) RETURNING id", [id])).rows[0].id;
    const answerText = 'I would run focused transaction tests and inspect the persisted result.';
    const nativeFetch = globalThis.fetch;
    let entered, release;
    const generationEntered = new Promise(resolve => { entered = resolve; });
    const finishGeneration = new Promise(resolve => { release = resolve; });
    process.env.GROQ_API_KEY = 'fixture-key-for-mocked-transport';
    process.env.AI_PROVIDER_ROTATION = 'groq';
    resetProviderHealth();
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (String(url).startsWith(base)) return nativeFetch(url, options);
        entered();
        await finishGeneration;
        return new Response(JSON.stringify({ choices: [{ message: { content: '{"score":50,"feedback":"Recorded fixture feedback."}' } }] }), { status: 200 });
    });
    try {
        const pending = request('/ai/mock-interview/answer', { sessionId: id, questionId, answerText });
        await generationEntered;
        // Reproduce the other request's committed answer and subsequent evaluation.
        await query(`INSERT INTO interview_responses(session_id,question_id,response_text,feedback,score,evaluation,generation_source)
            VALUES($1,$2,$3,'Recorded fixture feedback.',50,$4,'fallback')`, [id, questionId, answerText, { score: 50, scoreExplanation: 'Recorded fixture feedback.', source: 'fallback' }]);
        await query("UPDATE interview_sessions SET status='completed',evaluation_report=$2 WHERE id=$1", [id, { feedbackSummary: 'Completed fixture report.' }]);
        release();
        const result = await pending;
        assert.equal(result.status, 200);
        assert.equal(result.data.answerSaved, true);
        assert.equal(result.data.alreadySaved, true);
        assert.equal(result.data.isComplete, true);
        assert.equal((await query('SELECT COUNT(*)::int AS count FROM interview_responses WHERE question_id=$1', [questionId])).rows[0].count, 1);
    } finally { release(); process.env.GROQ_API_KEY = ''; delete process.env.AI_PROVIDER_ROTATION; resetProviderHealth(); }
});

// Only the explicit transaction connection is wrapped. pool.query's callback
// connection path is unchanged, and node:test restores the wrappers afterward.
function interceptFinalizationQueries(t, intercept) {
    const connect = pool.connect.bind(pool);
    t.mock.method(pool, 'connect', function (callback) {
        if (typeof callback === 'function') return connect(callback);
        return connect().then(client => {
            const originalQuery = client.query.bind(client);
            t.mock.method(client, 'query', (...args) => intercept(originalQuery, ...args));
            return client;
        });
    });
}

test('failed final report persistence rolls completion back and allows a safe retry', async t => {
    const id = await sessionWithAnswers(5);
    let failed = false;
    interceptFinalizationQueries(t, (originalQuery, ...args) => {
        if (!failed && String(args[0]).includes('UPDATE interview_sessions SET evaluation_report=')) {
            failed = true;
            throw new Error('Fixture final persistence failure');
        }
        return originalQuery(...args);
    });
    assert.equal((await request('/ai/mock-interview/evaluate', { sessionId: id })).status, 500);
    const incomplete = (await query('SELECT status,evaluation_report FROM interview_sessions WHERE id=$1', [id])).rows[0];
    assert.equal(incomplete.status, 'in_progress');
    assert.equal(incomplete.evaluation_report, null);
    const retry = await request('/ai/mock-interview/evaluate', { sessionId: id });
    assert.equal(retry.status, 200);
    const saved = (await query('SELECT status,evaluation_report FROM interview_sessions WHERE id=$1', [id])).rows[0];
    assert.equal(saved.status, 'completed');
    assert.deepEqual(saved.evaluation_report, retry.data);
    assert.ok(Object.hasOwn(retry.data, 'copilotContextUpdated'));
});

test('optional enrichment query failure persists a complete honest report through a savepoint', async t => {
    const id = await sessionWithAnswers(5);
    let failed = false;
    interceptFinalizationQueries(t, (originalQuery, ...args) => {
        if (!failed && String(args[0]).includes('SELECT target_role, hours_per_week, target_timeline_weeks, deadline')) {
            failed = true;
            // A genuine PostgreSQL statement error aborts the transaction until
            // its savepoint is rolled back; a JavaScript-only throw would miss this.
            return originalQuery('SELECT 1 / 0');
        }
        return originalQuery(...args);
    });
    const result = await request('/ai/mock-interview/evaluate', { sessionId: id });
    assert.equal(result.status, 200);
    assert.equal(failed, true);
    assert.equal(result.data.copilotContextUpdated, false);
    assert.equal(result.data.copilotContext, null);
    assert.ok(Object.hasOwn(result.data, 'skillImpact'));
    assert.ok(Object.hasOwn(result.data, 'roadmapImpact'));
    const saved = (await query('SELECT status,evaluation_report FROM interview_sessions WHERE id=$1', [id])).rows[0];
    assert.equal(saved.status, 'completed');
    assert.deepEqual(saved.evaluation_report, result.data);
    assert.deepEqual((await request('/ai/mock-interview/evaluate', { sessionId: id })).data, result.data);
});

test.after(async () => {
    try {
        if (server) await new Promise(resolve => server.close(resolve));
        await query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[student, college]]);
        // All catalog entries here belong to this disposable fixture, including pre-fix case duplicates.
        await query('DELETE FROM skills WHERE lower(name)=lower($1)', [skillName]);
    } finally { await closeDatabase(); }
});
