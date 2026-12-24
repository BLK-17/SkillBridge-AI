import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    AlertTriangle,
    BookOpen,
    Calendar,
    CheckCircle2,
    ClipboardList,
    Clock,
    FileText,
    FolderGit2,
    GraduationCap,
    MessageSquarePlus,
    RefreshCw,
    RotateCcw,
    Search,
    Send,
    ShieldCheck,
    Users,
    XCircle
} from 'lucide-react';
import { api } from '../lib/api';
import { Badge, Card, Header } from '../components/UI';
import { Tabs } from '../components/DesignSystem';

const FACULTY_TABS = [
    { key: 'overview', label: 'Overview' },
    { key: 'students', label: 'Assigned Students' },
    { key: 'reviews', label: 'Student Review' },
    { key: 'annotations', label: 'Annotations' },
    { key: 'remediation', label: 'Remediation' },
    { key: 'drift', label: 'Cohort Drift' },
    { key: 'office-hours', label: 'Office Hours' }
];

const FEEDBACK_CATEGORIES = [
    'technical', 'resume', 'project', 'communication', 'interview', 'roadmap', 'placement'
];

const VERIFICATION_BADGE = {
    proctored_verified: { variant: 'success', label: 'Proctored Verified' },
    server_verified: { variant: 'teal', label: 'Server Verified' },
    self_reported: { variant: 'amber', label: 'Self Reported' }
};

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

