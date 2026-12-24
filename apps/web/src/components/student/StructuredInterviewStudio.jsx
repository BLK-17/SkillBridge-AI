import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    Clock3,
    Code2,
    Download,
    Layers,
    MessageSquare,
    Play,
    RotateCcw,
    ShieldAlert,
    Sparkles,
    Target,
    Trophy
} from 'lucide-react';
import { api } from '../../lib/api';
import { downloadWithAuth } from '../../lib/exportClient';
import {
    ActionButton,
    Badge,
    Card,
    EmptyState,
    FormField,
    SkeletonBlock,
    ToastBanner
} from '../UI';

const MODE_ICON = {
    DSA: Code2,
    'System Design': Layers,
    Behavioral: MessageSquare
};

const SYSTEM_DESIGN_TEMPLATE = `1. Requirements & Scale (QPS, storage, SLOs):
2. High-Level Architecture & Data Flow:
3. Database Schema & API Contracts:
4. Caching, Queues & Scaling Strategy:
5. Fault Tolerance & Security:
6. Key Tradeoffs Considered:`;

function formatClock(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds || 0));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    return hrs > 0
        ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function StructuredInterviewStudio({ defaultRole = 'Software Engineer' }) {
    const navigate = useNavigate();
    const [view, setView] = useState('setup'); // setup | active | report
    const [config, setConfig] = useState(null);
    const [sessions, setSessions] = useState([]);
    const [loadingConfig, setLoadingConfig] = useState(true);
    const [toast, setToast] = useState(null);

    // Setup state
    const [mode, setMode] = useState('DSA');
    const [targetRole, setTargetRole] = useState(defaultRole);
    const [difficulty, setDifficulty] = useState('Medium');
    const [experienceLevel, setExperienceLevel] = useState('Student');
    const [durationMinutes, setDurationMinutes] = useState(30);
    const [questionCount, setQuestionCount] = useState(3);
    const [preferredLanguage, setPreferredLanguage] = useState('javascript');
    const [starting, setStarting] = useState(false);

    // Active session state
    const [sessionData, setSessionData] = useState(null);
    const [clockOffsetMs, setClockOffsetMs] = useState(0);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [answerText, setAnswerText] = useState('');
    const [code, setCode] = useState('');
    const [codeLanguage, setCodeLanguage] = useState('javascript');
    const [timeComplexity, setTimeComplexity] = useState('');
    const [spaceComplexity, setSpaceComplexity] = useState('');
    const [judgeResult, setJudgeResult] = useState(null);
    const [runningCode, setRunningCode] = useState(false);
    const [submittingAnswer, setSubmittingAnswer] = useState(false);
    const [lastScorecard, setLastScorecard] = useState(null);
    const [finalizing, setFinalizing] = useState(false);
    const autoFinalizedRef = useRef(false);

    // Report state
    const [reportData, setReportData] = useState(null);
    const [remediationTasks, setRemediationTasks] = useState([]);

    const loadInitial = useCallback(async () => {
        setLoadingConfig(true);
        try {
            const [cfgRes, sessRes] = await Promise.all([
                api('/interviews/config'),
                api('/interviews/sessions?limit=15')
            ]);
            setConfig(cfgRes || null);
            setSessions(Array.isArray(sessRes?.sessions) ? sessRes.sessions : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load interview configuration.' });
        } finally {
            setLoadingConfig(false);
        }
    }, []);

    useEffect(() => {
        loadInitial();
    }, [loadInitial]);

    useEffect(() => {
        if (view !== 'active') return undefined;
        const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
        return () => window.clearInterval(interval);
    }, [view]);

    const remainingSeconds = useMemo(() => {
        const expiresAt = sessionData?.timer?.expiresAt;
        if (!expiresAt) return null;
        const diff = new Date(expiresAt).getTime() - (nowMs + clockOffsetMs);
        return Math.max(0, Math.floor(diff / 1000));
    }, [sessionData?.timer?.expiresAt, nowMs, clockOffsetMs]);

    const syncTimer = (timer) => {
        if (timer?.serverNow) {
            setClockOffsetMs(new Date(timer.serverNow).getTime() - Date.now());
        }
        setNowMs(Date.now());
    };

    const hydrateSession = (payload) => {
        setSessionData(payload);
        syncTimer(payload?.timer);
        setLastScorecard(null);
        setJudgeResult(null);
        setAnswerText('');
        setTimeComplexity('');
        setSpaceComplexity('');
        autoFinalizedRef.current = false;

        if (payload?.codingProblem) {
            const lang = payload.session?.preferred_language || preferredLanguage || 'javascript';
            setCodeLanguage(lang);
            const starter = payload.codingProblem.starter_code?.[lang]
                || payload.codingProblem.starter_code?.javascript
                || '';
            setCode(starter);
        } else {
            setCode('');
        }

        if (payload?.session?.status === 'completed' && payload?.session?.evaluation_report) {
            setReportData(payload.session.evaluation_report);
            setRemediationTasks(Array.isArray(payload.remediationTasks) ? payload.remediationTasks : []);
            setView('report');
        } else {
            setView('active');
        }
    };

    const handleStart = async () => {
        if (starting) return;
        setStarting(true);
        setToast(null);
        try {
            const res = await api('/interviews/sessions', {
                method: 'POST',
                body: {
                    mode,
                    targetRole,
                    difficulty,
                    experienceLevel,
                    durationMinutes,
                    questionCount,
                    preferredLanguage
                }
            });
            hydrateSession(res);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not start structured interview.' });
        } finally {
            setStarting(false);
        }
    };

    const handleResumeOrView = async (sessionId) => {
        try {
            const res = await api(`/interviews/sessions/${sessionId}`);
            hydrateSession(res);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load interview session.' });
        }
    };

    const handleCodeAction = async (submit) => {
        if (!sessionData?.session?.id || !sessionData?.codingProblem?.slug || runningCode) return;
        setRunningCode(true);
        setToast(null);
        try {
            const endpoint = `/interviews/sessions/${sessionData.session.id}/code/${submit ? 'submit' : 'run'}`;
            const res = await api(endpoint, {
                method: 'POST',
                body: {
                    slug: sessionData.codingProblem.slug,
                    language: codeLanguage,
                    code
                }
            });
            setJudgeResult(res?.submission || res);
            setToast({
                variant: (res?.submission?.verdict || res?.verdict) === 'accepted' ? 'success' : 'warning',
                message: submit
                    ? `Judge verdict: ${res?.submission?.verdict || res?.status || 'recorded'}`
                    : 'Public test run completed in isolated judge.'
            });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Code execution failed in isolated judge.' });
        } finally {
            setRunningCode(false);
        }
    };

    const handleFinalize = useCallback(async (reason = null) => {
        const sid = sessionData?.session?.id;
        if (!sid || finalizing) return;
        setFinalizing(true);
        try {
            const res = await api(`/interviews/sessions/${sid}/finalize`, {
                method: 'POST',
                body: reason ? { reason } : {}
            });
            setReportData(res?.report || null);
            setRemediationTasks(Array.isArray(res?.remediationTasks) ? res.remediationTasks : []);
            setView('report');
            loadInitial();
            setToast({
                variant: 'success',
                message: res?.remediation?.createdTasks?.length
                    ? `Interview evaluated! ${res.remediation.createdTasks.length} targeted 60-minute remediation task(s) added.`
                    : 'Interview evaluated and saved.'
            });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not finalize interview.' });
        } finally {
            setFinalizing(false);
        }
    }, [sessionData?.session?.id, finalizing, loadInitial]);

    // Server-authoritative timeout auto-finalize
    useEffect(() => {
        if (view === 'active' && remainingSeconds === 0 && sessionData?.session?.id && !autoFinalizedRef.current && !finalizing) {
            autoFinalizedRef.current = true;
            setToast({ variant: 'warning', message: 'Time limit reached. Finalizing recorded answers safely…' });
            handleFinalize('TIME_LIMIT');
        }
    }, [view, remainingSeconds, sessionData?.session?.id, finalizing, handleFinalize]);

    const handleSubmitAnswer = async () => {
        const sid = sessionData?.session?.id;
        const qid = sessionData?.currentQuestion?.id;
        if (!sid || !qid || submittingAnswer) return;
        if (!answerText.trim() && !code.trim()) {
            setToast({ variant: 'warning', message: 'Enter an explanation or code solution before submitting.' });
            return;
        }
        setSubmittingAnswer(true);
        setToast(null);
        try {
            const res = await api(`/interviews/sessions/${sid}/answer`, {
                method: 'POST',
                body: {
                    questionId: qid,
                    answerText: answerText.trim(),
                    codeSubmission: sessionData.session.interview_type === 'DSA' ? code : null,
                    codeLanguage: sessionData.session.interview_type === 'DSA' ? codeLanguage : null,
                    codingSubmissionId: judgeResult?.id || null,
                    timeComplexity: timeComplexity.trim() || null,
                    spaceComplexity: spaceComplexity.trim() || null
                }
            });
            setLastScorecard(res?.rubricScorecard || null);
            const nextQ = res?.nextQuestion || null;
            setSessionData((prev) => ({
                ...prev,
                currentQuestion: nextQ,
                questions: nextQ ? [...(prev?.questions || []), nextQ] : (prev?.questions || []),
                responses: [...(prev?.responses || []), res?.response].filter(Boolean)
            }));
            setAnswerText('');
            setTimeComplexity('');
            setSpaceComplexity('');
            if (res?.isReadyForFinalize) {
                setToast({ variant: 'info', message: 'All questions answered! Click "Finalize & View Rubric Report" to generate remediation tasks.' });
            }
        } catch (err) {
            if (err?.code === 'INTERVIEW_TIME_EXPIRED') {
                await handleFinalize('TIME_LIMIT');
            } else {
                setToast({ variant: 'error', message: err?.message || 'Unable to save answer.' });
            }
        } finally {
            setSubmittingAnswer(false);
        }
    };

    const handleTaskStatus = async (taskId, nextStatus) => {
        try {
            const res = await api(`/interviews/remediation-tasks/${taskId}`, {
                method: 'PATCH',
                body: { status: nextStatus }
            });
            setRemediationTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...res.task } : t)));
            setToast({ variant: 'success', message: `Remediation task marked ${nextStatus.replace('_', ' ')}.` });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not update remediation task.' });
        }
    };

    const handleDownloadPdf = async (sessionId) => {
        try {
            await downloadWithAuth(
                `/interview-analytics/sessions/${sessionId}/report?format=pdf`,
                `skillbridge-interview-${sessionId.slice(0, 8)}.pdf`
            );
            setToast({ variant: 'success', message: 'Interview PDF report downloaded.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to export PDF.' });
        }
    };

    const activeRubricPreview = useMemo(() => {
        const list = config?.rubrics || [];
        return list.find((r) => String(r.interview_type).toLowerCase() === mode.toLowerCase())?.criteria || [];
    }, [config?.rubrics, mode]);

    if (loadingConfig) {
        return <Card><SkeletonBlock lines={5} /></Card>;
    }

    if (view === 'report' && reportData) {
        const rb = reportData.rubricBreakdown || {};
        const criteria = Array.isArray(rb.criteria) ? rb.criteria : [];
        const activeSid = reportData.sessionId || sessionData?.session?.id;

        return (
            <div className="space-y-5">
                {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

                <Card className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="slate">AI-Assisted Practice · Not Proctored</Badge>
                                <Badge variant={reportData.generationSource === 'ai' ? 'default' : 'amber'}>
                                    {reportData.generationSource === 'ai' ? 'AI Evaluated' : 'Heuristic Fallback'}
                                </Badge>
                            </div>
                            <h2 className="text-xl font-semibold text-ink">Weighted Rubric Evaluation Report</h2>
                            <p className="text-sm text-muted max-w-2xl">{reportData.feedbackSummary}</p>
                        </div>
                        <div className="text-right">
                            <div className="flex items-center gap-2 justify-end text-teal">
                                <Trophy size={22} />
                                <span className="mono text-4xl font-bold text-ink">{reportData.overallScore ?? '—'}</span>
                                <span className="text-muted text-sm">/100</span>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2 justify-end">
                                {activeSid && (
                                    <ActionButton type="button" size="sm" variant="outline" icon={Download} onClick={() => handleDownloadPdf(activeSid)}>
                                        Export PDF
                                    </ActionButton>
                                )}
                                <ActionButton type="button" size="sm" variant="primary" icon={RotateCcw} onClick={() => setView('setup')}>
                                    New Session
                                </ActionButton>
                            </div>
                        </div>
                    </div>
                    <p className="flex items-start gap-2 rounded-xl border border-amber/25 bg-amberLight px-3 py-2 text-xs text-ink">
                        <ShieldAlert size={15} className="text-amber shrink-0 mt-0.5" />
                        <span>{reportData.scoreDisclaimer || rb.confidenceNote}</span>
                    </p>
                </Card>

                {/* Weighted Rubric Breakdown */}
                <Card className="space-y-3">
                    <h3 className="text-base font-semibold text-ink flex items-center gap-2">
                        <Target size={16} className="text-teal" /> Criterion-by-Criterion Rubric Scorecard
                    </h3>
                    {!criteria.length ? (
                        <p className="text-xs text-muted">No criterion breakdown recorded for this session.</p>
                    ) : (
                        <div className="space-y-3">
                            {criteria.map((c) => {
                                const sc = Math.round(Number(c.score || 0));
                                const weak = sc < (reportData.remediationThresholdPct || 60);
                                return (
                                    <div key={c.key} className="rounded-xl border border-border p-3 space-y-1.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <span className="font-semibold text-ink">
                                                {c.label} <span className="text-muted font-normal">({c.weight}% weight)</span>
                                                {c.anchoredByJudge && <Badge variant="default" className="ml-2">Judge Verified</Badge>}
                                            </span>
                                            <span className={`mono font-semibold ${weak ? 'text-coral' : sc >= 75 ? 'text-tealDark' : 'text-ink'}`}>
                                                {sc}% (+{c.weightedContribution} pts)
                                            </span>
                                        </div>
                                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                                            <div
                                                className={`h-full rounded-full ${weak ? 'bg-coral' : sc >= 75 ? 'bg-teal' : 'bg-amber'}`}
                                                style={{ width: `${Math.min(100, Math.max(0, sc))}%` }}
                                            />
                                        </div>
                                        <p className="text-xs text-muted">{c.explanation}</p>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Card>

                {/* Direct Roadmap Remediation Loop */}
                <Card className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-base font-semibold text-ink flex items-center gap-2">
                            <Sparkles size={16} className="text-teal" /> Targeted Roadmap Remediation Queue (60-min drills)
                        </h3>
                        <ActionButton type="button" size="sm" variant="outline" icon={ArrowRight} onClick={() => navigate('/student/learn')}>
                            Open Roadmap
                        </ActionButton>
                    </div>
                    {!remediationTasks.length ? (
                        <p className="text-xs text-muted">No active remediation exercises were triggered (all evaluated criteria met the threshold or duplicate active tasks already exist).</p>
                    ) : (
                        <div className="space-y-2.5">
                            {remediationTasks.map((task) => (
                                <div key={task.id} className="rounded-xl border border-border bg-paper/40 p-3 flex flex-wrap items-start justify-between gap-3">
                                    <div className="space-y-1 max-w-2xl">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <strong className="text-sm text-ink">{task.title}</strong>
                                            <Badge variant={task.priority === 'critical' || task.priority === 'high' ? 'coral' : 'amber'}>{task.priority}</Badge>
                                            <Badge variant={task.status === 'completed' ? 'default' : 'slate'}>{task.status}</Badge>
                                            <span className="text-[11px] text-muted">{task.estimated_minutes || 60} min</span>
                                        </div>
                                        <p className="text-xs text-muted whitespace-pre-wrap">{task.description}</p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {task.status === 'pending' && (
                                            <ActionButton type="button" size="sm" variant="outline" onClick={() => handleTaskStatus(task.id, 'in_progress')}>
                                                Start
                                            </ActionButton>
                                        )}
                                        {task.status !== 'completed' && task.status !== 'dismissed' && (
                                            <ActionButton type="button" size="sm" variant="primary" icon={CheckCircle2} onClick={() => handleTaskStatus(task.id, 'completed')}>
                                                Mark Complete
                                            </ActionButton>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            </div>
        );
    }

    if (view === 'active' && sessionData) {
        const s = sessionData.session;
        const curQ = sessionData.currentQuestion;
        const isDsa = s.interview_type === 'DSA';
        const isSd = s.interview_type === 'System Design';
        const isBeh = s.interview_type === 'Behavioral';
        const totalQ = Number(s.target_question_count || 3);
        const answeredCount = Array.isArray(sessionData.responses) ? sessionData.responses.length : 0;
        const urgent = remainingSeconds !== null && remainingSeconds <= 180;

        return (
            <div className="space-y-4">
                {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

                <Card className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="default">{s.interview_type}</Badge>
                            <Badge variant="slate">{s.difficulty}</Badge>
                            <Badge variant="slate">AI-Assisted · Not Proctored</Badge>
                        </div>
                        <h2 className="text-base font-semibold text-ink mt-1">{s.target_role} · Question {Math.min(totalQ, answeredCount + 1)} of {totalQ}</h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <div className={`mono inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${urgent ? 'border-coral/30 bg-coralLight text-coral' : 'border-border bg-paper text-ink'}`}>
                            <Clock3 size={13} /> {remainingSeconds !== null ? `${formatClock(remainingSeconds)} left` : 'Syncing…'}
                        </div>
                        <ActionButton type="button" size="sm" variant="primary" loading={finalizing} onClick={() => handleFinalize(null)}>
                            Finalize &amp; View Rubric Report
                        </ActionButton>
                    </div>
                </Card>

                {lastScorecard && (
                    <Card className="border-teal/30 bg-tealLight/50 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                            <strong className="text-tealDark">Previous Answer Rubric Score</strong>
                            <span className="mono font-semibold text-tealDark">{lastScorecard.overallScore}/100</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {(lastScorecard.criteria || []).map((c) => (
                                <Badge key={c.key} variant={c.score < 60 ? 'coral' : 'default'}>
                                    {c.label}: {Math.round(c.score)}%
                                </Badge>
                            ))}
                        </div>
                    </Card>
                )}

                {!curQ ? (
                    <Card className="text-center space-y-3 py-8">
                        <CheckCircle2 size={32} className="text-teal mx-auto" />
                        <h3 className="text-lg font-semibold text-ink">All {totalQ} interview responses recorded</h3>
                        <p className="text-sm text-muted">Finalize now to compute your weighted rubric breakdown and generate targeted 60-minute roadmap remediation tasks.</p>
                        <ActionButton type="button" variant="primary" loading={finalizing} onClick={() => handleFinalize(null)}>
                            Generate Final Rubric Report
                        </ActionButton>
                    </Card>
                ) : (
                    <div className="grid gap-4 lg:grid-cols-2">
                        <Card className="space-y-4">
                            <div>
                                <span className="text-[11px] font-bold uppercase tracking-wider text-teal">{curQ.topic || curQ.question_type}</span>
                                <h3 className="text-base font-semibold text-ink mt-1 whitespace-pre-wrap">{curQ.question_text}</h3>
                            </div>

                            {isDsa && sessionData.codingProblem && (
                                <div className="space-y-2 rounded-xl border border-border bg-paper/50 p-3 text-xs">
                                    <div className="font-semibold text-ink">Public Test Cases ({sessionData.codingProblem.test_cases?.length || 0})</div>
                                    {(sessionData.codingProblem.test_cases || []).slice(0, 3).map((tc, idx) => (
                                        <pre key={idx} className="overflow-x-auto rounded-lg bg-white border border-border p-2 font-mono text-[11px]">
                                            {`Input: ${JSON.stringify(tc.input)}\nExpected: ${JSON.stringify(tc.expected ?? tc.output)}`}
                                        </pre>
                                    ))}
                                </div>
                            )}

                            {isBeh && (
                                <div className="rounded-xl border border-teal/25 bg-tealLight/60 p-3 text-xs space-y-1">
                                    <strong className="text-tealDark">STAR Response Guide</strong>
                                    <p className="text-ink-soft"><strong>S</strong>ituation — Brief context. <strong>T</strong>ask — Your specific goal. <strong>A</strong>ction — Steps you personally took. <strong>R</strong>esult — Measurable outcome &amp; lesson.</p>
                                </div>
                            )}

                            {isSd && (
                                <div className="flex items-center justify-between rounded-xl border border-teal/25 bg-tealLight/60 p-3 text-xs">
                                    <span className="text-tealDark font-medium">Use a structured architecture &amp; tradeoffs outline</span>
                                    <button
                                        type="button"
                                        className="underline font-semibold text-tealDark"
                                        onClick={() => setAnswerText((prev) => (prev.trim() ? prev : SYSTEM_DESIGN_TEMPLATE))}
                                    >
                                        Insert Template
                                    </button>
                                </div>
                            )}

                            <FormField id="studio-answer" label={isDsa ? 'Approach & Complexity Explanation' : isSd ? 'Architecture & Tradeoffs Explanation' : 'Your STAR Response'}>
                                <textarea
                                    id="studio-answer"
                                    rows={isDsa ? 5 : 8}
                                    value={answerText}
                                    onChange={(e) => setAnswerText(e.target.value)}
                                    maxLength={12000}
                                    placeholder={isSd ? 'Outline requirements, components, DB/API contracts, caching, failure modes, and tradeoffs…' : isBeh ? 'Describe the situation, your task, the actions you personally took, and the measurable result…' : 'Explain your algorithm, edge cases, and why you chose this approach…'}
                                    className="w-full rounded-xl border border-border bg-white p-3 text-sm"
                                />
                            </FormField>

                            {isDsa && (
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <FormField id="studio-time-c" label="Time Complexity">
                                        <input id="studio-time-c" value={timeComplexity} onChange={(e) => setTimeComplexity(e.target.value)} placeholder="e.g. O(n)" className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                                    </FormField>
                                    <FormField id="studio-space-c" label="Space Complexity">
                                        <input id="studio-space-c" value={spaceComplexity} onChange={(e) => setSpaceComplexity(e.target.value)} placeholder="e.g. O(n)" className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                                    </FormField>
                                </div>
                            )}

                            <ActionButton type="button" variant="primary" loading={submittingAnswer} onClick={handleSubmitAnswer}>
                                Submit Answer &amp; Evaluate Rubric
                            </ActionButton>
                        </Card>

                        {isDsa && sessionData.codingProblem ? (
                            <Card className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <strong className="text-sm text-ink flex items-center gap-1.5">
                                        <Code2 size={15} className="text-teal" /> Isolated Coding Judge Editor
                                    </strong>
                                    <select
                                        aria-label="Coding language"
                                        value={codeLanguage}
                                        onChange={(e) => {
                                            const next = e.target.value;
                                            setCodeLanguage(next);
                                            const nextStarter = sessionData.codingProblem.starter_code?.[next];
                                            if (nextStarter) setCode(nextStarter);
                                        }}
                                        className="rounded-lg border border-border px-2 py-1 text-xs bg-white"
                                    >
                                        {(sessionData.codingProblem.languages || ['javascript', 'python']).map((lang) => (
                                            <option key={lang} value={lang}>{lang}</option>
                                        ))}
                                    </select>
                                </div>
                                <textarea
                                    aria-label="Code editor"
                                    rows={12}
                                    value={code}
                                    onChange={(e) => setCode(e.target.value)}
                                    spellCheck={false}
                                    className="w-full rounded-xl border border-border bg-ink text-white font-mono text-xs p-3"
                                />
                                <div className="flex flex-wrap gap-2">
                                    <ActionButton type="button" size="sm" variant="outline" loading={runningCode} onClick={() => handleCodeAction(false)}>
                                        Run Public Tests
                                    </ActionButton>
                                    <ActionButton type="button" size="sm" variant="primary" loading={runningCode} onClick={() => handleCodeAction(true)}>
                                        Submit to Isolated Judge
                                    </ActionButton>
                                </div>
                                {judgeResult && (
                                    <div role="status" className="rounded-xl border border-border bg-paper p-3 text-xs space-y-1">
                                        <div className="font-semibold text-ink">
                                            Verdict: {judgeResult.verdict || judgeResult.status}
                                            {judgeResult.total_count != null && ` · ${judgeResult.passed_count ?? 0}/${judgeResult.total_count} passed`}
                                            {judgeResult.runtime_ms != null && ` · ${judgeResult.runtime_ms}ms`}
                                        </div>
                                        <p className="text-muted">Executed inside the isolated Coding Arena judge (never inside the API process).</p>
                                    </div>
                                )}
                            </Card>
                        ) : (
                            <Card className="space-y-3">
                                <h4 className="text-sm font-semibold text-ink">Active Rubric Criteria ({sessionData.rubricTemplate?.version || 'v2'})</h4>
                                <div className="space-y-2 text-xs">
                                    {(sessionData.rubricTemplate?.criteria || []).map((c) => (
                                        <div key={c.key} className="rounded-lg border border-border p-2.5">
                                            <div className="flex justify-between font-semibold text-ink">
                                                <span>{c.label}</span>
                                                <span className="mono text-teal">{c.weight}%</span>
                                            </div>
                                            <p className="text-muted mt-0.5">{c.description}</p>
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}
                    </div>
                )}
            </div>
        );
    }

    const modes = config?.modes || [];
    const roles = config?.roles || [];
    const languages = config?.supportedLanguages || ['javascript', 'python'];

    return (
        <div className="space-y-6">
            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <div className="grid gap-4 md:grid-cols-3">
                {modes.map((m) => {
                    const Icon = MODE_ICON[m.id] || Target;
                    const selected = mode === m.id;
                    return (
                        <button
                            key={m.id}
                            type="button"
                            onClick={() => setMode(m.id)}
                            aria-pressed={selected}
                            className={`text-left rounded-2xl border p-4 transition-all ${selected ? 'border-teal bg-tealLight/65 shadow-sm' : 'border-border bg-white hover:border-teal/40'}`}
                        >
                            <div className="flex items-center gap-2 text-teal font-semibold text-sm">
                                <Icon size={18} />
                                <span>{m.shortLabel}</span>
                            </div>
                            <p className="text-xs text-muted mt-1.5">{m.description}</p>
                            <div className="flex flex-wrap gap-1 mt-3">
                                {(m.topics || []).slice(0, 4).map((t) => <Badge key={t} variant="slate">{t}</Badge>)}
                            </div>
                        </button>
                    );
                })}
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
                <Card className="lg:col-span-2 space-y-4">
                    <h3 className="text-base font-semibold text-ink">Configure Timed {mode} Simulation</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="rubric-role" label="Target Job Role">
                            <select id="rubric-role" value={targetRole} onChange={(e) => setTargetRole(e.target.value)} className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm">
                                {roles.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
                            </select>
                        </FormField>
                        <FormField id="rubric-exp" label="Experience Level">
                            <select id="rubric-exp" value={experienceLevel} onChange={(e) => setExperienceLevel(e.target.value)} className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm">
                                {(config?.experienceLevels || ['Student', 'Entry-level', 'Experienced']).map((lvl) => <option key={lvl} value={lvl}>{lvl}</option>)}
                            </select>
                        </FormField>
                        <FormField id="rubric-diff" label="Difficulty">
                            <select id="rubric-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm">
                                {(config?.difficulties || ['Easy', 'Medium', 'Hard']).map((d) => <option key={d} value={d}>{d}</option>)}
                            </select>
                        </FormField>
                        <FormField id="rubric-dur" label="Duration (Server Timer)">
                            <select id="rubric-dur" value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm">
                                {(config?.durationsMinutes || [15, 30, 45, 60]).map((d) => <option key={d} value={d}>{d} minutes</option>)}
                            </select>
                        </FormField>
                        <FormField id="rubric-count" label="Question Count">
                            <select id="rubric-count" value={questionCount} onChange={(e) => setQuestionCount(Number(e.target.value))} className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm">
                                {(config?.questionCounts || [3, 4, 5]).map((c) => <option key={c} value={c}>{c} questions</option>)}
                            </select>
                        </FormField>
                        {mode === 'DSA' && (
                            <FormField id="rubric-lang" label="Preferred Language">
                                <select id="rubric-lang" value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)} className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm">
                                    {languages.map((l) => <option key={l} value={l}>{l}</option>)}
                                </select>
                            </FormField>
                        )}
                    </div>
                    <p className="flex items-start gap-2 rounded-xl border border-border bg-paper/60 px-3 py-2 text-xs text-muted">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber" />
                        <span>AI-assisted practice interviews are clearly labeled as non-proctored estimates. Weak rubric areas below {config?.remediationThresholdPct || 60}% automatically create 60-minute roadmap remediation tasks.</span>
                    </p>
                    <ActionButton type="button" variant="primary" icon={Play} loading={starting} onClick={handleStart}>
                        Start Timed {mode} Interview
                    </ActionButton>
                </Card>

                <Card className="space-y-3">
                    <h4 className="text-sm font-semibold text-ink">{mode} Weighted Rubric Weights</h4>
                    <div className="space-y-2 text-xs">
                        {activeRubricPreview.map((c) => (
                            <div key={c.key} className="flex items-center justify-between border-b border-borderSoft pb-1.5">
                                <span className="text-ink-soft">{c.label}</span>
                                <span className="mono font-semibold text-teal">{c.weight}%</span>
                            </div>
                        ))}
                    </div>
                </Card>
            </div>

            <Card className="space-y-3">
                <h3 className="text-base font-semibold text-ink">Recent Structured &amp; Saved Sessions</h3>
                {!sessions.length ? (
                    <EmptyState icon={Target} title="No mock interviews yet" description="Start a DSA, System Design, or Behavioral simulation above to build your rubric history." compact />
                ) : (
                    <div className="space-y-2">
                        {sessions.map((item) => (
                            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs bg-paper/30">
                                <div>
                                    <strong className="text-sm text-ink">{item.target_role} — {item.interview_type}</strong>
                                    <div className="text-muted">
                                        {item.difficulty} · {item.duration_minutes || 30} min · {String(item.created_at || '').slice(0, 10)}
                                        {item.assessment_verification_level === 'ai_assisted' && ' · AI-Assisted'}
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    {item.overall_score != null && <Badge variant="default">{Math.round(Number(item.overall_score))}%</Badge>}
                                    <Badge variant={item.status === 'completed' ? 'default' : item.status === 'terminated' ? 'coral' : 'amber'}>{item.status}</Badge>
                                    <ActionButton type="button" size="sm" variant="outline" onClick={() => handleResumeOrView(item.id)}>
                                        {item.status === 'in_progress' ? 'Resume' : 'View Report'}
                                    </ActionButton>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>
        </div>
    );
}
