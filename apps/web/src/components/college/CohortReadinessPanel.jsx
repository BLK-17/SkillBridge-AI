import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertTriangle,
    BarChart3,
    Calendar,
    CheckCircle2,
    Clock,
    Database,
    PlayCircle,
    RefreshCw,
    Search,
    ShieldAlert,
    Sparkles,
    TrendingUp,
    Users
} from 'lucide-react';
import { api } from '../../lib/api';
import { Badge, Card } from '../UI';
import { Tabs } from '../DesignSystem';

const SUB_TABS = [
    { key: 'readiness', label: 'Readiness & Heatmap' },
    { key: 'alerts', label: 'Drift Alerts' },
    { key: 'interventions', label: 'Interventions' },
    { key: 'audits', label: 'Audit Runs' }
];

const SEV_META = {
    critical: { variant: 'error', label: 'Critical Drift', bar: 'bg-coral' },
    moderate: { variant: 'amber', label: 'Moderate Drift', bar: 'bg-amber' },
    low: { variant: 'success', label: 'Low Drift', bar: 'bg-teal' },
    insufficient_data: { variant: 'slate', label: 'Insufficient Data', bar: 'bg-border' }
};

function fmtPct(v) {
    if (v === null || v === undefined || !Number.isFinite(Number(v))) return 'Insufficient data';
    return `${v}%`;
}

