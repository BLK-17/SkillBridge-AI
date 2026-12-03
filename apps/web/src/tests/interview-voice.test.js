import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceCapture, createQuestionSpeaker, checkInterviewVoiceReadiness } from '../lib/interviewVoice.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function fixture(options = {}) {
  let engine, stops = 0, constraints;
  const phases = [], errors = [], transcripts = [], durations = [];
  class Recognition {
    constructor() { engine = this; }
    start() { this.onstart?.(); }
    stop() { this.stopped = true; }
    abort() { this.aborted = true; }
  }
  const stream = { getTracks: () => [{ stop() { stops++; } }] };
  const capture = createVoiceCapture({ Recognition,
    mediaDevices: { async getUserMedia(value) { constraints = value; return stream; } },
    onPhase: value => phases.push(value), onError: value => errors.push(value),
    onTranscript: value => transcripts.push(value), onDuration: value => durations.push(value),
    silenceTimeoutMs: 2000, maxDurationMs: 3000, finalizationTimeoutMs: 50, ...options });
  const result = (text, final = true) => engine.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: final })] });
  return { capture, phases, errors, transcripts, durations, stream, result,
    get engine() { return engine; }, get stops() { return stops; }, get constraints() { return constraints; } };
}

test('real API event lifecycle is mic-only, releases tracks on Stop, and waits for review without submission', async () => {
  const f = fixture(); await f.capture.start();
  assert.deepEqual(f.constraints, { audio: true, video: false });
  assert.equal(f.capture.phase, 'listening');
  f.result('I built a project', false); assert.equal(f.transcripts.at(-1), 'I built a project');
  f.capture.stop(); assert.equal(f.stops, 1); assert.equal(f.capture.phase, 'transcribing');
  f.result('I built a project and tested it'); f.engine.onend();
  assert.equal(f.capture.phase, 'review'); assert.equal(f.transcripts.at(-1), 'I built a project and tested it');
  assert.equal(f.engine.onresult, null); assert.equal(f.engine.aborted, true);
  assert.equal(typeof f.capture.submit, 'undefined');
});

test('permission denial gives recovery error and never starts recognition', async () => {
  const f = fixture({ mediaDevices: { async getUserMedia() { throw Object.assign(new Error(), { name: 'NotAllowedError' }); } } });
  await f.capture.start(); assert.equal(f.engine, undefined); assert.match(f.errors[0], /denied/i);
});

test('cumulative speech updates preserve unchanged interim text and do not repeat finalized results', async () => {
  const f = fixture(); await f.capture.start();
  const item = (transcript, isFinal = false) => Object.assign([{ transcript }], { isFinal });
  f.engine.onresult({ resultIndex: 0, results: [item('My project', true), item('uses a'), item('queue')] });
  f.engine.onresult({ resultIndex: 2, results: [item('My project', true), item('uses a'), item('ticket queue')] });
  assert.equal(f.capture.transcript, 'My project uses a ticket queue');
  f.engine.onresult({ resultIndex: 1, results: [item('My project', true), item('uses a ticket queue', true)] });
  assert.equal(f.capture.transcript, 'My project uses a ticket queue');
  f.capture.stop(); f.engine.onend();
  assert.equal(f.transcripts.at(-1), 'My project uses a ticket queue');
  assert.equal(f.capture.phase, 'review'); assert.equal(f.stops, 1);
});

test('cancelled system check cannot request a microphone after a late connection result or failure', async () => {
  for (const fail of [false, true]) {
    let resolve, reject, current = true, microphoneRequests = 0;
    const check = checkInterviewVoiceReadiness({
      checkConnection: () => new Promise((yes, no) => { resolve = yes; reject = no; }),
      checkMicrophone: async () => { microphoneRequests++; return true; },
      isCurrent: () => current
    });
    current = false;
    if (fail) reject(new Error('late connection failure')); else resolve({ status: 'ready' });
    assert.equal(await check, false); assert.equal(microphoneRequests, 0);
  }
});

