import test from 'node:test';
import assert from 'node:assert/strict';
import { createInterviewRequests, interviewAttemptKey, interviewStartAttemptKey, readInterviewAttempt, recoverInterviewStart } from '../lib/interviewRequests.js';

const sessionId = '11111111-1111-4111-8111-111111111111';
const questionId = '22222222-2222-4222-8222-222222222222';
const question = { id: questionId, question: 'Describe your own project.' };
const setup = { targetRole: 'Developer', interviewType: 'Technical', difficulty: 'Medium', duration: '30 min', experienceLevel: 'Student', experienceContext: 'A campus helpdesk' };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const clock = () => { const timers = new Map(); let next = 0; return { schedule(callback) { timers.set(++next, callback); return next; }, unschedule(id) { timers.delete(id); }, expire() { [...timers.values()].forEach(callback => callback()); }, get count() { return timers.size; } }; };

test('one synchronous request owner rejects a second call before React can render loading', async () => {
  const timer = clock(), transport = deferred(); let calls = 0, settled = 0;
  const requests = createInterviewRequests(timer);
  const first = requests.run({ request: () => { calls++; return transport.promise; }, onSettled: () => settled++ });
  assert.equal(requests.pending, true);
  assert.equal(requests.run({ request: () => { calls++; } }), null);
  await Promise.resolve(); assert.equal(calls, 1);
  transport.resolve('saved'); await first.promise;
  assert.equal(requests.pending, false); assert.equal(settled, 1); assert.equal(timer.count, 0);
});

test('deadline aborts transport, releases loading and ignores success from a transport that ignores abort', async () => {
  const timer = clock(), transport = deferred(), values = [], errors = []; let signal, settled = 0;
  const requests = createInterviewRequests(timer);
  const ticket = requests.run({ request: value => { signal = value; return transport.promise; }, onValue: value => values.push(value), onError: error => errors.push(error), onSettled: () => settled++ });
  await Promise.resolve(); timer.expire(); await ticket.promise;
  assert.equal(signal.aborted, true); assert.equal(requests.pending, false); assert.equal(settled, 1);
  assert.equal(errors[0].code, 'INTERVIEW_REQUEST_TIMEOUT'); assert.match(errors[0].message, /timed out.*preserved/);
  transport.resolve('stale'); await Promise.resolve(); assert.deepEqual(values, []); assert.equal(timer.count, 0);
});

test('reset/unmount cancellation suppresses callbacks and old rejection cannot unlock a newer request', async () => {
  const timer = clock(), previous = deferred(), next = deferred(), values = []; let callbacks = 0, signal;
  const requests = createInterviewRequests(timer);
  const first = requests.run({ request: value => { signal = value; return previous.promise; }, onValue: () => callbacks++, onError: () => callbacks++, onSettled: () => callbacks++ });
  await Promise.resolve(); requests.cancel(); requests.cancel();
  const second = requests.run({ request: () => next.promise, onValue: value => values.push(value) });
  previous.reject(new Error('late transport failure')); await first.promise;
  assert.equal(signal.aborted, true); assert.equal(callbacks, 0); assert.equal(requests.pending, true);
  next.resolve('current'); await second.promise; assert.deepEqual(values, ['current']); assert.equal(timer.count, 0);
});

test('cancelling before dispatch never invokes the transport', async () => {
  const timer = clock(), requests = createInterviewRequests(timer); let calls = 0;
  const ticket = requests.run({ request: () => calls++ });
  requests.cancel(); await ticket.promise;
  assert.equal(calls, 0); assert.equal(requests.pending, false); assert.equal(timer.count, 0);
});

test('request validation failure is reported once and releases the synchronous guard', async () => {
  const timer = clock(), requests = createInterviewRequests(timer); let errors = 0;
  const ticket = requests.run({ request: () => { throw new TypeError('Invalid response'); }, onError: () => errors++ });
  await ticket.promise; assert.equal(errors, 1); assert.equal(requests.pending, false); assert.equal(timer.count, 0);
});

test('pending answer journal preserves exact session, question and confirmed text across reload', () => {
  const attempt = { input: { sessionId, questionId, answerText: 'I wrote the API.\nI tested retries.' }, question, questionIndex: 0 };
  const storage = { getItem: () => JSON.stringify(attempt) };
  assert.deepEqual(readInterviewAttempt(storage, interviewAttemptKey(sessionId)), attempt);
  assert.equal(readInterviewAttempt(storage, interviewAttemptKey(questionId)), null);
  assert.equal(readInterviewAttempt({ getItem: () => '{' }, interviewAttemptKey(sessionId)), null);
  assert.equal(readInterviewAttempt({ getItem: () => JSON.stringify({ ...attempt, question: { ...question, id: sessionId } }) }, interviewAttemptKey(sessionId)), null);
});

test('pending start journal requires supported settings and a recorded attempt time', () => {
  const attempt = { attemptedAt: 1000, input: setup };
  assert.deepEqual(readInterviewAttempt({ getItem: () => JSON.stringify(attempt) }, interviewStartAttemptKey), attempt);
  assert.equal(readInterviewAttempt({ getItem: () => JSON.stringify({ ...attempt, input: { ...setup, duration: 'forever' } }) }, interviewStartAttemptKey), null);
});

test('uncertain start recovery only reads and restores a single matching saved session', async () => {
  const attemptedAt = Date.now(), calls = [], signal = new globalThis.AbortController().signal;
  const saved = { sessionId, question, status: 'in_progress', experienceLevel: setup.experienceLevel, experienceContext: setup.experienceContext };
  const data = await recoverInterviewStart({ attempt: { attemptedAt, input: setup }, signal, request: async (path, options) => {
    calls.push(path); assert.equal(options.signal, signal); assert.equal(options.method, undefined);
    return path.includes('history') ? [{ id: sessionId, created_at: new Date(attemptedAt).toISOString(), target_role: setup.targetRole, interview_type: setup.interviewType, difficulty: setup.difficulty, duration: setup.duration, status: 'in_progress' }] : saved;
  } });
  assert.equal(data, saved); assert.deepEqual(calls, ['/ai/mock-interview/history?limit=100', `/ai/mock-interview/session/${sessionId}`]);
});

test('missing or ambiguous start recovery never sends another start request', async () => {
  const attemptedAt = Date.now();
  const matching = { id: sessionId, created_at: new Date(attemptedAt).toISOString(),
    target_role: setup.targetRole, interview_type: setup.interviewType,
    difficulty: setup.difficulty, duration: setup.duration, status: 'in_progress' };
  for (const history of [[], [matching, { ...matching, id: questionId }]]) {
    const calls = [];
    await assert.rejects(recoverInterviewStart({ attempt: { attemptedAt, input: setup }, request: async path => { calls.push(path); return history; } }), /unconfirmed/);
    assert.deepEqual(calls, ['/ai/mock-interview/history?limit=100']);
  }
});
