import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let server, InterviewTranscript, InterviewReportActions;
test.before(async () => {
  server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  ({ default: InterviewTranscript } = await server.ssrLoadModule('/src/components/student/InterviewTranscript.jsx'));
  ({ default: InterviewReportActions } = await server.ssrLoadModule('/src/components/student/InterviewReportActions.jsx'));
});

test('transcript renders the complete confirmed conversation with clear question/answer labels', () => {
  const responses = Array.from({ length: 5 }, (_, index) => ({ question: `Question ${index + 1} text`, response_text: `Answer ${index + 1} text` }));
  const html = renderToStaticMarkup(createElement(InterviewTranscript, { responses }));
  assert.match(html, /5 confirmed answers/);
  assert.match(html, /View all 10 transcript entries/);
  assert.match(html, /Question 1 text/);
  assert.match(html, /Answer 5 text/);
  assert.match(html, /Copy full transcript/);
  assert.match(html, /tabindex="0"/);
});

test('empty transcript explains when answers appear and disables copying', () => {
  const html = renderToStaticMarkup(createElement(InterviewTranscript, { entries: [] }));
  assert.match(html, /confirmed answers will appear/);
  assert.match(html, /disabled=""/);
  assert.doesNotMatch(html, /copied/);
});

test('saved report actions are explicit and render no file resource before a click', () => {
  const html = renderToStaticMarkup(createElement(InterviewReportActions, { report: { overallScore: 0 } }));
  assert.match(html, /Download report/);
  assert.match(html, /recorded rubric and feedback source/);
  assert.doesNotMatch(html, /blob:|download requested|<iframe|<script/i);
});

test.after(async () => { await server?.close(); });
