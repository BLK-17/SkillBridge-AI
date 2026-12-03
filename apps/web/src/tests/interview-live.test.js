import test from 'node:test';
import assert from 'node:assert/strict';
import { createInterviewLive, isInterviewLiveSnapshot } from '../lib/interviewLive.js';

const id = '11111111-1111-4111-8111-111111111111';
const question = '22222222-2222-4222-8222-222222222222';
const snapshot = changes => ({ sessionId: id, status: 'in_progress', serverNow: '2026-12-03T10:00:00.000Z', startedAt: '2026-12-03T09:50:00.000Z', expiresAt: '2026-12-03T10:20:00.000Z', confirmedAnswers: 0, totalQuestions: 5, currentQuestionId: question, reportAvailable: false, ...changes });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function clock() {
  let next = 0;
  const tasks = new Map();
  return { tasks, schedule: (callback, delay) => { tasks.set(++next, { callback, delay }); return next; },
    unschedule: key => tasks.delete(key), fire(delay) { const found = [...tasks].find(([, task]) => task.delay === delay); assert.ok(found, `Expected ${delay}ms timer`); tasks.delete(found[0]); return found[1].callback(); } };
}

test('snapshot validation rejects wrong sessions, malformed dates/counts and invented legacy deadlines', () => {
  assert.equal(isInterviewLiveSnapshot(snapshot(), id), true);
  assert.equal(isInterviewLiveSnapshot(snapshot({ startedAt: null, expiresAt: null }), id), true);
  for (const patch of [{ sessionId: question }, { serverNow: '123' }, { confirmedAnswers: 6 }, { confirmedAnswers: '2' }, { totalQuestions: 4 }, { expiresAt: 'not-a-date' }, { reportAvailable: 'true' }]) assert.equal(isInterviewLiveSnapshot(snapshot(patch), id), false);
});

test('initial check waits for real GET response and computes server clock offset using round-trip midpoint', async () => {
  const timer = clock(), pending = deferred(), changes = [], calls = []; let time = Date.parse('2026-12-03T09:59:58.000Z');
  const live = createInterviewLive({ sessionId: id, ...timer, now: () => time, onChange: value => changes.push(value), request: (url, options) => { calls.push({ url, options }); return pending.promise; } });
  const work = live.start(); await Promise.resolve();
  assert.equal(live.state.connection, 'checking'); assert.equal(live.state.snapshot, null);
  assert.equal(calls[0].url, `/ai/mock-interview/session/${id}/live`); assert.equal(calls[0].options.method, undefined);
  time += 1000; pending.resolve(snapshot()); await work;
  assert.equal(live.state.connection, 'connected'); assert.equal(live.state.clockOffsetMs, 1500);
  assert.equal(live.state.lastSyncedAt, time); assert.equal(changes.some(row => row.connection === 'connected'), true);
  assert.equal([...timer.tasks.values()][0].delay, 15000); live.stop(); assert.equal(timer.tasks.size, 0);
});

test('one in-flight request is shared and stop ignores late responses even if transport ignores abort', async () => {
  const timer = clock(), pending = deferred(), changes = []; let signal, calls = 0;
  const live = createInterviewLive({ sessionId: id, ...timer, onChange: state => changes.push(state), request: (_url, options) => { calls++; signal = options.signal; return pending.promise; } });
  const work = live.start(); await Promise.resolve(); assert.equal(live.refresh(), work); assert.equal(calls, 1);
  live.stop(); const count = changes.length; pending.resolve(snapshot()); await work;
  assert.equal(signal.aborted, true); assert.equal(changes.length, count); assert.equal(live.state.snapshot, null); assert.equal(timer.tasks.size, 0);
});

test('request deadline aborts hung transport, backs off, and does not accept late success', async () => {
  const timer = clock(), pending = deferred(); let signal;
  const live = createInterviewLive({ sessionId: id, ...timer, request: (_url, options) => { signal = options.signal; return pending.promise; } });
  const work = live.start(); await Promise.resolve(); timer.fire(8000); await work;
  assert.equal(signal.aborted, true); assert.equal(live.state.connection, 'reconnecting'); assert.equal(live.state.snapshot, null);
  assert.equal([...timer.tasks.values()][0].delay, 15000);
  pending.resolve(snapshot()); await Promise.resolve(); assert.equal(live.state.snapshot, null); live.stop();
});

test('offline state makes no network requests; reconnect performs immediate fresh check', async () => {
  const timer = clock(); let calls = 0;
  const live = createInterviewLive({ sessionId: id, ...timer, online: false, request: async () => { calls++; return snapshot(); } });
  live.start(); assert.equal(calls, 0); assert.equal(live.state.connection, 'offline'); assert.equal(timer.tasks.size, 0);
  await live.setOnline(true); assert.equal(calls, 1); assert.equal(live.state.connection, 'connected');
  live.setOnline(false); assert.equal(live.state.connection, 'offline'); assert.equal(timer.tasks.size, 0); live.stop();
});

test('network errors increase backoff; valid recovery resets cadence and preserves confirmed facts', async () => {
  const timer = clock(); let fail = true;
  const live = createInterviewLive({ sessionId: id, ...timer, request: async () => { if (fail) throw new Error('Unavailable'); return snapshot({ confirmedAnswers: 2 }); } });
  await live.start(); assert.equal([...timer.tasks.values()][0].delay, 15000);
  await timer.fire(15000); assert.equal([...timer.tasks.values()][0].delay, 30000);
  fail = false; await live.refresh(); assert.equal(live.state.snapshot.confirmedAnswers, 2); assert.equal([...timer.tasks.values()][0].delay, 15000); live.stop();
});

test('terminal saved snapshot stops polling and never automatically posts a draft', async () => {
  const timer = clock(), calls = [];
  const live = createInterviewLive({ sessionId: id, ...timer, request: async (url, options) => { calls.push({ url, options }); return snapshot({ status: 'completed', confirmedAnswers: 5, currentQuestionId: null, reportAvailable: true }); } });
  await live.start(); assert.equal(live.state.snapshot.reportAvailable, true); assert.equal(timer.tasks.size, 0);
  assert.equal(calls.length, 1); assert.equal(calls[0].options.body, undefined); assert.equal(calls[0].options.method, undefined); live.stop();
});

test('malformed or wrong-session success never becomes connected', async () => {
  const timer = clock();
  const live = createInterviewLive({ sessionId: id, ...timer, request: async () => snapshot({ sessionId: question }) });
  await live.start(); assert.equal(live.state.connection, 'reconnecting'); assert.equal(live.state.snapshot, null); live.stop();
});
