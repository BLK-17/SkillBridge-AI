import { releaseInterviewMedia, requestVoiceDevices, voiceDeviceErrorMessage } from './voiceDevices.js';

// Web Speech uses the browser's recognition service. No audio blob is stored,
// uploaded to SkillBridge, or retained by this controller after capture ends.
export function createVoiceCapture({ mediaDevices, Recognition, onPhase = () => {},
  onTranscript = () => {}, onError = () => {}, onDuration = () => {},
  permissionTimeoutMs = 15000, silenceTimeoutMs = 15000, maxDurationMs = 120000,
  finalizationTimeoutMs = 5000, now = Date.now } = {}) {
  let generation = 0, stream, recognition, timers = [], durationTimer;
  let phase = 'idle', text = '', started = 0;
  const setPhase = value => { phase = value; onPhase(value); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; clearInterval(durationTimer); };
  const release = () => {
    clearTimers(); releaseInterviewMedia(recognition, [stream]); recognition = null; stream = null;
  };
  function cancel() { generation++; release(); setPhase('idle'); }
  function finish(token, error) {
    if (token !== generation) return;
    generation++; release();
    if (error) { setPhase('error'); onError(error); }
    else if (!text.trim()) { setPhase('error'); onError(voiceDeviceErrorMessage('no-speech')); }
    else { onTranscript(text.trim()); setPhase('review'); }
  }
  function stop() {
    if (phase === 'requesting') { cancel(); return; }
    if (!recognition || !['starting', 'listening'].includes(phase)) return;
    const token = generation;
    clearTimers(); setPhase('transcribing');
    // Release our permission/capture stream immediately; stop() also ends the
    // browser recognition engine's capture while allowing its final result.
    releaseInterviewMedia(null, [stream]); stream = null;
    timers.push(setTimeout(() => finish(token, text ? null : 'Transcription timed out. Retry recording or type your answer.'), finalizationTimeoutMs));
    try { recognition.stop(); } catch { finish(token); }
  }
  async function start() {
    cancel(); const token = generation;
    text = ''; onDuration(0);
    if (!Recognition || !mediaDevices?.getUserMedia) {
      setPhase('error'); onError('Speech recognition is unavailable. Use a supported Chrome or Edge browser, or type your answer.'); return;
    }
    setPhase('requesting');
    try {
      const granted = await requestVoiceDevices(mediaDevices, permissionTimeoutMs);
      if (token !== generation) { releaseInterviewMedia(null, [granted]); return; }
      stream = granted; recognition = new Recognition();
      recognition.lang = 'en-US'; recognition.continuous = true; recognition.interimResults = true;
      recognition.onstart = () => {
        if (token !== generation || phase !== 'starting') return;
        clearTimers(); started = now(); setPhase('listening');
        durationTimer = setInterval(() => onDuration(Math.floor((now() - started) / 1000)), 250);
        timers.push(setTimeout(() => { if (!text) finish(token, voiceDeviceErrorMessage('no-speech')); }, silenceTimeoutMs));
        timers.push(setTimeout(stop, maxDurationMs));
      };
      recognition.onresult = event => {
        if (token !== generation) return;
        // results is cumulative. resultIndex identifies only the first changed
        // item; earlier interim results can remain valid and must not disappear.
        const fragments = [];
        for (let i = 0; i < event.results.length; i++) {
          const fragment = String(event.results[i][0]?.transcript || '').trim();
          if (fragment) fragments.push(fragment);
        }
        text = fragments.join(' ').slice(0, 12000);
        onTranscript(text);
      };
      recognition.onerror = event => {
        if (token !== generation) return;
        if (event.error === 'aborted' && phase === 'transcribing') finish(token);
        else finish(token, voiceDeviceErrorMessage(event.error));
      };
      recognition.onend = () => finish(token);
      setPhase('starting');
      timers.push(setTimeout(() => finish(token, 'Speech recognition did not start. Retry or type your answer.'), finalizationTimeoutMs));
      recognition.start();
    } catch (error) {
      finish(token, error.message?.includes('timed out') ? error.message : voiceDeviceErrorMessage(error));
    }
  }
  return { start, stop, cancel, get phase() { return phase; }, get transcript() { return text; } };
}

export async function checkInterviewVoiceReadiness({ checkConnection, checkMicrophone, isCurrent }) {
  try {
    const readiness = await checkConnection();
    if (!isCurrent()) return false;
    if (readiness?.status !== 'ready') {
      throw new Error('The interview connection is unavailable. Retry the check or use text mode when your connection returns.');
    }
    const microphoneReady = await checkMicrophone();
    if (!isCurrent()) return false;
    if (!microphoneReady) throw new Error('Microphone access is unavailable. Retry or continue in text mode.');
    return true;
  } catch (error) {
    if (!isCurrent()) return false;
    throw error;
  }
}

// Completion means the current question actually started playing and ended
// naturally. It is separate from idle: cancellation/errors also become idle.
export function createQuestionSpeaker({ synthesis, Utterance, onState = () => {}, onError = () => {}, onComplete = () => {} } = {}) {
  let version = 0, current, timer;
  function stop() {
    version++; clearTimeout(timer);
    if (current) { current.onstart = null; current.onend = null; current.onerror = null; }
    current = null;
    try { synthesis?.cancel(); } catch { /* No engine or pending audio. */ }
    onState('idle');
  }
  function speak(text) {
    stop();
    if (!synthesis || !Utterance) { onError('Spoken questions are unavailable. Read the question and continue.'); return; }
    const token = version;
    const spokenText = String(text || '').slice(0, 9000);
    let playbackStarted = false;
    current = new Utterance(spokenText); current.lang = 'en-US'; current.rate = 1;
    const state = value => { if (token === version) onState(value); };
    current.onstart = () => { if (token === version) { playbackStarted = true; state('speaking'); } };
    current.onend = () => {
      if (token !== version) return;
      stop();
      // onState can synchronously cancel or replace playback. Such a transition
      // must not open a microphone for the old question through onComplete.
      if (version === token + 1 && playbackStarted && spokenText.trim()) onComplete({ text: spokenText });
    };
    current.onerror = () => { if (token === version) { stop(); onError('Question audio failed. Speak again or read the question.'); } };
    onState('loading');
    timer = setTimeout(() => { if (token === version) { stop(); onError('Question audio timed out. Read the question or try Speak again.'); } }, 120000);
    try { synthesis.speak(current); } catch { stop(); onError('Question audio could not start. Read the question and continue.'); }
  }
  return { speak, stop, pause() { if (current && synthesis?.pause) { synthesis.pause(); onState('paused'); } },
    resume() { if (current && synthesis?.resume) { synthesis.resume(); onState('speaking'); } } };
}
