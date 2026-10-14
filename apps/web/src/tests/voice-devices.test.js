import test from 'node:test';
import assert from 'node:assert/strict';
import { hasInterviewFeedback, requestVoiceDevices } from '../lib/voiceDevices.js';

test('accepts guided fallback feedback and rejects missing feedback', () => {
  assert.equal(hasInterviewFeedback({ aiGenerated: false, generationSource: 'fallback', feedbackSummary: 'Recorded evaluations are available.' }), true);
  assert.equal(hasInterviewFeedback({ aiGenerated: true, feedbackSummary: '' }), false);
});

test('returns the permitted device stream', async () => {
  const stream = { getTracks: () => [] };
  assert.equal(await requestVoiceDevices({ getUserMedia: async () => stream }, 100), stream);
});

test('propagates denied access without leaving a pending check', async () => {
  await assert.rejects(requestVoiceDevices({ getUserMedia: async () => { throw new Error('denied'); } }, 100), /denied/);
});

test('times out unanswered prompts and stops a late device stream', async () => {
  let grant;
  let stopped = 0;
  const result = requestVoiceDevices({ getUserMedia: () => new Promise(resolve => { grant = resolve; }) }, 10);
  await assert.rejects(result, /timed out/);
  grant({ getTracks: () => [{ stop() { stopped += 1; } }] });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(stopped, 1);
});
