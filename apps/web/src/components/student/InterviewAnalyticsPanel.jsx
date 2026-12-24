import { useCallback, useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Download, Sparkles, TrendingUp } from 'lucide-react';
import { api } from '../../lib/api';
import { downloadWithAuth } from '../../lib/exportClient';
import { ActionButton, Badge, Card, MetricGrid, ToastBanner } from '../UI';

export default function InterviewAnalyticsPanel() {
    const [summary, setSummary] = useState(null);
    const [remediationTasks, setRemediationTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [res, remRes] = await Promise.all([
                api('/interview-analytics/summary'),
                api('/interviews/remediation-tasks').catch(() => ({ tasks: [] }))
            ]);
            setSummary(res?.summary || null);
            setRemediationTasks(Array.isArray(remRes?.tasks) ? remRes.tasks : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not load interview analytics.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const downloadPdf = async (sessionId) => {
        try {
            await downloadWithAuth(
                `/interview-analytics/sessions/${sessionId}/report?format=pdf`,
                `skillbridge-interview-${sessionId.slice(0, 8)}.pdf`
            );
            setToast({ variant: 'success', message: 'Interview PDF report downloaded.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to download PDF report.' });
        }
    };

    const markTaskComplete = async (taskId) => {
        try {
            const res = await api(`/interviews/remediation-tasks/${taskId}`, {
                method: 'PATCH',
                body: { status: 'completed' }
            });
            setRemediationTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...res.task } : t)));
            await load();
            setToast({ variant: 'success', message: 'Remediation task completed.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to update task.' });
        }
    };

    if (loading) {
        return <Card><p className="text-sm text-muted">Loading interview performance analytics…</p></Card>;
    }

    const metrics = [
        { label: 'Completed Sessions', value: summary?.completedSessions ?? 0 },
        { label: 'Average Score', value: `${summary?.averageScore ?? 0}%` },
        { label: 'Completion Rate', value: `${summary?.completionRatePct ?? 0}%` },
        { label: 'Remediation Done', value: `${summary?.remediationCompletionRatePct ?? 0}%` }
    ];

    const categoryCards = [
        { label: 'DSA Performance', value: summary?.dsaPerformance },
        { label: 'System Design', value: summary?.systemDesignPerformance },
        { label: 'Behavioral', value: summary?.behavioralPerformance }
    ];

    return (
        <div className="space-y-5">
            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <MetricGrid items={metrics} columns={4} />

            {/* Category Breakdown */}
            <div className="grid gap-4 md:grid-cols-3">
                {categoryCards.map((c) => (
                    <Card key={c.label} className="space-y-2">
                        <div className="text-xs font-semibold uppercase tracking-wide text-muted">{c.label}</div>
                        <div className="mono text-2xl font-bold text-ink">{c.value != null ? `${c.value}%` : '—'}</div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div className="h-full rounded-full bg-teal" style={{ width: `${c.value != null ? Math.min(100, c.value) : 0}%` }} />
                        </div>
                    </Card>
                ))}
            </div>

            <div className="grid gap-5 md:grid-cols-2">
                <Card>
                    <div className="flex items-center gap-2 mb-3">
                        <TrendingUp size={16} className="text-teal" />
                        <h3 className="text-base font-semibold text-ink">Score Progression &amp; PDF Reports</h3>
                    </div>
                    {!summary?.trendSeries?.length ? (
                        <p className="text-xs text-muted">Complete a mock interview session to unlock score trends and PDF reports.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {summary.trendSeries.map((item) => (
                                <div key={item.sessionId} className="flex items-center justify-between gap-2 rounded-xl border border-border p-3 bg-paper/40">
                                    <div>
                                        <p className="text-xs font-semibold text-ink">{item.role}</p>
                                        <p className="text-[11px] text-muted">
                                            {item.mode} · {String(item.date || '').slice(0, 10)} · {item.isProctored ? 'Proctored' : 'AI-Assisted'}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Badge variant="default">{item.score}%</Badge>
                                        <ActionButton
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            icon={Download}
                                            onClick={() => downloadPdf(item.sessionId)}
                                        >
                                            PDF
                                        </ActionButton>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>

                <Card>
                    <div className="flex items-center gap-2 mb-3">
                        <BarChart3 size={16} className="text-teal" />
                        <h3 className="text-base font-semibold text-ink">Rubric Criterion Averages &amp; Focus Areas</h3>
                    </div>
                    {(summary?.rubricCriterionAverages || []).length > 0 ? (
                        <div className="space-y-2 mb-4">
                            {summary.rubricCriterionAverages.slice(0, 6).map((c) => (
                                <div key={c.key} className="text-xs space-y-1">
                                    <div className="flex justify-between">
                                        <span className="font-medium text-ink">{c.label}</span>
                                        <span className={`mono font-semibold ${c.averageScore < 60 ? 'text-coral' : 'text-tealDark'}`}>{c.averageScore}%</span>
                                    </div>
                                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                        <div className={`h-full rounded-full ${c.averageScore < 60 ? 'bg-coral' : 'bg-teal'}`} style={{ width: `${Math.min(100, c.averageScore)}%` }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : null}
                    <div className="space-y-3 text-xs">
                        <div>
                            <p className="font-semibold text-teal mb-1">Top Strengths</p>
                            <div className="flex flex-wrap gap-1.5">
                                {(summary?.topStrengths || []).length
                                    ? summary.topStrengths.map((s) => <Badge key={s.label} variant="default">{s.label} ({s.count})</Badge>)
                                    : <span className="text-muted">Recorded after your first evaluated responses.</span>}
                            </div>
                        </div>
                        <div>
                            <p className="font-semibold text-coral mb-1">Areas to Improve</p>
                            <div className="flex flex-wrap gap-1.5">
                                {(summary?.topWeaknesses || []).length
                                    ? summary.topWeaknesses.map((w) => <Badge key={w.label} variant="coral">{w.label} ({w.count})</Badge>)
                                    : <span className="text-muted">No recurring weaknesses recorded yet.</span>}
                            </div>
                        </div>
                    </div>
                </Card>
            </div>

            <Card className="space-y-3">
                <div className="flex items-center gap-2">
                    <Sparkles size={16} className="text-teal" />
                    <h3 className="text-base font-semibold text-ink">Roadmap Remediation Queue</h3>
                </div>
                {!remediationTasks.length ? (
                    <p className="text-xs text-muted">No remediation tasks assigned yet. Scoring below 60% on any rubric criterion generates a focused 60-minute exercise here.</p>
                ) : (
                    <div className="space-y-2">
                        {remediationTasks.slice(0, 6).map((task) => (
                            <div key={task.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs bg-paper/40">
                                <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <strong className="text-ink">{task.title}</strong>
                                        <Badge variant={task.priority === 'critical' || task.priority === 'high' ? 'coral' : 'amber'}>{task.priority}</Badge>
                                        <Badge variant={task.status === 'completed' ? 'default' : 'slate'}>{task.status}</Badge>
                                    </div>
                                    <p className="text-muted mt-0.5">{task.estimated_minutes || 60} min · {task.trigger_score != null ? `Triggered at ${Math.round(Number(task.trigger_score))}%` : 'Action item'}</p>
                                </div>
                                {task.status !== 'completed' && task.status !== 'dismissed' && (
                                    <ActionButton type="button" size="sm" variant="primary" icon={CheckCircle2} onClick={() => markTaskComplete(task.id)}>
                                        Complete
                                    </ActionButton>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </Card>
        </div>
    );
}
