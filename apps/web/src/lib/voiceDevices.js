// A browser permission prompt may remain unanswered indefinitely.
export function hasInterviewFeedback(data) {
  return typeof data?.feedbackSummary === 'string' && data.feedbackSummary.trim().length > 0;
}

// Discard late speech callbacks before releasing devices. One failed/already
// ended resource must not prevent the other tracks from being released.
export function releaseInterviewMedia(recognition, streams = [], speechSynthesis) {
  if (recognition) {
    for (const event of ['onstart', 'onresult', 'onerror', 'onend']) recognition[event] = null;
    try {
      if (typeof recognition.abort === 'function') recognition.abort();
      else recognition.stop();
    } catch { /* Recognition may already have ended. */ }
  }
  for (const stream of streams) {
    for (const track of stream?.getTracks() || []) {
      try { track.stop(); } catch { /* Continue releasing remaining devices. */ }
    }
  }
  try { speechSynthesis?.cancel(); } catch { /* No pending utterance remains. */ }
}

export function voiceDeviceErrorMessage(error) {
  const code = error?.name || error;
  if (['NotAllowedError', 'SecurityError', 'not-allowed', 'service-not-allowed'].includes(code)) return 'Microphone access was denied. Allow access and retry, or use text mode.';
  if (['NotFoundError', 'DevicesNotFoundError', 'audio-capture'].includes(code)) return 'No microphone is available. Connect a microphone and retry, or use text mode.';
  if (['NotReadableError', 'TrackStartError'].includes(code)) return 'The microphone is busy or unavailable. Close other recording apps and retry, or use text mode.';
  if (code === 'network') return 'Speech recognition could not connect. Check your connection, then retry or type your answer.';
  if (code === 'no-speech') return 'No speech was captured. Try speaking again or type your answer; nothing has been submitted.';
  return 'Voice capture is unavailable. Retry or type your answer.';
}

export function requestVoiceDevices(mediaDevices, timeoutMs = 15000, constraints = { audio: true, video: false }) {
  return new Promise((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error('Device access timed out. Allow the requested device, retry, or use text interview instead.'));
    }, timeoutMs);
    Promise.resolve().then(() => mediaDevices.getUserMedia(constraints))
      .then(stream => {
        clearTimeout(timer);
        if (expired) stream.getTracks().forEach(track => track.stop());
        else resolve(stream);
      }, error => {
        clearTimeout(timer);
        if (!expired) reject(error);
      });
  });
}
