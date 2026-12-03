import test from 'node:test';
import assert from 'node:assert/strict';
import { createEnrollmentForm, enrollmentFormState, studentEmailError } from '../lib/enrollmentForm.js';

const attestation = { verified_at: '2026-10-24T01:00:00Z', revoked_at: null };
const response = status => ({ role: 'college', verificationStatus: status, permissions: { canInvite: status === 'verified' }, verification: status === 'unverified' ? null : { ...attestation, revoked_at: status === 'revoked' ? '2026-10-24T02:00:00Z' : null }, enrollments: [], invitations: [] });
const eligibility = form => enrollmentFormState(form.getSnapshot(), 'college');
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { resolve, reject, promise }; };
const issued = { invitation: { id: 'issued-test-id', invited_email: 'student@example.edu', expires_at: '2026-10-26T01:00:00Z' }, token: 'a'.repeat(43) };

test('unverified email accepts typing, paste, select-all replacement and deletion without unlocking invitations', async () => {
  const form = createEnrollmentForm({ role: 'college', request: async () => response('unverified') });
  await form.refresh();
  for (const value of ['s', 'student@', 'student@example.edu', '  pasted@example.edu  ', 'replacement@example.edu', '']) {
    form.setEmail(value); assert.equal(form.getSnapshot().email, value); assert.equal(eligibility(form).emailDisabled, false); assert.equal(eligibility(form).canSubmit, false);
  }
});
test('loading and refresh errors never lock or erase the email and fail closed for invitations', async () => {
  const pending = deferred(); const form = createEnrollmentForm({ role: 'college', request: () => pending.promise });
  const loading = form.refresh(); form.setEmail('student@example.edu');
  assert.equal(eligibility(form).status, 'loading'); assert.equal(eligibility(form).emailDisabled, false);
  pending.reject(new Error('Network unavailable')); await loading;
  assert.equal(eligibility(form).status, 'unavailable'); assert.equal(eligibility(form).canSubmit, false);
  assert.equal(form.getSnapshot().email, 'student@example.edu'); assert.equal(eligibility(form).emailDisabled, false);
});
test('invalid email is explained and cannot be submitted even with a verified college', async () => {
  let posts = 0; const form = createEnrollmentForm({ role: 'college', request: async (_path, options) => { if (options.method) posts++; return response('verified'); } });
  await form.refresh();
  for (const email of ['', 'student', 'student@', 'student @example.edu', 'a'.repeat(255) + '@example.edu']) {
    form.setEmail(email); assert.ok(studentEmailError(email)); assert.equal(eligibility(form).canSubmit, false); assert.equal(await form.submit(), false); assert.match(form.getSnapshot().submitError, /valid student email/);
  }
  assert.equal(posts, 0);
});
test('genuine refreshed verification enables invitations and revocation disables them without losing input', async () => {
  let status = 'unverified'; const form = createEnrollmentForm({ role: 'college', request: async () => response(status) });
  form.setEmail('student@example.edu'); await form.refresh(); assert.equal(eligibility(form).canSubmit, false);
  status = 'verified'; await form.refresh(); assert.equal(eligibility(form).canSubmit, true);
  status = 'revoked'; await form.refresh(); assert.equal(eligibility(form).status, 'revoked'); assert.equal(eligibility(form).canSubmit, false); assert.equal(form.getSnapshot().email, 'student@example.edu');
});
test('latest refresh wins even if the older ignored-abort response arrives afterwards', async () => {
  const first = deferred(), second = deferred(); let calls = 0;
  const form = createEnrollmentForm({ role: 'college', request: () => (++calls === 1 ? first.promise : second.promise) });
  const old = form.refresh(); await Promise.resolve(); const current = form.refresh(); await Promise.resolve();
  form.setEmail('student@example.edu'); second.resolve(response('revoked')); await current;
  first.resolve(response('verified')); await old; await Promise.resolve();
  assert.equal(eligibility(form).status, 'revoked'); assert.equal(eligibility(form).canSubmit, false); assert.equal(form.getSnapshot().email, 'student@example.edu');
});
test('failed refresh cannot reuse a previous verified capability', async () => {
  let failed = false; const form = createEnrollmentForm({ role: 'college', request: async () => { if (failed) throw new Error('Status offline'); return response('verified'); } });
  form.setEmail('student@example.edu'); await form.refresh(); assert.equal(eligibility(form).canSubmit, true);
  failed = true; const updating = form.refresh(); assert.equal(eligibility(form).canSubmit, false); await updating;
  assert.equal(eligibility(form).status, 'unavailable'); assert.equal(eligibility(form).canSubmit, false); assert.equal(eligibility(form).emailDisabled, false);
});
test('only backend-confirmed role, permission and attestation together authorize the button', () => {
  const state = { email: 'student@example.edu', refreshing: false, submitting: false, statusError: '', data: response('verified') };
  assert.equal(enrollmentFormState(state, 'college').canSubmit, true);
  for (const data of [{ ...response('verified'), role: 'student' }, { ...response('verified'), permissions: { canInvite: false } }, { ...response('verified'), verification: null }, { ...response('verified'), verification: { ...attestation, revoked_at: 'now' } }, { verification: attestation }]) {
    assert.equal(enrollmentFormState({ ...state, data }, 'college').canSubmit, false);
  }
  assert.equal(enrollmentFormState(state, 'student').canSubmit, false);
});
test('verified submission trims email, uses its current value, blocks double clicks and displays only actual confirmation', async () => {
  const pending = deferred(); let posts = 0, body;
  const form = createEnrollmentForm({ role: 'college', request: async (_path, options) => { if (options.method) { posts++; body = JSON.parse(options.body); return pending.promise; } return response('verified'); } });
  await form.refresh(); form.setEmail('old@example.edu'); form.setEmail('  Student@Example.EDU  ');
  const submitting = form.submit(); assert.equal(eligibility(form).emailDisabled, true); assert.equal(await form.submit(), false);
  await Promise.resolve(); assert.equal(posts, 1); assert.deepEqual(body, { email: 'student@example.edu' });
  pending.resolve(issued); assert.equal(await submitting, true); assert.deepEqual(form.getSnapshot().invitation, issued); assert.match(form.getSnapshot().notice, /student must accept/); assert.equal(eligibility(form).emailDisabled, false);
});
test('permission failure preserves typed email and refreshes revoked status', async () => {
  let revoked = false;
  const form = createEnrollmentForm({ role: 'college', request: async (_path, options) => {
    if (options.method) { revoked = true; throw Object.assign(new Error('Institution verification is required.'), { status: 403, code: 'COLLEGE_NOT_VERIFIED' }); }
    return response(revoked ? 'revoked' : 'verified');
  } });
  await form.refresh(); form.setEmail('student@example.edu'); assert.equal(await form.submit(), false);
  assert.equal(form.getSnapshot().email, 'student@example.edu'); assert.match(form.getSnapshot().submitError, /verification/); assert.equal(eligibility(form).status, 'revoked'); assert.equal(eligibility(form).emailDisabled, false); assert.equal(form.getSnapshot().invitation, null);
});
test('request timeout ends loading and preserves input; a late success cannot reauthorize the form', async () => {
  const late = deferred(); const form = createEnrollmentForm({ role: 'college', timeoutMs: 10, request: () => late.promise });
  form.setEmail('student@example.edu'); await form.refresh(); assert.match(form.getSnapshot().statusError, /timed out/);
  late.resolve(response('verified')); await Promise.resolve(); assert.equal(eligibility(form).canSubmit, false); assert.equal(eligibility(form).emailDisabled, false); assert.equal(form.getSnapshot().email, 'student@example.edu');
});
test('malformed success is never displayed as a created invitation; retry preserves entered text', async () => {
  const form = createEnrollmentForm({ role: 'college', request: async (_path, options) => options.method ? { success: true } : response('verified') });
  await form.refresh(); form.setEmail('student@example.edu'); assert.equal(await form.submit(), false); assert.equal(form.getSnapshot().invitation, null); assert.equal(form.getSnapshot().notice, ''); assert.equal(form.getSnapshot().email, 'student@example.edu'); assert.match(form.getSnapshot().submitError, /incomplete/);
});
