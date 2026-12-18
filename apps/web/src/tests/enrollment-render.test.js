import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

let server, EnrollmentCenter;
test.before(async () => {
  server = await createServer({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { middlewareMode: true }, appType: 'custom' });
  ({ default: EnrollmentCenter } = await server.ssrLoadModule('/src/components/EnrollmentCenter.jsx'));
});
test('actual college component initially renders an editable labelled email while verification loads', () => {
  const html = renderToStaticMarkup(createElement(EnrollmentCenter, { role: 'college' }));
  const input = html.match(/<input[^>]*id="student-invitation-email"[^>]*>/)?.[0];
  assert.ok(input); assert.doesNotMatch(input, /\s(?:disabled|readonly)(?:=|\s|\/?>)/i); assert.match(input, /type="email"/); assert.match(input, /aria-describedby=/);
  assert.match(html, /for="student-invitation-email"/); assert.match(html, /Checking verification/);
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""[^>]*>Create invitation/);
});
test('student component retains explicit consent and separate invitation acceptance', () => {
  const html = renderToStaticMarkup(createElement(EnrollmentCenter, { role: 'student' }));
  assert.match(html, /I consent to this institution/); assert.match(html, /type="checkbox"/); assert.match(html, /Request enrollment/); assert.doesNotMatch(html, /student-invitation-email/);
});
test.after(async () => { await server?.close(); });
