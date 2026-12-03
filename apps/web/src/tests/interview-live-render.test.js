import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let server, InterviewLiveStatus;
test.before(async () => {
  server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  ({ default: InterviewLiveStatus } = await server.ssrLoadModule('/src/components/student/InterviewLiveStatus.jsx'));
});
test.after(async () => { await server?.close(); });

test('initial live status does not invent connection or confirmed counts', () => {
  const html = renderToStaticMarkup(createElement(InterviewLiveStatus));
  assert.match(html, /Checking saved session/); assert.match(html, /count is being checked/);
  assert.doesNotMatch(html, /Session synced|0 of 5|AI-generated/);
});
test('live panel distinguishes saved answers from draft and does not claim provider health', () => {
  const html = renderToStaticMarkup(createElement(InterviewLiveStatus, { connection: 'connected', snapshot: { status: 'in_progress', confirmedAnswers: 0, totalQuestions: 5 }, lastSyncedAt: 1796292000000, stage: 'Listening', generationSource: 'fallback', hasDraft: true }));
  assert.match(html, /0 of 5 answers confirmed on server/); assert.match(html, /draft — submit to confirm/);
  assert.match(html, /guided fallback/); assert.match(html, /does not verify AI provider availability/);
  assert.doesNotMatch(html, /AI-generated/);
});
test('offline panel preserves saved facts and offers honest reconnect guidance', () => {
  const html = renderToStaticMarkup(createElement(InterviewLiveStatus, { connection: 'offline', snapshot: { status: 'in_progress', confirmedAnswers: 2, totalQuestions: 5 }, hasDraft: true }));
  assert.match(html, /2 of 5 answers confirmed/); assert.match(html, /not submitted automatically/);
  assert.match(html, /disabled=""/); assert.doesNotMatch(html, /Session synced/);
});
