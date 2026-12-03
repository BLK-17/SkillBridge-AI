export function normalizeStudentEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function studentEmailError(value) {
  const email = normalizeStudentEmail(value);
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? '' : 'Enter a valid student email, for example student@example.edu.';
}

export function enrollmentFormState(state, role) {
  const status = state.refreshing ? 'loading' : state.statusError || !state.data ? 'unavailable'
    : ['verified', 'unverified', 'pending', 'revoked'].includes(state.data.verificationStatus) ? state.data.verificationStatus : 'unavailable';
  // Both the authenticated backend capability and current attestation are required.
  const authorized = role === 'college' && state.data?.role === 'college' && state.data?.permissions?.canInvite === true;
  const verified = status === 'verified' && Boolean(state.data?.verification?.verified_at) && !state.data.verification.revoked_at;
  const emailError = studentEmailError(state.email);
  return { status, verified, canInvite: authorized && verified, emailError,
    canSubmit: authorized && verified && !emailError && !state.submitting,
    emailDisabled: state.submitting };
}

// The same controller drives React and deterministic race/failure tests. Email
// state is independent of verification requests; refreshing never rewrites it.
export function createEnrollmentForm({ request, role, timeoutMs = 15000 }) {
  let state = { email: '', touched: false, data: null, refreshing: true, submitting: false,
    statusError: '', submitError: '', invitation: null, notice: '' };
  let refreshVersion = 0, submitVersion = 0;
  const listeners = new Set(), requests = new Set();
  const update = patch => { state = { ...state, ...patch }; for (const listener of listeners) listener(); };
  function send(path, options = {}) {
    const controller = new globalThis.AbortController();
    let cancel;
    const promise = new Promise((resolve, reject) => {
      let settled = false;
      const finish = (callback, value) => { if (settled) return; settled = true; clearTimeout(timer); requests.delete(cancel); callback(value); };
      const timer = setTimeout(() => { finish(reject, new Error('Request timed out. Check your connection and refresh status before retrying.')); controller.abort(); }, timeoutMs);
      cancel = () => { finish(reject, new Error('Request cancelled.')); controller.abort(); };
      requests.add(cancel);
      Promise.resolve().then(() => request(path, { ...options, signal: controller.signal, cache: 'no-store' }))
        .then(value => finish(resolve, value), error => finish(reject, error));
    });
    return { promise, cancel: () => cancel() };
  }
  let currentRefresh;
  async function refresh() {
    const version = ++refreshVersion;
    currentRefresh?.cancel();
    update({ refreshing: true, statusError: '' });
    currentRefresh = send('/enrollment');
    try {
      const data = await currentRefresh.promise;
      if (version !== refreshVersion) return false;
      update({ data, refreshing: false, statusError: '' }); return true;
    } catch (error) {
      if (version !== refreshVersion) return false;
      update({ refreshing: false, statusError: error.message || 'Verification status is unavailable. Refresh status to retry.' }); return false;
    }
  }
  async function submit() {
    if (state.submitting) return false;
    const eligibility = enrollmentFormState(state, role);
    if (!eligibility.canSubmit) {
      update({ touched: true, submitError: eligibility.emailError || 'Current institution verification and college permission are required. Refresh status before retrying.' }); return false;
    }
    const version = ++submitVersion, email = normalizeStudentEmail(state.email);
    update({ submitting: true, submitError: '', notice: '', invitation: null });
    try {
      const result = await send('/enrollment/invitations', { method: 'POST', body: JSON.stringify({ email }) }).promise;
      if (version !== submitVersion) return false;
      if (!result?.invitation?.id || typeof result.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(result.token)) {
        throw new Error('The invitation confirmation was incomplete. Refresh the issued invitations before retrying.');
      }
      update({ invitation: result, notice: 'Invitation created. The student must accept and consent before you can approve enrollment.' });
      await refresh(); return true;
    } catch (error) {
      if (version !== submitVersion) return false;
      update({ submitError: error.message || 'Invitation creation failed. Your email is preserved. Refresh issued invitations before retrying.' });
      // A stale browser attestation is never kept usable after a failed write.
      await refresh(); return false;
    } finally { if (version === submitVersion) update({ submitting: false }); }
  }
  return { getSnapshot: () => state, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    setEmail(email) { update({ email, touched: true, submitError: '' }); }, refresh, submit,
    cancelRequests() { refreshVersion++; submitVersion++; for (const cancel of [...requests]) cancel(); } };
}