test('cancelled permission check does not complete or fail the newly selected text mode', async () => {
  let finishPermission, current = true;
  const check = checkInterviewVoiceReadiness({ checkConnection: async () => ({ status: 'ready' }),
    checkMicrophone: () => new Promise(resolve => { finishPermission = resolve; }), isCurrent: () => current });
  await Promise.resolve(); current = false; finishPermission(true);
  assert.equal(await check, false);
});

test('active system check requires both real readiness and confirmed microphone permission', async () => {
  let microphoneRequests = 0;
  const success = await checkInterviewVoiceReadiness({ checkConnection: async () => ({ status: 'ready' }),
    checkMicrophone: async () => { microphoneRequests++; return true; }, isCurrent: () => true });
  assert.equal(success, true); assert.equal(microphoneRequests, 1);
  await assert.rejects(checkInterviewVoiceReadiness({ checkConnection: async () => ({ status: 'unavailable' }),
    checkMicrophone: async () => { microphoneRequests++; return true; }, isCurrent: () => true }), /connection is unavailable/);
  assert.equal(microphoneRequests, 1);
  await assert.rejects(checkInterviewVoiceReadiness({ checkConnection: async () => ({ status: 'ready' }),
    checkMicrophone: async () => false, isCurrent: () => true }), /Microphone access is unavailable/);
});

test('cancel during pending permission releases a late grant and cannot revive recording', async () => {
  let grant; const f = fixture({ mediaDevices: { getUserMedia: () => new Promise(resolve => { grant = resolve; }) } });
  const starting = f.capture.start(); await wait(0); f.capture.stop(); grant(f.stream); await starting;
  assert.equal(f.stops, 1); assert.equal(f.engine, undefined); assert.equal(f.capture.phase, 'idle');
});

test('permission timeout and late grant release resources', async () => {
  let grant; const f = fixture({ permissionTimeoutMs: 10, mediaDevices: { getUserMedia: () => new Promise(resolve => { grant = resolve; }) } });
  await f.capture.start(); assert.match(f.errors[0], /timed out/); grant(f.stream); await wait(0); assert.equal(f.stops, 1);
});

test('silence and empty recognition produce errors, release media and never invent transcript', async () => {
  const f = fixture({ silenceTimeoutMs: 10 }); await f.capture.start(); await wait(30);
  assert.equal(f.capture.phase, 'error'); assert.match(f.errors[0], /No speech/); assert.equal(f.stops, 1); assert.deepEqual(f.transcripts, []);
  const empty = fixture(); await empty.capture.start(); empty.engine.onend(); assert.match(empty.errors[0], /No speech/);
});

test('network failure cleans streams; stale callbacks cannot alter a retried draft', async () => {
  const f = fixture(); await f.capture.start(); const oldResult = f.engine.onresult;
  f.engine.onerror({ error: 'network' }); assert.match(f.errors[0], /connect/); assert.equal(f.stops, 1);
  await f.capture.start(); oldResult({ resultIndex: 0, results: [Object.assign([{ transcript: 'stale' }], { isFinal: true })] });
  assert.deepEqual(f.transcripts, []); f.result('new answer'); f.capture.cancel(); assert.equal(f.stops, 2);
});

test('maximum recording and finalization timeouts end capture and preserve actual recognized text', async () => {
  const f = fixture({ maxDurationMs: 10, finalizationTimeoutMs: 10 }); await f.capture.start(); f.result('My recorded explanation');
  await wait(40); assert.equal(f.stops, 1); assert.equal(f.capture.phase, 'review'); assert.equal(f.capture.transcript, 'My recorded explanation');
});

test('recording duration is driven by elapsed capture time and resets on retry', async () => {
  let now = 0; const f = fixture({ now: () => now }); await f.capture.start(); now = 3100; await wait(280);
  assert.equal(f.durations.at(-1), 3); f.capture.cancel(); await f.capture.start(); assert.equal(f.durations.at(-1), 0); f.capture.cancel();
});

