import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { pool, query, closeDatabase } from '../services/db.js';
import { jwtSecret } from '../config/env.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { aiRouter } from '../routes/ai.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { resetProviderHealth } from '../services/ai/provider.js';

const user = randomUUID(), other = randomUUID();
let server, base;
async function request(path, body, id = user) {
  const response = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ userId: id, role: 'student' }, jwtSecret, { expiresIn: '10m' })}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function start(interviewType = 'Technical') {
  const response = await request('/mock-interview/start', { targetRole: 'Backend Developer', interviewType, difficulty: 'Medium', duration: '30 min', experienceLevel: 'Entry-level', experienceContext: 'Built a campus helpdesk API and tested ticket assignment.' });
  assert.equal(response.status, 200); assert.ok(response.data.question.id); return response.data;
}
test.before(async () => {
  for (const provider of ['GROQ', 'GEMINI', 'OPENROUTER', 'NVIDIA']) process.env[`${provider}_API_KEY`] = '';
  resetProviderHealth();
  for (const id of [user, other]) await query("INSERT INTO users(id,name,email,password_hash,role) VALUES($1,'Voice flow fixture',$2,'test-only','student')", [id, id + '@example.invalid']);
  const app = express(); app.use(express.json(), authenticateToken, aiRouter, errorHandler);
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`;
});
test('experience is persisted and blank answers do not advance the question', async () => {
  const session = await start('HR');
  const empty = await request('/mock-interview/answer', { sessionId: session.sessionId, questionId: session.question.id, answerText: '   ' });
  assert.equal(empty.status, 400);
  const restored = (await request('/mock-interview/session/' + session.sessionId)).data;
  assert.equal(restored.experienceLevel, 'Entry-level'); assert.match(restored.experienceContext, /helpdesk/);
  assert.equal(restored.questionsAttempted, 0); assert.equal(restored.question.id, session.question.id);
});
test('interview setup rejects JSON type coercion without creating a session and retains omitted defaults', async () => {
  const before = Number((await query('SELECT count(*) FROM interview_sessions WHERE user_id=$1', [user])).rows[0].count);
  const valid = { targetRole: 'Backend Developer', interviewType: 'Technical' };
  for (const field of ['targetRole', 'interviewType', 'difficulty', 'duration', 'experienceLevel', 'experienceContext']) {
    for (const value of [{}, ['Technical'], 42, true, null]) {
      const result = await request('/mock-interview/start', { ...valid, [field]: value });
      assert.equal(result.status, 400, `${field} must reject ${JSON.stringify(value)}`);
      assert.equal(result.data.code, 'INVALID_INTERVIEW_INPUT');
    }
  }
  assert.equal((await request('/mock-interview/start', [])).status, 400);
  assert.equal(Number((await query('SELECT count(*) FROM interview_sessions WHERE user_id=$1', [user])).rows[0].count), before);
  const started = await request('/mock-interview/start', { targetRole: ' Backend Developer ', interviewType: ' Technical ' });
  assert.equal(started.status, 200);
  const restored = (await request('/mock-interview/session/' + started.data.sessionId)).data;
  assert.equal(restored.targetRole, 'Backend Developer'); assert.equal(restored.interviewType, 'Technical');
  assert.equal(restored.difficulty, 'Medium'); assert.equal(restored.duration, '30 min');
  assert.equal(restored.experienceLevel, 'Student'); assert.equal(restored.experienceContext, '');
});
test('non-text answers and non-object request bodies cannot be saved or advance the interview', async () => {
  const session = await start();
  const body = { sessionId: session.sessionId, questionId: session.question.id, answerText: 'My actual typed answer.' };
  for (const field of ['sessionId', 'answerText']) {
    for (const value of [{}, [body[field]], 42, true, null]) {
      const result = await request('/mock-interview/answer', { ...body, [field]: value });
      assert.equal(result.status, 400, `${field} must reject ${JSON.stringify(value)}`);
      assert.equal(result.data.code, 'INVALID_ANSWER');
    }
  }
  assert.equal((await request('/mock-interview/answer', [])).status, 400);
  const restored = (await request('/mock-interview/session/' + session.sessionId)).data;
  assert.equal(restored.questionsAttempted, 0); assert.deepEqual(restored.responses, []);
  assert.equal(restored.question.id, session.question.id);
});
test('confirmed answer, per-answer feedback and next question survive reload; retries are idempotent', async () => {
  const session = await start();
  const body = { sessionId: session.sessionId, questionId: session.question.id, answerText: 'My project was a helpdesk API. I built ticket assignment because teams needed clear ownership. I tested concurrent assignment and measured the result with request logs.' };
  const saved = await request('/mock-interview/answer', body); assert.equal(saved.status, 200); assert.equal(saved.data.answerSaved, true);
  assert.equal(saved.data.evaluation.source, 'fallback'); assert.ok(saved.data.evaluation.score <= 65); assert.ok(saved.data.evaluation.criteria);
  const replay = await request('/mock-interview/answer', body); assert.equal(replay.data.alreadySaved, true); assert.deepEqual(replay.data.evaluation, saved.data.evaluation); assert.equal(replay.data.question.id, saved.data.question.id);
  assert.equal((await request('/mock-interview/answer', { ...body, answerText: 'Different confirmed answer' })).status, 409);
  const restored = (await request('/mock-interview/session/' + session.sessionId)).data;
  assert.equal(restored.responses.length, 1); assert.deepEqual(restored.responses[0].evaluation, saved.data.evaluation); assert.equal(restored.question.id, saved.data.question.id);
});
test('concurrent identical retries save one answer and one follow-up', async () => {
  const session = await start(); const body = { sessionId: session.sessionId, questionId: session.question.id, answerText: 'I am a student and I built a database project because I wanted to learn about transactions and rollback testing.' };
  const results = await Promise.all([request('/mock-interview/answer', body), request('/mock-interview/answer', body)]);
  assert.deepEqual(results.map(row => row.status), [200, 200]); assert.equal(results[0].data.question.id, results[1].data.question.id);
  const counts = (await query('SELECT (SELECT count(*) FROM interview_responses WHERE session_id=$1) AS answers,(SELECT count(*) FROM interview_questions WHERE session_id=$1) AS questions', [session.sessionId])).rows[0];
  assert.equal(Number(counts.answers), 1); assert.equal(Number(counts.questions), 2);
});

test('identical retry committed between replay lookup and latest question returns the saved answer', { timeout: 10000 }, async t => {
  const session = await start();
  const body = { sessionId: session.sessionId, questionId: session.question.id,
    answerText: 'I built a database project and tested rollback because concurrent assignment needed a unique constraint.' };
  const originalQuery = pool.query;
  let release, reached, held = false;
  const paused = new Promise(resolve => { release = resolve; });
  const lookupReached = new Promise(resolve => { reached = resolve; });
  t.mock.method(pool, 'query', async function (sql, values, ...rest) {
    const result = await originalQuery.call(this, sql, values, ...rest);
    if (!held && String(sql).includes('SELECT r.response_text,r.evaluation') && values?.[2] === body.questionId) {
      held = true; reached(); await paused;
    }
    return result;
  });
  const first = request('/mock-interview/answer', body);
  try {
    await lookupReached;
    const committed = await request('/mock-interview/answer', body);
    assert.equal(committed.status, 200);
    release();
    const replay = await first;
    assert.equal(replay.status, 200); assert.equal(replay.data.alreadySaved, true);
    assert.deepEqual(replay.data.evaluation, committed.data.evaluation);
    assert.equal(replay.data.question.id, committed.data.question.id);
    const count = await query('SELECT count(*) FROM interview_responses WHERE session_id=$1', [body.sessionId]);
    assert.equal(Number(count.rows[0].count), 1);
  } finally { release(); }
});
test('five guided HR answers produce distinct category-appropriate follow-ups and a saved report', async () => {
  const session = await start('HR'); const questions = new Set(); let question = session.question;
  for (let i = 0; i < 5; i++) {
    assert.ok(!questions.has(question.question)); questions.add(question.question);
    const answer = i === 2 ? 'I enjoy cricket and fruit on a sunny weekend with my family.' : 'I worked with my team on a project because ticket ownership was unclear. I listened to feedback, discussed priorities and tested the result. I learned to agree on deadlines and communicate the trade-off before implementation.';
    const saved = await request('/mock-interview/answer', { sessionId: session.sessionId, questionId: question.id, answerText: answer });
    assert.equal(saved.status, 200); if (i === 2) assert.ok(saved.data.evaluation.score <= 20);
    assert.equal(saved.data.isComplete, i === 4); if (i < 4) question = saved.data.question;
  }
  assert.ok([...questions].some(text => /disagreement|priorities/.test(text)));
  const report = await request('/mock-interview/evaluate', { sessionId: session.sessionId }); assert.equal(report.status, 200);
  assert.equal(report.data.responses.length, 5); assert.ok(report.data.recommendedPractice.length); assert.equal(report.data.generationSource, 'fallback');
  const again = await request('/mock-interview/evaluate', { sessionId: session.sessionId }); assert.deepEqual(again.data, report.data);
  const restored = (await request('/mock-interview/session/' + session.sessionId)).data; assert.equal(restored.status, 'completed'); assert.deepEqual(restored.report, report.data);
});
test('project category follows contribution with alternatives and evidence', async () => {
  const session = await start('Project-based'); let question = session.question;
  for (let i = 0; i < 2; i++) {
    const response = await request('/mock-interview/answer', { sessionId: session.sessionId, questionId: question.id, answerText: 'I built a ticket API in my project because assignment needed a transaction. I tested rollback and used a unique constraint to prevent duplicate ownership.' });
    assert.equal(response.status, 200); question = response.data.question;
  }
  assert.match(question.question, /alternatives/);
});
test('ownership, mismatched question and terminated-session guards preserve records', async () => {
  const session = await start(), foreign = await start();
  assert.equal((await request('/mock-interview/session/' + session.sessionId, null, other)).status, 404);
  assert.equal((await request('/mock-interview/answer', { sessionId: session.sessionId, questionId: foreign.question.id, answerText: 'My project explanation.' })).status, 409);
  assert.equal((await request('/mock-interview/answer', { sessionId: session.sessionId, questionId: session.question.id, answerText: 'My project explanation.' }, other)).status, 404);
  assert.equal((await request('/mock-interview/end', { sessionId: session.sessionId, action: 'terminate' })).status, 200);
  assert.equal((await request('/mock-interview/answer', { sessionId: session.sessionId, questionId: session.question.id, answerText: 'My project explanation.' })).status, 404);
  assert.equal((await request('/mock-interview/evaluate', { sessionId: session.sessionId })).status, 409);
});
test('mocked AI transport receives experience and answer context; replay avoids another provider call', async t => {
  const nativeFetch = globalThis.fetch; const prompts = [];
  process.env.GROQ_API_KEY = 'fixture-only-mocked-transport'; process.env.AI_PROVIDER_ROTATION = 'groq'; resetProviderHealth();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).startsWith(base)) return nativeFetch(url, options);
    prompts.push(JSON.stringify(JSON.parse(options.body).messages));
    const content = prompts.length === 1
      ? { question: 'Describe your helpdesk project and your own contribution.', category: 'Project discussion', phase: 'Introduction', difficulty: 'Foundational' }
      : { score: 88, feedback: 'Gives a specific contribution, rationale and test.', strengths: ['Concrete ownership'], missingConcepts: ['Measured outcome'], suggestedAnswer: 'Explain the measured outcome without inventing results.', improvementAdvice: ['Measure the impact'], weakSkills: [], nextQuestion: { question: 'How did you verify ticket assignment under concurrent requests?', category: 'Concurrency', phase: 'Deep dive', difficulty: 'Intermediate' } };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 });
  });
  try {
    const session = await start('Project-based'); assert.equal(session.generationSource, 'ai');
    assert.match(prompts[0], /Entry-level/); assert.match(prompts[0], /campus helpdesk/);
    const body = { sessionId: session.sessionId, questionId: session.question.id, answerText: 'I built the helpdesk ticket assignment API because two agents could otherwise own the same ticket. I tested concurrent writes and verified the transaction and unique constraint prevented duplicate ownership.' };
    const result = await request('/mock-interview/answer', body); assert.equal(result.status, 200); assert.equal(result.data.evaluation.source, 'ai'); assert.equal(result.data.evaluation.score, 88);
    assert.match(result.data.question.question, /concurrent/); assert.match(prompts[1], /two agents/);
    const count = prompts.length; assert.equal((await request('/mock-interview/answer', body)).data.alreadySaved, true); assert.equal(prompts.length, count);
  } finally { process.env.GROQ_API_KEY = ''; delete process.env.AI_PROVIDER_ROTATION; resetProviderHealth(); }
});
test.after(async () => {
  try { if (server) await new Promise(resolve => server.close(resolve)); await query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[user, other]]); }
  finally { await closeDatabase(); }
});