function fmtDate(v) {
    if (!v) return '—';
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

export default function CohortReadinessPanel() {
    const [tab, setTab] = useState('readiness');
    const [overview, setOverview] = useState(null);
    const [alerts, setAlerts] = useState([]);
    const [interventions, setInterventions] = useState([]);
    const [audits, setAudits] = useState([]);
    const [facultyMentors, setFacultyMentors] = useState([]);

    const [filters, setFilters] = useState({
        search: '',
        branch: '',
        cohortYear: '',
        targetRole: '',
        driveId: '',
        severity: ''
    });

    const [loading, setLoading] = useState(true);
    const [runningAudit, setRunningAudit] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    const [newIntervention, setNewIntervention] = useState({
        title: '',
        description: '',
        cohortBranch: '',
        cohortYear: '',
        targetRole: '',
        priority: 'high',
        expectedHours: '6'
    });
    const [assignSelections, setAssignSelections] = useState({});
    const [createTasksFlags, setCreateTasksFlags] = useState({});
    const [evidenceDrafts, setEvidenceDrafts] = useState({});

    const flash = (msg) => {
        setNotice(msg);
        setTimeout(() => setNotice(''), 4500);
    };

    const loadAll = useCallback(async () => {
        try {
            setLoading(true);
            setError('');
            const qs = new URLSearchParams();
            if (filters.branch) qs.set('branch', filters.branch);
            if (filters.cohortYear) qs.set('cohortYear', filters.cohortYear);
            if (filters.targetRole) qs.set('targetRole', filters.targetRole);
            if (filters.driveId) qs.set('driveId', filters.driveId);
            if (filters.severity) qs.set('severity', filters.severity);

            const [ovRes, alertRes, intRes, auditRes, facRes] = await Promise.all([
                api(`/college/me/cohort-readiness?${qs.toString()}`),
                api(`/college/me/drift-alerts${filters.severity ? `?severity=${encodeURIComponent(filters.severity)}` : ''}`),
                api('/college/me/interventions'),
                api('/college/me/cohort-audits'),
                api('/college/me/faculty-mentors').catch(() => ({ faculty: [] }))
            ]);
            setOverview(ovRes);
            setAlerts(alertRes.alerts || []);
            setInterventions(intRes.interventions || []);
            setAudits(auditRes.audits || []);
            setFacultyMentors(facRes.faculty || []);
        } catch (err) {
            setError(err?.message || 'Unable to load cohort readiness intelligence.');
        } finally {
            setLoading(false);
        }
    }, [filters.branch, filters.cohortYear, filters.targetRole, filters.driveId, filters.severity]);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const handleRunAudit = async () => {
        try {
            setRunningAudit(true);
            setError('');
            const res = await api('/college/me/cohort-audits', {
                method: 'POST',
                body: JSON.stringify({
                    branch: filters.branch || null,
                    cohortYear: filters.cohortYear ? Number(filters.cohortYear) : null,
                    targetRole: filters.targetRole || null,
                    driveId: filters.driveId || null,
                    forceRun: true
                })
            });
            flash(res.queued
                ? 'Cohort audit queued on BullMQ worker.'
                : `Audit complete: ${res.audit?.alerts_created ?? 0} alert(s) created, ${res.audit?.alerts_updated ?? 0} updated.`);
            loadAll();
        } catch (err) {
            setError(err?.message || 'Failed to run cohort readiness audit.');
        } finally {
            setRunningAudit(false);
        }
    };

    const handleAcknowledgeAlert = async (alertId) => {
        try {
            setError('');
            await api(`/college/me/drift-alerts/${alertId}/acknowledge`, {
                method: 'PATCH',
                body: JSON.stringify({ note: 'Acknowledged via Cohort Readiness Dashboard.' })
            });
            flash('Drift alert acknowledged.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to acknowledge drift alert.');
        }
    };

    const handleResolveAlert = async (alertId) => {
        try {
            setError('');
            await api(`/college/me/drift-alerts/${alertId}/resolve`, {
                method: 'PATCH',
                body: JSON.stringify({ note: 'Resolved after intervention review.' })
            });
            flash('Drift alert marked resolved.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to resolve drift alert.');
        }
    };

    const handleCreateIntervention = async (e) => {
        e.preventDefault();
        try {
            setError('');
            await api('/college/me/interventions', {
                method: 'POST',
                body: JSON.stringify({
                    ...newIntervention,
                    cohortYear: newIntervention.cohortYear ? Number(newIntervention.cohortYear) : null,
                    expectedHours: Number(newIntervention.expectedHours) || 6
                })
            });
            setNewIntervention({ title: '', description: '', cohortBranch: '', cohortYear: '', targetRole: '', priority: 'high', expectedHours: '6' });
            flash('Curriculum intervention created.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to create intervention.');
        }
    };

    const handleInterventionUpdate = async (id, payload, msg) => {
        try {
            setError('');
            await api(`/college/me/interventions/${id}`, {
                method: 'PATCH',
                body: JSON.stringify(payload)
            });
            flash(msg);
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to update intervention.');
        }
    };

    const handleAssignFaculty = async (interventionId) => {
        const facultyUserId = assignSelections[interventionId];
        if (!facultyUserId) {
            setError('Choose a faculty mentor before assigning.');
            return;
        }
        try {
            setError('');
            const res = await api(`/college/me/interventions/${interventionId}/assign`, {
                method: 'POST',
                body: JSON.stringify({
                    facultyUserId,
                    createRemediationTasks: Boolean(createTasksFlags[interventionId])
                })
            });
            flash(`Assigned to faculty mentor${res.remediationTasksCreated ? ` (${res.remediationTasksCreated} student task(s) created)` : ''}.`);
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to assign intervention.');
        }
    };

    const visibleCohorts = useMemo(() => {
        const list = overview?.cohorts || [];
        const q = filters.search.trim().toLowerCase();
        if (!q) return list;
        return list.filter((c) =>
            `${c.branch} ${c.cohortYear || ''} ${c.targetRole || ''}`.toLowerCase().includes(q)
        );
    }, [overview, filters.search]);

    const s = overview?.summary || {};
    const freshness = overview?.dataFreshness;

    return (
        <section className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-teal">Module 5 · Cohort Intelligence</p>
                    <h2 className="text-xl font-bold text-ink mt-0.5">Cohort Readiness &amp; Skill Drift Alerts</h2>
                    <p className="text-xs text-muted mt-1">
                        Verified assessment, Coding Arena, and interview evidence compared against real industry job postings and upcoming drives.
                        Self-reported skills are strictly excluded from verified mastery.
                    </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={loadAll}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-paper"
                    >
                        <RefreshCw size={14} /> Refresh
                    </button>
                    <button
                        type="button"
                        disabled={runningAudit}
                        onClick={handleRunAudit}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal px-3.5 py-2 text-xs font-semibold text-white hover:bg-tealDark disabled:opacity-50"
                    >
                        <PlayCircle size={14} /> {runningAudit ? 'Running audit...' : 'Run Cohort Audit'}
                    </button>
                </div>
            </div>

            {freshness && (
                <div className="rounded-xl border border-border bg-paper px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-ink font-medium">
                        <Database size={14} className="text-teal" />
                        Market Source Status: <Badge variant={freshness.status === 'fresh' ? 'success' : freshness.status === 'limited_demo' ? 'amber' : 'slate'}>{freshness.status.replace('_', ' ')}</Badge>
                    </span>
                    <span className="text-muted">{freshness.note}</span>
                </div>
            )}

            {error && (
                <div role="alert" className="rounded-xl border border-coral/40 bg-coralLight px-4 py-3 text-xs text-coral flex items-center justify-between gap-2">
                    <span>{error}</span>
                    <button type="button" onClick={() => setError('')} className="font-semibold underline">Dismiss</button>
                </div>
            )}

            {notice && (
                <div role="status" className="rounded-xl border border-teal/30 bg-tealLight px-4 py-3 text-xs text-tealDark">
                    {notice}
                </div>
            )}

            {/* KPI Grid */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                    { label: 'Students Analyzed', value: s.totalStudentsAnalyzed ?? 0, icon: Users, tone: 'text-teal bg-tealLight' },
                    { label: 'Cohorts Analyzed', value: s.totalCohortsAnalyzed ?? 0, icon: BarChart3, tone: 'text-ink bg-paper' },
                    { label: 'Overall Readiness', value: s.overallReadinessPct != null ? `${s.overallReadinessPct}%` : 'Insufficient', icon: TrendingUp, tone: 'text-teal bg-tealLight' },
                    { label: 'Low Drift', value: s.lowDriftCohorts ?? 0, icon: CheckCircle2, tone: 'text-teal bg-tealLight' },
                    { label: 'Moderate Drift', value: s.moderateDriftCohorts ?? 0, icon: AlertTriangle, tone: 'text-amber bg-amberLight' },
                    { label: 'Critical Drift', value: s.criticalDriftCohorts ?? 0, icon: ShieldAlert, tone: 'text-coral bg-coralLight' }
                ].map((k) => {
                    const Icon = k.icon;
                    return (
                        <Card key={k.label} className="flex items-start justify-between gap-2">
                            <div>
                                <p className="text-[11px] text-muted">{k.label}</p>
                                <p className="text-lg font-bold text-ink mt-0.5">{k.value}</p>
                            </div>
                            <span className={`p-2 rounded-lg shrink-0 ${k.tone}`}><Icon size={15} /></span>
                        </Card>
                    );
                })}
            </div>

            {/* Filters */}
            <Card className="grid grid-cols-1 md:grid-cols-6 gap-2.5 text-xs">
                <div className="md:col-span-2 relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-muted" />
                    <input
                        type="text"
                        aria-label="Search cohorts"
                        placeholder="Search branch, year, or role..."
                        value={filters.search}
                        onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                        className="w-full rounded-xl border border-border bg-white pl-8 pr-3 py-2"
                    />
                </div>
                <input
                    type="text"
                    aria-label="Filter by branch"
                    placeholder="Branch (e.g. CSE)"
                    value={filters.branch}
                    onChange={(e) => setFilters((f) => ({ ...f, branch: e.target.value }))}
                    className="rounded-xl border border-border bg-white px-3 py-2"
                />
                <input
                    type="text"
                    aria-label="Filter by target role"
                    placeholder="Target role"
                    value={filters.targetRole}
                    onChange={(e) => setFilters((f) => ({ ...f, targetRole: e.target.value }))}
                    className="rounded-xl border border-border bg-white px-3 py-2"
                />
                <select
                    aria-label="Filter by placement drive"
                    value={filters.driveId}
                    onChange={(e) => setFilters((f) => ({ ...f, driveId: e.target.value }))}
                    className="rounded-xl border border-border bg-white px-3 py-2"
                >
                    <option value="">All Upcoming Drives</option>
                    {(overview?.upcomingDrives || []).map((d) => (
                        <option key={d.id} value={d.id}>{d.company_name} — {d.role_title}</option>
                    ))}
                </select>
                <select
                    aria-label="Filter by drift severity"
                    value={filters.severity}
                    onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value }))}
                    className="rounded-xl border border-border bg-white px-3 py-2"
                >
                    <option value="">All Severities</option>
                    <option value="critical">Critical</option>
                    <option value="moderate">Moderate</option>
                    <option value="low">Low</option>
                    <option value="insufficient_data">Insufficient Data</option>
                </select>
            </Card>

            <Tabs items={SUB_TABS} activeKey={tab} onChange={setTab} ariaLabel="Cohort readiness sections" />

            {loading ? (
                <div className="h-44 rounded-2xl bg-paper animate-pulse border border-border" />
            ) : tab === 'readiness' ? (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Card>
                            <h3 className="text-sm font-bold text-ink mb-3">Skill Coverage Heatmap (Verified Mastery %)</h3>
                            {(overview?.skillCoverage || []).length === 0 ? (
                                <p className="text-xs text-muted py-6 text-center">No enrolled student cohorts with matched skill requirements yet.</p>
                            ) : (
                                <div className="space-y-2.5 text-xs">
                                    {overview.skillCoverage.slice(0, 12).map((sk) => {
                                        const pct = sk.coveragePct;
                                        const tone = pct == null ? 'bg-border' : pct >= 75 ? 'bg-teal' : pct >= 50 ? 'bg-amber' : 'bg-coral';
                                        return (
                                            <div key={sk.skillId} className="space-y-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-semibold text-ink">{sk.skillName} <span className="text-muted font-normal">({sk.tier})</span></span>
                                                    <span className="text-muted">
                                                        {sk.verifiedMasteryCount}/{sk.totalStudents} verified · <strong className="text-ink">{fmtPct(pct)}</strong>
                                                        {sk.insufficientEvidenceCount > 0 ? ` · ${sk.insufficientEvidenceCount} no evidence` : ''}
                                                    </span>
                                                </div>
                                                <div className="h-2.5 w-full rounded-full bg-paper overflow-hidden border border-border">
                                                    <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct != null ? Math.min(100, Math.max(2, pct)) : 0}%` }} />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </Card>

                        <Card>
                            <h3 className="text-sm font-bold text-ink mb-3">Role Readiness &amp; Emerging Industry Skills</h3>
                            {(overview?.roleReadiness || []).length === 0 ? (
                                <p className="text-xs text-muted py-6 text-center">No cohort target roles found yet.</p>
                            ) : (
                                <div className="space-y-3 text-xs">
                                    {overview.roleReadiness.map((r) => (
                                        <div key={r.role} className="rounded-xl border border-border bg-paper p-3 flex items-center justify-between gap-2">
                                            <div>
                                                <p className="font-bold text-ink">{r.role}</p>
                                                <p className="text-muted">{r.students} student(s) · {r.cohorts} cohort(s)</p>
                                            </div>
                                            <Badge variant={r.avgCoveragePct == null ? 'slate' : r.avgCoveragePct >= 75 ? 'success' : r.avgCoveragePct >= 50 ? 'amber' : 'coral'}>
                                                {fmtPct(r.avgCoveragePct)}
                                            </Badge>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {(overview?.emergingSkills || []).length > 0 && (
                                <div className="mt-4 pt-3 border-t border-border">
                                    <p className="text-[11px] font-bold uppercase text-muted mb-2 flex items-center gap-1">
                                        <Sparkles size={12} className="text-amber" /> Emerging Industry Skills
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {overview.emergingSkills.map((sItem) => (
                                            <Badge key={sItem.skillId} variant="amber">
                                                {sItem.skillName}{sItem.demandScore != null ? ` (${sItem.demandScore}%)` : ''}
                                            </Badge>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </Card>
                    </div>

                    <Card>
                        <h3 className="text-sm font-bold text-ink mb-3">Analyzed Cohorts ({visibleCohorts.length})</h3>
                        {visibleCohorts.length === 0 ? (
                            <p className="text-xs text-muted py-6 text-center">No enrolled student cohorts match your filters.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-border text-muted uppercase tracking-wider">
                                            <th className="py-2 pr-3">Cohort</th>
                                            <th className="py-2 pr-3">Target Role</th>
                                            <th className="py-2 pr-3">Students</th>
                                            <th className="py-2 pr-3">Coverage</th>
                                            <th className="py-2 pr-3">Drift Severity</th>
                                            <th className="py-2 pr-3">Lowest Verified Skills</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {visibleCohorts.map((c) => {
                                            const meta = SEV_META[c.overallSeverity] || SEV_META.insufficient_data;
                                            return (
                                                <tr key={c.cohortId}>
                                                    <td className="py-2.5 pr-3 font-semibold text-ink">{c.branch}{c.cohortYear ? ` · ${c.cohortYear}` : ''}</td>
                                                    <td className="py-2.5 pr-3 text-muted">{c.targetRole || 'General'}</td>
                                                    <td className="py-2.5 pr-3">{c.totalStudents}</td>
                                                    <td className="py-2.5 pr-3 font-semibold">{fmtPct(c.overallCoveragePct)}</td>
                                                    <td className="py-2.5 pr-3"><Badge variant={meta.variant}>{meta.label}</Badge></td>
                                                    <td className="py-2.5 pr-3">
                                                        {c.lowestSkills?.length ? c.lowestSkills.map((ls) => `${ls.skillName} (${ls.coveragePct}%)`).join(', ') : 'Insufficient evidence'}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </Card>
                </div>
            ) : tab === 'alerts' ? (
                <Card className="space-y-3">
                    <h3 className="text-sm font-bold text-ink">Drift Alerts ({alerts.length})</h3>
                    {alerts.length === 0 ? (
                        <p className="text-xs text-muted py-6 text-center">No persisted drift alerts yet. Run a cohort audit to evaluate batches against industry demand.</p>
                    ) : alerts.map((a) => {
                        const meta = SEV_META[a.severity] || SEV_META.insufficient_data;
                        return (
                            <div key={a.id} className="rounded-xl border border-border bg-paper p-3.5 text-xs space-y-2">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <p className="font-bold text-ink text-sm">{a.skill_name} — {a.cohort_branch}{a.cohort_year ? ` (${a.cohort_year})` : ''}</p>
                                        <p className="text-muted">Role: {a.target_role || 'General'} · Week: {String(a.snapshot_week).slice(0, 10)} · Window: {a.alert_window_type?.replace(/_/g, ' ')}</p>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        <Badge variant={meta.variant}>{meta.label}</Badge>
                                        <Badge variant={a.status === 'resolved' ? 'success' : a.status === 'acknowledged' ? 'teal' : 'amber'}>{a.status}</Badge>
                                    </div>
                                </div>
                                <p className="text-ink">{a.classification_reason || 'Cohort drift alert detected.'}</p>
                                <p className="text-muted">
                                    Verified mastery: <strong>{a.verified_mastery_count}/{a.students_analyzed}</strong> ({fmtPct(a.batch_proficiency_pct)}) · Missing: <strong>{fmtPct(a.missing_cohort_pct)}</strong> · Insufficient evidence: <strong>{a.insufficient_evidence_count}</strong>
                                </p>
                                <div className="flex items-center gap-2 pt-1">
                                    {['open', 'reopened'].includes(a.status) && (
                                        <button type="button" onClick={() => handleAcknowledgeAlert(a.id)} className="rounded-lg border border-teal/40 bg-tealLight px-2.5 py-1 font-semibold text-tealDark">Acknowledge</button>
                                    )}
                                    {a.status !== 'resolved' && (
                                        <button type="button" onClick={() => handleResolveAlert(a.id)} className="rounded-lg bg-teal px-2.5 py-1 font-semibold text-white hover:bg-tealDark">Resolve</button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </Card>
            ) : tab === 'interventions' ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <Card>
                        <h3 className="text-sm font-bold text-ink mb-3">Create Curriculum Intervention</h3>
                        <form onSubmit={handleCreateIntervention} className="space-y-2.5 text-xs">
                            <input required type="text" placeholder="Workshop or training title" value={newIntervention.title} onChange={(e) => setNewIntervention((f) => ({ ...f, title: e.target.value }))} className="w-full rounded-xl border border-border px-3 py-2" />
                            <textarea rows={2} placeholder="Scope & learning objectives..." value={newIntervention.description} onChange={(e) => setNewIntervention((f) => ({ ...f, description: e.target.value }))} className="w-full rounded-xl border border-border px-3 py-2" />
                            <div className="grid grid-cols-2 gap-2">
                                <input type="text" placeholder="Branch" value={newIntervention.cohortBranch} onChange={(e) => setNewIntervention((f) => ({ ...f, cohortBranch: e.target.value }))} className="rounded-xl border border-border px-3 py-2" />
                                <input type="number" placeholder="Cohort year" value={newIntervention.cohortYear} onChange={(e) => setNewIntervention((f) => ({ ...f, cohortYear: e.target.value }))} className="rounded-xl border border-border px-3 py-2" />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <select value={newIntervention.priority} onChange={(e) => setNewIntervention((f) => ({ ...f, priority: e.target.value }))} className="rounded-xl border border-border bg-white px-3 py-2">
                                    <option value="low">Low</option>
                                    <option value="medium">Medium</option>
                                    <option value="high">High</option>
                                    <option value="critical">Critical</option>
                                </select>
                                <input type="number" min="1" max="80" placeholder="Hours" value={newIntervention.expectedHours} onChange={(e) => setNewIntervention((f) => ({ ...f, expectedHours: e.target.value }))} className="rounded-xl border border-border px-3 py-2" />
                            </div>
                            <button type="submit" className="w-full rounded-xl bg-teal py-2 font-semibold text-white hover:bg-tealDark">Add Intervention</button>
                        </form>
                    </Card>

                    <Card className="lg:col-span-2 space-y-3">
                        <h3 className="text-sm font-bold text-ink">Curriculum Interventions ({interventions.length})</h3>
                        {interventions.length === 0 ? (
                            <p className="text-xs text-muted py-6 text-center">No interventions created yet.</p>
                        ) : interventions.map((iv) => (
                            <div key={iv.id} className="rounded-xl border border-border bg-paper p-3.5 text-xs space-y-2">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <p className="font-bold text-ink text-sm">{iv.title}</p>
                                        <p className="text-muted">{iv.cohort_branch || 'All'}{iv.cohort_year ? ` · ${iv.cohort_year}` : ''} · {iv.expected_hours || 6}h · Owner: {iv.owner_name || 'Unassigned'}</p>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        <Badge variant={iv.priority === 'critical' || iv.priority === 'high' ? 'coral' : 'slate'}>{iv.priority}</Badge>
                                        <Badge variant={iv.approval_status === 'approved' ? 'success' : iv.approval_status === 'rejected' ? 'error' : 'amber'}>{iv.approval_status}</Badge>
                                        <Badge variant="teal">{iv.status}</Badge>
                                    </div>
                                </div>
                                {iv.description && <p className="text-ink">{iv.description}</p>}
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                    {iv.approval_status === 'pending' && (
                                        <>
                                            <button type="button" onClick={() => handleInterventionUpdate(iv.id, { approvalStatus: 'approved', status: 'active' }, 'Intervention approved.')} className="rounded-lg bg-teal px-2.5 py-1 font-semibold text-white">Approve</button>
                                            <button type="button" onClick={() => handleInterventionUpdate(iv.id, { approvalStatus: 'rejected', status: 'dismissed' }, 'Intervention rejected.')} className="rounded-lg border border-coral/40 bg-coralLight px-2.5 py-1 font-semibold text-coral">Reject</button>
                                        </>
                                    )}
                                    {facultyMentors.length > 0 && iv.status !== 'completed' && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <select
                                                aria-label={`Assign faculty for ${iv.title}`}
                                                value={assignSelections[iv.id] || ''}
                                                onChange={(e) => setAssignSelections((m) => ({ ...m, [iv.id]: e.target.value }))}
                                                className="rounded-lg border border-border bg-white px-2 py-1"
                                            >
                                                <option value="">Assign faculty...</option>
                                                {facultyMentors.map((fm) => <option key={fm.id} value={fm.id}>{fm.name}</option>)}
                                            </select>
                                            <label className="inline-flex items-center gap-1 text-[11px] text-muted">
                                                <input type="checkbox" checked={Boolean(createTasksFlags[iv.id])} onChange={(e) => setCreateTasksFlags((m) => ({ ...m, [iv.id]: e.target.checked }))} />
                                                Create student tasks
                                            </label>
                                            <button type="button" onClick={() => handleAssignFaculty(iv.id)} className="rounded-lg border border-teal/40 bg-tealLight px-2.5 py-1 font-semibold text-tealDark">Assign</button>
                                        </div>
                                    )}
                                    {iv.status === 'active' && (
                                        <div className="flex flex-wrap items-center gap-1.5 w-full pt-1">
                                            <input
                                                type="text"
                                                placeholder="Attendance / deliverable evidence to mark completed..."
                                                value={evidenceDrafts[iv.id] || ''}
                                                onChange={(e) => setEvidenceDrafts((m) => ({ ...m, [iv.id]: e.target.value }))}
                                                className="flex-1 min-w-[200px] rounded-lg border border-border bg-white px-2.5 py-1"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => handleInterventionUpdate(iv.id, { status: 'completed', completionEvidence: evidenceDrafts[iv.id] }, 'Intervention completed with evidence.')}
                                                className="rounded-lg bg-teal px-2.5 py-1 font-semibold text-white"
                                            >
                                                Complete
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </Card>
                </div>
            ) : (
                <Card className="space-y-3">
                    <h3 className="text-sm font-bold text-ink flex items-center gap-2"><Calendar size={16} className="text-teal" /> Cohort Audit Run History ({audits.length})</h3>
                    {audits.length === 0 ? (
                        <p className="text-xs text-muted py-6 text-center">No cohort audits executed yet. Click &ldquo;Run Cohort Audit&rdquo; to evaluate cohorts now.</p>
                    ) : audits.map((run) => (
                        <div key={run.id} className="rounded-xl border border-border bg-paper p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="font-bold text-ink capitalize">{run.trigger_type.replace('_', ' ')} Audit — {run.cohort_branch || 'All Branches'}{run.cohort_year ? ` · ${run.cohort_year}` : ''}</p>
                                <p className="text-muted inline-flex items-center gap-1.5"><Clock size={12} /> {fmtDate(run.created_at)} · {run.students_analyzed} student(s), {run.alerts_created} created, {run.alerts_updated} updated</p>
                            </div>
                            <Badge variant={run.status === 'completed' ? 'success' : run.status === 'failed' ? 'error' : 'amber'}>{run.status}</Badge>
                        </div>
                    ))}
                </Card>
            )}
        </section>
    );
}
