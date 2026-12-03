import test from 'node:test';
import assert from 'node:assert/strict';
import { copilotProvenance, copilotResponseMessage, receivedTime, formatEvidenceConfidence, formatImpactValue } from '../lib/outputClarity.js';

test('Copilot badges identify supported providers and never upgrade unknown sources to AI', () => {
  for (const source of ['Groq', 'NVIDIA', 'OpenRouter', 'Gemini']) {
    assert.equal(copilotProvenance({ source }).kind, 'ai');
    assert.match(copilotProvenance({ source }).label, /AI-generated/);
  }
  for (const result of [{}, { source: 'Custom AI' }, { source: 12 }]) {
    assert.deepEqual(copilotProvenance(result), { kind: 'unknown', label: 'Source not recorded' });
  }
});

test('guided and contradictory provider metadata never receive an AI-generated badge', () => {
  for (const source of ['SkillBridge grounded guidance (no AI generation)', 'SkillBridge Platform Engine', 'SkillBridge Platform Fallback Engine', 'fallback']) {
    assert.equal(copilotProvenance({ source }).kind, 'guided');
  }
  assert.equal(copilotProvenance({ source: 'Groq', aiGenerated: false }).kind, 'guided');
  assert.equal(copilotProvenance({ source: 'Gemini', generationSource: 'fallback' }).kind, 'guided');
});

test('missing generated answers use explicit platform guidance and a locally supplied receipt time', () => {
  const receivedAt = Date.parse('2026-12-03T08:00:00Z');
  const message = copilotResponseMessage({ source: 'Groq', answer: ' ', receivedAt: 1 }, receivedAt);
  assert.equal(message.receivedAt, receivedAt);
  assert.equal(message.provenance.kind, 'guided');
  assert.match(message.text, /not have enough/);
  assert.equal(copilotResponseMessage({ source: 'Groq', answer: ' Real answer. ' }, receivedAt).text, 'Real answer.');
  assert.equal(receivedTime(receivedAt).dateTime, '2026-12-03T08:00:00.000Z');
  for (const value of [undefined, null, NaN, Infinity, '2026-12-03', 1e30]) assert.equal(receivedTime(value), null);
});

test('confidence converts normalized evidence to percentages and preserves genuine zero', () => {
  assert.equal(formatEvidenceConfidence(0), '0%');
  assert.equal(formatEvidenceConfidence(0.456), '46%');
  assert.equal(formatEvidenceConfidence(1), '100%');
  for (const value of [null, undefined, '', '0.5', NaN, Infinity, -1, 30]) assert.equal(formatEvidenceConfidence(value), 'Not available');
});

test('missing, malformed and out-of-range gap/match data are not silently turned into zero', () => {
  assert.equal(formatImpactValue(0), '0%');
  assert.equal(formatImpactValue(20, ' points'), '20 points');
  for (const value of [null, undefined, '', '30', NaN, Infinity, -1, 101]) assert.equal(formatImpactValue(value), 'Not available');
});
