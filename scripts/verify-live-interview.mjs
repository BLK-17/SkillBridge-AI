import '../apps/api/src/config/env.js';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import pg from 'pg';
import jwt from 'jsonwebtoken';
import { getDbConfig } from '../apps/api/src/services/db.js';
import { initDatabase } from '../apps/api/src/initDb.js';
import { jwtSecret } from '../apps/api/src/config/env.js';

const config = getDbConfig();
const evidencePrefix = process.env.READINESS_EVIDENCE_PREFIX || 'remediation';
if (!/^[a-z0-9-]{1,40}$/.test(evidencePrefix)) throw new Error('Invalid evidence prefix.');
const host = config.connectionString ? new URL(config.connectionString).hostname : config.host;
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) throw new Error('Only a new disposable local database is allowed.');
const database = `skillbridge_interview_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ ...config, max: 1 });
const offline = process.argv.includes('--offline');
const report = { isolatedDatabase: true, physicalMicrophone: false, browserRendering: false, liveProvidersEnabled: !offline, answersSaved: 0 };
let isolated, child, created = false;
try {
    await admin.query(`CREATE DATABASE "${database}"`); created = true;
    const env = { ...process.env, DB_NAME: database, NODE_ENV: 'test', DB_POOL_MAX: '3', JWT_SECRET: jwtSecret,
        AUTO_INIT_DB: 'false', SHARED_COORDINATION_BACKEND: 'postgres', AI_PROVIDER_TIMEOUT_MS: '8000', AI_MAX_PROVIDER_ATTEMPTS: '3' };
    if (offline) for (const provider of ['GROQ', 'NVIDIA', 'OPENROUTER', 'GEMINI']) {
        env[`${provider}_API_KEY`] = 'replace_me_offline_verification';
    }
    if (env.DATABASE_URL) { const url = new URL(env.DATABASE_URL); url.pathname = '/' + database; env.DATABASE_URL = url.toString(); }
    isolated = new pg.Pool({ ...getDbConfig(env), max: 2 });
    await initDatabase(isolated, 'production');
    const user = randomUUID();
    await isolated.query("INSERT INTO users(id,name,email,password_hash,role) VALUES($1,'Live validation fixture',$2,'test-only','student')", [user, user + '@example.invalid']);
    await isolated.query("INSERT INTO student_profiles(user_id,target_role,hours_per_week) VALUES($1,'Backend Developer',10)", [user]);
    const reserve = createServer(); await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
    env.PORT = String(reserve.address().port); await new Promise(resolve => reserve.close(resolve));
    child = spawn(process.execPath, ['apps/api/src/server.js'], { env, windowsHide: true, stdio: 'ignore' });
    const base = `http://127.0.0.1:${env.PORT}/api`;
    let ready = false;
    for (let i = 0; i < 100; i++) {
        if (child.exitCode !== null) throw new Error('Isolated interview API exited');
        try { ready = (await fetch(base + '/ready', { signal: AbortSignal.timeout(500) })).ok; } catch { /* Await startup. */ }
        if (ready) break;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(ready, true);
    const token = jwt.sign({ userId: user, role: 'student' }, jwtSecret, { expiresIn: '10m' });
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    async function request(route, body) {
        const response = await fetch(base + route, { headers, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(35000) });
        assert.equal(response.status, 200, `${route}: HTTP ${response.status}`);
        return response.json();
    }
    const started = await request('/ai/mock-interview/start', { targetRole: 'Backend Developer', interviewType: 'Technical', difficulty: 'Medium', duration: '15 min', experienceLevel: 'Entry-level', experienceContext: 'Built and tested a helpdesk API.' });
    const id = started.sessionId;
    const answers = [
        'I use database transactions for related writes, choose an isolation level for the anomaly I need to prevent, and test both commit and rollback. A unique constraint protects invariants even when two requests race.',
        'I authenticate the token signature and expiry, authorize access to the requested resource, and reject revoked sessions. Passwords are hashed with a password-specific algorithm; secrets stay on the server.',
        'I reproduce the incident, inspect structured logs and latency metrics, and use query plans to find expensive scans. I add an index only when it supports the actual filter and ordering, then compare measurements.',
        'I use an idempotency key for a retryable write and a database uniqueness constraint to prevent duplicates. Timeouts are bounded, retries have jitter and a budget, and failed transactions release their connections.',
        'I write unit tests for calculations and integration tests for API ownership, failures and concurrent writes. I deploy backward-compatible migrations first, monitor errors and roll back application changes if health checks fail.'
    ];
    report.answerGenerationSources = [];
    let currentQuestion = started.question;
    for (let i = 0; i < answers.length; i++) {
        const body = { sessionId: id, questionId: currentQuestion.id, answerText: answers[i] };
        const result = await request('/ai/mock-interview/answer', body);
        assert.equal(result.isComplete, i === answers.length - 1);
        assert.ok(result.evaluation && result.answerSaved);
        const beforeReplay = await request('/health/metrics');
        const replay = await request('/ai/mock-interview/answer', body);
        assert.equal(replay.alreadySaved, true); assert.deepEqual(replay.evaluation, result.evaluation);
        assert.deepEqual((await request('/health/metrics')).ai, beforeReplay.ai);
        currentQuestion = result.question;
        report.answerGenerationSources.push(result.generationSource); report.answersSaved++;
    }
    const evaluated = await request('/ai/mock-interview/evaluate', { sessionId: id });
    assert.equal(typeof evaluated.overallScore, 'number');
    assert.equal(evaluated.responses.length, 5); assert.ok(evaluated.responses.every(row => row.evaluation));
    const before = await request('/health/metrics');
    const repeated = await request('/ai/mock-interview/evaluate', { sessionId: id });
    assert.deepEqual(repeated, evaluated);
    const reloaded = await request(`/ai/mock-interview/session/${id}`);
    assert.deepEqual(reloaded.report, evaluated);
    const after = await request('/health/metrics');
    assert.deepEqual(after.ai, before.ai);
    const persisted = (await isolated.query('SELECT status,evaluation_report FROM interview_sessions WHERE id=$1', [id])).rows[0];
    assert.equal(persisted.status, 'completed'); assert.ok(persisted.evaluation_report);
    assert.equal(Number((await isolated.query('SELECT count(*) FROM interview_responses WHERE session_id=$1', [id])).rows[0].count), 5);
    Object.assign(report, { status: 'passed', finalGenerationSource: evaluated.generationSource,
        savedReportReloadMatches: true, perAnswerEvaluationSaved: true, repeatedAnswersAvoidedProviderCalls: true,
        repeatedEvaluationAvoidedProviderCalls: true, persistedStatus: persisted.status });
} catch (error) {
    report.status = 'failed'; report.error = error.code || error.name;
    process.exitCode = 1;
} finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => { child.once('exit', resolve); setTimeout(resolve, 5000).unref(); }); }
    if (isolated) await isolated.end();
    if (created) {
        assert.match(database, /^skillbridge_interview_[a-f0-9]{32}$/);
        await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
    }
    await admin.end();
    await writeFile(`docs/${evidencePrefix}-live-interview.json`, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report));
}
