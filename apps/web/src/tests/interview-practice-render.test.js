import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { interviewPracticeStorageKey } from '../lib/interviewPractice.js';

let server, InterviewPracticePlan;
const sessionId = '11111111-1111-4111-8111-111111111111';
test.before(async () => {
  server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  ({ default: InterviewPracticePlan } = await server.ssrLoadModule('/src/components/student/InterviewPracticePlan.jsx'));
});

test('separate activity cards expose real learning links, next focus and truthful progress labels', () => {
  const html = renderToStaticMarkup(createElement(InterviewPracticePlan, { sessionId, recommendations: ['Review SQL joins.', 'Explain your contribution.'], storage: { getItem: () => null } }));
  assert.equal((html.match(/type="checkbox"/g) || []).length, 2);
  assert.match(html, /Next focus: activity 1/); assert.match(html, /Start here/);
  assert.match(html, /www\.postgresql\.org/); assert.match(html, /General answer structure/);
  assert.match(html, /do not change your skills, evidence or readiness score/);
  assert.match(html, /rel="noopener noreferrer"/);
});

test('saved activity renders checked after reload and advances the next focus', () => {
  const key = interviewPracticeStorageKey(sessionId);
  const html = renderToStaticMarkup(createElement(InterviewPracticePlan, { sessionId, recommendations: ['Review SQL joins.', 'Explain your contribution.'], storage: { getItem: value => value === key ? JSON.stringify({ version: 1, completed: ['Review SQL joins.'] }) : null } }));
  assert.equal((html.match(/checked=""/g) || []).length, 1);
  assert.match(html, /1 of 2 practice activities marked done/); assert.match(html, /Next focus: activity 2/);
});

test('empty legacy advice displays an honest empty state and hostile text stays text', () => {
  const empty = renderToStaticMarkup(createElement(InterviewPracticePlan, { sessionId, recommendations: null, skills: [], storage: { getItem: () => null } }));
  assert.match(empty, /No practice recommendations were recorded/);
  assert.doesNotMatch(empty, /type="checkbox"/);
  const hostile = renderToStaticMarkup(createElement(InterviewPracticePlan, { sessionId, recommendations: ['<img src=x onerror=alert(1)>'], storage: { getItem: () => null } }));
  assert.match(hostile, /&lt;img/); assert.doesNotMatch(hostile, /<img/);
});

test.after(async () => { await server?.close(); });
