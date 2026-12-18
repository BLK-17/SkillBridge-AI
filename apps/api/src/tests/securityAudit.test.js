import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { authRouter } from '../routes/auth.js';
import { industryRouter } from '../routes/industry.js';
import { aiRouter } from '../routes/ai.js';
import { studentRouter } from '../routes/student.js';
import { collegeRouter } from '../routes/college.js';
import { getStudentSkillGraph } from '../services/skillIntelligenceService.js';
import { getStudentSkillEvidence } from '../services/skillEvidenceService.js';
import { jwtSecret } from '../config/env.js';
import { authenticateToken, requireRole } from '../middleware/authMiddleware.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { pool, query, closeDatabase } from '../services/db.js';

let server, base;
const fixtureIds = [];
test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/auth', authRouter);
  app.use('/industry', authenticateToken, requireRole('industry'), industryRouter);
  app.use('/ai', authenticateToken, aiRouter);
  app.use('/students', authenticateToken, requireRole('student'), studentRouter);
  app.use('/college', authenticateToken, requireRole('college'), collegeRouter);
  app.use(errorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.on('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
const request = (path, method = 'GET', body, token) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
const tokenFor = (id, role) => jwt.sign({ userId: id, role }, jwtSecret, { expiresIn: '1h' });

test('registration validates types and bcrypt limits before writing', async () => {
  for (const body of [
    { name: 'Test', email: 'invalid', password: 'password123', role: 'student' },
    { name: 'Test', email: 'test@example.invalid', password: ['password123'], role: 'student' },
    { name: 'Test', email: 'test@example.invalid', password: '界'.repeat(25), role: 'student' }
  ]) assert.equal((await request('/auth/register', 'POST', body)).status, 400);
});

test('all roles persist their profile, reload correctly and reject concurrent duplicate addresses', async () => {
  for (const role of ['student', 'college', 'industry']) {
    const email = `${randomUUID()}@example.invalid`;
    const body = { name: 'Audit fixture', email, role, password: 'Audit-only-123!' };
    const results = await Promise.all([request('/auth/register', 'POST', body), request('/auth/register', 'POST', { ...body, email: email.toUpperCase() })]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    const account = await results.find(r => r.status === 201).json();
    fixtureIds.push(account.user.id);
    const profile = await query(`SELECT user_id FROM ${role}_profiles WHERE user_id=$1`, [account.user.id]);
    assert.equal(profile.rows.length, 1);
    const reloaded = await request('/auth/me', 'GET', null, account.token);
    assert.equal((await reloaded.json()).user.id, account.user.id);
  }
});

test('profile write failure rolls registration back and releases its connection', async t => {
  const calls = [];
  let released = false;
  t.mock.method(pool, 'connect', async () => ({
    query: async sql => {
      calls.push(sql.trim());
      if (sql.includes('INSERT INTO student_profiles')) throw Object.assign(new Error('Injected fixture failure'), { code: 'TEST_FAILURE' });
      return { rows: sql.includes('INSERT INTO users') ? [{ id: randomUUID(), name: 'Fixture', email: 'fixture@example.invalid', role: 'student' }] : [] };
    }, release: () => { released = true; }
  }));
  assert.equal((await request('/auth/register', 'POST', { name: 'Fixture', email: 'fixture@example.invalid', password: 'Audit-only-123!', role: 'student' })).status, 500);
  assert.ok(calls.includes('ROLLBACK'));
  assert.ok(!calls.includes('COMMIT'));
  assert.equal(released, true);
});

test('industry cannot delete another owner posting or an ownerless market record', async () => {
  const owner = fixtureIds[2];
  const outsider = fixtureIds[1];
  for (const ownerId of [owner, null]) {
    const posting = (await query("INSERT INTO job_postings(industry_user_id,title) VALUES($1,'Audit fixture') RETURNING id", [ownerId])).rows[0].id;
    try {
      const response = await request(`/industry/job-postings/${posting}`, 'DELETE', null, tokenFor(outsider, 'industry'));
      assert.equal(response.status, 404);
      assert.equal((await query('SELECT id FROM job_postings WHERE id=$1', [posting])).rows.length, 1);
    } finally { await query('DELETE FROM job_postings WHERE id=$1', [posting]); }
  }
});

test('a new college remains empty until its owner saves real curriculum records', async () => {
  const token = tokenFor(fixtureIds[1], 'college');
  const profile = await (await request('/college/me', 'GET', null, token)).json();
  assert.equal(profile.institutionName, null);
  assert.equal(profile.institutionCode, null);
  const courses = await (await request('/college/me/courses', 'GET', null, token)).json();
  assert.deepEqual(courses.courses, []);
  assert.equal(Number((await query('SELECT COUNT(*) AS count FROM college_courses WHERE college_user_id=$1', [fixtureIds[1]])).rows[0].count), 0);
});

test('career profiles reject invalid dates and numeric limits, then persist valid values', async () => {
  const token = tokenFor(fixtureIds[0], 'student');
  for (const body of [{ hoursPerWeek: 200 }, { semester: 'bad' }, { targetTimelineWeeks: -1 }, { deadline: '2026-02-31' }, { degree: [] }]) {
    assert.equal((await request('/students/me/profile', 'PUT', body, token)).status, 400);
  }
  const body = { targetRole: 'Backend Developer', degree: 'B.Tech', hoursPerWeek: 12, targetTimelineWeeks: 24, semester: 4 };
  assert.equal((await request('/students/me/profile', 'PUT', body, token)).status, 200);
  const stored = (await query('SELECT degree,hours_per_week,semester FROM student_profiles WHERE user_id=$1', [fixtureIds[0]])).rows[0];
  assert.equal(stored.degree, 'B.Tech');
  assert.equal(Number(stored.hours_per_week), 12);
  assert.equal(stored.semester, 4);
});

test('market opening totals count each posting once and keep equal-sized postings', async () => {
  const token = tokenFor(fixtureIds[2], 'industry');
  const overview = await (await request('/industry/overview', 'GET', null, token)).json();
  const expected = (await query("SELECT COALESCE(SUM(openings),0)::int AS openings FROM job_postings WHERE observed_at IS NULL OR observed_at >= NOW() - INTERVAL '180 days'")).rows[0];
  assert.equal(overview.totalOpenings, expected.openings);
  const graph = await getStudentSkillGraph(fixtureIds[0]);
  assert.ok(graph.demandSignals.length);
  for (const signal of graph.demandSignals) {
    const row = (await query('SELECT COALESCE(SUM(jp.openings),0)::int AS openings FROM job_postings jp WHERE EXISTS(SELECT 1 FROM job_posting_skills jps WHERE jps.job_posting_id=jp.id AND jps.skill_id=$1)', [signal.skillId])).rows[0];
    assert.equal(signal.totalOpenings, row.openings);
  }
});

test('database failures never return invented overview counts or a fake authenticated session', async t => {
  t.mock.method(pool, 'query', async () => { throw Object.assign(new Error('audit database failure'), { code: 'TEST_DB_FAILURE' }); });
  assert.equal((await request('/industry/overview', 'GET', null, tokenFor(fixtureIds[2], 'industry'))).status, 503);
  assert.equal((await request('/college/me', 'GET', null, tokenFor(fixtureIds[1], 'college'))).status, 503);
  assert.equal((await request('/auth/login', 'POST', { email: 'studentdemo@skillbridge.com', password: 'Student@123' })).status, 503);
  assert.equal((await request('/auth/me', 'GET', null, tokenFor(fixtureIds[0], 'student'))).status, 503);
});

test('self-entered marks cannot claim server-graded skill verification', async () => {
  const token = tokenFor(fixtureIds[0], 'student');
  const response = await request('/students/me/assessments', 'POST', { name: 'Self reported', score: 100, metadata: { skill: 'JavaScript', source: 'server_practice_v1' } }, token);
  assert.equal(response.status, 201);
  assert.equal((await response.json()).assessment.metadata.source, 'self_reported_assessment');
  const evidence = await getStudentSkillEvidence(fixtureIds[0]);
  assert.ok(evidence.skills.length > 0);
  assert.ok(evidence.skills.every(skill => skill.status !== 'verified'));
});

test('resume upload rejects filename-only and forged PDF inputs before parsing', async () => {
  const token = tokenFor(fixtureIds[0], 'student');
  for (const [type, content] of [['text/plain', 'plain text'], ['application/pdf', 'not a pdf']]) {
    const form = new FormData();
    form.append('file', new Blob([content], { type }), 'resume.pdf');
    const response = await fetch(base + '/ai/ats', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
    assert.equal(response.status, 400);
  }
});

test('concurrent interview answers persist exactly one response and one next question', async () => {
  const saved = {};
  for (const key of ['OPENROUTER_API_KEY', 'GROQ_API_KEY', 'NVIDIA_API_KEY', 'GEMINI_API_KEY']) { saved[key] = process.env[key]; process.env[key] = ''; }
  const token = tokenFor(fixtureIds[0], 'student');
  let sessionId;
  try {
    for (const body of [{ message: 'x'.repeat(8001) }, { message: 'Valid', context: [] }]) {
      assert.equal((await request('/ai/chat', 'POST', body, token)).status, 400);
    }
    const chat = await request('/ai/chat', 'POST', { message: 'Help me prepare for work', role: 'industry', context: { role: 'industry' } }, token);
    assert.equal((await chat.json()).role, 'student');
    const started = await request('/ai/mock-interview/start', 'POST', { targetRole: 'Backend Developer', interviewType: 'Technical', difficulty: 'Medium', duration: '15 min' }, token);
    assert.equal(started.status, 200);
    sessionId = (await started.json()).sessionId;
    const responses = await Promise.all([1, 2].map(() => request('/ai/mock-interview/answer', 'POST', { sessionId, answerText: 'I build REST APIs with validation, database transactions, parameterized SQL and meaningful tests.' }, token)));
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    assert.equal(Number((await query('SELECT COUNT(*) AS count FROM interview_responses WHERE session_id=$1', [sessionId])).rows[0].count), 1);
    assert.equal(Number((await query('SELECT COUNT(*) AS count FROM interview_questions WHERE session_id=$1', [sessionId])).rows[0].count), 2);
  } finally {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    if (sessionId) await query('DELETE FROM interview_sessions WHERE id=$1', [sessionId]);
  }
});

test.after(async () => {
  await new Promise(resolve => server.close(resolve));
  if (fixtureIds.length) await query('DELETE FROM users WHERE id=ANY($1::uuid[])', [fixtureIds]);
  await closeDatabase();
});
