import { useCallback, useEffect, useState } from 'react';
import {
    Calendar,
    CheckCircle2,
    ClipboardList,
    Clock,
    GraduationCap,
    MessageSquareText,
    RefreshCw,
    Send
} from 'lucide-react';
import { api } from '../../lib/api';
import { Badge, Card, Header } from '../UI';
import { Tabs } from '../DesignSystem';

const STUDENT_TABS = [
    { key: 'mentors', label: 'Mentors & Feedback' },
    { key: 'tasks', label: 'Remediation Tasks' },
    { key: 'office-hours', label: 'Office Hours' }
];

function formatDateTime(value, tz = 'Asia/Kolkata') {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    try {
        return d.toLocaleString('en-IN', {
            timeZone: tz,
            dateStyle: 'medium',
            timeStyle: 'short'
        });
    } catch {
        return d.toLocaleString();
    }
}

export default function FacultyMentoringHub() {
    const [activeTab, setActiveTab] = useState('mentors');
    const [feedbackData, setFeedbackData] = useState({ feedback: [], annotations: [], mentors: [] });
    const [actionQueue, setActionQueue] = useState({ tasks: [], counts: {} });
    const [slots, setSlots] = useState([]);
    const [bookings, setBookings] = useState([]);
    const [timezone, setTimezone] = useState('Asia/Kolkata');

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    const [evidenceDrafts, setEvidenceDrafts] = useState({});
    const [bookModalSlot, setBookModalSlot] = useState(null);
    const [bookingForm, setBookingForm] = useState({ topic: '', notes: '' });
    const [rescheduleTargets, setRescheduleTargets] = useState({});

    const flash = (msg) => {
        setNotice(msg);
        setTimeout(() => setNotice(''), 4000);
    };

    const loadAll = useCallback(async () => {
        try {
            setLoading(true);
            setError('');
            const [fbRes, queueRes, slotsRes, bookRes] = await Promise.all([
                api('/students/me/faculty-feedback'),
                api('/students/me/remediation-tasks'),
                api('/office-hours/slots'),
                api('/office-hours/bookings')
            ]);
            setFeedbackData(fbRes);
            setActionQueue(queueRes);
            setSlots(slotsRes.slots || []);
            setBookings(bookRes.bookings || []);
            if (slotsRes.timezone) setTimezone(slotsRes.timezone);
        } catch (err) {
            setError(err?.message || 'Unable to load faculty mentoring hub.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const handleSubmitEvidence = async (taskId) => {
        const text = String(evidenceDrafts[taskId] || '').trim();
        if (!text) {
            setError('Enter your completion evidence (link, PR, or deliverable summary).');
            return;
        }
        try {
            setError('');
            await api(`/students/me/remediation-tasks/${taskId}/evidence`, {
                method: 'POST',
                body: JSON.stringify({ evidence: text })
            });
            setEvidenceDrafts((m) => ({ ...m, [taskId]: '' }));
            flash('Evidence submitted! Faculty tasks require mentor approval before closing.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to submit completion evidence.');
        }
    };

    const handleBookSlot = async (e) => {
        e.preventDefault();
        if (!bookModalSlot) return;
        try {
            setError('');
            await api('/office-hours/bookings', {
                method: 'POST',
                body: JSON.stringify({
                    slotId: bookModalSlot.id,
                    topic: bookingForm.topic,
                    notes: bookingForm.notes || null
                })
            });
            setBookModalSlot(null);
            setBookingForm({ topic: '', notes: '' });
            flash('Office-hour session booked!');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to book office-hour slot.');
        }
    };

    const handleCancelBooking = async (bookingId) => {
        try {
            setError('');
            await api(`/office-hours/bookings/${bookingId}/cancel`, {
                method: 'PATCH',
                body: JSON.stringify({ reason: 'Cancelled by student.' })
            });
            flash('Booking cancelled.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to cancel booking.');
        }
    };

    const handleRescheduleBooking = async (bookingId) => {
        const newSlotId = rescheduleTargets[bookingId];
        if (!newSlotId) {
            setError('Choose a target slot to reschedule into.');
            return;
        }
        try {
            setError('');
            await api(`/office-hours/bookings/${bookingId}/reschedule`, {
                method: 'PATCH',
                body: JSON.stringify({ newSlotId, reason: 'Rescheduled by student.' })
            });
            setRescheduleTargets((m) => ({ ...m, [bookingId]: '' }));
            flash('Session rescheduled!');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to reschedule session.');
        }
    };

    return (
        <section className="p-6 lg:p-10 max-w-6xl mx-auto space-y-6">
            <Header
                eyebrow="Academic Mentoring"
                title="Faculty Mentoring & Office Hours"
                description="Review published feedback from your faculty mentors, resolve annotations, submit remediation evidence, and book 1-on-1 office hours."
                action={(
                    <button
                        type="button"
                        onClick={loadAll}
                        className="inline-flex items-center gap-2 rounded-xl border border-border bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-paper"
                    >
                        <RefreshCw size={14} /> Refresh
                    </button>
                )}
            />

            <Tabs items={STUDENT_TABS} activeKey={activeTab} onChange={setActiveTab} ariaLabel="Faculty mentoring sections" />

            {error && (
                <div role="alert" className="rounded-xl border border-coral/40 bg-coralLight px-4 py-3 text-sm text-coral flex items-center justify-between gap-2">
                    <span>{error}</span>
                    <button type="button" onClick={() => setError('')} className="text-xs font-semibold underline">Dismiss</button>
                </div>
            )}

            {notice && (
                <div role="status" className="rounded-xl border border-teal/30 bg-tealLight px-4 py-3 text-sm text-tealDark">
                    {notice}
                </div>
            )}

            {loading ? (
                <div className="h-44 rounded-2xl bg-paper animate-pulse border border-border" />
            ) : activeTab === 'mentors' ? (
                <div className="space-y-6">
                    <Card>
                        <h2 className="text-base font-bold text-ink flex items-center gap-2 mb-3">
                            <GraduationCap size={18} className="text-teal" /> Assigned Faculty Mentors ({feedbackData.mentors?.length || 0})
                        </h2>
                        {(feedbackData.mentors || []).length === 0 ? (
                            <p className="text-xs text-muted">No faculty mentors are linked to your approved college yet.</p>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                                {feedbackData.mentors.map((m) => (
                                    <div key={m.id} className="rounded-xl border border-border bg-paper p-3.5 text-xs space-y-1">
                                        <p className="font-bold text-ink text-sm">{m.name}</p>
                                        <p className="text-muted">{m.designation || 'Faculty Mentor'}{m.department ? ` · ${m.department}` : ''}</p>
                                        {m.specialization && <p className="text-tealDark font-medium">{m.specialization}</p>}
                                        {m.office_location && <p className="text-muted">Office: {m.office_location}</p>}
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Card>
                            <h2 className="text-base font-bold text-ink flex items-center gap-2 mb-3">
                                <MessageSquareText size={18} className="text-teal" /> Published Feedback ({feedbackData.feedback?.length || 0})
                            </h2>
                            {(feedbackData.feedback || []).length === 0 ? (
                                <p className="text-xs text-muted">No published faculty reviews yet.</p>
                            ) : (
                                <div className="space-y-3">
                                    {feedbackData.feedback.map((fb) => (
                                        <div key={fb.id} className="rounded-xl border border-border bg-paper p-3.5 text-xs space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-bold text-ink capitalize">{fb.category} Feedback</span>
                                                <div className="flex items-center gap-1.5">
                                                    {fb.rating && <Badge variant="teal">{fb.rating}/5</Badge>}
                                                    <Badge variant={fb.priority === 'critical' || fb.priority === 'high' ? 'coral' : 'slate'}>{fb.priority}</Badge>
                                                </div>
                                            </div>
                                            <p className="text-ink">{fb.summary}</p>
                                            {(fb.strengths || []).length > 0 && (
                                                <div><span className="font-semibold text-tealDark">Strengths:</span> {fb.strengths.join('; ')}</div>
                                            )}
                                            {(fb.weaknesses || []).length > 0 && (
                                                <div><span className="font-semibold text-coral">Focus Areas:</span> {fb.weaknesses.join('; ')}</div>
                                            )}
                                            {(fb.recommendations || []).length > 0 && (
                                                <div><span className="font-semibold text-ink">Next Steps:</span> {fb.recommendations.join('; ')}</div>
                                            )}
                                            <p className="text-muted">From {fb.faculty_name} · {formatDateTime(fb.created_at, timezone)}</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>

                        <Card>
                            <h2 className="text-base font-bold text-ink mb-3">Published Document Annotations ({feedbackData.annotations?.length || 0})</h2>
                            {(feedbackData.annotations || []).length === 0 ? (
                                <p className="text-xs text-muted">No annotations shared with you yet.</p>
                            ) : (
                                <div className="space-y-3">
                                    {feedbackData.annotations.map((ann) => (
                                        <div key={ann.id} className="rounded-xl border border-border bg-paper p-3.5 text-xs space-y-1.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-semibold text-ink capitalize">{ann.target_type.replace('_', ' ')}{ann.section ? ` · ${ann.section}` : ''}</span>
                                                <Badge variant={ann.status === 'resolved' ? 'success' : ann.severity === 'action_required' ? 'coral' : 'amber'}>
                                                    {ann.status}
                                                </Badge>
                                            </div>
                                            <p className="text-ink">{ann.comment}</p>
                                            {ann.suggested_correction && (
                                                <p className="text-tealDark font-medium">Suggested correction: {ann.suggested_correction}</p>
                                            )}
                                            <p className="text-muted">By {ann.author_name} · {formatDateTime(ann.created_at, timezone)}</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>
                    </div>
                </div>
            ) : activeTab === 'tasks' ? (
                <Card className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-ink flex items-center gap-2">
                            <ClipboardList size={18} className="text-teal" /> Action &amp; Remediation Queue ({actionQueue.tasks?.length || 0})
                        </h2>
                        <div className="flex flex-wrap gap-2 text-xs">
                            <Badge variant="teal">Faculty: {actionQueue.counts?.facultyOpen ?? 0}</Badge>
                            <Badge variant="amber">AI Remediation: {actionQueue.counts?.aiOpen ?? 0}</Badge>
                            <Badge variant="slate">Awaiting Approval: {actionQueue.counts?.pendingReview ?? 0}</Badge>
                        </div>
                    </div>

                    {(actionQueue.tasks || []).length === 0 ? (
                        <p className="text-sm text-muted py-8 text-center">You have no active remediation tasks right now.</p>
                    ) : (
                        <div className="space-y-3">
                            {actionQueue.tasks.map((task) => (
                                <div key={task.id} className="rounded-xl border border-border bg-paper p-4 text-xs space-y-2.5">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div>
                                            <p className="font-bold text-ink text-sm">{task.title}</p>
                                            <p className="text-muted flex items-center gap-2 mt-0.5">
                                                <Clock size={12} /> ~{task.estimated_minutes || 60} min
                                                {task.due_at ? ` · Due ${formatDateTime(task.due_at, timezone)}` : ''}
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            <Badge variant={task.source_type === 'faculty_review' ? 'teal' : 'amber'}>
                                                {task.source_type === 'faculty_review' ? 'Faculty Assigned' : 'AI Recommended'}
                                            </Badge>
                                            <Badge variant={task.status === 'completed' ? 'success' : task.priority === 'critical' || task.priority === 'high' ? 'coral' : 'slate'}>
                                                {task.status === 'completed' ? 'completed' : task.priority}
                                            </Badge>
                                            {task.verification_status && task.verification_status !== 'not_required' && (
                                                <Badge variant={task.verification_status === 'approved' ? 'success' : task.verification_status === 'pending_review' ? 'teal' : 'coral'}>
                                                    {task.verification_status.replace('_', ' ')}
                                                </Badge>
                                            )}
                                        </div>
                                    </div>
                                    {task.description && <p className="text-ink">{task.description}</p>}
                                    {task.faculty_feedback && (
                                        <p className="rounded-lg bg-tealLight/50 px-3 py-1.5 text-tealDark font-medium">
                                            Faculty note: {task.faculty_feedback}
                                        </p>
                                    )}
                                    {task.status !== 'completed' ? (
                                        <div className="flex flex-wrap items-center gap-2 pt-1">
                                            <input
                                                type="text"
                                                aria-label={`Completion evidence for ${task.title}`}
                                                placeholder="Paste commit/PR link or summary of completed work..."
                                                value={evidenceDrafts[task.id] || ''}
                                                onChange={(e) => setEvidenceDrafts((m) => ({ ...m, [task.id]: e.target.value }))}
                                                className="flex-1 min-w-[220px] rounded-lg border border-border bg-white px-3 py-1.5"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => handleSubmitEvidence(task.id)}
                                                className="inline-flex items-center gap-1.5 rounded-lg bg-teal px-3 py-1.5 font-semibold text-white hover:bg-tealDark"
                                            >
                                                <Send size={13} /> Submit Evidence
                                            </button>
                                        </div>
                                    ) : (
                                        <p className="inline-flex items-center gap-1.5 text-tealDark font-semibold">
                                            <CheckCircle2 size={14} /> Verified and completed
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            ) : (
                <div className="space-y-6">
                    {bookModalSlot && (
                        <Card className="border-teal/40 bg-tealLight/20 space-y-3">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-bold text-ink">Book Session with {bookModalSlot.faculty_name}</h3>
                                <button type="button" onClick={() => setBookModalSlot(null)} className="text-xs text-muted underline">Cancel</button>
                            </div>
                            <p className="text-xs text-muted">
                                {formatDateTime(bookModalSlot.starts_at, bookModalSlot.timezone || timezone)} ({bookModalSlot.timezone || timezone})
                            </p>
                            <form onSubmit={handleBookSlot} className="space-y-2.5 text-xs">
                                <input
                                    required
                                    type="text"
                                    placeholder="Topic (e.g. Resume review, System Design feedback)"
                                    value={bookingForm.topic}
                                    onChange={(e) => setBookingForm((f) => ({ ...f, topic: e.target.value }))}
                                    className="w-full rounded-xl border border-border bg-white px-3 py-2"
                                />
                                <textarea
                                    rows={2}
                                    placeholder="Optional notes or questions to prepare..."
                                    value={bookingForm.notes}
                                    onChange={(e) => setBookingForm((f) => ({ ...f, notes: e.target.value }))}
                                    className="w-full rounded-xl border border-border bg-white px-3 py-2"
                                />
                                <button type="submit" className="rounded-xl bg-teal px-4 py-2 font-semibold text-white hover:bg-tealDark">
                                    Confirm Booking
                                </button>
                            </form>
                        </Card>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Card>
                            <h2 className="text-base font-bold text-ink flex items-center gap-2 mb-3">
                                <Calendar size={18} className="text-teal" /> Available Office-Hour Slots ({slots.length})
                            </h2>
                            {slots.length === 0 ? (
                                <p className="text-xs text-muted">No open mentoring slots published right now.</p>
                            ) : (
                                <div className="space-y-2.5 text-xs">
                                    {slots.map((slot) => (
                                        <div key={slot.id} className="rounded-xl border border-border bg-paper p-3 flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <div className="font-bold text-ink">{slot.title}</div>
                                                <div className="text-muted">{slot.faculty_name}{slot.faculty_department ? ` · ${slot.faculty_department}` : ''}</div>
                                                <div className="text-muted">{formatDateTime(slot.starts_at, slot.timezone || timezone)} ({slot.timezone || timezone}) · {slot.availableSeats} seat(s) left</div>
                                            </div>
                                            {slot.already_booked_by_me ? (
                                                <Badge variant="success">Booked</Badge>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => { setBookModalSlot(slot); setBookingForm({ topic: '', notes: '' }); }}
                                                    className="rounded-lg bg-teal px-3 py-1.5 font-semibold text-white hover:bg-tealDark"
                                                >
                                                    Book Slot
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>

                        <Card>
                            <h2 className="text-base font-bold text-ink mb-3">My Mentoring Bookings ({bookings.length})</h2>
                            {bookings.length === 0 ? (
                                <p className="text-xs text-muted">You have not booked any mentoring sessions yet.</p>
                            ) : (
                                <div className="space-y-3 text-xs">
                                    {bookings.map((b) => (
                                        <div key={b.id} className="rounded-xl border border-border bg-paper p-3 space-y-2">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <div className="font-bold text-ink">{b.topic}</div>
                                                    <div className="text-muted">{b.faculty_name} · {formatDateTime(b.starts_at, b.timezone || timezone)}</div>
                                                    <div className="text-muted font-mono">UID: {b.calendarEvent?.uid || b.calendar_event_uid || '—'}</div>
                                                </div>
                                                <Badge variant={b.status === 'completed' ? 'success' : b.status === 'cancelled' ? 'error' : 'teal'}>
                                                    {b.status}
                                                </Badge>
                                            </div>
                                            {b.faculty_notes && (
                                                <p className="rounded-lg bg-tealLight/40 px-2.5 py-1.5 text-tealDark font-medium">
                                                    Mentor notes: {b.faculty_notes}
                                                </p>
                                            )}
                                            {b.status === 'booked' && (
                                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                                    {slots.filter((s) => s.id !== b.slot_id && s.availableSeats > 0).length > 0 && (
                                                        <>
                                                            <select
                                                                aria-label={`Reschedule ${b.topic}`}
                                                                value={rescheduleTargets[b.id] || ''}
                                                                onChange={(e) => setRescheduleTargets((m) => ({ ...m, [b.id]: e.target.value }))}
                                                                className="rounded-lg border border-border bg-white px-2 py-1"
                                                            >
                                                                <option value="">Move to slot...</option>
                                                                {slots.filter((s) => s.id !== b.slot_id && s.availableSeats > 0).map((s) => (
                                                                    <option key={s.id} value={s.id}>{formatDateTime(s.starts_at, s.timezone || timezone)} ({s.faculty_name})</option>
                                                                ))}
                                                            </select>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleRescheduleBooking(b.id)}
                                                                className="rounded-lg border border-teal/40 bg-tealLight px-2.5 py-1 font-semibold text-tealDark"
                                                            >
                                                                Reschedule
                                                            </button>
                                                        </>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCancelBooking(b.id)}
                                                        className="rounded-lg border border-coral/40 bg-coralLight px-2.5 py-1 font-semibold text-coral"
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>
                    </div>
                </div>
            )}
        </section>
    );
}
