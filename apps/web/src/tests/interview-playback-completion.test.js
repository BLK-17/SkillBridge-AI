import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuestionSpeaker } from '../lib/interviewVoice.js';

function fixture(overrides = {}) {
  const utterances = [], states = [], errors = [], completed = [];
  const speaker = createQuestionSpeaker({
    synthesis: { speak: utterance => utterances.push(utterance), cancel() {}, pause() {}, resume() {} },
    Utterance: class { constructor(text) { this.text = text; } },
    onState: value => states.push(value), onError: value => errors.push(value),
    onComplete: value => completed.push(value), ...overrides
  });
  return { speaker, utterances, states, errors, completed };
}

test('question completion follows genuine playback once and after idle cleanup', () => {
  const f = fixture();
  f.speaker.speak('Explain your project.');
  const utterance = f.utterances[0], ended = utterance.onend;
  utterance.onstart(); ended(); ended();
  assert.deepEqual(f.completed, [{ text: 'Explain your project.' }]);
  assert.equal(f.states.at(-1), 'idle');
  assert.equal(utterance.onend, null);
});

test('stopping or replacing playback never completes a stale question', () => {
  const f = fixture();
  f.speaker.speak('Old question');
  f.utterances[0].onstart();
  const oldEnd = f.utterances[0].onend;
  f.speaker.stop(); oldEnd();
  assert.deepEqual(f.completed, []);
  f.speaker.speak('Another old question');
  f.utterances[1].onstart();
  const replacedEnd = f.utterances[1].onend;
  f.speaker.speak('Current question');
  f.utterances[2].onstart(); replacedEnd();
  assert.equal(f.states.at(-1), 'speaking');
  assert.deepEqual(f.completed, []);
  f.utterances[2].onend();
  assert.deepEqual(f.completed, [{ text: 'Current question' }]);
});

test('playback that never started or contained no question cannot open the next turn', () => {
  const f = fixture();
  f.speaker.speak('Never started'); f.utterances[0].onend();
  f.speaker.speak('   '); f.utterances[1].onstart(); f.utterances[1].onend();
  assert.deepEqual(f.completed, []);
});

test('audio error and unavailable engines never signal question completion', () => {
  const f = fixture();
  f.speaker.speak('Question'); f.utterances[0].onstart();
  const ended = f.utterances[0].onend;
  f.utterances[0].onerror(); ended();
  assert.deepEqual(f.completed, []);
  assert.match(f.errors[0], /failed/);
  const missing = fixture({ synthesis: null });
  missing.speaker.speak('Question');
  assert.deepEqual(missing.completed, []);
  assert.match(missing.errors[0], /unavailable/);
  const throwing = fixture({ synthesis: { cancel() {}, speak() { throw new Error('Blocked'); } } });
  throwing.speaker.speak('Question');
  assert.deepEqual(throwing.completed, []);
  assert.match(throwing.errors[0], /could not start/);
});

test('audio timeout cancels completion even if the engine later sends onend', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  f.speaker.speak('Question'); f.utterances[0].onstart();
  const ended = f.utterances[0].onend;
  t.mock.timers.tick(120000); ended();
  assert.deepEqual(f.completed, []);
  assert.match(f.errors[0], /timed out/);
  assert.equal(f.states.at(-1), 'idle');
});

test('pause and resume wait for natural playback completion', () => {
  const f = fixture();
  f.speaker.speak('Question'); f.utterances[0].onstart();
  f.speaker.pause(); assert.deepEqual(f.completed, []);
  f.speaker.resume(); assert.deepEqual(f.completed, []);
  f.utterances[0].onend();
  assert.deepEqual(f.completed, [{ text: 'Question' }]);
});

test('an idle-state callback that cancels playback suppresses old turn completion', () => {
  let speaker, endedPlayback = false;
  const completed = [], utterances = [];
  speaker = createQuestionSpeaker({
    synthesis: { speak: value => utterances.push(value), cancel() {} },
    Utterance: class { constructor(text) { this.text = text; } },
    onState: state => {
      if (state === 'idle' && endedPlayback) { endedPlayback = false; speaker.stop(); }
    },
    onComplete: value => completed.push(value)
  });
  speaker.speak('Question'); utterances[0].onstart();
  endedPlayback = true; utterances[0].onend();
  assert.deepEqual(completed, []);
});
