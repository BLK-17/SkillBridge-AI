import { isInterviewId } from '../../../../shared/interviewContract.mjs';

export const initialInterviewLiveState = () => ({ connection: 'checking', snapshot: null, lastSyncedAt: null, clockOffsetMs: 0 });

export function isInterviewLiveSnapshot(value, sessionId) {
  const date = input => typeof input === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(input) && Number.isFinite(Date.parse(input));
  return value !== null && typeof value === 'object' && !Array.isArray(value) && value.sessionId === sessionId && isInterviewId(value.sessionId)
    && ['in_progress', 'completed', 'terminated'].includes(value.status)
    && date(value.serverNow) && (value.startedAt === null || date(value.startedAt)) && (value.expiresAt === null || date(value.expiresAt))
    && value.totalQuestions === 5 && Number.isInteger(value.confirmedAnswers) && value.confirmedAnswers >= 0 && value.confirmedAnswers <= 5
    && (value.currentQuestionId === null || isInterviewId(value.currentQuestionId)) && typeof value.reportAvailable === 'boolean';
}

// Polling only reads saved session facts. It never confirms a draft, changes a
// question, or marks an AI provider available.
export function createInterviewLive({ sessionId, request, onChange = () => {}, online = true,
  now = Date.now, schedule = setTimeout, unschedule = clearTimeout, intervalMs = 15000, timeoutMs = 8000 } = {}) {
  let state = initialInterviewLiveState(), active = false, pending = null, timer, version = 0, failures = 0;
  const emit = patch => { state = { ...state, ...patch }; if (active) onChange({ ...state }); };
  const clearPoll = () => { unschedule(timer); timer = undefined; };
  const cancelPending = () => {
    const old = pending;
    pending = null; version++;
    if (old) { unschedule(old.timer); old.controller.abort(); old.reject(new Error('Live sync cancelled')); }
  };
  const queue = delay => {
    clearPoll();
    if (active && online && (!state.snapshot || state.snapshot.status === 'in_progress')) timer = schedule(refresh, delay);
  };
  function refresh() {
    if (!active || pending || !online) return pending?.promise;
    clearPoll();
    const token = ++version, controller = new globalThis.AbortController(), started = now();
    const ticket = { controller };
    pending = ticket;
    if (state.connection !== 'connected') emit({ connection: state.snapshot ? 'reconnecting' : 'checking' });
    const deadline = new Promise((_, reject) => {
      ticket.reject = reject;
      ticket.timer = schedule(() => { reject(new Error('Live sync timed out')); controller.abort(); }, timeoutMs);
    });
    const current = () => active && pending === ticket && version === token;
    ticket.promise = Promise.race([
      Promise.resolve().then(() => current() ? request(`/ai/mock-interview/session/${sessionId}/live`, { signal: controller.signal }) : undefined), deadline
    ]).then(snapshot => {
      if (!current()) return;
      if (!isInterviewLiveSnapshot(snapshot, sessionId)) throw new Error('Invalid live session snapshot');
      const received = now();
      failures = 0;
      emit({ connection: 'connected', snapshot, lastSyncedAt: received,
        clockOffsetMs: Date.parse(snapshot.serverNow) - (started + received) / 2 });
    }).catch(() => {
      if (!current()) return;
      failures++;
      emit({ connection: online ? 'reconnecting' : 'offline' });
    }).finally(() => {
      unschedule(ticket.timer);
      if (!current()) return;
      pending = null;
      queue(failures ? Math.min(intervalMs * 2 ** (failures - 1), 60000) : intervalMs);
    });
    return ticket.promise;
  }
  return {
    start() {
      if (active || !isInterviewId(sessionId)) return;
      active = true;
      emit({ connection: online ? 'checking' : 'offline' });
      return refresh();
    },
    refresh,
    setOnline(value) {
      online = Boolean(value);
      if (!active) return;
      clearPoll(); cancelPending();
      if (!online) emit({ connection: 'offline' });
      else return refresh();
    },
    stop() { active = false; clearPoll(); cancelPending(); },
    get state() { return { ...state }; }
  };
}