test('unsupported recognition explicitly offers text mode without requesting a device', async () => {
  const f = fixture({ Recognition: null }); await f.capture.start(); assert.match(f.errors[0], /unavailable/); assert.equal(f.constraints, undefined);
});

test('missing and busy microphones never construct recognition or request camera access', async () => {
  for (const name of ['NotFoundError', 'NotReadableError']) {
    let requested;
    const f = fixture({ mediaDevices: { async getUserMedia(constraints) {
      requested = constraints; throw Object.assign(new Error(), { name });
    } } });
    await f.capture.start();
    assert.deepEqual(requested, { audio: true, video: false });
    assert.equal(f.engine, undefined); assert.equal(f.capture.phase, 'error');
    assert.match(f.errors[0], name === 'NotFoundError' ? /No microphone/ : /busy/);
    assert.deepEqual(f.transcripts, []);
  }
});

test('recognition startup timeout releases the granted microphone and rejects a late start', async () => {
  let engine, stops = 0;
  class DelayedRecognition {
    constructor() { engine = this; }
    start() { this.lateStart = this.onstart; }
    abort() { this.aborted = true; }
  }
  const f = fixture({ Recognition: DelayedRecognition, finalizationTimeoutMs: 10,
    mediaDevices: { async getUserMedia() { return { getTracks: () => [{ stop() { stops++; } }] }; } } });
  await f.capture.start(); await wait(30);
  assert.equal(stops, 1); assert.match(f.errors[0], /did not start/);
  engine.lateStart(); assert.equal(f.capture.phase, 'error'); assert.equal(engine.aborted, true);
});

test('interruption cancels capture without losing the real draft or accepting late results', async () => {
  const f = fixture(); await f.capture.start(); f.result('My unfinished project explanation', false);
  const lateResult = f.engine.onresult, lateEnd = f.engine.onend;
  f.capture.cancel();
  lateResult({ resultIndex: 0, results: [Object.assign([{ transcript: 'late speech' }], { isFinal: true })] });
  lateEnd();
  assert.equal(f.stops, 1); assert.equal(f.capture.phase, 'idle');
  assert.equal(f.capture.transcript, 'My unfinished project explanation');
  assert.deepEqual(f.transcripts, ['My unfinished project explanation']);
});

test('stopping with no recognized speech times out without a fabricated review answer', async () => {
  const f = fixture({ finalizationTimeoutMs: 10 }); await f.capture.start(); f.capture.stop(); await wait(30);
  assert.equal(f.stops, 1); assert.equal(f.capture.phase, 'error');
  assert.match(f.errors[0], /Transcription timed out/); assert.deepEqual(f.transcripts, []);
});

test('speech playback uses utterance, supports pause/resume/stop and ignores old callbacks', () => {
  const states = [], spoken = []; let pauses = 0, resumes = 0;
  const speaker = createQuestionSpeaker({ synthesis: { speak: u => spoken.push(u), cancel() {}, pause() { pauses++; }, resume() { resumes++; } },
    Utterance: class { constructor(text) { this.text = text; } }, onState: value => states.push(value) });
  speaker.speak('Explain your project'); const oldStart = spoken[0].onstart; spoken[0].onstart();
  speaker.pause(); assert.equal(states.at(-1), 'paused'); speaker.resume(); assert.equal(states.at(-1), 'speaking');
  assert.equal(pauses, 1); assert.equal(resumes, 1); speaker.stop(); oldStart(); assert.equal(states.at(-1), 'idle');
  assert.equal(spoken[0].onend, null); assert.equal(spoken[0].text, 'Explain your project');
});

test('playback failure is recoverable and never starts recording', () => {
  const errors = []; const speaker = createQuestionSpeaker({ onError: error => errors.push(error) });
  speaker.speak('Question'); assert.match(errors[0], /unavailable/); speaker.stop();
});