function toDatetimeLocalInput(offsetHours = 24) {
    const d = new Date(Date.now() + offsetHours * 3600 * 1000);
    d.setMinutes(0, 0, 0);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function Faculty({ section = 'overview' }) {
    const navigate = useNavigate();
    const activeTab = FACULTY_TABS.some((t) => t.key === section) ? section : 'overview';

    const [profile, setProfile] = useState(null);
    const [dashboard, setDashboard] = useState(null);
    const [studentsData, setStudentsData] = useState({ students: [], facets: { branches: [], cohorts: [] }, pagination: { page: 1, total: 0, totalPages: 0 } });
    const [selectedStudentId, setSelectedStudentId] = useState('');
    const [reviewDetail, setReviewDetail] = useState(null);
    const [annotations, setAnnotations] = useState([]);
    const [remediationTasks, setRemediationTasks] = useState([]);
    const [slots, setSlots] = useState([]);
    const [bookings, setBookings] = useState([]);
    const [driftAlerts, setDriftAlerts] = useState([]);
    const [interventions, setInterventions] = useState([]);
    const [interventionEvidence, setInterventionEvidence] = useState({});
    const [defaultTz, setDefaultTz] = useState('Asia/Kolkata');

    const [filters, setFilters] = useState({
        search: '',
        branch: '',
        cohort: '',
        skill: '',
        readiness: '',
        reviewStatus: '',
        sort: 'name',
        page: 1
    });
    const [annotationFilter, setAnnotationFilter] = useState({ targetType: '', status: '', visibility: '' });
    const [taskFilter, setTaskFilter] = useState({ status: '', verificationStatus: '', overdue: '' });

    const [loading, setLoading] = useState(true);
    const [reviewLoading, setReviewLoading] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    // Forms
    const [feedbackForm, setFeedbackForm] = useState({
        category: 'technical',
        rating: '4',
        summary: '',
        strengths: '',
        weaknesses: '',
        recommendations: '',
        priority: 'medium',
        followUpDate: '',
        visibility: 'published',
        privateNotes: ''
    });

    const [annotationForm, setAnnotationForm] = useState({
        targetType: 'resume',
        targetId: '',
        section: '',
        comment: '',
        suggestedCorrection: '',
        severity: 'suggestion',
        visibility: 'published'
    });

    const [editingAnnotation, setEditingAnnotation] = useState(null);

    const [taskForm, setTaskForm] = useState({
        title: '',
        description: '',
        facultyFeedback: '',
        targetType: 'project',
        targetId: '',
        priority: 'high',
        estimatedMinutes: '60',
        dueAt: ''
    });

    const [reviewModalTask, setReviewModalTask] = useState(null);
    const [reviewDecisionNote, setReviewDecisionNote] = useState('');

    const [slotForm, setSlotForm] = useState({
        title: '1-on-1 Mentoring Office Hours',
        startsAt: toDatetimeLocalInput(24),
        endsAt: toDatetimeLocalInput(25),
        capacity: '1',
        timezone: 'Asia/Kolkata',
        meetingUrl: '',
        isBlocked: false
    });

    const [completeNotes, setCompleteNotes] = useState({});

    const flash = (msg) => {
        setNotice(msg);
        setTimeout(() => setNotice(''), 4000);
    };

    const loadCore = useCallback(async () => {
        try {
            setLoading(true);
            setError('');
            const [meRes, dashRes] = await Promise.all([
                api('/faculty/me'),
                api('/faculty/dashboard')
            ]);
            setProfile(meRes.profile || null);
            setDashboard(dashRes || null);
        } catch (err) {
            setError(err?.message || 'Unable to load faculty workspace.');
        } finally {
            setLoading(false);
        }
    }, []);

    const loadStudents = useCallback(async () => {
        try {
            const qs = new URLSearchParams();
            Object.entries(filters).forEach(([k, v]) => {
                if (v !== '' && v !== null && v !== undefined) qs.set(k, String(v));
            });
            const res = await api(`/faculty/students?${qs.toString()}`);
            setStudentsData(res);
            if (!selectedStudentId && res.students?.length) {
                setSelectedStudentId(res.students[0].id);
            }
        } catch (err) {
            setError(err?.message || 'Unable to load assigned students.');
        }
    }, [filters, selectedStudentId]);

    const loadStudentReview = useCallback(async (studentId) => {
        if (!studentId) return;
        try {
            setReviewLoading(true);
            setError('');
            const res = await api(`/faculty/students/${studentId}`);
            setReviewDetail(res);
        } catch (err) {
            setError(err?.message || 'Unable to load student review record.');
            setReviewDetail(null);
        } finally {
            setReviewLoading(false);
        }
    }, []);

    const loadAnnotations = useCallback(async () => {
        try {
            const qs = new URLSearchParams();
            Object.entries(annotationFilter).forEach(([k, v]) => {
                if (v) qs.set(k, v);
            });
            const res = await api(`/faculty/annotations?${qs.toString()}`);
            setAnnotations(res.annotations || []);
        } catch (err) {
            setError(err?.message || 'Unable to load annotations.');
        }
    }, [annotationFilter]);

    const loadRemediation = useCallback(async () => {
        try {
            const qs = new URLSearchParams();
            Object.entries(taskFilter).forEach(([k, v]) => {
                if (v) qs.set(k, v);
            });
            const res = await api(`/faculty/remediation-tasks?${qs.toString()}`);
            setRemediationTasks(res.tasks || []);
        } catch (err) {
            setError(err?.message || 'Unable to load remediation tasks.');
        }
    }, [taskFilter]);

    const loadOfficeHours = useCallback(async () => {
        try {
            const [availRes, bookRes] = await Promise.all([
                api('/office-hours/availability?includePast=false'),
                api('/office-hours/bookings')
            ]);
            setSlots(availRes.slots || []);
            setBookings(bookRes.bookings || []);
            if (availRes.timezone) setDefaultTz(availRes.timezone);
        } catch (err) {
            setError(err?.message || 'Unable to load office hours.');
        }
    }, []);

    const loadDrift = useCallback(async () => {
        try {
            const [alertsRes, intRes] = await Promise.all([
                api('/faculty/drift-alerts'),
                api('/faculty/interventions')
            ]);
            setDriftAlerts(alertsRes.alerts || []);
            setInterventions(intRes.interventions || []);
        } catch (err) {
            setError(err?.message || 'Unable to load cohort drift alerts.');
        }
    }, []);

    const handleFacultyIntervention = async (id, payload, msg) => {
        try {
            setError('');
            await api(`/faculty/interventions/${id}`, {
                method: 'PATCH',
                body: JSON.stringify(payload)
            });
            flash(msg);
            loadDrift();
        } catch (err) {
            setError(err?.message || 'Unable to update intervention.');
        }
    };

    useEffect(() => {
        loadCore();
    }, [loadCore]);

    useEffect(() => {
        if (activeTab === 'students' || (activeTab === 'reviews' && !studentsData.students?.length)) {
            loadStudents();
        }
        if (activeTab === 'annotations') loadAnnotations();
        if (activeTab === 'remediation') loadRemediation();
        if (activeTab === 'drift') loadDrift();
        if (activeTab === 'office-hours') loadOfficeHours();
    }, [activeTab, loadStudents, loadAnnotations, loadRemediation, loadDrift, loadOfficeHours, studentsData.students?.length]);

    useEffect(() => {
        if (activeTab === 'reviews' && selectedStudentId) {
            loadStudentReview(selectedStudentId);
        }
    }, [activeTab, selectedStudentId, loadStudentReview]);

    const handleTabChange = (nextKey) => {
        navigate(`/faculty/${nextKey}`);
    };

    const openStudentReview = (studentId) => {
        setSelectedStudentId(studentId);
        navigate('/faculty/reviews');
        loadStudentReview(studentId);
    };

    const handleCreateFeedback = async (e) => {
        e.preventDefault();
        if (!selectedStudentId) return;
        try {
            setError('');
            await api(`/faculty/students/${selectedStudentId}/feedback`, {
                method: 'POST',
                body: JSON.stringify({
                    category: feedbackForm.category,
                    rating: feedbackForm.rating ? Number(feedbackForm.rating) : null,
                    summary: feedbackForm.summary,
                    strengths: feedbackForm.strengths.split('\n').map((s) => s.trim()).filter(Boolean),
                    weaknesses: feedbackForm.weaknesses.split('\n').map((s) => s.trim()).filter(Boolean),
                    recommendations: feedbackForm.recommendations.split('\n').map((s) => s.trim()).filter(Boolean),
                    priority: feedbackForm.priority,
                    followUpDate: feedbackForm.followUpDate || null,
                    visibility: feedbackForm.visibility,
                    status: feedbackForm.visibility === 'private' ? 'draft' : 'published',
                    privateNotes: feedbackForm.privateNotes || null
                })
            });
            setFeedbackForm({
                category: 'technical', rating: '4', summary: '', strengths: '', weaknesses: '',
                recommendations: '', priority: 'medium', followUpDate: '', visibility: 'published', privateNotes: ''
            });
            flash('Faculty feedback saved.');
            loadStudentReview(selectedStudentId);
            loadCore();
        } catch (err) {
            setError(err?.message || 'Failed to submit feedback.');
        }
    };

    const handleCreateAnnotation = async (e) => {
        e.preventDefault();
        if (!selectedStudentId) return;
        try {
            setError('');
            await api('/faculty/annotations', {
                method: 'POST',
                body: JSON.stringify({
                    studentId: selectedStudentId,
                    targetType: annotationForm.targetType,
                    targetId: annotationForm.targetId || null,
                    section: annotationForm.section || null,
                    comment: annotationForm.comment,
                    suggestedCorrection: annotationForm.suggestedCorrection || null,
                    severity: annotationForm.severity,
                    visibility: annotationForm.visibility
                })
            });
            setAnnotationForm({
                targetType: 'resume', targetId: '', section: '', comment: '',
                suggestedCorrection: '', severity: 'suggestion', visibility: 'published'
            });
            flash('Annotation added.');
            loadStudentReview(selectedStudentId);
            if (activeTab === 'annotations') loadAnnotations();
        } catch (err) {
            setError(err?.message || 'Failed to create annotation.');
        }
    };

    const handleSaveAnnotationEdit = async () => {
        if (!editingAnnotation) return;
        try {
            setError('');
            await api(`/faculty/annotations/${editingAnnotation.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    comment: editingAnnotation.comment,
                    section: editingAnnotation.section,
                    suggestedCorrection: editingAnnotation.suggested_correction,
                    severity: editingAnnotation.severity,
                    visibility: editingAnnotation.visibility
                })
            });
            setEditingAnnotation(null);
            flash('Annotation updated.');
            loadAnnotations();
            if (selectedStudentId) loadStudentReview(selectedStudentId);
        } catch (err) {
            setError(err?.message || 'Unable to update annotation.');
        }
    };

    const handleAnnotationStatus = async (annotationId, nextStatus) => {
        try {
            setError('');
            await api(`/faculty/annotations/${annotationId}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status: nextStatus })
            });
            flash(`Annotation marked ${nextStatus}.`);
            if (activeTab === 'annotations') loadAnnotations();
            if (selectedStudentId && activeTab === 'reviews') loadStudentReview(selectedStudentId);
        } catch (err) {
            setError(err?.message || 'Unable to change annotation status.');
        }
    };

    const handleAssignTask = async (e) => {
        e.preventDefault();
        if (!selectedStudentId) return;
        try {
            setError('');
            await api('/faculty/remediation-tasks', {
                method: 'POST',
                body: JSON.stringify({
                    studentId: selectedStudentId,
                    title: taskForm.title,
                    description: taskForm.description,
                    facultyFeedback: taskForm.facultyFeedback || null,
                    targetType: taskForm.targetType || null,
                    targetId: taskForm.targetId || null,
                    priority: taskForm.priority,
                    estimatedMinutes: Number(taskForm.estimatedMinutes) || 60,
                    dueAt: taskForm.dueAt ? new Date(taskForm.dueAt).toISOString() : null
                })
            });
            setTaskForm({
                title: '', description: '', facultyFeedback: '', targetType: 'project',
                targetId: '', priority: 'high', estimatedMinutes: '60', dueAt: ''
            });
            flash('Remediation task assigned to student.');
            loadStudentReview(selectedStudentId);
            loadCore();
        } catch (err) {
            setError(err?.message || 'Unable to assign remediation task.');
        }
    };

    const handleReviewDecision = async (decision) => {
        if (!reviewModalTask) return;
        try {
            setError('');
            await api(`/faculty/remediation-tasks/${reviewModalTask.id}/review`, {
                method: 'POST',
                body: JSON.stringify({ decision, facultyFeedback: reviewDecisionNote || null })
            });
            setReviewModalTask(null);
            setReviewDecisionNote('');
            flash(decision === 'approved' ? 'Task approved and completed.' : 'Changes requested from student.');
            loadRemediation();
            loadCore();
        } catch (err) {
            setError(err?.message || 'Unable to record review decision.');
        }
    };

    const handleCancelTask = async (taskId) => {
        try {
            setError('');
            await api(`/faculty/remediation-tasks/${taskId}`, {
                method: 'PATCH',
                body: JSON.stringify({ status: 'cancelled' })
            });
            flash('Remediation task cancelled.');
            loadRemediation();
            loadCore();
        } catch (err) {
            setError(err?.message || 'Unable to cancel task.');
        }
    };

    const handleCreateSlot = async (e) => {
        e.preventDefault();
        try {
            setError('');
            await api('/office-hours/slots', {
                method: 'POST',
                body: JSON.stringify({
                    title: slotForm.title,
                    startsAt: new Date(slotForm.startsAt).toISOString(),
                    endsAt: new Date(slotForm.endsAt).toISOString(),
                    capacity: Number(slotForm.capacity) || 1,
                    timezone: slotForm.timezone || 'Asia/Kolkata',
                    meetingUrl: slotForm.meetingUrl || null,
                    isBlocked: Boolean(slotForm.isBlocked)
                })
            });
            flash(slotForm.isBlocked ? 'Blocked period added.' : 'Office-hour slot published.');
            loadOfficeHours();
        } catch (err) {
            setError(err?.message || 'Unable to create office-hour slot.');
        }
    };

    const handleSlotAction = async (slotId, payload, msg) => {
        try {
            setError('');
            await api(`/office-hours/slots/${slotId}`, {
                method: 'PATCH',
                body: JSON.stringify(payload)
            });
            flash(msg);
            loadOfficeHours();
        } catch (err) {
            setError(err?.message || 'Unable to update slot.');
        }
    };

    const handleCompleteBooking = async (bookingId) => {
        try {
            setError('');
            await api(`/office-hours/bookings/${bookingId}/complete`, {
                method: 'PATCH',
                body: JSON.stringify({ facultyNotes: completeNotes[bookingId] || '' })
            });
            flash('Session marked completed.');
            loadOfficeHours();
            loadCore();
        } catch (err) {
            setError(err?.message || 'Unable to complete session.');
        }
    };

    const handleCancelBooking = async (bookingId) => {
        try {
            setError('');
            await api(`/office-hours/bookings/${bookingId}/cancel`, {
                method: 'PATCH',
                body: JSON.stringify({ reason: 'Cancelled by faculty mentor.' })
            });
            flash('Booking cancelled.');
            loadOfficeHours();
            loadCore();
        } catch (err) {
            setError(err?.message || 'Unable to cancel booking.');
        }
    };

    const kpis = useMemo(() => {
        const k = dashboard?.kpis || {};
        return [
            { label: 'Assigned Students', value: k.totalAssignedStudents ?? 0, icon: Users, tone: 'text-teal bg-tealLight' },
            { label: 'Need Attention', value: k.studentsNeedingAttention ?? 0, icon: AlertTriangle, tone: 'text-coral bg-coralLight' },
            { label: 'Pending Reviews', value: k.pendingReviews ?? 0, icon: ClipboardList, tone: 'text-amber bg-amberLight' },
            { label: 'Completed Reviews', value: k.completedReviews ?? 0, icon: CheckCircle2, tone: 'text-teal bg-tealLight' },
            { label: 'Open Remediation', value: k.openRemediationTasks ?? 0, icon: BookOpen, tone: 'text-amber bg-amberLight' },
            { label: 'Overdue Tasks', value: k.overdueRemediationTasks ?? 0, icon: Clock, tone: 'text-coral bg-coralLight' },
            { label: 'Upcoming Sessions', value: k.upcomingMentoringSessions ?? 0, icon: Calendar, tone: 'text-teal bg-tealLight' },
            { label: 'Completed Sessions', value: k.completedOfficeHourSessions ?? 0, icon: GraduationCap, tone: 'text-ink bg-paper' }
        ];
    }, [dashboard]);

    const maxTrendScore = Math.max(100, ...(dashboard?.skillImprovementTrends || []).map((t) => Number(t.avg_score || 0)));

    return (
        <section className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
            <Header
                eyebrow={profile?.institution_name || 'Faculty & Mentor Workspace'}
                title="Faculty Review & Office Hours"
                description="Review authorized students, annotate resumes, projects and roadmaps, assign verified remediation tasks, and manage 1-on-1 mentoring office hours."
                action={(
                    <button
                        type="button"
                        onClick={loadCore}
                        className="inline-flex items-center gap-2 rounded-xl border border-border bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-paper"
                    >
                        <RefreshCw size={14} /> Refresh
                    </button>
                )}
            />

            <Tabs items={FACULTY_TABS} activeKey={activeTab} onChange={handleTabChange} ariaLabel="Faculty portal sections" />

            {error && (
                <div role="alert" className="rounded-xl border border-coral/40 bg-coralLight px-4 py-3 text-sm text-coral flex items-center justify-between gap-3">
                    <span>{error}</span>
                    <button type="button" onClick={() => setError('')} className="text-xs font-semibold underline">Dismiss</button>
                </div>
            )}

            {notice && (
                <div role="status" className="rounded-xl border border-teal/30 bg-tealLight px-4 py-3 text-sm text-tealDark">
                    {notice}
                </div>
            )}

            {dashboard && dashboard.collegeLinked === false && (
                <Card>
                    <p className="text-sm text-coral font-semibold">College Link Required</p>
                    <p className="text-xs text-muted mt-1">
                        Your faculty profile is not yet linked to an institution. Ask your college or system administrator to link your account before accessing students or publishing office hours.
                    </p>
                </Card>
            )}

            {/* OVERVIEW */}
            {activeTab === 'overview' && (
                <div className="space-y-6">
                    {loading ? (
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            {Array.from({ length: 8 }).map((_, i) => (
                                <div key={i} className="h-24 rounded-2xl bg-paper animate-pulse border border-border" />
                            ))}
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            {kpis.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <Card key={item.label} className="flex items-start justify-between gap-3">
                                        <div>
                                            <p className="text-xs font-medium text-muted">{item.label}</p>
                                            <p className="mt-1 text-2xl font-bold text-ink">{item.value}</p>
                                        </div>
                                        <span className={`p-2.5 rounded-xl shrink-0 ${item.tone}`}>
                                            <Icon size={18} />
                                        </span>
                                    </Card>
                                );
                            })}
                        </div>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Card>
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-base font-bold text-ink">Student Interview Score Trend</h2>
                                <Badge variant="teal">Live Data</Badge>
                            </div>
                            {(dashboard?.skillImprovementTrends || []).length === 0 ? (
                                <p className="text-sm text-muted py-8 text-center">
                                    No completed mock interview sessions recorded yet for your authorized students.
                                </p>
                            ) : (
                                <div className="space-y-3">
                                    {dashboard.skillImprovementTrends.map((point) => (
                                        <div key={point.period} className="space-y-1">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className="font-mono text-ink">{point.period}</span>
                                                <span className="text-muted">{point.sessions} session(s) · <strong className="text-tealDark">{point.avg_score}%</strong></span>
                                            </div>
                                            <div className="h-2.5 w-full rounded-full bg-paper overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-teal transition-all"
                                                    style={{ width: `${Math.min(100, Math.round((Number(point.avg_score || 0) / maxTrendScore) * 100))}%` }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>

                        <Card>
                            <h2 className="text-base font-bold text-ink mb-3">Quick Faculty Actions</h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <button type="button" onClick={() => navigate('/faculty/students')} className="rounded-xl border border-border bg-paper p-3.5 text-left hover:border-teal transition">
                                    <p className="text-sm font-semibold text-ink">Browse Students</p>
                                    <p className="text-xs text-muted mt-0.5">Filter by skill, branch, cohort & readiness</p>
                                </button>
                                <button type="button" onClick={() => navigate('/faculty/remediation')} className="rounded-xl border border-border bg-paper p-3.5 text-left hover:border-teal transition">
                                    <p className="text-sm font-semibold text-ink">Pending Evidence ({dashboard?.kpis?.pendingEvidenceReviews ?? 0})</p>
                                    <p className="text-xs text-muted mt-0.5">Verify submitted student remediation work</p>
                                </button>
                                <button type="button" onClick={() => navigate('/faculty/annotations')} className="rounded-xl border border-border bg-paper p-3.5 text-left hover:border-teal transition">
                                    <p className="text-sm font-semibold text-ink">Annotations Queue</p>
                                    <p className="text-xs text-muted mt-0.5">Track open, resolved & reopened comments</p>
                                </button>
                                <button type="button" onClick={() => navigate('/faculty/office-hours')} className="rounded-xl border border-border bg-paper p-3.5 text-left hover:border-teal transition">
                                    <p className="text-sm font-semibold text-ink">Manage Office Hours</p>
                                    <p className="text-xs text-muted mt-0.5">Publish availability & complete sessions</p>
                                </button>
                            </div>
                        </Card>
                    </div>
                </div>
            )}

            {/* ASSIGNED STUDENTS */}
            {activeTab === 'students' && (
                <Card className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
                        <div className="md:col-span-2 relative">
                            <Search size={14} className="absolute left-3 top-3 text-muted" />
                            <input
                                type="text"
                                aria-label="Search students"
                                placeholder="Search name, email, role, enrollment..."
                                value={filters.search}
                                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
                                className="w-full rounded-xl border border-border bg-white pl-9 pr-3 py-2 text-xs text-ink focus:outline-none focus:border-teal"
                            />
                        </div>
                        <input
                            type="text"
                            aria-label="Filter by skill"
                            placeholder="Skill (e.g. React)"
                            value={filters.skill}
                            onChange={(e) => setFilters((f) => ({ ...f, skill: e.target.value, page: 1 }))}
                            className="rounded-xl border border-border bg-white px-3 py-2 text-xs text-ink focus:outline-none focus:border-teal"
                        />
                        <select
                            aria-label="Filter by branch"
                            value={filters.branch}
                            onChange={(e) => setFilters((f) => ({ ...f, branch: e.target.value, page: 1 }))}
                            className="rounded-xl border border-border bg-white px-3 py-2 text-xs text-ink"
                        >
                            <option value="">All Branches</option>
                            {(studentsData.facets?.branches || []).map((b) => <option key={b} value={b}>{b}</option>)}
                        </select>
                        <select
                            aria-label="Filter by readiness"
                            value={filters.readiness}
                            onChange={(e) => setFilters((f) => ({ ...f, readiness: e.target.value, page: 1 }))}
                            className="rounded-xl border border-border bg-white px-3 py-2 text-xs text-ink"
                        >
                            <option value="">All Readiness</option>
                            <option value="needs_attention">Needs Attention</option>
                            <option value="moderate">Moderate (60-79%)</option>
                            <option value="ready">Placement Ready (80%+)</option>
                        </select>
                        <select
                            aria-label="Filter by review status"
                            value={filters.reviewStatus}
                            onChange={(e) => setFilters((f) => ({ ...f, reviewStatus: e.target.value, page: 1 }))}
                            className="rounded-xl border border-border bg-white px-3 py-2 text-xs text-ink"
                        >
                            <option value="">All Review States</option>
                            <option value="unreviewed">Unreviewed</option>
                            <option value="reviewed">Reviewed</option>
                            <option value="pending_remediation">Open Remediation</option>
                            <option value="pending_evidence">Evidence Pending</option>
                        </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                            <select
                                aria-label="Filter by cohort"
                                value={filters.cohort}
                                onChange={(e) => setFilters((f) => ({ ...f, cohort: e.target.value, page: 1 }))}
                                className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-ink"
                            >
                                <option value="">All Cohorts</option>
                                {(studentsData.facets?.cohorts || []).map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                            <select
                                aria-label="Sort students"
                                value={filters.sort}
                                onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value }))}
                                className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-ink"
                            >
                                <option value="name">Sort: Name</option>
                                <option value="readiness_asc">Readiness (Low → High)</option>
                                <option value="readiness_desc">Readiness (High → Low)</option>
                                <option value="cgpa_desc">CGPA (High → Low)</option>
                                <option value="recent_activity">Recently Reviewed</option>
                            </select>
                        </div>
                        <span className="text-muted">Showing {studentsData.students?.length || 0} of {studentsData.pagination?.total || 0} student(s)</span>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead>
                                <tr className="border-b border-border text-muted uppercase tracking-wider">
                                    <th className="py-2.5 pr-3">Student</th>
                                    <th className="py-2.5 pr-3">Academic</th>
                                    <th className="py-2.5 pr-3">Skill Avg</th>
                                    <th className="py-2.5 pr-3">Top Skills</th>
                                    <th className="py-2.5 pr-3">Open Items</th>
                                    <th className="py-2.5 pr-3">Reviews</th>
                                    <th className="py-2.5 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {(studentsData.students || []).length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="py-8 text-center text-muted">
                                            No authorized students match the current filters.
                                        </td>
                                    </tr>
                                ) : studentsData.students.map((st) => (
                                    <tr key={st.id} className="hover:bg-paper/60">
                                        <td className="py-3 pr-3">
                                            <div className="font-semibold text-ink">{st.name}</div>
                                            <div className="text-muted">{st.target_role || 'Role not set'}</div>
                                        </td>
                                        <td className="py-3 pr-3">
                                            <div>{st.branch || '—'} {st.cohort_year ? `· ${st.cohort_year}` : ''}</div>
                                            <div className="text-muted">CGPA: {st.cgpa ?? '—'} · Backlogs: {st.active_backlogs ?? 0}</div>
                                        </td>
                                        <td className="py-3 pr-3">
                                            {st.avg_skill_score !== null && st.avg_skill_score !== undefined ? (
                                                <Badge variant={st.avg_skill_score >= 80 ? 'success' : st.avg_skill_score >= 60 ? 'teal' : 'coral'}>
                                                    {st.avg_skill_score}%
                                                </Badge>
                                            ) : <span className="text-muted">No skills</span>}
                                        </td>
                                        <td className="py-3 pr-3 max-w-[200px]">
                                            <div className="flex flex-wrap gap-1">
                                                {(st.top_skills || []).map((sk) => <Badge key={sk} variant="slate">{sk}</Badge>)}
                                            </div>
                                        </td>
                                        <td className="py-3 pr-3">
                                            <div className="space-y-0.5">
                                                <div>{st.open_annotations || 0} open annotation(s)</div>
                                                <div className={st.overdue_tasks > 0 ? 'text-coral font-semibold' : 'text-muted'}>
                                                    {st.open_tasks || 0} task(s){st.overdue_tasks > 0 ? ` (${st.overdue_tasks} overdue)` : ''}
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-3 pr-3">
                                            <Badge variant={st.reviews_count > 0 ? 'success' : 'amber'}>
                                                {st.reviews_count > 0 ? `${st.reviews_count} published` : 'Unreviewed'}
                                            </Badge>
                                        </td>
                                        <td className="py-3 text-right">
                                            <button
                                                type="button"
                                                onClick={() => openStudentReview(st.id)}
                                                className="rounded-lg bg-teal px-3 py-1.5 text-xs font-semibold text-white hover:bg-tealDark"
                                            >
                                                Review
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {(studentsData.pagination?.totalPages || 0) > 1 && (
                        <div className="flex items-center justify-end gap-2 pt-2">
                            <button
                                type="button"
                                disabled={filters.page <= 1}
                                onClick={() => setFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
                                className="rounded-lg border border-border px-3 py-1 text-xs disabled:opacity-40"
                            >
                                Previous
                            </button>
                            <span className="text-xs text-muted">
                                Page {studentsData.pagination.page} of {studentsData.pagination.totalPages}
                            </span>
                            <button
                                type="button"
                                disabled={filters.page >= studentsData.pagination.totalPages}
                                onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                                className="rounded-lg border border-border px-3 py-1 text-xs disabled:opacity-40"
                            >
                                Next
                            </button>
                        </div>
                    )}
                </Card>
            )}

            {/* STUDENT REVIEW */}
            {activeTab === 'reviews' && (
                <div className="space-y-6">
                    <Card className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 flex-wrap">
                            <label htmlFor="review-student-select" className="text-xs font-semibold text-ink">Student to Review</label>
                            <select
                                id="review-student-select"
                                value={selectedStudentId}
                                onChange={(e) => setSelectedStudentId(e.target.value)}
                                className="rounded-xl border border-border bg-white px-3 py-2 text-xs text-ink min-w-[240px]"
                            >
                                <option value="">Select authorized student...</option>
                                {(studentsData.students || []).map((st) => (
                                    <option key={st.id} value={st.id}>{st.name} — {st.branch || 'N/A'} ({st.cohort_year || '—'})</option>
                                ))}
                            </select>
                        </div>
                        {reviewDetail?.accessSource && (
                            <Badge variant="teal">Authorized via {reviewDetail.accessSource}</Badge>
                        )}
                    </Card>

                    {reviewLoading ? (
                        <div className="h-48 rounded-2xl bg-paper animate-pulse border border-border" />
                    ) : !reviewDetail ? (
                        <Card><p className="text-sm text-muted">Select an authorized student to inspect evidence, add inline annotations, publish feedback, and assign remediation tasks.</p></Card>
                    ) : (
                        <div className="space-y-6">
                            {/* Profile + Academic Summary */}
                            <Card>
                                <div className="flex flex-wrap items-start justify-between gap-4">
                                    <div>
                                        <h2 className="text-lg font-bold text-ink">{reviewDetail.student.name}</h2>
                                        <p className="text-xs text-muted">{reviewDetail.student.email} · {reviewDetail.student.degree || 'Degree N/A'} {reviewDetail.student.branch ? `(${reviewDetail.student.branch})` : ''} · Cohort {reviewDetail.student.cohort_year || '—'}</p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <Badge variant="slate">CGPA: {reviewDetail.student.cgpa ?? '—'}</Badge>
                                        <Badge variant={reviewDetail.student.active_backlogs > 0 ? 'coral' : 'success'}>
                                            Backlogs: {reviewDetail.student.active_backlogs ?? 0}
                                        </Badge>
                                        <Badge variant={reviewDetail.student.placement_eligible ? 'teal' : 'amber'}>
                                            {reviewDetail.student.placement_eligible ? 'Placement Eligible' : 'Eligibility Review'}
                                        </Badge>
                                    </div>
                                </div>

                                <div className="mt-4 pt-4 border-t border-border">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted mb-2 flex items-center gap-1.5">
                                        <ShieldCheck size={14} className="text-teal" /> Skills &amp; Verification Provenance
                                    </h3>
                                    {(reviewDetail.evidence?.skills || []).length === 0 ? (
                                        <p className="text-xs text-muted">No skills recorded yet for this student.</p>
                                    ) : (
                                        <div className="flex flex-wrap gap-2">
                                            {reviewDetail.evidence.skills.map((sk, idx) => {
                                                const v = VERIFICATION_BADGE[sk.verificationLevel] || VERIFICATION_BADGE.self_reported;
                                                return (
                                                    <div key={`${sk.name}-${idx}`} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-paper px-2.5 py-1 text-xs">
                                                        <span className="font-semibold text-ink">{sk.name}</span>
                                                        <Badge variant={v.variant}>{v.label}</Badge>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </Card>

                            {/* Evidence Snapshot Grid */}
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                                <Card>
                                    <h3 className="text-sm font-bold text-ink flex items-center gap-2 mb-3">
                                        <FileText size={16} className="text-teal" /> Resumes ({reviewDetail.resumes?.length || 0})
                                    </h3>
                                    {(reviewDetail.resumes || []).length === 0 ? (
                                        <p className="text-xs text-muted">No resumes uploaded yet.</p>
                                    ) : (
                                        <ul className="space-y-2.5 text-xs">
                                            {reviewDetail.resumes.map((r) => (
                                                <li key={r.id} className="rounded-xl border border-border bg-paper p-2.5 space-y-1">
                                                    <div className="font-semibold text-ink">{r.title || 'Resume'} (v{r.active_version || 1})</div>
                                                    <div className="text-muted">ATS: {r.last_ats_score ?? 'Not scored'}{r.last_ats_score !== null ? '%' : ''} · {r.target_role || 'General'}</div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setAnnotationForm((f) => ({ ...f, targetType: 'resume', targetId: r.id, section: 'Summary' }))}
                                                        className="text-teal font-semibold hover:underline"
                                                    >
                                                        + Annotate Resume
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </Card>

                                <Card>
                                    <h3 className="text-sm font-bold text-ink flex items-center gap-2 mb-3">
                                        <FolderGit2 size={16} className="text-teal" /> GitHub &amp; Coding
                                    </h3>
                                    {reviewDetail.evidence?.github ? (
                                        <div className="text-xs space-y-1.5 mb-3 rounded-xl border border-border bg-paper p-2.5">
                                            <div className="font-semibold text-ink">@{reviewDetail.evidence.github.username}</div>
                                            <div className="text-muted">Repos: {reviewDetail.evidence.github.repositories?.length || 0} · Commits (90d): {reviewDetail.evidence.github.commits90d ?? 0}</div>
                                            <button
                                                type="button"
                                                onClick={() => setAnnotationForm((f) => ({ ...f, targetType: 'project', targetId: reviewDetail.evidence.github.username, section: 'Architecture' }))}
                                                className="text-teal font-semibold hover:underline"
                                            >
                                                + Annotate GitHub Projects
                                            </button>
                                        </div>
                                    ) : <p className="text-xs text-muted mb-2">GitHub not connected.</p>}
                                    <div className="text-xs text-muted">
                                        Accepted Coding Arena submissions: <strong className="text-ink">{reviewDetail.evidence?.codingAssessments?.length || 0}</strong>
                                    </div>
                                    <div className="text-xs text-muted mt-1">
                                        Completed Mock Interviews (AI-assisted): <strong className="text-ink">{reviewDetail.evidence?.mockInterviews?.length || 0}</strong>
                                    </div>
                                </Card>

                                <Card>
                                    <h3 className="text-sm font-bold text-ink flex items-center gap-2 mb-3">
                                        <BookOpen size={16} className="text-teal" /> Roadmap Nodes ({reviewDetail.roadmap?.nodes?.length || 0})
                                    </h3>
                                    {(reviewDetail.roadmap?.nodes || []).length === 0 ? (
                                        <p className="text-xs text-muted">No active roadmap generated yet.</p>
                                    ) : (
                                        <ul className="space-y-2 max-h-52 overflow-y-auto text-xs pr-1">
                                            {reviewDetail.roadmap.nodes.map((node) => (
                                                <li key={node.id} className="rounded-xl border border-border bg-paper p-2 flex items-start justify-between gap-2">
                                                    <div>
                                                        <div className="font-semibold text-ink">{node.title}</div>
                                                        <div className="text-muted">{node.status} · {node.progress ?? 0}%</div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setAnnotationForm((f) => ({ ...f, targetType: 'roadmap_node', targetId: node.id, section: node.title }))}
                                                        className="text-teal font-semibold shrink-0 hover:underline"
                                                    >
                                                        Annotate
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </Card>
                            </div>

                            {/* Action Forms: Annotation + Structured Feedback + Remediation Task */}
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                                <Card>
                                    <h3 className="text-sm font-bold text-ink flex items-center gap-2 mb-3">
                                        <MessageSquarePlus size={16} className="text-teal" /> Inline Annotation
                                    </h3>
                                    <form onSubmit={handleCreateAnnotation} className="space-y-2.5 text-xs">
                                        <div className="grid grid-cols-2 gap-2">
                                            <select
                                                aria-label="Annotation target type"
                                                value={annotationForm.targetType}
                                                onChange={(e) => setAnnotationForm((f) => ({ ...f, targetType: e.target.value }))}
                                                className="rounded-lg border border-border bg-white px-2.5 py-1.5"
                                            >
                                                <option value="resume">Resume</option>
                                                <option value="project">GitHub Project</option>
                                                <option value="roadmap_node">Roadmap Node</option>
                                                <option value="assessment">Assessment</option>
                                                <option value="general">General</option>
                                            </select>
                                            <select
                                                aria-label="Annotation visibility"
                                                value={annotationForm.visibility}
                                                onChange={(e) => setAnnotationForm((f) => ({ ...f, visibility: e.target.value }))}
                                                className="rounded-lg border border-border bg-white px-2.5 py-1.5"
                                            >
                                                <option value="published">Published (Student Visible)</option>
                                                <option value="private">Private (Faculty Only)</option>
                                            </select>
                                        </div>
                                        <input
                                            type="text"
                                            placeholder="Section / anchor (e.g. Experience, API layer)"
                                            value={annotationForm.section}
                                            onChange={(e) => setAnnotationForm((f) => ({ ...f, section: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <select
                                            aria-label="Annotation severity"
                                            value={annotationForm.severity}
                                            onChange={(e) => setAnnotationForm((f) => ({ ...f, severity: e.target.value }))}
                                            className="w-full rounded-lg border border-border bg-white px-2.5 py-1.5"
                                        >
                                            <option value="info">Info</option>
                                            <option value="suggestion">Suggestion</option>
                                            <option value="action_required">Action Required</option>
                                        </select>
                                        <textarea
                                            required
                                            rows={3}
                                            placeholder="Contextual comment..."
                                            value={annotationForm.comment}
                                            onChange={(e) => setAnnotationForm((f) => ({ ...f, comment: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <input
                                            type="text"
                                            placeholder="Suggested correction (optional)"
                                            value={annotationForm.suggestedCorrection}
                                            onChange={(e) => setAnnotationForm((f) => ({ ...f, suggestedCorrection: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <button type="submit" className="w-full rounded-xl bg-teal py-2 font-semibold text-white hover:bg-tealDark">
                                            Add Annotation
                                        </button>
                                    </form>
                                </Card>

                                <Card>
                                    <h3 className="text-sm font-bold text-ink flex items-center gap-2 mb-3">
                                        <Send size={16} className="text-teal" /> Structured Feedback
                                    </h3>
                                    <form onSubmit={handleCreateFeedback} className="space-y-2.5 text-xs">
                                        <div className="grid grid-cols-2 gap-2">
                                            <select
                                                aria-label="Feedback category"
                                                value={feedbackForm.category}
                                                onChange={(e) => setFeedbackForm((f) => ({ ...f, category: e.target.value }))}
                                                className="rounded-lg border border-border bg-white px-2.5 py-1.5 capitalize"
                                            >
                                                {FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                                            </select>
                                            <select
                                                aria-label="Feedback rating"
                                                value={feedbackForm.rating}
                                                onChange={(e) => setFeedbackForm((f) => ({ ...f, rating: e.target.value }))}
                                                className="rounded-lg border border-border bg-white px-2.5 py-1.5"
                                            >
                                                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>Rating: {n}/5</option>)}
                                            </select>
                                        </div>
                                        <textarea
                                            required
                                            rows={2}
                                            placeholder="Overall review summary..."
                                            value={feedbackForm.summary}
                                            onChange={(e) => setFeedbackForm((f) => ({ ...f, summary: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <input
                                            type="text"
                                            placeholder="Strengths (one per line)"
                                            value={feedbackForm.strengths}
                                            onChange={(e) => setFeedbackForm((f) => ({ ...f, strengths: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <input
                                            type="text"
                                            placeholder="Weaknesses / gaps (one per line)"
                                            value={feedbackForm.weaknesses}
                                            onChange={(e) => setFeedbackForm((f) => ({ ...f, weaknesses: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <input
                                            type="text"
                                            placeholder="Recommendations (one per line)"
                                            value={feedbackForm.recommendations}
                                            onChange={(e) => setFeedbackForm((f) => ({ ...f, recommendations: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <div className="grid grid-cols-2 gap-2">
                                            <select
                                                aria-label="Feedback priority"
                                                value={feedbackForm.priority}
                                                onChange={(e) => setFeedbackForm((f) => ({ ...f, priority: e.target.value }))}
                                                className="rounded-lg border border-border bg-white px-2.5 py-1.5"
                                            >
                                                <option value="low">Low</option>
                                                <option value="medium">Medium</option>
                                                <option value="high">High</option>
                                                <option value="critical">Critical</option>
                                            </select>
                                            <select
                                                aria-label="Feedback visibility"
                                                value={feedbackForm.visibility}
                                                onChange={(e) => setFeedbackForm((f) => ({ ...f, visibility: e.target.value }))}
                                                className="rounded-lg border border-border bg-white px-2.5 py-1.5"
                                            >
                                                <option value="published">Publish to Student</option>
                                                <option value="private">Private Draft</option>
                                            </select>
                                        </div>
                                        <textarea
                                            rows={2}
                                            placeholder="Private faculty-only notes (never visible to student)"
                                            value={feedbackForm.privateNotes}
                                            onChange={(e) => setFeedbackForm((f) => ({ ...f, privateNotes: e.target.value }))}
                                            className="w-full rounded-lg border border-amber/50 bg-amberLight/40 px-2.5 py-1.5"
                                        />
                                        <button type="submit" className="w-full rounded-xl bg-teal py-2 font-semibold text-white hover:bg-tealDark">
                                            Submit Feedback
                                        </button>
                                    </form>
                                </Card>

                                <Card>
                                    <h3 className="text-sm font-bold text-ink flex items-center gap-2 mb-3">
                                        <ClipboardList size={16} className="text-teal" /> Assign Remediation Task
                                    </h3>
                                    <form onSubmit={handleAssignTask} className="space-y-2.5 text-xs">
                                        <input
                                            required
                                            type="text"
                                            placeholder="e.g. Re-architect API to use Connection Pooling"
                                            value={taskForm.title}
                                            onChange={(e) => setTaskForm((f) => ({ ...f, title: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <textarea
                                            rows={2}
                                            placeholder="Detailed instructions & acceptance criteria..."
                                            value={taskForm.description}
                                            onChange={(e) => setTaskForm((f) => ({ ...f, description: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <div className="grid grid-cols-2 gap-2">
                                            <select
                                                aria-label="Task priority"
                                                value={taskForm.priority}
                                                onChange={(e) => setTaskForm((f) => ({ ...f, priority: e.target.value }))}
                                                className="rounded-lg border border-border bg-white px-2.5 py-1.5"
                                            >
                                                <option value="low">Low</option>
                                                <option value="medium">Medium</option>
                                                <option value="high">High</option>
                                                <option value="critical">Critical</option>
                                            </select>
                                            <input
                                                type="number"
                                                min="5"
                                                max="600"
                                                aria-label="Estimated minutes"
                                                placeholder="Est. min"
                                                value={taskForm.estimatedMinutes}
                                                onChange={(e) => setTaskForm((f) => ({ ...f, estimatedMinutes: e.target.value }))}
                                                className="rounded-lg border border-border px-2.5 py-1.5"
                                            />
                                        </div>
                                        <input
                                            type="date"
                                            aria-label="Due date"
                                            value={taskForm.dueAt}
                                            onChange={(e) => setTaskForm((f) => ({ ...f, dueAt: e.target.value }))}
                                            className="w-full rounded-lg border border-border px-2.5 py-1.5"
                                        />
                                        <button type="submit" className="w-full rounded-xl bg-teal py-2 font-semibold text-white hover:bg-tealDark">
                                            Assign Task
                                        </button>
                                    </form>
                                </Card>
                            </div>

                            {/* Review History */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                                <Card>
                                    <h3 className="text-sm font-bold text-ink mb-3">Prior Faculty Feedback ({reviewDetail.feedback?.length || 0})</h3>
                                    {(reviewDetail.feedback || []).length === 0 ? (
                                        <p className="text-xs text-muted">No feedback recorded yet.</p>
                                    ) : (
                                        <div className="space-y-3">
                                            {reviewDetail.feedback.map((fb) => (
                                                <div key={fb.id} className="rounded-xl border border-border bg-paper p-3 text-xs space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-bold text-ink capitalize">{fb.category} Review</span>
                                                        <div className="flex items-center gap-1.5">
                                                            {fb.rating && <Badge variant="teal">{fb.rating}/5</Badge>}
                                                            <Badge variant={fb.visibility === 'published' ? 'success' : 'amber'}>{fb.visibility}</Badge>
                                                        </div>
                                                    </div>
                                                    <p className="text-ink">{fb.summary}</p>
                                                    {fb.private_notes && (
                                                        <p className="rounded-lg bg-amberLight px-2 py-1 text-amber font-medium">
                                                            Faculty-Only Note: {fb.private_notes}
                                                        </p>
                                                    )}
                                                    <p className="text-muted">By {fb.faculty_name} · {formatDateTime(fb.created_at)}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </Card>

                                <Card>
                                    <h3 className="text-sm font-bold text-ink mb-3">Student Annotations ({reviewDetail.annotations?.length || 0})</h3>
                                    {(reviewDetail.annotations || []).length === 0 ? (
                                        <p className="text-xs text-muted">No annotations recorded yet.</p>
                                    ) : (
                                        <div className="space-y-3">
                                            {reviewDetail.annotations.map((ann) => (
                                                <div key={ann.id} className="rounded-xl border border-border bg-paper p-3 text-xs space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-semibold text-ink capitalize">{ann.target_type.replace('_', ' ')}{ann.section ? ` · ${ann.section}` : ''}</span>
                                                        <div className="flex items-center gap-1.5">
                                                            <Badge variant={ann.status === 'resolved' ? 'success' : 'amber'}>{ann.status}</Badge>
                                                            <Badge variant={ann.visibility === 'published' ? 'teal' : 'slate'}>{ann.visibility}</Badge>
                                                        </div>
                                                    </div>
                                                    <p className="text-ink">{ann.comment}</p>
                                                    <div className="flex items-center gap-3 pt-1">
                                                        {ann.status !== 'resolved' ? (
                                                            <button type="button" onClick={() => handleAnnotationStatus(ann.id, 'resolved')} className="text-teal font-semibold hover:underline">Mark Resolved</button>
                                                        ) : (
                                                            <button type="button" onClick={() => handleAnnotationStatus(ann.id, 'reopened')} className="text-amber font-semibold hover:underline">Reopen</button>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </Card>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* ANNOTATIONS QUEUE */}
            {activeTab === 'annotations' && (
                <Card className="space-y-4">
                    <div className="flex flex-wrap gap-3 text-xs">
                        <select
                            aria-label="Filter annotations by target"
                            value={annotationFilter.targetType}
                            onChange={(e) => setAnnotationFilter((f) => ({ ...f, targetType: e.target.value }))}
                            className="rounded-xl border border-border bg-white px-3 py-2"
                        >
                            <option value="">All Targets</option>
                            <option value="resume">Resume</option>
                            <option value="project">Project</option>
                            <option value="roadmap_node">Roadmap Node</option>
                            <option value="assessment">Assessment</option>
                            <option value="general">General</option>
                        </select>
                        <select
                            aria-label="Filter annotations by status"
                            value={annotationFilter.status}
                            onChange={(e) => setAnnotationFilter((f) => ({ ...f, status: e.target.value }))}
                            className="rounded-xl border border-border bg-white px-3 py-2"
                        >
                            <option value="">All Statuses</option>
                            <option value="open">Open</option>
                            <option value="resolved">Resolved</option>
                            <option value="reopened">Reopened</option>
                        </select>
                        <select
                            aria-label="Filter annotations by visibility"
                            value={annotationFilter.visibility}
                            onChange={(e) => setAnnotationFilter((f) => ({ ...f, visibility: e.target.value }))}
                            className="rounded-xl border border-border bg-white px-3 py-2"
                        >
                            <option value="">All Visibility</option>
                            <option value="published">Published</option>
                            <option value="private">Private</option>
                        </select>
                    </div>

                    {editingAnnotation && (
                        <div className="rounded-xl border border-teal/40 bg-tealLight/30 p-4 space-y-2.5 text-xs">
                            <p className="font-bold text-ink">Edit Annotation</p>
                            <textarea
                                rows={3}
                                value={editingAnnotation.comment}
                                onChange={(e) => setEditingAnnotation((a) => ({ ...a, comment: e.target.value }))}
                                className="w-full rounded-lg border border-border bg-white px-3 py-2"
                            />
                            <div className="flex items-center gap-2">
                                <button type="button" onClick={handleSaveAnnotationEdit} className="rounded-lg bg-teal px-3 py-1.5 font-semibold text-white">Save</button>
                                <button type="button" onClick={() => setEditingAnnotation(null)} className="rounded-lg border border-border bg-white px-3 py-1.5">Cancel</button>
                            </div>
                        </div>
                    )}

                    <div className="space-y-3">
                        {annotations.length === 0 ? (
                            <p className="py-8 text-center text-sm text-muted">No annotations match your filter.</p>
                        ) : annotations.map((ann) => (
                            <div key={ann.id} className="rounded-xl border border-border bg-paper p-4 text-xs space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="font-bold text-ink">{ann.student_name} · <span className="capitalize">{ann.target_type.replace('_', ' ')}</span>{ann.section ? ` (${ann.section})` : ''}</div>
                                    <div className="flex flex-wrap gap-1.5">
                                        <Badge variant={ann.severity === 'action_required' ? 'coral' : ann.severity === 'suggestion' ? 'amber' : 'slate'}>{ann.severity.replace('_', ' ')}</Badge>
                                        <Badge variant={ann.status === 'resolved' ? 'success' : 'teal'}>{ann.status}</Badge>
                                        <Badge variant={ann.visibility === 'published' ? 'teal' : 'slate'}>{ann.visibility}</Badge>
                                    </div>
                                </div>
                                <p className="text-ink">{ann.comment}</p>
                                {ann.suggested_correction && (
                                    <p className="text-tealDark font-medium">Suggested: {ann.suggested_correction}</p>
                                )}
                                <div className="flex flex-wrap items-center gap-4 pt-1 text-muted">
                                    <span>By {ann.author_name} · {formatDateTime(ann.created_at)}</span>
                                    {ann.author_id === profile?.id && (
                                        <button type="button" onClick={() => setEditingAnnotation(ann)} className="text-ink font-semibold hover:underline">Edit</button>
                                    )}
                                    {ann.status !== 'resolved' ? (
                                        <button type="button" onClick={() => handleAnnotationStatus(ann.id, 'resolved')} className="text-teal font-semibold hover:underline inline-flex items-center gap-1">
                                            <CheckCircle2 size={13} /> Resolve
                                        </button>
                                    ) : (
                                        <button type="button" onClick={() => handleAnnotationStatus(ann.id, 'reopened')} className="text-amber font-semibold hover:underline inline-flex items-center gap-1">
                                            <RotateCcw size={13} /> Reopen
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </Card>
            )}

            {/* REMEDIATION TASKS */}
            {activeTab === 'remediation' && (
                <Card className="space-y-4">
                    <div className="flex flex-wrap gap-3 text-xs">
                        <select
                            aria-label="Filter tasks by status"
                            value={taskFilter.status}
                            onChange={(e) => setTaskFilter((f) => ({ ...f, status: e.target.value }))}
                            className="rounded-xl border border-border bg-white px-3 py-2"
                        >
                            <option value="">All Statuses</option>
                            <option value="pending">Pending</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                            <option value="cancelled">Cancelled</option>
                        </select>
                        <select
                            aria-label="Filter tasks by verification status"
                            value={taskFilter.verificationStatus}
                            onChange={(e) => setTaskFilter((f) => ({ ...f, verificationStatus: e.target.value }))}
                            className="rounded-xl border border-border bg-white px-3 py-2"
                        >
                            <option value="">All Verification States</option>
                            <option value="pending_review">Pending Evidence Review</option>
                            <option value="approved">Approved</option>
                            <option value="changes_requested">Changes Requested</option>
                        </select>
                        <select
                            aria-label="Filter overdue tasks"
                            value={taskFilter.overdue}
                            onChange={(e) => setTaskFilter((f) => ({ ...f, overdue: e.target.value }))}
                            className="rounded-xl border border-border bg-white px-3 py-2"
                        >
                            <option value="">All Due Dates</option>
                            <option value="true">Overdue Only</option>
                        </select>
                    </div>

                    {reviewModalTask && (
                        <div className="rounded-xl border border-teal/40 bg-tealLight/30 p-4 space-y-3 text-xs">
                            <div className="flex items-center justify-between">
                                <p className="font-bold text-ink">Verify Evidence: {reviewModalTask.title}</p>
                                <button type="button" onClick={() => setReviewModalTask(null)} className="text-muted underline">Close</button>
                            </div>
                            <div className="rounded-lg bg-white border border-border p-3 text-ink">
                                <span className="font-semibold block mb-1">Student Evidence:</span>
                                {reviewModalTask.completion_evidence || 'No text submitted.'}
                            </div>
                            <textarea
                                rows={2}
                                placeholder="Optional review feedback for student..."
                                value={reviewDecisionNote}
                                onChange={(e) => setReviewDecisionNote(e.target.value)}
                                className="w-full rounded-lg border border-border bg-white px-3 py-2"
                            />
                            <div className="flex gap-2">
                                <button type="button" onClick={() => handleReviewDecision('approved')} className="rounded-lg bg-teal px-3 py-1.5 font-semibold text-white">
                                    Approve Completion
                                </button>
                                <button type="button" onClick={() => handleReviewDecision('changes_requested')} className="rounded-lg bg-amber px-3 py-1.5 font-semibold text-white">
                                    Request Changes
                                </button>
                            </div>
                        </div>
                    )}

                    <div className="space-y-3">
                        {remediationTasks.length === 0 ? (
                            <p className="py-8 text-center text-sm text-muted">No remediation tasks match your filter.</p>
                        ) : remediationTasks.map((task) => (
                            <div key={task.id} className="rounded-xl border border-border bg-paper p-4 text-xs space-y-2">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <p className="font-bold text-ink text-sm">{task.title}</p>
                                        <p className="text-muted">{task.student_name} · Source: {task.source_type.replace('_', ' ')} · ~{task.estimated_minutes || 60} min</p>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        <Badge variant={task.priority === 'critical' || task.priority === 'high' ? 'coral' : 'slate'}>{task.priority}</Badge>
                                        <Badge variant={task.status === 'completed' ? 'success' : task.status === 'cancelled' ? 'error' : 'amber'}>{task.status}</Badge>
                                        {task.verification_status !== 'not_required' && (
                                            <Badge variant={task.verification_status === 'approved' ? 'success' : task.verification_status === 'pending_review' ? 'teal' : 'coral'}>
                                                {task.verification_status.replace('_', ' ')}
                                            </Badge>
                                        )}
                                    </div>
                                </div>
                                {task.description && <p className="text-ink">{task.description}</p>}
                                {task.completion_evidence && (
                                    <p className="rounded-lg bg-white border border-border px-2.5 py-1.5 text-ink">
                                        <strong>Evidence:</strong> {task.completion_evidence}
                                    </p>
                                )}
                                <div className="flex flex-wrap items-center gap-4 pt-1">
                                    <span className="text-muted">Due: {task.due_at ? formatDateTime(task.due_at, defaultTz) : 'No deadline'}</span>
                                    {task.verification_status === 'pending_review' && (
                                        <button
                                            type="button"
                                            onClick={() => { setReviewModalTask(task); setReviewDecisionNote(''); }}
                                            className="rounded-lg bg-teal px-3 py-1 font-semibold text-white hover:bg-tealDark"
                                        >
                                            Review Evidence
                                        </button>
                                    )}
                                    {['pending', 'in_progress'].includes(task.status) && (
                                        <button
                                            type="button"
                                            onClick={() => handleCancelTask(task.id)}
                                            className="text-coral font-semibold hover:underline inline-flex items-center gap-1"
                                        >
                                            <XCircle size={13} /> Cancel Task
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </Card>
            )}

            {/* COHORT DRIFT & INTERVENTIONS */}
            {activeTab === 'drift' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card className="space-y-3">
                        <h2 className="text-base font-bold text-ink">Assigned Cohort Drift Alerts ({driftAlerts.length})</h2>
                        {driftAlerts.length === 0 ? (
                            <p className="text-xs text-muted">No cohort drift alerts assigned for your college yet.</p>
                        ) : driftAlerts.map((a) => (
                            <div key={a.id} className="rounded-xl border border-border bg-paper p-3 text-xs space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-ink">{a.skill_name} · {a.cohort_branch}{a.cohort_year ? ` (${a.cohort_year})` : ''}</span>
                                    <Badge variant={a.severity === 'critical' ? 'error' : a.severity === 'moderate' ? 'amber' : a.severity === 'low' ? 'success' : 'slate'}>{a.severity}</Badge>
                                </div>
                                <p className="text-ink">{a.classification_reason}</p>
                                <p className="text-muted">Verified mastery: {a.verified_mastery_count}/{a.students_analyzed} ({a.batch_proficiency_pct ?? 'N/A'}%)</p>
                            </div>
                        ))}
                    </Card>
                    <Card className="space-y-3">
                        <h2 className="text-base font-bold text-ink">Curriculum Interventions ({interventions.length})</h2>
                        {interventions.length === 0 ? (
                            <p className="text-xs text-muted">No curriculum interventions assigned yet.</p>
                        ) : interventions.map((iv) => (
                            <div key={iv.id} className="rounded-xl border border-border bg-paper p-3 text-xs space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-ink">{iv.title}</span>
                                    <Badge variant={iv.status === 'completed' ? 'success' : 'teal'}>{iv.status}</Badge>
                                </div>
                                {iv.description && <p className="text-ink">{iv.description}</p>}
                                {iv.status !== 'completed' && (
                                    <div className="flex flex-wrap items-center gap-2">
                                        {iv.status === 'planned' && (
                                            <button type="button" onClick={() => handleFacultyIntervention(iv.id, { status: 'active', approvalStatus: 'approved' }, 'Intervention accepted.')} className="rounded-lg border border-teal/40 bg-tealLight px-2.5 py-1 font-semibold text-tealDark">Accept</button>
                                        )}
                                        <input
                                            type="text"
                                            placeholder="Workshop completion evidence..."
                                            value={interventionEvidence[iv.id] || ''}
                                            onChange={(e) => setInterventionEvidence((m) => ({ ...m, [iv.id]: e.target.value }))}
                                            className="flex-1 min-w-[160px] rounded-lg border border-border bg-white px-2.5 py-1"
                                        />
                                        <button type="button" onClick={() => handleFacultyIntervention(iv.id, { status: 'completed', completionEvidence: interventionEvidence[iv.id] }, 'Intervention completed.')} className="rounded-lg bg-teal px-2.5 py-1 font-semibold text-white">Complete</button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </Card>
                </div>
            )}

            {/* OFFICE HOURS */}
            {activeTab === 'office-hours' && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <Card>
                        <h2 className="text-base font-bold text-ink mb-3">Publish Office-Hour Slot</h2>
                        <form onSubmit={handleCreateSlot} className="space-y-3 text-xs">
                            <input
                                required
                                type="text"
                                placeholder="Session Title"
                                value={slotForm.title}
                                onChange={(e) => setSlotForm((f) => ({ ...f, title: e.target.value }))}
                                className="w-full rounded-xl border border-border px-3 py-2"
                            />
                            <label className="block">
                                <span className="text-muted block mb-1">Start ({slotForm.timezone})</span>
                                <input
                                    required
                                    type="datetime-local"
                                    value={slotForm.startsAt}
                                    onChange={(e) => setSlotForm((f) => ({ ...f, startsAt: e.target.value }))}
                                    className="w-full rounded-xl border border-border px-3 py-2"
                                />
                            </label>
                            <label className="block">
                                <span className="text-muted block mb-1">End ({slotForm.timezone})</span>
                                <input
                                    required
                                    type="datetime-local"
                                    value={slotForm.endsAt}
                                    onChange={(e) => setSlotForm((f) => ({ ...f, endsAt: e.target.value }))}
                                    className="w-full rounded-xl border border-border px-3 py-2"
                                />
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                <label className="block">
                                    <span className="text-muted block mb-1">Capacity</span>
                                    <input
                                        type="number"
                                        min="1"
                                        max="50"
                                        value={slotForm.capacity}
                                        onChange={(e) => setSlotForm((f) => ({ ...f, capacity: e.target.value }))}
                                        className="w-full rounded-xl border border-border px-3 py-2"
                                    />
                                </label>
                                <label className="block">
                                    <span className="text-muted block mb-1">Timezone</span>
                                    <input
                                        type="text"
                                        value={slotForm.timezone}
                                        onChange={(e) => setSlotForm((f) => ({ ...f, timezone: e.target.value }))}
                                        className="w-full rounded-xl border border-border px-3 py-2"
                                    />
                                </label>
                            </div>
                            <input
                                type="url"
                                placeholder="Meeting URL (https://...)"
                                value={slotForm.meetingUrl}
                                onChange={(e) => setSlotForm((f) => ({ ...f, meetingUrl: e.target.value }))}
                                className="w-full rounded-xl border border-border px-3 py-2"
                            />
                            <label className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={slotForm.isBlocked}
                                    onChange={(e) => setSlotForm((f) => ({ ...f, isBlocked: e.target.checked }))}
                                />
                                <span>Mark as blocked unavailable period</span>
                            </label>
                            <button type="submit" className="w-full rounded-xl bg-teal py-2.5 font-semibold text-white hover:bg-tealDark">
                                Save Slot
                            </button>
                        </form>
                    </Card>

                    <div className="lg:col-span-2 space-y-6">
                        <Card>
                            <h2 className="text-base font-bold text-ink mb-3">Published Slots ({slots.length})</h2>
                            {slots.length === 0 ? (
                                <p className="text-xs text-muted">No upcoming office-hour slots published yet.</p>
                            ) : (
                                <div className="space-y-2.5 text-xs">
                                    {slots.map((slot) => (
                                        <div key={slot.id} className="rounded-xl border border-border bg-paper p-3 flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <div className="font-semibold text-ink">{slot.title}</div>
                                                <div className="text-muted">
                                                    {formatDateTime(slot.starts_at, slot.timezone || defaultTz)} — {formatDateTime(slot.ends_at, slot.timezone || defaultTz)} ({slot.timezone || defaultTz})
                                                </div>
                                                <div className="text-muted mt-0.5">Seats: {slot.active_bookings}/{slot.capacity} booked</div>
                                            </div>
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <Badge variant={slot.is_blocked ? 'coral' : slot.status === 'open' ? 'success' : slot.status === 'full' ? 'amber' : 'slate'}>
                                                    {slot.is_blocked ? 'blocked' : slot.status}
                                                </Badge>
                                                {slot.status !== 'cancelled' && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSlotAction(slot.id, { isBlocked: !slot.is_blocked }, slot.is_blocked ? 'Slot unblocked.' : 'Slot blocked.')}
                                                            className="rounded-lg border border-border bg-white px-2.5 py-1 font-semibold text-ink"
                                                        >
                                                            {slot.is_blocked ? 'Unblock' : 'Block'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSlotAction(slot.id, { status: 'cancelled' }, 'Slot cancelled.')}
                                                            className="rounded-lg border border-coral/40 bg-coralLight px-2.5 py-1 font-semibold text-coral"
                                                        >
                                                            Cancel
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>

                        <Card>
                            <h2 className="text-base font-bold text-ink mb-3">Student Bookings ({bookings.length})</h2>
                            {bookings.length === 0 ? (
                                <p className="text-xs text-muted">No mentoring sessions booked yet.</p>
                            ) : (
                                <div className="space-y-3 text-xs">
                                    {bookings.map((b) => (
                                        <div key={b.id} className="rounded-xl border border-border bg-paper p-3 space-y-2">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <div className="font-bold text-ink">{b.student_name} — {b.topic}</div>
                                                    <div className="text-muted">
                                                        {formatDateTime(b.starts_at, b.timezone || defaultTz)} · Calendar UID: <span className="font-mono">{b.calendarEvent?.uid || b.calendar_event_uid || '—'}</span>
                                                    </div>
                                                </div>
                                                <Badge variant={b.status === 'completed' ? 'success' : b.status === 'cancelled' ? 'error' : 'teal'}>
                                                    {b.status}
                                                </Badge>
                                            </div>
                                            {b.notes && <p className="text-ink">Student notes: {b.notes}</p>}
                                            {b.faculty_notes && <p className="text-tealDark font-medium">Session notes: {b.faculty_notes}</p>}
                                            {b.status === 'booked' && (
                                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                                    <input
                                                        type="text"
                                                        placeholder="Session notes for completion..."
                                                        value={completeNotes[b.id] || ''}
                                                        onChange={(e) => setCompleteNotes((m) => ({ ...m, [b.id]: e.target.value }))}
                                                        className="flex-1 min-w-[180px] rounded-lg border border-border bg-white px-2.5 py-1.5"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCompleteBooking(b.id)}
                                                        className="rounded-lg bg-teal px-3 py-1.5 font-semibold text-white hover:bg-tealDark"
                                                    >
                                                        Complete
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCancelBooking(b.id)}
                                                        className="rounded-lg border border-coral/40 bg-coralLight px-3 py-1.5 font-semibold text-coral"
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
