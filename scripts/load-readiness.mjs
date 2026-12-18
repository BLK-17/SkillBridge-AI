import '../apps/api/src/config/env.js';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { writeFile } from 'node:fs/promises';
import pg from 'pg';
import jwt from 'jsonwebtoken';
import { getDbConfig } from '../apps/api/src/services/db.js';
import { initDatabase } from '../apps/api/src/initDb.js';
import { jwtSecret } from '../apps/api/src/config/env.js';

const host = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : process.env.DB_HOST || 'localhost';
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) throw new Error('Load verification is restricted to a new isolated local database.');
const name = `skillbridge_load_${randomUUID().replaceAll('-', '')}`;
const durationLimitSeconds = Math.max(0, Math.min(180, Number(process.env.LOAD_DURATION_SECONDS) || 0));
const requested = Math.max(120, Math.min(durationLimitSeconds ? 6000 : 1200, Number(process.env.LOAD_REQUESTS) || 600));
const concurrency = Math.max(1, Math.min(6, Number(process.env.LOAD_CONCURRENCY) || 4));
const evidencePrefix = process.env.READINESS_EVIDENCE_PREFIX || 'remediation';
if (!/^[a-z0-9-]{1,40}$/.test(evidencePrefix)) throw new Error('Invalid evidence prefix.');
const pauseMs = 75;
const admin = new pg.Pool({ ...getDbConfig(), max: 1 });
let isolated, child, created = false;
try {
    await admin.query(`CREATE DATABASE "${name}"`); created = true;
    const env = { ...process.env, DB_NAME: name, NODE_ENV: 'test', DB_POOL_MAX: '3', JWT_SECRET: jwtSecret,
        SHARED_COORDINATION_BACKEND: 'postgres', AUTO_INIT_DB: 'false' };
    if (env.DATABASE_URL) { const url = new URL(env.DATABASE_URL); url.pathname = '/' + name; env.DATABASE_URL = url.toString(); }
    isolated = new pg.Pool({ ...getDbConfig(env), max: 3 });
    await initDatabase(isolated, 'production');
    const users = (await isolated.query(`INSERT INTO users(name,email,password_hash,role)
        SELECT 'Load fixture','load-'||g||'@example.invalid','test-only','student' FROM generate_series(1,200) g RETURNING id`)).rows;
    await isolated.query(`INSERT INTO student_profiles(user_id,target_role,hours_per_week) SELECT id,'Backend Developer',10 FROM users WHERE role='student'`);
    await isolated.query(`INSERT INTO user_skills(user_id,skill_id,current_level,target_level) SELECT u.id,s.id,30,80 FROM users u CROSS JOIN (SELECT id FROM skills ORDER BY name LIMIT 10) s`);
    await isolated.query(`INSERT INTO job_postings(title,job_role_id,district_id,openings,source) SELECT 'Backend Developer',
        (SELECT id FROM job_roles WHERE name='Backend Developer' LIMIT 1),(SELECT id FROM districts LIMIT 1),5,'load-fixture' FROM generate_series(1,500)`);
    await isolated.query(`INSERT INTO job_posting_skills(job_posting_id,skill_id,required_level,importance)
        SELECT j.id,s.id,80,1 FROM job_postings j CROSS JOIN (SELECT id FROM skills ORDER BY name LIMIT 3) s`);
    const reserve = createServer(); await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
    env.PORT = String(reserve.address().port); await new Promise(resolve => reserve.close(resolve));
    for (const provider of ['GROQ','GEMINI','OPENROUTER','NVIDIA']) env[`${provider}_API_KEY`] = 'replace_me_load_test';
    child = spawn(process.execPath, ['apps/api/src/server.js'], { env, windowsHide: true, stdio: 'ignore' });
    const base = `http://127.0.0.1:${env.PORT}/api`;
    let ready = false;
    for (let count = 0; count < 100; count++) {
        if (child.exitCode !== null) throw new Error('Isolated API exited during startup.');
        try { ready = (await fetch(base + '/ready', { signal: AbortSignal.timeout(1000) })).ok; } catch { /* Await startup. */ }
        if (ready) break;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error('Isolated API did not become ready.');
    const token = jwt.sign({ userId: users[0].id, role: 'student' }, jwtSecret, { expiresIn: '5m' });
    const headers = { Authorization: `Bearer ${token}` };
    const generated = await fetch(base + '/roadmap/generate', { method: 'POST', headers });
    if (!generated.ok) throw new Error(`Roadmap fixture setup failed: HTTP ${generated.status}`);
    const paths = ['/students/me', '/students/me/intelligence/evidence', '/roadmap/me'];
    const samples = [], errors = [];
    const telemetry = [];
    let observing = true;
    const observer = (async () => {
        while (observing) {
            try {
                const response = await fetch(base + '/health/metrics', { signal: AbortSignal.timeout(2000) });
                if (response.ok) {
                    const metrics = await response.json();
                    const connections = Number((await isolated.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=$1', [name])).rows[0].n);
                    telemetry.push({ rssBytes: metrics.memory.rss, heapUsedBytes: metrics.memory.heapUsed,
                        pool: metrics.databasePool, databaseConnections: connections });
                }
            } catch (error) { telemetry.push({ error: error.name }); }
            await new Promise(resolve => setTimeout(resolve, 250));
        }
    })();
    let cursor = 0;
    const started = performance.now();
    await Promise.all(Array.from({ length: concurrency }, async () => {
        while (cursor < requested && (!durationLimitSeconds || performance.now() - started < durationLimitSeconds * 1000)) {
            const index = cursor++, path = paths[index % paths.length], begin = performance.now();
            try {
                const response = await fetch(base + path, { headers, signal: AbortSignal.timeout(10000) });
                await response.arrayBuffer();
                samples.push({ path, status: response.status, ms: performance.now() - begin });
                if (!response.ok) errors.push(response.status);
            } catch (error) { errors.push(error.name); }
            await new Promise(resolve => setTimeout(resolve, pauseMs));
        }
    }));
    const durationSeconds = (performance.now() - started) / 1000;
    observing = false; await observer;
    const sorted = samples.map(sample => sample.ms).sort((a,b) => a-b);
    const percentile = p => Math.round((sorted[Math.min(sorted.length-1, Math.ceil(sorted.length*p)-1)] || 0)*10)/10;
    const report = { isolatedLocalDatabase: true, data: { students: 200, trackedSkills: 2000, postings: 500, postingSkills: 1500 },
        concurrency, requested: cursor, requestCap: requested, durationTargetSeconds: durationLimitSeconds,
        completed: samples.length, errors: errors.length, errorRate: errors.length/Math.max(1,cursor),
        durationSeconds: Math.round(durationSeconds*10)/10, throughputPerSecond: Math.round(samples.length/durationSeconds*10)/10,
        perWorkerPauseMs: pauseMs, retries: 0, requestTimeoutMs: 10000,
        timeouts: errors.filter(error => error === 'TimeoutError' || error === 'AbortError').length,
        p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99),
        apiPoolMax: 3, sharedPostgresSecurity: true, externalAiCalls: false,
        resourceSamples: telemetry.length,
        sampledPeakRssBytes: Math.max(0, ...telemetry.map(row => row.rssBytes || 0)),
        sampledPeakHeapBytes: Math.max(0, ...telemetry.map(row => row.heapUsedBytes || 0)),
        sampledMaxPoolConnections: Math.max(0, ...telemetry.map(row => row.pool?.total || 0)),
        sampledMaxPoolWaiting: Math.max(0, ...telemetry.map(row => row.pool?.waiting || 0)),
        sampledMaxDatabaseConnections: Math.max(0, ...telemetry.map(row => row.databaseConnections || 0)),
        limitation: 'Controlled local paced load. Resource maxima are sampled, not continuous peaks. Not a production SLA, multi-host capacity test or memory-leak proof.', telemetry, samples };
    await writeFile(`docs/${evidencePrefix}-load-results.json`, JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify({ ...report, samples: undefined, telemetry: undefined }));
    if (errors.length) process.exitCode = 1;
} finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => { child.once('exit',resolve); setTimeout(resolve,5000).unref(); }); }
    if (isolated) await isolated.end();
    if (created) {
        if (!/^skillbridge_load_[a-f0-9]{32}$/.test(name)) throw new Error('Unsafe test database name.');
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    }
    await admin.end();
}
