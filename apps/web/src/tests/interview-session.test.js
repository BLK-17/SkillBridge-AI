import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSavedInterview, interviewFeedbackTitle } from '../lib/interviewSession.js';

const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
test('a superseded restore cannot overwrite a newer session even when transport ignores abort', async () => {
  const old = deferred(), current = deferred(), values = [], errors = []; let oldSignal, settled = 0;
  const first = loadSavedInterview({ request: signal => { oldSignal = signal; return old.promise; }, onValue: value => values.push(value), onError: error => errors.push(error), onSettled: () => settled++ });
  await Promise.resolve(); first.cancel();
  const second = loadSavedInterview({ request: () => current.promise, onValue: value => values.push(value), onError: error => errors.push(error), onSettled: () => settled++ });
  current.resolve({ sessionId: 'new' }); await second.promise;
  old.resolve({ sessionId: 'old' }); await first.promise; await Promise.resolve();
  assert.equal(oldSignal.aborted, true); assert.deepEqual(values, [{ sessionId: 'new' }]); assert.deepEqual(errors, []); assert.equal(settled, 1);
});
test('unmount cancellation suppresses late rejection and loading callbacks', async () => {
  const pending = deferred(); let callbacks = 0;
  const restore = loadSavedInterview({ request: () => pending.promise, onValue: () => callbacks++, onError: () => callbacks++, onSettled: () => callbacks++ });
  await Promise.resolve(); restore.cancel(); restore.cancel(); pending.reject(new Error('late private transport failure'));
  await restore.promise; assert.equal(callbacks, 0);
});
test('restore timeout releases loading, aborts transport and ignores a late success', async () => {
  const pending = deferred(), values = [], errors = []; let signal, settled = 0;
  const restore = loadSavedInterview({ timeoutMs: 10, request: value => { signal = value; return pending.promise; }, onValue: value => values.push(value), onError: error => errors.push(error.message), onSettled: () => settled++ });
  await restore.promise; assert.equal(signal.aborted, true); assert.equal(settled, 1); assert.match(errors[0], /timed out.*saved answers are preserved/);
  pending.resolve({ sessionId: 'late' }); await Promise.resolve(); assert.deepEqual(values, []);
});
test('feedback headings require positive provenance and never call fallback or unknown feedback AI-generated', () => {
  assert.equal(interviewFeedbackTitle({ generationSource: 'fallback' }), 'Guided practice feedback');
  assert.equal(interviewFeedbackTitle({ aiGenerated: false }), 'Guided practice feedback');
  assert.equal(interviewFeedbackTitle({ generationSource: 'ai', aiGenerated: false }), 'Guided practice feedback');
  assert.equal(interviewFeedbackTitle({ generationSource: 'ai' }), 'AI-generated interview feedback');
  assert.equal(interviewFeedbackTitle({}), 'Saved interview feedback');
  assert.equal(interviewFeedbackTitle({ status: 'terminated' }), 'Interview Terminated');
});
