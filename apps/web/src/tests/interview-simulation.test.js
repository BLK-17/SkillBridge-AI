import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { initialInterviewProgress, interviewProgressReducer as reduce } from '../lib/interviewProgress.js';

test('interview setup offers simulation and coaching without enabling microphone consent', async () => {
  const server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { default: MockInterview } = await server.ssrLoadModule('/src/components/student/MockInterview.jsx');
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(MockInterview)));
    assert.match(html, /Interview simulation — feedback at the end/);
    assert.match(html, /Coached practice — feedback after each answer/);
    assert.match(html, /Submitting confirms your answer and moves to the next question/);
    assert.match(html, /Text mode is active/);
    assert.doesNotMatch(html, /checked=""|Listening · speak now/);
  } finally { await server.close(); }
});

test('five explicitly confirmed simulation turns retain all feedback and finish in report-ready state', () => {
  let question = { id: 'q0', question: 'Introduce your project.' };
  let state = reduce(initialInterviewProgress(), { type: 'started', payload: { sessionId: 'session', question, generationSource: 'fallback' } });
  for (let index = 0; index < 5; index++) {
    const attempt = { input: { sessionId: 'session', questionId: question.id, answerText: `Confirmed answer ${index + 1}` }, question, questionIndex: index };
    state = reduce(state, { type: 'answerPending', attempt });
    assert.equal(state.evaluations.length, index, 'Pending input must not count as a saved answer');
    const next = index === 4 ? null : { id: `q${index + 1}`, question: `Question ${index + 2}` };
    state = reduce(state, { type: 'answerSaved', attempt, payload: { answerSaved: true, question: next, questionIndex: index + 1, isComplete: index === 4, generationSource: 'fallback', evaluation: { source: 'fallback', score: 20 + index } } });
    state = reduce(state, { type: 'advance' });
    assert.equal(state.evaluations.length, index + 1);
    assert.equal(state.turnEvaluation, null, 'Simulation defers detailed evaluation until the report');
    assert.equal(state.feedbackPending, index === 4);
    question = next;
  }
  assert.equal(state.conversation.filter(entry => entry.speaker === 'student').length, 5);
  assert.equal(state.conversation.filter(entry => entry.speaker === 'interviewer').length, 5);
  assert.deepEqual(state.evaluations.map(row => row.evaluation.score), [20, 21, 22, 23, 24]);
});
