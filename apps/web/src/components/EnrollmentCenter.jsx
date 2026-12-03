import { useEffect, useState, useSyncExternalStore } from 'react';
import { api } from '../lib/api';
import { createEnrollmentForm, enrollmentFormState } from '../lib/enrollmentForm';

export default function EnrollmentCenter({ role }) {
  const [form] = useState(() => createEnrollmentForm({ request: api, role }));
  const formState = useSyncExternalStore(form.subscribe, form.getSnapshot, form.getSnapshot);
  const { data, email, invitation } = formState;
  const eligibility = enrollmentFormState(formState, role);
  const [error, setError] = useState(''), [working, setWorking] = useState(false);
  const busy = working || formState.submitting;
  const [token, setToken] = useState(''), [consent, setConsent] = useState(false);
  const [student, setStudent] = useState(null), [notice, setNotice] = useState('');
  useEffect(() => { form.refresh(); return () => form.cancelRequests(); }, [form]);
  const load = () => { setStudent(null); return form.refresh(); };
  async function act(path, method, body) {
    if (busy) return;
    setWorking(true); setError(''); setNotice(''); setStudent(null);
    try {
      const result = await api(path, { method, body: JSON.stringify(body) });
      if (result.enrollment) setNotice('Enrollment status saved.');
      setToken(''); setConsent(false); await load();
    } catch (err) { setError(err.message); }
    finally { setWorking(false); }
  }
  const verified = eligibility.canInvite;
  const statusLabels = { loading: 'Checking verification', verified: 'Verified', unverified: 'Unverified', pending: 'Pending verification', revoked: 'Verification revoked', unavailable: 'Verification unavailable' };
  const statusMessage = eligibility.status === 'verified' ? eligibility.canInvite ? 'Institution verification is recorded. Invitations expire after 48 hours.' : 'Your institution is verified, but this account does not have invitation permission. Refresh status or sign in with the authorized college account.'
    : eligibility.status === 'loading' ? 'Checking the latest institution status. You can enter or edit the student email while we check.'
      : eligibility.status === 'unavailable' ? 'We could not confirm current verification. Refresh status to retry; your email stays editable.'
        : eligibility.status === 'revoked' ? 'Institution verification has been revoked. An authorized deployment operator must restore verification before you can invite students.'
          : eligibility.status === 'pending' ? 'Institution verification is pending. You can prepare the email, but invitations require completed verification.'
            : 'Institution verification is required. A deployment operator must verify your institution before you can invite students. You can enter the email now.';
  const displayError = error || formState.submitError || formState.statusError;
  return <section className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8" aria-labelledby="enrollment-title">
    <header><p className="text-sm text-muted">YOUR INSTITUTION CONNECTION</p><h1 id="enrollment-title" className="text-3xl font-semibold">College enrollment</h1>
      <p className="mt-2">Invitations, your consent and institutional approval establish enrollment. Project reviewers are managed separately.</p></header>
    {displayError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4">{displayError} {role === 'college' ? 'Your entered email has been kept. Refresh status to retry.' : 'Refresh status to retry.'}</p>}
    {(notice || formState.notice) && <p role="status" className="rounded-xl bg-tealLight p-4">{notice || formState.notice}</p>}
    {!data && formState.refreshing && <p role="status">Loading enrollment…</p>}
    <button type="button" onClick={load} disabled={busy} className="rounded-lg border px-4 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal disabled:opacity-50">{formState.refreshing ? 'Refresh status again' : 'Refresh status'}</button>
    {role === 'college' ? <div className="rounded-2xl border bg-white p-6">
      <h2 className="text-xl font-semibold">Invite a student</h2>
      <p role="status" className="mt-3 font-semibold">Status: {statusLabels[eligibility.status]}</p>
      <p id="invitation-requirements" className="my-3">{statusMessage}</p>
      <form noValidate onSubmit={event => { event.preventDefault(); form.submit(); }} className="flex flex-wrap gap-3" aria-busy={formState.submitting}>
        <div className="min-w-0 flex-1"><label htmlFor="student-invitation-email">Student email</label><input id="student-invitation-email" name="studentEmail" type="email" inputMode="email" autoComplete="email" required maxLength={254} value={email} onChange={event => form.setEmail(event.target.value)} disabled={eligibility.emailDisabled} aria-invalid={formState.touched && Boolean(eligibility.emailError)} aria-describedby="invitation-requirements student-email-error" className="mt-1 w-full rounded-lg border p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal disabled:cursor-wait disabled:bg-slate-100 disabled:text-slate-500" />
          <p id="student-email-error" aria-live="polite" className="mt-2 text-sm text-red-700">{formState.touched && eligibility.emailError ? eligibility.emailError : ''}</p></div>
        <button type="submit" disabled={busy || !eligibility.canSubmit} aria-describedby="invitation-requirements" className="self-start mt-6 rounded-lg bg-teal px-4 py-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">{formState.submitting ? 'Creating invitation…' : 'Create invitation'}</button>
      </form>
      {invitation && <div role="status" className="mt-4 rounded-xl bg-paper p-4"><p>Share this invitation privately with {invitation.invitation.invited_email}. It is shown only now; creating another invalidates the previous invitation.</p>
        <label className="block">Invitation code<input readOnly value={invitation.token} className="mt-2 w-full rounded-lg border p-3 font-mono" onFocus={event => event.target.select()} /></label></div>}
    </div> : <form onSubmit={event => { event.preventDefault(); act('/enrollment/accept', 'POST', { token: token.trim(), consent }); }} className="space-y-4 rounded-2xl border bg-white p-6">
      <h2 className="text-xl font-semibold">Accept your college invitation</h2>
      <p>Use the code sent by your verified institution. The invitation must match your account email. Only one pending or approved college enrollment is allowed at a time.</p>
      <label className="block">Invitation code<input autoComplete="off" required maxLength={100} value={token} onChange={event => setToken(event.target.value)} className="mt-2 w-full rounded-lg border p-3" /></label>
      <label className="flex items-start gap-3"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} required className="mt-1" /><span>I consent to this institution seeing my profile identity, skill levels and recent assessments after approval. I can withdraw enrollment sharing below.</span></label>
      <button disabled={busy || !consent} className="rounded-lg bg-teal px-4 py-3 text-white">Request enrollment</button>
    </form>}
    <div className="rounded-2xl border bg-white p-6"><h2 className="text-xl font-semibold">Enrollment records</h2>
      {data?.enrollments?.length === 0 && <p className="mt-4">No enrollment records yet.</p>}
      {data?.enrollments?.map(row => <article key={row.id} className="mt-4 rounded-xl border p-4">
        <h3 className="font-semibold">{role === 'student' ? row.college_name : verified && row.student_name || 'Participation ended or access restricted'}</h3>
        {row.student_email && (role === 'student' || verified) && <p>{row.student_email}</p>}<p className="capitalize">Status: {row.status}</p>
        <p>{row.sharing_consent ? 'Sharing consent recorded' : 'Sharing withdrawn'}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {role === 'college' && row.status === 'pending' && verified && ['approve', 'reject'].map(action => <button type="button" key={action} disabled={busy} onClick={() => act(`/enrollment/${row.id}`, 'PATCH', { action })} className="rounded-lg border px-4 py-2 capitalize">{action}</button>)}
          {['pending', 'approved'].includes(row.status) && <button type="button" disabled={busy} onClick={() => act(`/enrollment/${row.id}`, 'PATCH', { action: 'revoke' })} className="rounded-lg border px-4 py-2">{role === 'student' ? 'Withdraw enrollment sharing' : 'Revoke enrollment'}</button>}
          {role === 'college' && row.status === 'approved' && verified && row.sharing_consent && <button type="button" disabled={busy} onClick={async () => { setWorking(true); try { setStudent((await api(`/enrollment/${row.id}/student`)).student); } catch (err) { setError(err.message); } finally { setWorking(false); } }} className="rounded-lg border px-4 py-2">View consented progress</button>}
        </div>
      </article>)}
    </div>
    {student && eligibility.canInvite && <section aria-label="Consented student progress" className="rounded-2xl border bg-white p-6"><h2 className="text-xl font-semibold">{student.name}</h2><p>{student.email}</p><h3 className="mt-3 font-semibold">Recorded skills</h3>{student.skills.map(item => <p key={item.name}>{item.name}: {item.currentLevel} / {item.targetLevel}</p>)}<h3 className="mt-3 font-semibold">Recent assessments</h3>{student.assessments.map((item, index) => <p key={index}>{item.name}: {item.score} / {item.max_score}</p>)}</section>}
    {role === 'college' && data?.invitations?.length > 0 && <section className="rounded-2xl border bg-white p-6"><h2 className="text-xl font-semibold">Issued invitations</h2>{data.invitations.map(row => <p key={row.id} className="mt-3 break-words">{row.invited_email} · {row.revoked_at ? 'revoked' : row.used_at ? 'accepted' : new Date(row.expires_at) <= new Date() ? 'expired' : 'awaiting acceptance'} · Expires {new Date(row.expires_at).toLocaleString()}</p>)}</section>}
  </section>;
}
