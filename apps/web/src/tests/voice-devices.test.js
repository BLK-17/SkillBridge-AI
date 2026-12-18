import test from 'node:test';
import assert from 'node:assert/strict';
import { hasInterviewFeedback, releaseInterviewMedia, requestVoiceDevices, voiceDeviceErrorMessage } from '../lib/voiceDevices.js';

test('accepts guided fallback feedback and rejects missing feedback', () => {
  assert.equal(hasInterviewFeedback({ aiGenerated: false, generationSource: 'fallback', feedbackSummary: 'Recorded evaluations are available.' }), true);
  assert.equal(hasInterviewFeedback({ aiGenerated: true, feedbackSummary: '' }), false);
});

test('returns the permitted device stream', async () => {
  const stream = { getTracks: () => [] };
  assert.equal(await requestVoiceDevices({ getUserMedia: async constraints => {
    assert.deepEqual(constraints, { audio: true, video: false });
    return stream;
  } }, 100), stream);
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

test('camera preview requests video only after explicit selection', async () => {
  const stream = { getTracks: () => [] };
  assert.equal(await requestVoiceDevices({ getUserMedia: async constraints => {
    assert.deepEqual(constraints, { audio: false, video: true }); return stream;
  } }, 100, { audio: false, video: true }), stream);
});

test('speech failures give actionable messages without submitting or exposing raw service errors', () => {
  for (const [error, expected] of [['NotAllowedError', /denied/], ['NotFoundError', /No microphone/], ['NotReadableError', /busy/], ['network', /connection/], ['no-speech', /nothing has been submitted/]]) {
    assert.match(voiceDeviceErrorMessage(error.startsWith('Not') ? { name: error } : error), expected);
  }
  assert.equal(voiceDeviceErrorMessage({ name: 'Private error details' }).includes('Private'), false);
});

test('leaving capture discards late recognition events before ending microphone and camera tracks', () => {
  let staleCallbacks = 0, stopped = 0, cancelled = 0;
  const recognition = {
    onresult() { staleCallbacks++; }, onend() { staleCallbacks++; },
    abort() { this.onresult?.(); this.onend?.(); }
  };
  releaseInterviewMedia(recognition, [
    { getTracks: () => [{ stop() { stopped++; } }] },
    { getTracks: () => [{ stop() { stopped++; } }] }
  ], { cancel() { cancelled++; } });
  assert.equal(staleCallbacks, 0);
  assert.equal(stopped, 2);
  assert.equal(cancelled, 1);
});

test('already-ended recognition and a failing track cannot prevent remaining media cleanup', () => {
  let released = 0;
  assert.doesNotThrow(() => releaseInterviewMedia({ stop() { throw new Error('already ended'); } }, [null,
    { getTracks: () => [{ stop() { throw new Error('already removed'); } }, { stop() { released++; } }] }
  ], { cancel() { throw new Error('unavailable'); } }));
  assert.equal(released, 1);
});
