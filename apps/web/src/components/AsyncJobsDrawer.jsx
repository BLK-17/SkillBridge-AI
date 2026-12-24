import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Activity,
    AlertTriangle,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Clock,
    Loader2,
    RefreshCw,
    RotateCcw,
    Trash2,
    X,
    XCircle
} from 'lucide-react';
import { api, getToken, resolveApiUrl } from '../lib/api';
import { Badge } from './UI';

const STATUS_BADGE = {
    queued: 'slate',
    running: 'teal',
    retrying: 'amber',
    completed: 'success',
    failed: 'coral',
    dead_letter: 'error',
    cancelled: 'slate',
    abandoned: 'slate'
};

const SOURCE_LABEL = {
    bullmq: 'BullMQ',
    coding_judge_pg: 'Coding Judge'
};

function formatDuration(ms) {
    if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return null;
    const totalSec = Math.round(Number(ms) / 1000);
    if (totalSec < 60) return `${totalSec}s`;
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}m ${secs}s`;
}

function formatTimeAgo(iso) {
    if (!iso) return '—';
    const diffMs = Date.now() - Date.parse(iso);
    if (!Number.isFinite(diffMs) || diffMs < 0) return 'just now';
    const sec = Math.floor(diffMs / 1000);
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    return `${Math.floor(hr / 24)}d ago`;
}

export default function AsyncJobsDrawer() {
    const [open, setOpen] = useState(false);
    const [jobs, setJobs] = useState([]);
    const [summary, setSummary] = useState({ total: 0, queued: 0, running: 0, retrying: 0, completed: 0, failed: 0, deadLetter: 0 });
    const [sourceFilter, setSourceFilter] = useState('all');
    const [loading, setLoading] = useState(false);
    const [streamState, setStreamState] = useState('connecting'); // live | polling
    const [errorMsg, setErrorMsg] = useState('');
    const [actionId, setActionId] = useState(null);
    const [expandedId, setExpandedId] = useState(null);
    const [historyMap, setHistoryMap] = useState({});
    const [dismissedIds, setDismissedIds] = useState(() => new Set());
    const lastEventIdRef = useRef('');
    const panelRef = useRef(null);

    const loadJobs = useCallback(async ({ silent = false } = {}) => {
        if (!getToken()) return;
        if (!silent) setLoading(true);
        try {
            const qs = new URLSearchParams({ limit: '30', sourceQueue: sourceFilter });
            const res = await api(`/jobs-queue?${qs.toString()}`);
            setJobs(Array.isArray(res?.items) ? res.items : []);
            if (res?.summary) setSummary(res.summary);
            setErrorMsg('');
        } catch (err) {
            if (!silent) setErrorMsg(err?.message || 'Unable to load background jobs.');
        } finally {
            if (!silent) setLoading(false);
        }
    }, [sourceFilter]);

    useEffect(() => {
        loadJobs({ silent: true });
    }, [loadJobs]);

    // Real-time SSE over fetch() so JWT stays in Authorization header (never in URL query string),
    // with automatic polling fallback when streaming is unavailable.
    useEffect(() => {
        const token = getToken();
        if (!token) return undefined;

        let cancelled = false;
        let controller = new globalThis.AbortController();
        let fallbackTimer = null;

        const startPolling = () => {
            if (fallbackTimer || cancelled) return;
            setStreamState('polling');
            fallbackTimer = setInterval(() => {
                if (!cancelled) loadJobs({ silent: true });
            }, 15000);
        };

        const connectSse = async () => {
            try {
                const headers = { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' };
                if (lastEventIdRef.current) headers['Last-Event-ID'] = lastEventIdRef.current;

                const res = await fetch(`${resolveApiUrl()}/jobs-queue/events`, {
                    headers,
                    signal: controller.signal
                });
                if (!res.ok || !res.body) {
                    startPolling();
                    return;
                }
                if (cancelled) return;
                setStreamState('live');
                const reader = res.body.getReader();
                const decoder = new globalThis.TextDecoder();
                let buffer = '';

                while (!cancelled) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    buffer += decoder.decode(value, { stream: true });
                    const frames = buffer.split('\n\n');
                    buffer = frames.pop() || '';
                    for (const frame of frames) {
                        const lines = frame.split('\n');
                        let eventName = 'message';
                        let dataStr = '';
                        for (const line of lines) {
                            if (line.startsWith('id:')) lastEventIdRef.current = line.slice(3).trim();
                            else if (line.startsWith('event:')) eventName = line.slice(6).trim();
                            else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
                        }
                        if (eventName === 'job' && dataStr) {
                            try {
                                const payload = JSON.parse(dataStr);
                                if (payload?.job?.id) {
                                    loadJobs({ silent: true });
                                }
                            } catch { /* ignore malformed frame */ }
                        }
                    }
                }
                if (!cancelled) startPolling();
            } catch {
                if (!cancelled) startPolling();
            }
        };

        connectSse();

        return () => {
            cancelled = true;
            controller.abort();
            if (fallbackTimer) clearInterval(fallbackTimer);
        };
    }, [loadJobs]);

    useEffect(() => {
        if (!open) return undefined;
        loadJobs();
        const onKey = (e) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, loadJobs]);

    const visibleJobs = useMemo(
        () => jobs.filter((j) => !dismissedIds.has(j.id)),
        [jobs, dismissedIds]
    );

    const activeCount = Number(summary.running || 0) + Number(summary.queued || 0) + Number(summary.retrying || 0);
    const problemCount = Number(summary.failed || 0) + Number(summary.deadLetter || 0);

    const toggleHistory = async (jobId) => {
        if (expandedId === jobId) {
            setExpandedId(null);
            return;
        }
        setExpandedId(jobId);
        if (historyMap[jobId]) return;
        try {
            const res = await api(`/jobs-queue/${jobId}/history`);
            setHistoryMap((prev) => ({ ...prev, [jobId]: res }));
        } catch (err) {
            setHistoryMap((prev) => ({ ...prev, [jobId]: { error: err?.message || 'Unable to load history.' } }));
        }
    };

    const handleRetry = async (job) => {
        setActionId(job.id);
        setErrorMsg('');
        try {
            const idempotencyKey = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `ui-${Date.now()}`;
            await api(`/jobs-queue/${job.id}/retry`, {
                method: 'POST',
                body: { reason: 'User retry from Async Jobs drawer', idempotencyKey }
            });
            await loadJobs();
        } catch (err) {
            setErrorMsg(err?.message || 'Retry failed.');
        } finally {
            setActionId(null);
        }
    };

    const handleCancel = async (job) => {
        setActionId(job.id);
        setErrorMsg('');
        try {
            await api(`/jobs-queue/${job.id}/cancel`, { method: 'POST' });
            await loadJobs();
        } catch (err) {
            setErrorMsg(err?.message || 'Cancel failed.');
        } finally {
            setActionId(null);
        }
    };

    const dismissLocal = (jobId) => {
        setDismissedIds((prev) => {
            const next = new Set(prev);
            next.add(jobId);
            return next;
        });
    };

    return (
        <>
            <button
                type="button"
                aria-label={`Background jobs (${activeCount} active, ${problemCount} failed)`}
                onClick={() => setOpen(true)}
                className="relative inline-flex items-center justify-center rounded-xl border border-border bg-white/90 p-2 text-ink hover:border-teal transition-colors"
                title="Async Jobs & Background Processing"
            >
                {activeCount > 0 ? <Loader2 size={16} className="animate-spin text-teal" /> : <Activity size={16} />}
                {(activeCount > 0 || problemCount > 0) && (
                    <span
                        className={`absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                            problemCount > 0 ? 'bg-coral' : 'bg-teal'
                        }`}
                    >
                        {problemCount > 0 ? (problemCount > 9 ? '9+' : problemCount) : (activeCount > 9 ? '9+' : activeCount)}
                    </span>
                )}
            </button>

            {open && (
                <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Background jobs status">
                    <button
                        type="button"
                        aria-label="Close jobs drawer backdrop"
                        className="flex-1 bg-ink/30 backdrop-blur-[1px]"
                        onClick={() => setOpen(false)}
                    />
                    <aside
                        ref={panelRef}
                        className="w-full max-w-md bg-white border-l border-border shadow-2xl flex flex-col h-full"
                    >
                        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-paper/60">
                            <div>
                                <div className="flex items-center gap-2">
                                    <h2 className="text-sm font-semibold text-ink">Background Jobs</h2>
                                    <Badge variant={streamState === 'live' ? 'teal' : 'slate'}>
                                        {streamState === 'live' ? 'Live SSE' : 'Polling'}
                                    </Badge>
                                </div>
                                <p className="text-xs text-muted mt-0.5">
                                    Track BullMQ tasks and Coding Judge executions in real time.
                                </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => loadJobs()}
                                    aria-label="Refresh jobs"
                                    className="rounded-lg border border-border p-1.5 text-ink hover:bg-paper"
                                >
                                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setOpen(false)}
                                    aria-label="Close background jobs drawer"
                                    className="rounded-lg border border-border p-1.5 text-ink hover:bg-paper"
                                >
                                    <X size={15} />
                                </button>
                            </div>
                        </div>

                        <div className="px-5 py-3 border-b border-border space-y-2.5">
                            <div className="grid grid-cols-4 gap-2 text-center">
                                <div className="rounded-lg bg-paper p-2">
                                    <p className="text-sm font-bold text-ink">{summary.running || 0}</p>
                                    <p className="text-[10px] text-muted">Running</p>
                                </div>
                                <div className="rounded-lg bg-paper p-2">
                                    <p className="text-sm font-bold text-ink">{summary.queued || 0}</p>
                                    <p className="text-[10px] text-muted">Queued</p>
                                </div>
                                <div className="rounded-lg bg-tealLight/50 p-2">
                                    <p className="text-sm font-bold text-tealDark">{summary.completed || 0}</p>
                                    <p className="text-[10px] text-muted">Done</p>
                                </div>
                                <div className="rounded-lg bg-coralLight/50 p-2">
                                    <p className="text-sm font-bold text-coral">{problemCount}</p>
                                    <p className="text-[10px] text-muted">Issues</p>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                                {[
                                    ['all', 'All Sources'],
                                    ['bullmq', 'BullMQ'],
                                    ['coding_judge_pg', 'Coding Judge']
                                ].map(([key, label]) => (
                                    <button
                                        key={key}
                                        type="button"
                                        onClick={() => setSourceFilter(key)}
                                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition-colors ${
                                            sourceFilter === key
                                                ? 'bg-teal text-white border-teal'
                                                : 'bg-white text-muted border-border hover:border-teal'
                                        }`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {errorMsg && (
                            <div className="mx-5 mt-3 rounded-xl border border-coral/40 bg-coralLight/40 px-3 py-2 text-xs text-coral flex items-center gap-2" role="alert">
                                <AlertTriangle size={14} className="shrink-0" />
                                <span>{errorMsg}</span>
                            </div>
                        )}

                        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2.5">
                            {!loading && !visibleJobs.length && (
                                <div className="py-12 text-center space-y-1">
                                    <CheckCircle2 size={24} className="mx-auto text-teal/60" />
                                    <p className="text-xs font-medium text-ink">No background jobs to display</p>
                                    <p className="text-[11px] text-muted">
                                        Async tasks such as resume parsing, reports, cohort audits, and code grading appear here.
                                    </p>
                                </div>
                            )}

                            {visibleJobs.map((job) => {
                                const isExpanded = expandedId === job.id;
                                const hist = historyMap[job.id];
                                const duration = formatDuration(job.durationMs);
                                const isDismissible = ['completed', 'cancelled', 'abandoned'].includes(job.status);

                                return (
                                    <div key={job.id} className="rounded-xl border border-border bg-white p-3 space-y-2">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="text-xs font-semibold text-ink truncate">
                                                        {job.jobType.replaceAll('_', ' ')}
                                                    </span>
                                                    <Badge variant={STATUS_BADGE[job.status] || 'slate'}>
                                                        {job.status.replaceAll('_', ' ')}
                                                    </Badge>
                                                </div>
                                                <p className="text-[11px] text-muted mt-0.5 flex flex-wrap items-center gap-1.5">
                                                    <span>{SOURCE_LABEL[job.sourceQueue] || job.sourceQueue}</span>
                                                    <span>·</span>
                                                    <span className="inline-flex items-center gap-0.5">
                                                        <Clock size={10} /> {formatTimeAgo(job.createdAt)}
                                                    </span>
                                                    {duration && (
                                                        <>
                                                            <span>·</span>
                                                            <span>{duration}</span>
                                                        </>
                                                    )}
                                                </p>
                                            </div>
                                            {isDismissible && (
                                                <button
                                                    type="button"
                                                    onClick={() => dismissLocal(job.id)}
                                                    aria-label="Dismiss job from view"
                                                    title="Dismiss from drawer (does not delete record)"
                                                    className="text-muted hover:text-ink p-0.5"
                                                >
                                                    <Trash2 size={13} />
                                                </button>
                                            )}
                                        </div>

                                        {job.currentStage && (
                                            <p className="text-[11px] text-ink/80">{job.currentStage}</p>
                                        )}

                                        <div className="space-y-1">
                                            <div className="flex justify-between text-[10px] text-muted">
                                                <span>Progress</span>
                                                <span>{Math.round(job.progressPct || 0)}%</span>
                                            </div>
                                            <div
                                                className="h-1.5 w-full rounded-full bg-paper overflow-hidden"
                                                role="progressbar"
                                                aria-valuenow={Math.round(job.progressPct || 0)}
                                                aria-valuemin={0}
                                                aria-valuemax={100}
                                            >
                                                <div
                                                    className={`h-full transition-all duration-300 ${
                                                        job.status === 'failed' || job.status === 'dead_letter'
                                                            ? 'bg-coral'
                                                            : 'bg-teal'
                                                    }`}
                                                    style={{ width: `${Math.max(0, Math.min(100, job.progressPct || 0))}%` }}
                                                />
                                            </div>
                                        </div>

                                        {job.errorMessage && (
                                            <div className="rounded-lg bg-coralLight/40 border border-coral/30 px-2.5 py-1.5 text-[11px] text-coral space-y-0.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-semibold">Error</span>
                                                    {job.failureCategory && <Badge variant="coral">{job.failureCategory}</Badge>}
                                                </div>
                                                <p className="break-words">{job.errorMessage}</p>
                                                {job.nextRetryAt && (
                                                    <p className="text-[10px] text-muted">
                                                        Next retry scheduled: {new Date(job.nextRetryAt).toLocaleString()}
                                                    </p>
                                                )}
                                            </div>
                                        )}

                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                            <button
                                                type="button"
                                                onClick={() => toggleHistory(job.id)}
                                                className="inline-flex items-center gap-1 text-[11px] text-teal hover:underline"
                                            >
                                                {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                                Stage history ({job.steps?.length || 0})
                                            </button>
                                            <div className="flex items-center gap-1.5">
                                                {job.canRetry && (
                                                    <button
                                                        type="button"
                                                        disabled={actionId === job.id}
                                                        onClick={() => handleRetry(job)}
                                                        className="inline-flex items-center gap-1 rounded-lg border border-teal/40 bg-tealLight/40 px-2 py-1 text-[11px] font-medium text-tealDark hover:bg-tealLight disabled:opacity-50"
                                                    >
                                                        <RotateCcw size={11} /> Retry
                                                    </button>
                                                )}
                                                {job.canCancel && (
                                                    <button
                                                        type="button"
                                                        disabled={actionId === job.id}
                                                        onClick={() => handleCancel(job)}
                                                        className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-medium text-muted hover:text-coral hover:border-coral/40 disabled:opacity-50"
                                                    >
                                                        <XCircle size={11} /> Cancel
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {isExpanded && (
                                            <div className="rounded-lg bg-paper/70 border border-border p-2.5 space-y-1.5 text-[11px]">
                                                {hist?.error && <p className="text-coral">{hist.error}</p>}
                                                {!hist && <p className="text-muted">Loading timeline…</p>}
                                                {hist?.steps?.length > 0 && hist.steps.map((s, idx) => (
                                                    <div key={`${s.name}-${idx}`} className="flex items-start justify-between gap-2">
                                                        <div>
                                                            <span className="font-medium text-ink">{s.name}</span>
                                                            {s.message && <p className="text-[10px] text-muted">{s.message}</p>}
                                                        </div>
                                                        <span className="text-[10px] text-muted shrink-0">
                                                            {s.at ? new Date(s.at).toLocaleTimeString() : '—'}
                                                        </span>
                                                    </div>
                                                ))}
                                                {hist && (!hist.steps || !hist.steps.length) && !hist.error && (
                                                    <p className="text-muted">No granular stage steps recorded yet.</p>
                                                )}
                                                {hist?.attemptsChain?.length > 1 && (
                                                    <p className="pt-1 border-t border-border text-[10px] text-muted">
                                                        Retry lineage: {hist.attemptsChain.length} linked attempt(s) preserved.
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </aside>
                </div>
            )}
        </>
    );
}
