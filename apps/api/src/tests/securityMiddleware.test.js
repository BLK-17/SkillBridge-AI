import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { jwtSecret, resolveJwtSecret } from '../config/env.js';
import { authenticateToken, requireRole } from '../middleware/authMiddleware.js';
import { errorHandler, requestId } from '../middleware/errorHandler.js';
import { rateLimit } from '../middleware/rateLimiter.js';
import { fetchWithTimeout } from '../services/ai/provider.js';
import { getDbConfig, closeDatabase } from '../services/db.js';
test.after(closeDatabase);

test('database TLS validates certificates and URL options cannot weaken verification', () => {
  const configured = getDbConfig({ DATABASE_URL: 'postgres://fixture:fixture@db.example.invalid/db?sslmode=require', DB_SSL: 'true' });
  assert.equal(configured.ssl.rejectUnauthorized, true);
  assert.equal(new URL(configured.connectionString).searchParams.has('sslmode'), false);
  assert.equal(getDbConfig({ DB_SSL: 'true' }).ssl.rejectUnauthorized, true);
});

test('production refuses absent, placeholder or short signing secrets', () => {
  for (const JWT_SECRET of ['', 'short', 'your_jwt_secret_here', 'skillbridge_super_secret_key_2026_change_this']) {
    assert.throws(() => resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET }));
  }
  assert.equal(resolveJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(40) }), 'a'.repeat(40));
  assert.notEqual(resolveJwtSecret({}), resolveJwtSecret({}));
});

test('JWT expiry, algorithms, malformed identities and role boundaries are enforced', async t => {
  const app = express();
  app.get('/', authenticateToken, requireRole('college'), (_req, res) => res.json({ ok: true }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.on('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const payload = { userId: '11111111-1111-4111-8111-111111111111', role: 'college' };
  const request = token => fetch(`http://127.0.0.1:${server.address().port}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  assert.equal((await request()).status, 401);
  assert.equal((await request(jwt.sign(payload, jwtSecret, { expiresIn: '1h' }))).status, 200);
  assert.equal((await request(jwt.sign(payload, jwtSecret, { expiresIn: -1 }))).status, 401);
  assert.equal((await request(jwt.sign(payload, jwtSecret, { algorithm: 'HS384' }))).status, 401);
  assert.equal((await request(jwt.sign({ ...payload, userId: 'invalid' }, jwtSecret))).status, 401);
  assert.equal((await request(jwt.sign({ ...payload, role: 'student' }, jwtSecret, { expiresIn: '1h' }))).status, 403);
  assert.equal((await request(jwt.sign(payload, jwtSecret))).status, 401);
});

test('malformed/oversized JSON and throttling return safe errors and request IDs', async t => {
  const app = express();
  app.use(requestId, express.json({ limit: '100b' }));
  app.post('/', (_req, res) => res.json({ ok: true }));
  app.get('/limited', rateLimit({ max: 1, prefix: 'security-test:' }), (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.on('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const bad = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Request-ID': 'bad identifier with spaces' }, body: '{"private-value":' });
  assert.equal(bad.status, 400);
  assert.doesNotMatch(await bad.text(), /private-value/);
  assert.match(bad.headers.get('x-request-id'), /^[a-f0-9-]{36}$/);
  assert.equal((await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'x'.repeat(200) }) })).status, 413);
  assert.equal((await fetch(`${base}/limited`)).status, 200);
  const limited = await fetch(`${base}/limited`);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
});

test('AI deadline remains active while consuming a stalled response body', async t => {
  let signal;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    signal = options.signal;
    return { text: () => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })) };
  });
  await assert.rejects(fetchWithTimeout('https://example.invalid', {}, 20, response => response.text()), { name: 'AbortError' });
  assert.equal(signal.aborted, true);
});
