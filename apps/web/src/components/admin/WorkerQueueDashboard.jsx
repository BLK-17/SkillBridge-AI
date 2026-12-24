import { useCallback, useEffect, useState } from 'react';
import {
    Activity,
    AlertOctagon,
    CheckCircle2,
    Database,
    Layers3,
    RefreshCw,
    RotateCcw,
    Server,
    Trash2
} from 'lucide-react';
import { api } from '../../lib/api';
import {
    ActionButton,
    Badge,
    Card,
    DataTable,
    Header,
    MetricGrid,
    Tabs,
    ToastBanner
} from '../UI';

const WORKER_BADGE = {
    online: 'success',
    degraded: 'amber',
    offline: 'coral'
};

const JOB_BADGE = {
    queued: 'slate',
    running: 'teal',
    retrying: 'amber',
    completed: 'success',
    failed: 'coral',
    dead_letter: 'error',
    cancelled: 'slate',
    abandoned: 'slate'
};

function formatAge(ms) {
    if (ms === null || ms === undefined) return 'never';
    const sec = Math.floor(Number(ms) / 1000);
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    return `${Math.floor(min / 60)}h ago`;
}

export default function WorkerQueueDashboard() {
    const [tab, setTab] = useState('queues');
    const [metrics, setMetrics] = useState(null);
    const [dlqItems, setDlqItems] = useState([]);
    const [allJobs, setAllJobs] = useState([]);
    const [dlqFilter, setDlqFilter] = useState('');
    const [search, setSearch] = useState('');
    const [adminNotes, setAdminNotes] = useState('');
    const [busyId, setBusyId] = useState(null);
    const [loading, setLoading] = useState(false);
    const [toast, setToast] = useState(null);

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const dlqQs = new URLSearchParams({ limit: '50' });
            if (dlqFilter) dlqQs.set('status', dlqFilter);
            const jobsQs = new URLSearchParams({ limit: '50' });
            if (search.trim()) jobsQs.set('search', search.trim());

            const [mRes, dRes, jRes] = await Promise.all([
                api('/jobs-queue/admin/metrics'),
                api(`/jobs-queue/admin/dead-letter?${dlqQs.toString()}`),
                api(`/jobs-queue?${jobsQs.toString()}`)
            ]);
            setMetrics(mRes || null);
            setDlqItems(Array.isArray(dRes?.items) ? dRes.items : []);
            setAllJobs(Array.isArray(jRes?.items) ? jRes.items : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load queue metrics.' });
        } finally {
            setLoading(false);
        }
    }, [dlqFilter, search]);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const requeue = async (jobId) => {
        setBusyId(jobId);
        try {
            await api(`/jobs-queue/admin/dead-letter/${jobId}/requeue`, {
                method: 'POST',
                body: {
                    notes: adminNotes.trim() || 'Requeued from Admin Workers & Queues console',
                    idempotencyKey: `admin-requeue-${jobId}-${Date.now()}`
                }
            });
            setAdminNotes('');
            setToast({ variant: 'success', message: 'Linked retry job queued and audited.' });
            await loadAll();
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Requeue failed.' });
        } finally {
            setBusyId(null);
        }
    };

    const abandon = async (jobId) => {
        setBusyId(jobId);
        try {
            await api(`/jobs-queue/admin/dead-letter/${jobId}/abandon`, {
                method: 'POST',
                body: { notes: adminNotes.trim() || 'Abandoned after administrator review' }
            });
            setAdminNotes('');
            setToast({ variant: 'success', message: 'Job marked abandoned with audit record.' });
            await loadAll();
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Abandon failed.' });
        } finally {
            setBusyId(null);
        }
    };

    const workerSummary = metrics?.workers || { onlineCount: 0, degradedCount: 0, offlineCount: 0, staleCount: 0, items: [] };
    const bullStats = metrics?.bullmq?.throughput24h || { completed: 0, failed: 0, failureRatePct: 0, avgDurationMs: null, deadLetterTotal: 0 };
    const codingCounts = metrics?.codingJudgePg?.counts || {};
    const liveRedis = metrics?.bullmq?.live || {};

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Module 8 · Async Operations"
                title="Workers, Queues & Dead-Letter Recovery"
                description="Monitor live Redis/BullMQ queues, the separate PostgreSQL Coding Judge queue, worker heartbeats, and audited dead-letter recovery."
            >
                <ActionButton type="button" variant="outline" onClick={loadAll} disabled={loading}>
                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
                </ActionButton>
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <MetricGrid
                columns={4}
                items={[
                    { label: 'Online Workers', value: workerSummary.onlineCount ?? 0, icon: Server },
                    { label: 'Stale / Offline Workers', value: (workerSummary.degradedCount ?? 0) + (workerSummary.offlineCount ?? 0), icon: Activity },
                    { label: 'BullMQ Failure Rate (24h)', value: `${bullStats.failureRatePct ?? 0}%`, icon: AlertOctagon },
                    { label: 'Dead-Letter Jobs', value: bullStats.deadLetterTotal ?? 0, icon: Layers3 }
                ]}
            />

            <Tabs
                activeKey={tab}
                onChange={setTab}
                items={[
                    { key: 'queues', label: 'Queue Health', icon: Database },
                    { key: 'workers', label: `Workers (${workerSummary.items?.length || 0})`, icon: Server },
                    { key: 'dlq', label: `Dead-Letter (${dlqItems.length})`, icon: AlertOctagon },
                    { key: 'jobs', label: `All Jobs (${allJobs.length})`, icon: Activity }
                ]}
            />

            {tab === 'queues' && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Card className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-base font-semibold text-ink">Redis + BullMQ Queues</h3>
                                <p className="text-xs text-muted">General-purpose async AI, email, webhook, cohort & maintenance jobs</p>
                            </div>
                            <Badge variant={liveRedis?.ok ? 'success' : 'coral'}>
                                {liveRedis?.ok ? 'Redis Healthy' : (liveRedis?.backend ? `${liveRedis.backend} mode` : 'Unavailable')}
                            </Badge>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="rounded-xl bg-paper p-3">
                                <p className="text-lg font-bold text-ink">{bullStats.completed}</p>
                                <p className="text-[11px] text-muted">Completed (24h)</p>
                            </div>
                            <div className="rounded-xl bg-coralLight/40 p-3">
                                <p className="text-lg font-bold text-coral">{bullStats.failed}</p>
                                <p className="text-[11px] text-muted">Failed / DLQ (24h)</p>
                            </div>
                            <div className="rounded-xl bg-paper p-3">
                                <p className="text-lg font-bold text-ink">
                                    {bullStats.avgDurationMs !== null ? `${bullStats.avgDurationMs}ms` : '—'}
                                </p>
                                <p className="text-[11px] text-muted">Avg Duration</p>
                            </div>
                        </div>

                        {liveRedis?.queues && Object.keys(liveRedis.queues).length > 0 && (
                            <div className="space-y-2">
                                {Object.entries(liveRedis.queues).map(([qName, counts]) => (
                                    <div key={qName} className="rounded-xl border border-border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <span className="font-semibold text-ink">{qName}</span>
                                        {counts?.error ? (
                                            <Badge variant="coral">{counts.error}</Badge>
                                        ) : (
                                            <span className="text-muted">
                                                wait {counts.waiting ?? 0} · act {counts.active ?? 0} · delay {counts.delayed ?? 0} · fail {counts.failed ?? 0}
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}

                        <p className="text-[11px] text-muted">
                            Stale running leases detected: <strong className="text-ink">{metrics?.bullmq?.staleLeasesCount ?? 0}</strong>
                        </p>
                    </Card>

                    <Card className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-base font-semibold text-ink">Coding Arena Queue (PostgreSQL)</h3>
                                <p className="text-xs text-muted">Preserved durable `coding_judge_jobs` dispatcher — separate from BullMQ</p>
                            </div>
                            <Badge variant="teal">coding_judge_pg</Badge>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                            {[
                                ['Queued', codingCounts.queued ?? 0],
                                ['Processing', codingCounts.processing ?? 0],
                                ['Completed', codingCounts.completed ?? 0],
                                ['Failed', codingCounts.failed ?? 0],
                                ['Dead Letter', codingCounts.dead_letter ?? 0],
                                ['Cancelled', codingCounts.cancelled ?? 0]
                            ].map(([label, val]) => (
                                <div key={label} className="rounded-xl bg-paper p-3">
                                    <p className="text-lg font-bold text-ink">{val}</p>
                                    <p className="text-[11px] text-muted">{label}</p>
                                </div>
                            ))}
                        </div>

                        <p className="text-[11px] text-muted">
                            Coding Arena submissions retain strict isolated grading semantics and retry lineage inside Coding Arena.
                        </p>
                    </Card>
                </div>
            )}

            {tab === 'workers' && (
                <Card>
                    {!workerSummary.items?.length ? (
                        <div className="py-10 text-center space-y-1">
                            <CheckCircle2 size={22} className="mx-auto text-muted" />
                            <p className="text-sm font-medium text-ink">No worker heartbeats recorded yet</p>
                            <p className="text-xs text-muted">Start the BullMQ worker (`npm --workspace apps/api run worker`) to publish live liveness telemetry.</p>
                        </div>
                    ) : (
                        <DataTable
                            keyField="workerId"
                            rows={workerSummary.items}
                            columns={[
                                { key: 'workerId', label: 'Worker ID' },
                                {
                                    key: 'effectiveStatus',
                                    label: 'Status',
                                    render: (val, row) => (
                                        <div className="flex items-center gap-1.5">
                                            <Badge variant={WORKER_BADGE[val] || 'slate'}>{val}</Badge>
                                            {row.isStale && <Badge variant="amber">stale</Badge>}
                                        </div>
                                    )
                                },
                                {
                                    key: 'queues',
                                    label: 'Queues',
                                    render: (val) => (Array.isArray(val) && val.length ? val.join(', ') : '—')
                                },
                                { key: 'activeJobsCount', label: 'Active' },
                                { key: 'processedCount', label: 'Processed' },
                                { key: 'failedCount', label: 'Failed' },
                                {
                                    key: 'heartbeatAgeMs',
                                    label: 'Last Heartbeat',
                                    render: (val) => formatAge(val)
                                }
                            ]}
                        />
                    )}
                </Card>
            )}

            {tab === 'dlq' && (
                <Card className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <label htmlFor="dlq-status-filter" className="text-xs font-medium text-muted">Status:</label>
                            <select
                                id="dlq-status-filter"
                                value={dlqFilter}
                                onChange={(e) => setDlqFilter(e.target.value)}
                                className="rounded-lg border border-border px-2.5 py-1.5 text-xs bg-white"
                            >
                                <option value="">All Failed / DLQ / Abandoned</option>
                                <option value="dead_letter">Dead Letter</option>
                                <option value="failed">Failed</option>
                                <option value="abandoned">Abandoned</option>
                            </select>
                        </div>
                        <input
                            type="text"
                            value={adminNotes}
                            onChange={(e) => setAdminNotes(e.target.value)}
                            placeholder="Optional admin note for requeue/abandon audit…"
                            aria-label="Admin recovery note"
                            className="w-full sm:w-80 rounded-lg border border-border px-3 py-1.5 text-xs"
                        />
                    </div>

                    {!dlqItems.length ? (
                        <p className="text-xs text-muted py-8 text-center">No failed or dead-letter jobs match this filter.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {dlqItems.map((job) => (
                                <div key={job.id} className="rounded-xl border border-border p-3.5 space-y-2">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="text-sm font-semibold text-ink">{job.jobType}</span>
                                                <Badge variant={JOB_BADGE[job.status] || 'slate'}>{job.status}</Badge>
                                                {job.failureCategory && <Badge variant="amber">{job.failureCategory}</Badge>}
                                                <Badge variant="slate">{job.queueName}</Badge>
                                            </div>
                                            <p className="text-xs text-muted mt-0.5">
                                                Attempts: {job.attempts}/{job.maxAttempts} · Updated {formatAge(job.updatedAt ? Date.now() - Date.parse(job.updatedAt) : null)}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {job.canRetry && (
                                                <ActionButton
                                                    type="button"
                                                    size="sm"
                                                    variant="secondary"
                                                    disabled={busyId === job.id}
                                                    onClick={() => requeue(job.id)}
                                                >
                                                    <RotateCcw size={12} /> Requeue
                                                </ActionButton>
                                            )}
                                            {['dead_letter', 'failed', 'retrying'].includes(job.status) && (
                                                <ActionButton
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={busyId === job.id}
                                                    onClick={() => abandon(job.id)}
                                                >
                                                    <Trash2 size={12} /> Abandon
                                                </ActionButton>
                                            )}
                                        </div>
                                    </div>
                                    {job.errorMessage && (
                                        <p className="text-xs text-coral bg-coralLight/30 rounded-lg px-2.5 py-1.5 break-words">
                                            {job.errorMessage}
                                        </p>
                                    )}
                                    {job.adminNotes && (
                                        <p className="text-[11px] text-muted">
                                            Admin note: <span className="text-ink">{job.adminNotes}</span>
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            )}

            {tab === 'jobs' && (
                <Card className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search job type, queue, stage, or coding problem…"
                            aria-label="Search all jobs"
                            className="w-full sm:w-80 rounded-lg border border-border px-3 py-1.5 text-xs"
                        />
                    </div>
                    <DataTable
                        keyField="id"
                        rows={allJobs}
                        columns={[
                            { key: 'jobType', label: 'Job Type' },
                            {
                                key: 'sourceQueue',
                                label: 'Source',
                                render: (val) => <Badge variant={val === 'bullmq' ? 'teal' : 'slate'}>{val}</Badge>
                            },
                            {
                                key: 'status',
                                label: 'Status',
                                render: (val) => <Badge variant={JOB_BADGE[val] || 'slate'}>{val}</Badge>
                            },
                            {
                                key: 'progressPct',
                                label: 'Progress',
                                render: (val) => `${Math.round(val || 0)}%`
                            },
                            {
                                key: 'attempts',
                                label: 'Attempts',
                                render: (val, row) => `${val ?? 0}/${row.maxAttempts ?? 0}`
                            },
                            { key: 'currentStage', label: 'Stage', render: (val) => val || '—' }
                        ]}
                    />
                </Card>
            )}
        </div>
    );
}
