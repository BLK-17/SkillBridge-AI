import test from 'node:test';
import assert from 'node:assert/strict';
import { canBeginInterviewCapture, interviewRemainingSeconds, interviewNeedsReconciliation } from '../lib/interviewFlow.js';

test('automatic capture requires fresh explicit consent, a completed current question and safe live state', () => {
  const ready = { enabled: true, voiceMode: true, step: 'interview', connected: true, visible: true, currentText: 'Your project?', spokenText: 'Your project?' };
  assert.equal(canBeginInterviewCapture(ready), true);
  for (const change of [{ enabled: false }, { voiceMode: false }, { step: 'setup' }, { loading: true }, { paused: true },
    { listening: true }, { hasDraft: true }, { answerPending: true }, { feedbackPending: true }, { reviewing: true },
    { connected: false }, { visible: false }, { sessionChanged: true }, { spokenText: 'Old question' }, { currentText: '' }]) {
    assert.equal(canBeginInterviewCapture({ ...ready, ...change }), false, JSON.stringify(change));
  }
});

test('countdown uses recorded server deadline and never invents legacy timing', () => {
  const startedAt = '2026-12-03T09:00:00Z';
  const now = Date.parse(startedAt) + 1000;
  assert.equal(interviewRemainingSeconds({ startedAt, duration: '15 min', now }), 899);
  assert.equal(interviewRemainingSeconds({ startedAt, duration: '15 min', expiresAt: '2026-12-03T09:30:00Z', now }), 1799);
  assert.equal(interviewRemainingSeconds({ startedAt, duration: '15 min', now: now + 900000 }), 0);
  assert.equal(interviewRemainingSeconds({ startedAt: 'bad', duration: 'forever', now }), null);
  assert.equal(interviewRemainingSeconds({ startedAt, duration: '15 min', now: NaN }), null);
});

test('server reconciliation protects uncertain answers and does not react to stale or in-flight snapshots', () => {
  const state = { sessionId: 'current', confirmedAnswers: 1, busy: false, answerPending: false };
  const snapshot = { sessionId: 'current', confirmedAnswers: 2, status: 'in_progress' };
  assert.equal(interviewNeedsReconciliation(snapshot, state), true);
  assert.equal(interviewNeedsReconciliation(snapshot, { ...state, busy: true }), false);
  assert.equal(interviewNeedsReconciliation(snapshot, { ...state, answerPending: true }), false);
  assert.equal(interviewNeedsReconciliation({ ...snapshot, sessionId: 'old' }, state), false);
  assert.equal(interviewNeedsReconciliation({ ...snapshot, confirmedAnswers: 0 }, state), false);
  assert.equal(interviewNeedsReconciliation({ ...snapshot, status: 'terminated' }, { ...state, answerPending: true }), true);
});
