import fs from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import pg from 'pg';

process.loadEnvFile('.env');
const base = `http://127.0.0.1:${process.env.DOCKER_WEB_PORT || '8080'}`;
const pool = new pg.Pool({ host: '127.0.0.1', port: Number(process.env.DOCKER_POSTGRES_PORT || 15432),
  user: 'skillbridge', password: process.env.POSTGRES_PASSWORD, database: 'skillbridge', max: 1 });
const created = [], checks = [];
const report = { startedAtUtc: new Date().toISOString(), nativeDatabaseModified: false, browserRendering: false };
async function request(route, { token, body, status = 200 } = {}) {
  const r = await fetch(base + route, { headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
  assert.equal(r.status, status, `${route}: HTTP ${r.status}`);
  return r;
}
try {
  await request('/api/ready'); checks.push('Nginx forwards API readiness');
  const page = await request('/login'); const html = await page.text();
  assert.match(html, /SkillBridge/i);
  const asset = html.match(/src="([^\"]+\.js)"/); assert.ok(asset);
  const bundle = await request(asset[1]); assert.match(bundle.headers.get('cache-control'), /immutable/);
  checks.push('Production frontend and cached JavaScript served');
  assert.equal(await (await request('/student/mock-interview')).text(), html);
  checks.push('Deep SPA route serves the application');
  await request('/api/student/me/projects', { status: 401 }); checks.push('Unauthenticated student access rejected');
  for (const role of ['student', 'college', 'industry']) {
    const email = `docker-${randomUUID()}@example.invalid`, password = randomBytes(20).toString('hex');
    const registered = await (await request('/api/auth/register', { status: 201,
      body: { name: 'Disposable Docker validation', email, password, role } })).json();
    created.push(registered.user.id);
    const logged = await (await request('/api/auth/login', { body: { email, password } })).json();
    assert.equal(logged.user.role, role); assert.ok(logged.token);
    const me = await (await request('/api/auth/me', { token: logged.token })).json();
    assert.equal((me.user || me).role, role); checks.push(`${role} registration, login and authenticated identity`);
    if (role === 'college') {
      const r = await request('/api/enrollment', { token: logged.token }); assert.match(r.headers.get('cache-control'), /no-store/);
      const enrollment = await r.json(); assert.equal(enrollment.permissions.canInvite, false);
      await request('/api/enrollment/invitations', { token: logged.token, status: 403,
        body: { email: 'candidate@example.invalid' } });
      checks.push('Unverified college cannot invite students; enrollment response is not cached');
    }
    if (role === 'industry') {
      await request('/api/enrollment', { token: logged.token, status: 403 });
      checks.push('Industry cannot access private student enrollment');
    }
  }
  const cors = await fetch(`http://127.0.0.1:${process.env.DOCKER_API_PORT || 4080}/api/ready`,
    { headers: { Origin: `http://localhost:${process.env.DOCKER_WEB_PORT || 8080}` }, signal: AbortSignal.timeout(5000) });
  assert.equal(cors.headers.get('access-control-allow-origin'), `http://localhost:${process.env.DOCKER_WEB_PORT || 8080}`);
  checks.push('Docker frontend origin permitted');
  const aiBase = `http://127.0.0.1:${process.env.DOCKER_AI_PORT || 18000}`;
  const ai = await fetch(aiBase + '/health', { signal: AbortSignal.timeout(5000) }); assert.equal(ai.status, 200);
  const mentor = await fetch(aiBase + '/mentor', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Docker containers and compose' }), signal: AbortSignal.timeout(10000) });
  assert.equal(mentor.status, 200); assert.equal((await mentor.json()).topic, 'Docker and Containerization');
  const invalid = await fetch(aiBase + '/mentor', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '' }), signal: AbortSignal.timeout(10000) }); assert.equal(invalid.status, 422);
  checks.push('Real AI service retrieval and invalid-input handling');
  report.status = 'passed';
} catch (error) {
  report.status = 'failed'; report.error = error.message; process.exitCode = 1;
} finally {
  if (created.length) await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [created]);
  report.disposableAccountsRemoved = created.length;
  report.remainingFixtureAccounts = Number((await pool.query('SELECT count(*) FROM users WHERE id=ANY($1::uuid[])', [created])).rows[0].count);
  assert.equal(report.remainingFixtureAccounts, 0);
  await pool.end(); report.checks = checks; report.finishedAtUtc = new Date().toISOString();
  fs.writeFileSync('docs/docker-release-http.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
