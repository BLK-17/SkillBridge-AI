// One request owns the interview UI at a time. Abort is advisory: the generation
// check also prevents transports that ignore abort from applying an old result.
export function createInterviewRequests({ timeoutMs = 45000, schedule = setTimeout, unschedule = clearTimeout } = {}) {
  let current = null;
  let version = 0;
  return {
    get pending() { return Boolean(current); },
    run({ request, onValue, onError, onSettled, message, deadlineMs = timeoutMs }) {
      if (current) return null;
      const controller = new globalThis.AbortController();
      const ticket = { version: ++version, controller };
      const isCurrent = () => current === ticket && version === ticket.version;
      current = ticket;
      const deadline = new Promise((_, reject) => {
        ticket.reject = reject;
        ticket.timer = schedule(() => {
          const error = new Error(message || 'The interview request timed out. Your saved progress is preserved; retry to recover it.');
          error.code = 'INTERVIEW_REQUEST_TIMEOUT';
          reject(error);
          controller.abort();
        }, deadlineMs);
      });
      ticket.promise = Promise.race([
        Promise.resolve().then(() => isCurrent() ? request(controller.signal) : undefined),
        deadline
      ])
        .then(value => { if (isCurrent()) onValue?.(value); })
        .catch(error => { if (isCurrent()) onError?.(error); })
        .finally(() => {
          unschedule(ticket.timer);
          if (isCurrent()) { current = null; onSettled?.(); }
        });
      return ticket;
    },
    cancel() {
      const previous = current;
      if (!previous) return;
      current = null;
      version += 1;
      unschedule(previous.timer);
      previous.controller.abort();
      previous.reject(new Error('Interview request cancelled.'));
    }
  };
}

export const interviewAttemptKey = sessionId => `skillbridge-interview-request:${sessionId}`;
export const interviewStartAttemptKey = 'skillbridge-interview-start-attempt';

export function readInterviewAttempt(storage, key) {
  try {
    const value = JSON.parse(storage.getItem(key) || 'null');
    if (!value || typeof value !== 'object' || !value.input || typeof value.input !== 'object') return null;
    if (key === interviewStartAttemptKey) {
      const parsed = parseInterviewSetup(value.input);
      return Number.isFinite(value.attemptedAt) && parsed.success ? { ...value, input: parsed.data } : null;
    }
    const parsed = parseInterviewAnswer(value.input);
    return parsed.success && key === interviewAttemptKey(parsed.data.sessionId)
      && isInterviewQuestion(value.question) && value.question.id === parsed.data.questionId
      && Number.isInteger(value.questionIndex) && value.questionIndex >= 0 && value.questionIndex < 5
      ? { ...value, input: parsed.data } : null;
  } catch { return null; }
}

// Starting a session is not idempotent on the server. After an uncertain result,
// reconcile a single matching saved session instead of posting a second start.
export async function recoverInterviewStart({ attempt, request, signal }) {
  const history = await request('/ai/mock-interview/history?limit=100', { signal });
  const matches = (Array.isArray(history) ? history : []).filter(row =>
    new Date(row.created_at).getTime() >= attempt.attemptedAt - 2000
    && row.target_role === attempt.input.targetRole && row.interview_type === attempt.input.interviewType
    && row.difficulty === attempt.input.difficulty && row.duration === attempt.input.duration
    && row.status === 'in_progress');
  if (matches.length !== 1) throw new Error('The previous start is still unconfirmed. Retry to check saved progress, or choose a saved interview. A second interview has not been started.');
  const saved = await request(`/ai/mock-interview/session/${matches[0].id}`, { signal });
  if (!isInterviewId(saved?.sessionId) || saved.status !== 'in_progress' || !isInterviewQuestion(saved.question)) {
    throw new Error('The previous interview could not be restored. Retry saved progress.');
  }
  if (saved.experienceLevel !== attempt.input.experienceLevel || (saved.experienceContext || '') !== attempt.input.experienceContext) {
    throw new Error('The saved interview does not match the previous start. Choose it from saved interviews or reset before starting again.');
  }
  return saved;
}
import { isInterviewId, isInterviewQuestion, parseInterviewAnswer, parseInterviewSetup } from '../../../../shared/interviewContract.mjs';

