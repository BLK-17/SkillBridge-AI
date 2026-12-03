import test from 'node:test';
import assert from 'node:assert/strict';
import { initialInterviewProgress, interviewProgressReducer as reduce } from '../lib/interviewProgress.js';

const question = { id: 'q1', question: 'Your project?' }, next = { id: 'q2', question: 'Your contribution?' };
const start = { sessionId: 's1', question, questionIndex: 0, startedAt: '2026-12-03T00:00:00Z', generationSource: 'fallback' };
const attempt = { input: { sessionId: 's1', questionId: 'q1', answerText: 'I built the API.' }, question, questionIndex: 0 };
const payload = { answerSaved: true, evaluation: { score: 60 }, question: next, questionIndex: 1, generationSource: 'ai', isComplete: false };
const begun = () => reduce(initialInterviewProgress(), { type: 'started', payload: start });

test('starting a session clears prior results and starts with one genuine question', () => {
  const state = reduce({ ...initialInterviewProgress(), results: { overallScore: 80 }, feedbackPending: true }, { type: 'started', payload: start });
  assert.equal(state.results, null); assert.equal(state.feedbackPending, false); assert.equal(state.sessionId, 's1');
  assert.equal(state.generationSource, 'fallback'); assert.deepEqual(state.conversation, [{ speaker: 'interviewer', text: question.question }]);
});

test('answer confirmation holds feedback on the same question until explicit Continue', () => {
  const pending = reduce(begun(), { type: 'answerPending', attempt });
  const confirmed = reduce(pending, { type: 'answerSaved', attempt, payload });
  assert.equal(pending.answerAttempt, attempt); assert.equal(confirmed.answerAttempt, null);
  assert.equal(confirmed.currentQuestion, question); assert.equal(confirmed.turnEvaluation, payload.evaluation);
  const advanced = reduce(confirmed, { type: 'advance' });
  assert.equal(advanced.currentQuestion, next); assert.equal(advanced.questionIndex, 1); assert.equal(advanced.generationSource, 'ai');
  assert.equal(advanced.turnEvaluation, null); assert.equal(advanced.pendingTurn, null); assert.equal(advanced.conversation.length, 3);
  assert.equal(reduce(advanced, { type: 'advance' }), advanced);
});

test('duplicate confirmations replace the saved evaluation without duplicating transcript', () => {
  const first = reduce(begun(), { type: 'answerSaved', attempt, payload });
  const repeated = reduce(first, { type: 'answerSaved', attempt, payload });
  assert.equal(repeated.evaluations.length, 1); assert.equal(repeated.conversation.length, 2);
});

test('stale answer and report from another session cannot change current progression', () => {
  const state = begun();
  assert.equal(reduce(state, { type: 'answerSaved', attempt: { ...attempt, input: { ...attempt.input, sessionId: 'other' } }, payload }), state);
  assert.equal(reduce(state, { type: 'answerPending', attempt: { ...attempt, input: { ...attempt.input, questionId: 'old' } } }), state);
  assert.equal(reduce(state, { type: 'finished', sessionId: 'other', report: {} }), state);
});

test('fifth confirmed answer transitions to retryable feedback, and reset clears every turn', () => {
  const final = reduce(begun(), { type: 'answerSaved', attempt, payload: { ...payload, question: null, questionIndex: 5, isComplete: true } });
  const awaiting = reduce(final, { type: 'advance' });
  assert.equal(awaiting.feedbackPending, true); assert.equal(awaiting.pendingTurn, null); assert.equal(awaiting.turnEvaluation, null);
  const finished = reduce(awaiting, { type: 'finished', sessionId: 's1', report: { generationSource: 'fallback', overallScore: 60 } });
  assert.equal(finished.results.generationSource, 'fallback'); assert.equal(finished.evaluations.length, 1);
  assert.deepEqual(reduce(finished, { type: 'reset' }), initialInterviewProgress());
});

test('restore after a lost answer response replays the original question and appends next question only once', () => {
  const response = { question_id: 'q1', question: question.question, response_text: attempt.input.answerText, evaluation: payload.evaluation };
  const restored = reduce(initialInterviewProgress(), { type: 'restored', payload: { ...start, question: next, questionIndex: 1, responses: [response], questionsAttempted: 1 }, attempt });
  assert.equal(restored.currentQuestion, question); assert.equal(restored.questionIndex, 0); assert.equal(restored.answerAttempt, attempt);
  assert.equal(restored.conversation.some(row => row.text === next.question), false);
  const saved = reduce(restored, { type: 'answerSaved', attempt, payload });
  const advanced = reduce(saved, { type: 'advance' });
  assert.equal(advanced.conversation.filter(row => row.text === next.question).length, 1);
  assert.equal(advanced.evaluations.length, 1); assert.equal(advanced.conversation.filter(row => row.speaker === 'student').length, 1);
});

test('restoring five saved answers goes directly to retryable feedback without a draft attempt', () => {
  const state = reduce(initialInterviewProgress(), { type: 'restored', payload: { ...start, questionsAttempted: 5, responses: [] } });
  assert.equal(state.feedbackPending, true); assert.equal(state.answerAttempt, null);
});
