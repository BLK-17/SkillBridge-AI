import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let server, InterviewImpact, CopilotMessage;
test.before(async () => {
  server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { middlewareMode: true }, appType: 'custom' });
  ({ default: InterviewImpact } = await server.ssrLoadModule('/src/components/student/InterviewImpact.jsx'));
  ({ CopilotMessage } = await server.ssrLoadModule('/src/components/student/StudentCopilot.jsx'));
});
test('unavailable interview impact shows saved-feedback explanation without invented numeric values', () => {
  const html = renderToStaticMarkup(createElement(InterviewImpact, { results: { impactAvailable: false, skillImpact: [{ skillName: 'SQL' }], jobImpact: { after: { matchScore: 0 } } } }));
  assert.match(html, /feedback is saved/); assert.match(html, /could not be calculated/);
  assert.doesNotMatch(html, /Evidence confidence|Current gap|Match score|No supported skill weakness/);
});
test('legacy saved reports retain their recorded impact display', () => {
  const html = renderToStaticMarkup(createElement(InterviewImpact, { results: { skillImpact: [{ skillName: 'SQL', evidence: { before: { confidence: 0.3 }, after: { confidence: 0.4 } }, gap: { after: { gap: 20 } } }] } }));
  assert.match(html, /SQL/); assert.match(html, /30%.*40%/); assert.match(html, /20 points/);
});

test('partial legacy impact distinguishes missing measurements from valid zero', () => {
  const html = renderToStaticMarkup(createElement(InterviewImpact, { results: { skillImpact: [{ skillName: 'SQL', evidence: { after: { confidence: 0 } } }], jobImpact: { after: { matchScore: 0 } } } }));
  assert.match(html, /Not available.*0%/);
  assert.match(html, /Recorded gap to target: Not available/);
  assert.match(html, /Match score: Not available.*0%/);
});

test('a legacy report without impact does not claim no weakness was identified', () => {
  const html = renderToStaticMarkup(createElement(InterviewImpact, { results: {} }));
  assert.match(html, /not recorded/); assert.doesNotMatch(html, /No supported skill weakness/);
});

test('Copilot response metadata distinguishes local receipt time from server data freshness and escapes content', () => {
  const html = renderToStaticMarkup(createElement(CopilotMessage, { message: { role: 'assistant', text: '<script>bad()</script>', provenance: { label: 'Guided platform response' }, receivedAt: Date.parse('2026-12-03T08:00:00Z') } }));
  assert.match(html, /Guided platform response/); assert.match(html, /Received/); assert.match(html, /in this browser/);
  assert.match(html, /datetime="2026-12-03T08:00:00.000Z"/i); assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>|data updated|AI-generated/);
});
test.after(async () => { await server?.close(); });
