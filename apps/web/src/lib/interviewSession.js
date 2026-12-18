// Restore callbacks belong to one mounted selection, even if transport ignores abort.
export function loadSavedInterview({ request, onValue, onError, onSettled, timeoutMs = 15000 }) {
  const controller = new globalThis.AbortController();
  let active = true, timer, rejectPending;
  const deadline = new Promise((_, reject) => {
    rejectPending = reject;
    timer = setTimeout(() => {
      reject(new Error('Loading your saved interview timed out. Retry; your saved answers are preserved.'));
      controller.abort();
    }, timeoutMs);
  });
  const promise = Promise.race([Promise.resolve().then(() => request(controller.signal)), deadline])
    .then(value => { if (active) onValue(value); })
    .catch(error => { if (active) onError(error); })
    .finally(() => { clearTimeout(timer); if (active) onSettled(); active = false; });
  return { promise, cancel() {
    if (!active) return;
    active = false; clearTimeout(timer); controller.abort();
    rejectPending(new Error('Saved interview request cancelled.'));
  } };
}

export function interviewFeedbackTitle(result) {
  if (result?.status === 'terminated') return 'Interview Terminated';
  if (result?.generationSource === 'fallback' || result?.aiGenerated === false) return 'Guided practice feedback';
  if (result?.generationSource === 'ai' || result?.aiGenerated === true) return 'AI-generated interview feedback';
  return 'Saved interview feedback';
}
