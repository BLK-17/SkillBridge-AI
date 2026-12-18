import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateInterviewAnswer, fallbackPracticePlan } from '../services/interviewEvaluation.js';

const question = 'Explain how a database transaction prevents partial updates and how you would validate rollback.';
test('empty, trivial and unrelated answers cannot receive high AI scores', () => {
  for (const answer of ['', 'yes', 'I like playing cricket and eating fruit during the summer holiday.']) {
    const result = evaluateInterviewAnswer({ question, answer, source: 'ai', aiEvaluation: { score: 99, feedback: 'Perfect!', strengths: ['Excellent database knowledge'] } });
    assert.ok(result.score <= 20); assert.deepEqual(result.strengths, []); assert.ok(result.scoreExplanation); assert.equal(result.criteria.technicalCorrectness.score, null);
  }
});
test('keyword stuffing is capped even when AI returns an inflated score', () => {
  const result = evaluateInterviewAnswer({ question, answer: 'database transaction '.repeat(60), source: 'ai', aiEvaluation: { score: 100 } });
  assert.ok(result.score <= 20); assert.deepEqual(result.strengths, []);
});
test('fallback rewards relevant evidence and reasoning but never claims to verify correctness', () => {
  const answer = 'I implemented a database transaction because an order and payment must commit together. For example I tested a failure after the first update and verified rollback left both tables unchanged. The trade-off is holding locks, so I would keep the transaction short and monitor failures.';
  const relevant = evaluateInterviewAnswer({ question, answer });
  const unrelated = evaluateInterviewAnswer({ question, answer: 'I enjoy the sunny weather and a long weekend at the beach with my family.' });
  assert.ok(relevant.score > unrelated.score); assert.ok(relevant.score <= 65); assert.equal(relevant.source, 'fallback');
  assert.equal(relevant.criteria.technicalCorrectness.score, null); assert.match(relevant.suggestedAnswer, /not a verified/);
});
test('AI criterion bounds and untrusted field types are sanitized', () => {
  const result = evaluateInterviewAnswer({ question, answer: 'I implemented a database transaction because both writes must commit together, and I tested rollback with an injected failure to verify the result.', source: 'ai', aiEvaluation: { score: 84, feedback: 'Explains atomicity and rollback.', strengths: [{ fake: true }, 'Concrete rollback example'], criteria: { relevance: { score: 300, explanation: 'On topic' } }, suggestedAnswer: { bad: true } } });
  assert.equal(result.score, 84); assert.equal(result.criteria.relevance.score, 100); assert.deepEqual(result.strengths, ['Concrete rollback example']); assert.equal(typeof result.suggestedAnswer, 'string');
});
test('practice plan is derived from saved advice and deduplicated', () => {
  assert.deepEqual(fallbackPracticePlan([{ evaluation: { improvementAdvice: ['Add a result', 'Explain why'] } }, { evaluation: { improvementAdvice: ['Add a result'] } }]), ['Add a result', 'Explain why']);
});
