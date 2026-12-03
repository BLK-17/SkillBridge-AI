export function canBeginInterviewCapture({ enabled, voiceMode, step, loading, paused, listening,
  hasDraft, answerPending, feedbackPending, reviewing, connected, visible, currentText, spokenText, sessionChanged }) {
  return Boolean(enabled && voiceMode && step === 'interview' && !loading && !paused && !listening
    && !hasDraft && !answerPending && !feedbackPending && !reviewing && connected && visible
    && !sessionChanged && typeof currentText === 'string' && currentText.trim() && spokenText === currentText);
}

export function interviewRemainingSeconds({ startedAt, duration, expiresAt, now }) {
  if (!Number.isFinite(now)) return null;
  const recordedExpiry = typeof expiresAt === 'string' ? Date.parse(expiresAt) : NaN;
  const start = typeof startedAt === 'string' ? Date.parse(startedAt) : NaN;
  const minutes = { '15 min': 15, '30 min': 30, '45 min': 45 }[duration];
  const deadline = Number.isFinite(recordedExpiry) ? recordedExpiry : start + minutes * 60000;
  return Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}

export function interviewNeedsReconciliation(snapshot, { sessionId, confirmedAnswers, busy, answerPending }) {
  if (!snapshot || snapshot.sessionId !== sessionId || busy) return false;
  if (snapshot.status === 'completed' || snapshot.status === 'terminated') return true;
  // An uncertain answer must retry its exact journalled payload, not overwrite
  // its draft with a later server question.
  return !answerPending && snapshot.confirmedAnswers > confirmedAnswers;
}
