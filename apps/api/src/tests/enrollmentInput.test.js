import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { query, closeDatabase } from '../services/db.js';
import { jwtSecret } from '../config/env.js';
import { enrollmentRouter } from '../routes/enrollment.js';
import { errorHandler } from '../middleware/errorHandler.js';

const college = randomUUID(), unverified = randomUUID(), anotherCollege = randomUUID(), student = randomUUID(), otherStudent = randomUUID(), industry = randomUUID();
const accounts = [[college, 'college'], [unverified, 'college'], [anotherCollege, 'college'], [student, 'student'], [otherStudent, 'student'], [industry, 'industry']];
const email = id => `${id}@example.invalid`;
const tokens = new Map(accounts.map(([id, role]) => [id, jwt.sign({ userId: id, role }, jwtSecret, { expiresIn: '1h' })]));
const hash = text => createHash('sha256').update(text).digest('hex');
let server, base;
async function request(path = '/', method = 'GET', body, actor = college) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${tokens.get(actor)}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json(), headers: response.headers };
}
test.before(async () => {
  for (const [id, role] of accounts) await query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)', [id, 'Disposable enrollment fixture', email(id), 'test-only', role]);
  for (const id of [college, anotherCollege]) await query("INSERT INTO college_verifications(college_id,verified_by,verification_reference) VALUES($1,'Automated fixture only','Not a real institution attestation')", [id]);
  const app = express(); app.use(express.json(), enrollmentRouter, errorHandler);
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`;
});
test('unverified, unauthorized and unauthenticated callers cannot bypass invitation authorization', async () => {
  const listed = await request('/', 'GET', null, unverified);
  assert.equal(listed.status, 200); assert.equal(listed.data.verificationStatus, 'unverified'); assert.equal(listed.data.verification, null); assert.equal(listed.data.permissions.canInvite, false);
  assert.equal((await request('/invitations', 'POST', { email: email(student), verified: true }, unverified)).status, 403);
  assert.equal((await request('/invitations', 'POST', { email: email(otherStudent) }, student)).status, 403);
  assert.equal((await request('/invitations', 'POST', { email: email(otherStudent) }, industry)).status, 403);
  assert.equal((await request('/invitations', 'POST', { email: email(otherStudent) }, null)).status, 401);
});
test('current verification is refreshed with the same login token after operator attestation and revocation', async () => {
  const beforeToken = tokens.get(unverified);
  await query("INSERT INTO college_verifications(college_id,verified_by,verification_reference) VALUES($1,'Automated fixture only','Refresh test, not a real attestation')", [unverified]);
  const verified = await request('/', 'GET', null, unverified);
  assert.equal(verified.data.verificationStatus, 'verified'); assert.equal(verified.data.permissions.canInvite, true); assert.equal(verified.data.role, 'college'); assert.equal(verified.headers.get('cache-control'), 'no-store');
  await query('UPDATE college_verifications SET revoked_at=NOW() WHERE college_id=$1', [unverified]);
  const revoked = await request('/', 'GET', null, unverified);
  assert.equal(revoked.data.verificationStatus, 'revoked'); assert.equal(revoked.data.permissions.canInvite, false);
  const denied = await request('/invitations', 'POST', { email: email(student) }, unverified);
  assert.equal(denied.status, 403); assert.equal(denied.data.error.code, 'COLLEGE_NOT_VERIFIED'); assert.equal(tokens.get(unverified), beforeToken);
});
test('backend rejects malformed email types and normalizes surrounding whitespace and case', async () => {
  for (const value of ['', 'no-address', 'student @example.edu', 'student@', 'a'.repeat(255) + '@example.edu', { email: 'student@example.edu' }]) {
    assert.equal((await request('/invitations', 'POST', { email: value })).status, 400);
  }
  const created = await request('/invitations', 'POST', { email: `  ${email(student).toUpperCase()}  ` });
  assert.equal(created.status, 201); assert.equal(created.data.invitation.invited_email, email(student)); assert.match(created.data.token, /^[A-Za-z0-9_-]{43}$/);
  const stored = (await query('SELECT token_hash,expires_at,college_id FROM college_enrollment_invitations WHERE id=$1', [created.data.invitation.id])).rows[0];
  assert.equal(stored.college_id, college); assert.equal(stored.token_hash, hash(created.data.token)); assert.notEqual(stored.token_hash, created.data.token);
  const hours = (new Date(stored.expires_at) - Date.now()) / 3600000; assert.ok(hours > 47 && hours <= 48);
  assert.equal(created.data.invitation.token_hash, undefined); assert.equal(created.data.student, undefined);
});
test('invitation creation does not enroll; intended student consent and college approval remain separate', async () => {
  const created = await request('/invitations', 'POST', { email: email(student) }); assert.equal(created.status, 201);
  assert.equal(Number((await query('SELECT count(*) FROM college_enrollments WHERE student_id=$1', [student])).rows[0].count), 0);
  assert.equal((await request('/accept', 'POST', { token: created.data.token, consent: true }, otherStudent)).status, 404);
  assert.equal((await request('/accept', 'POST', { token: created.data.token, consent: false }, student)).status, 400);
  const accepted = await request('/accept', 'POST', { token: created.data.token, consent: true }, student); assert.equal(accepted.status, 201);
  const id = accepted.data.enrollment.id; assert.equal(accepted.data.enrollment.status, 'pending');
  assert.equal((await request(`/${id}/student`)).status, 404);
  assert.equal((await request(`/${id}`, 'PATCH', { action: 'approve' }, anotherCollege)).status, 404);
  assert.equal((await request(`/${id}`, 'PATCH', { action: 'approve' })).status, 200);
  assert.equal((await request(`/${id}/student`)).status, 200);
  assert.equal((await request(`/${id}/student`, 'GET', null, anotherCollege)).status, 404);
  const foreign = await request('/', 'GET', null, anotherCollege); assert.equal(foreign.data.enrollments.length, 0); assert.equal(foreign.data.invitations.length, 0);
  await request(`/${id}`, 'PATCH', { action: 'revoke' }, student);
  assert.equal((await request(`/${id}/student`)).status, 404);
});
test('concurrent invitations keep a single active secret and never expose token hashes in lists', async () => {
  const results = await Promise.all([0, 1].map(() => request('/invitations', 'POST', { email: email(otherStudent) })));
  assert.deepEqual(results.map(item => item.status), [201, 201]); assert.notEqual(results[0].data.token, results[1].data.token);
  const live = (await query('SELECT token_hash FROM college_enrollment_invitations WHERE college_id=$1 AND invited_email=$2 AND used_at IS NULL AND revoked_at IS NULL', [college, email(otherStudent)])).rows;
  assert.equal(live.length, 1); assert.ok(results.some(row => hash(row.data.token) === live[0].token_hash));
  const obsolete = results.find(row => hash(row.data.token) !== live[0].token_hash);
  assert.equal((await request('/accept', 'POST', { token: obsolete.data.token, consent: true }, otherStudent)).status, 409);
  const listed = await request('/'); assert.ok(listed.data.invitations.every(item => !('token' in item) && !('token_hash' in item)));
});
test('expiry and invalid tokens retain safe client errors', async () => {
  const created = await request('/invitations', 'POST', { email: email(otherStudent) });
  await query("UPDATE college_enrollment_invitations SET expires_at=NOW()-INTERVAL '1 minute' WHERE id=$1", [created.data.invitation.id]);
  assert.equal((await request('/accept', 'POST', { token: created.data.token, consent: true }, otherStudent)).status, 410);
  assert.equal((await request('/accept', 'POST', { token: 'invalid', consent: true }, otherStudent)).status, 400);
});
test('changed account role cannot preserve the old session capability', async () => {
  await query("UPDATE users SET role='student' WHERE id=$1", [anotherCollege]);
  const response = await request('/', 'GET', null, anotherCollege); assert.equal(response.status, 403); assert.equal(response.data.error.code, 'ROLE_CHANGED');
  assert.equal((await request('/invitations', 'POST', { email: email(otherStudent) }, anotherCollege)).status, 403);
});
test.after(async () => {
  try {
    if (server) await new Promise(resolve => server.close(resolve));
    await query('DELETE FROM college_enrollments WHERE college_id=ANY($1::uuid[])', [[college, unverified, anotherCollege]]);
    await query('DELETE FROM users WHERE id=ANY($1::uuid[])', [accounts.map(([id]) => id)]);
  } finally { await closeDatabase(); }
});
