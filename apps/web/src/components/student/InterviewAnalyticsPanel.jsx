import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, TrendingUp } from 'lucide-react';
import { api } from '../../lib/api';
import { downloadWithAuth } from '../../lib/exportClient';
import { ActionButton, Badge, Card, MetricGrid, ToastBanner } from '../UI';

export default function InterviewAnalyticsPanel() {
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api('/interview-analytics/summary');
            setSummary(res?.summary || null);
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

    if (loading) {
        return <Card><p className="text-sm text-muted">Loading interview performance analytics…</p></Card>;
    }

    const metrics = [
        { label: 'Completed Sessions', value: summary?.completedSessions ?? 0 },
        { label: 'Average Score', value: `${summary?.averageScore ?? 0}%` },
        { label: 'Answers Evaluated', value: summary?.totalAnswersEvaluated ?? 0 },
        { label: 'Recent Trend', value: `${(summary?.trendDelta ?? 0) >= 0 ? '+' : ''}${summary?.trendDelta ?? 0} pts` }
    ];

    return (
        <div className="space-y-5">
            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <MetricGrid items={metrics} columns={4} />

            <div className="grid gap-5 md:grid-cols-2">
                <Card>
                    <div className="flex items-center gap-2 mb-3">
                        <TrendingUp size={16} className="text-teal" />
                        <h3 className="text-base font-semibold text-ink">Score Progression & PDF Reports</h3>
                    </div>
                    {!summary?.trendSeries?.length ? (
                        <p className="text-xs text-muted">Complete a mock interview session to unlock score trends and PDF reports.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {summary.trendSeries.map((item) => (
                                <div key={item.sessionId} className="flex items-center justify-between gap-2 rounded-xl border border-border p-3 bg-paper/40">
                                    <div>
                                        <p className="text-xs font-semibold text-ink">{item.role}</p>
                                        <p className="text-[11px] text-muted">{item.mode} · {String(item.date || '').slice(0, 10)}</p>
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
                        <h3 className="text-base font-semibold text-ink">Recurring Strengths & Focus Areas</h3>
                    </div>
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
        </div>
    );
}
