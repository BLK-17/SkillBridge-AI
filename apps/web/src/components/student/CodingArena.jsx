import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, Code2, FileText, History, Lock, Sparkles, Terminal, Trophy, Wand2 } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, DataTable, Header, Tabs, ToastBanner } from '../UI';
import CodeEditorPane from './CodeEditorPane';
import CodingContestsPanel from './CodingContestsPanel';
import CodingLeaderboard from './CodingLeaderboard';

const TERMINAL_STATUSES = new Set([
    'accepted',
    'wrong_answer',
    'compilation_error',
    'runtime_error',
    'time_limit_exceeded',
    'memory_limit_exceeded',
    'output_limit_exceeded',
    'presentation_error',
    'internal_judge_error',
    'infrastructure_unavailable',
    'cancelled'
]);

const VERDICT_LABELS = {
    queued: 'Queued...',
    processing: 'Processing...',
    compiling: 'Compiling...',
    running: 'Processing...',
    accepted: 'Accepted',
    wrong_answer: 'Wrong Answer',
    compilation_error: 'Compilation Error',
    runtime_error: 'Runtime Error',
    time_limit_exceeded: 'Time Limit Exceeded',
    memory_limit_exceeded: 'Memory Limit Exceeded',
    output_limit_exceeded: 'Output Limit Exceeded',
    presentation_error: 'Presentation Error',
    internal_judge_error: 'Internal Judge Error',
    infrastructure_unavailable: 'Compiler Unavailable',
    cancelled: 'Cancelled'
};

export default function CodingArena() {
    const [workspaceView, setWorkspaceView] = useState('arena');
    const [leftTab, setLeftTab] = useState('description');
    const [consoleTab, setConsoleTab] = useState('testcase');
    const [selectedCaseIdx, setSelectedCaseIdx] = useState(0);
    const [splitPct, setSplitPct] = useState(44);
    const draggingRef = useRef(false);

    const [problems, setProblems] = useState([]);
    const [languageCapabilities, setLanguageCapabilities] = useState([]);
    const [difficultyFilter, setDifficultyFilter] = useState('all');
    const [activeProblem, setActiveProblem] = useState(null);
    const [language, setLanguage] = useState('javascript');
    const [code, setCode] = useState('');
    const [customInput, setCustomInput] = useState('');
    const [runResult, setRunResult] = useState(null);
    const [activeSubmission, setActiveSubmission] = useState(null);
    const [inspectedSubmission, setInspectedSubmission] = useState(null);

    const [hint, setHint] = useState(null);
    const [showHints, setShowHints] = useState(false);
    const [explanation, setExplanation] = useState(null);
    const [submissions, setSubmissions] = useState([]);
    const [contests, setContests] = useState([]);
    const [leaderboard, setLeaderboard] = useState([]);
    const [busy, setBusy] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [hintLoading, setHintLoading] = useState(false);
    const [explainLoading, setExplainLoading] = useState(false);
    const [joiningId, setJoiningId] = useState(null);
    const [toast, setToast] = useState(null);

    const resolveInitialCode = useCallback((prob, targetLang) => {
        try {
            const saved = window.localStorage.getItem(`sb:coding:${prob.slug}:${targetLang}`);
            if (saved && saved.trim()) return saved;
        } catch { /* ignore */ }
        return prob.starterCode?.[targetLang] || '';
    }, []);

    const refreshSecondary = useCallback(async () => {
        const [subsRes, contestsRes, lbRes] = await Promise.all([
            api('/coding/submissions').catch(() => ({ submissions: [] })),
            api('/coding/contests').catch(() => ({ contests: [] })),
            api('/coding/leaderboard').catch(() => ({ leaderboard: [] }))
        ]);
        setSubmissions(Array.isArray(subsRes?.submissions) ? subsRes.submissions : []);
        setContests(Array.isArray(contestsRes?.contests) ? contestsRes.contests : []);
        setLeaderboard(Array.isArray(lbRes?.leaderboard) ? lbRes.leaderboard : []);
    }, []);

    const loadProblem = useCallback(async (slug, preferredLang = 'javascript') => {
        try {
            const res = await api(`/coding/problems/${slug}`);
            const prob = res?.problem;
            if (!prob) return;
            setActiveProblem(prob);
            const nextLang = prob.languages?.includes(preferredLang)
                ? preferredLang
                : (prob.languages?.includes('javascript') ? 'javascript' : (prob.languages?.[0] || 'python'));
            setLanguage(nextLang);
            setCode(resolveInitialCode(prob, nextLang));
            setSelectedCaseIdx(0);
            setRunResult(null);
            setHint(null);
            setExplanation(null);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load problem.' });
        }
    }, [resolveInitialCode]);

    const pollSubmissionStatus = useCallback(async (submissionId) => {
        try {
            const res = await api(`/coding/submissions/${submissionId}/status`);
            const sub = res?.submission;
            if (!sub) return null;
            setActiveSubmission(sub);
            if (TERMINAL_STATUSES.has(sub.status)) {
                try { window.localStorage.removeItem('sb:activeSubmissionId'); } catch { /* ignore */ }
                setSubmitting(false);
                await refreshSecondary();
                if (sub.status === 'accepted') {
                    setProblems((prev) => prev.map((p) => (p.slug === sub.slug ? { ...p, solved: true } : p)));
                    setActiveProblem((prev) => (prev && prev.slug === sub.slug ? { ...prev, solved: true } : prev));
                    loadProblem(sub.slug, sub.language);
                    setToast({ variant: 'success', message: `Accepted! Testcases Passed: ${sub.passedCount}/${sub.totalCount}.` });
                }
            }
            return sub;
        } catch {
            return null;
        }
    }, [loadProblem, refreshSecondary]);

    useEffect(() => {
        api('/coding/languages')
            .then((res) => setLanguageCapabilities(Array.isArray(res?.languages) ? res.languages : []))
            .catch(() => {});

        api('/coding/problems')
            .then((res) => {
                const list = Array.isArray(res?.problems) ? res.problems : [];
                setProblems(list);
                if (list.length) loadProblem(list[0].slug);
            })
            .catch((err) => setToast({ variant: 'error', message: err?.message || 'Unable to load coding problems.' }));
        refreshSecondary();

        try {
            const savedSubId = window.localStorage.getItem('sb:activeSubmissionId');
            if (savedSubId) pollSubmissionStatus(savedSubId);
        } catch { /* ignore */ }
    }, [loadProblem, pollSubmissionStatus, refreshSecondary]);

    useEffect(() => {
        if (!activeSubmission?.submissionId || TERMINAL_STATUSES.has(activeSubmission.status)) return undefined;
        const timer = setInterval(() => {
            pollSubmissionStatus(activeSubmission.submissionId);
        }, 450);
        return () => clearInterval(timer);
    }, [activeSubmission, pollSubmissionStatus]);

    useEffect(() => {
        const onMove = (e) => {
            if (!draggingRef.current) return;
            const next = Math.min(65, Math.max(30, Math.round((e.clientX / window.innerWidth) * 100)));
            setSplitPct(next);
        };
        const onUp = () => { draggingRef.current = false; };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, []);

    const handleLanguageChange = (nextLang) => {
        setLanguage(nextLang);
        if (activeProblem) setCode(resolveInitialCode(activeProblem, nextLang));
    };

    const handleResetStarter = () => {
        if (!activeProblem) return;
        const starter = activeProblem.starterCode?.[language] || '';
        setCode(starter);
        try { window.localStorage.removeItem(`sb:coding:${activeProblem.slug}:${language}`); } catch { /* ignore */ }
    };

    const filteredProblems = useMemo(() => (
        problems.filter((p) => (difficultyFilter === 'all' ? true : p.difficulty === difficultyFilter))
    ), [difficultyFilter, problems]);

    const nextProblemSlug = useMemo(() => {
        if (!activeProblem || filteredProblems.length < 2) return null;
        const idx = filteredProblems.findIndex((p) => p.slug === activeProblem.slug);
        if (idx === -1) return filteredProblems[0]?.slug || null;
        return filteredProblems[(idx + 1) % filteredProblems.length]?.slug || null;
    }, [activeProblem, filteredProblems]);

    const runSample = async () => {
        if (!activeProblem || busy) return;
        setBusy(true);
        setConsoleTab('result');
        try {
            const res = await api('/coding/run', {
                method: 'POST',
                body: {
                    slug: activeProblem.slug,
                    language,
                    code,
                    ...(selectedCaseIdx === -1 && customInput.trim() ? { customInput } : {})
                }
            });
            setRunResult(res);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Run execution failed.' });
        } finally {
            setBusy(false);
        }
    };

    const submitSolution = async () => {
        if (!activeProblem || submitting) return;
        // Automatically open Submissions tab per V4 Section 15!
        setLeftTab('submissions');
        setSubmitting(true);
        try {
            const res = await api('/coding/submit', {
                method: 'POST',
                body: {
                    slug: activeProblem.slug,
                    language,
                    code,
                    async: true
                }
            });
            const initial = {
                submissionId: res.submissionId,
                slug: activeProblem.slug,
                language,
                status: res.status || 'queued',
                verdict: res.verdict || 'queued',
                passedCount: res.passedCount ?? 0,
                executedCount: res.executedCount ?? 0,
                totalCount: res.totalCount ?? activeProblem.totalEvaluationCases ?? 0,
                progressPct: res.progressPct ?? 0,
                runtimeVersion: res.runtimeVersion || null
            };
            setActiveSubmission(initial);
            if (res.submissionId) {
                try { window.localStorage.setItem('sb:activeSubmissionId', res.submissionId); } catch { /* ignore */ }
                pollSubmissionStatus(res.submissionId);
            } else {
                setSubmitting(false);
            }
        } catch (err) {
            setSubmitting(false);
            setToast({ variant: 'error', message: err?.message || 'Submission failed.' });
        }
    };

    const requestHint = async () => {
        if (!activeProblem || hintLoading) return;
        setHintLoading(true);
        try {
            const res = await api(`/coding/problems/${activeProblem.slug}/hint`, {
                method: 'POST',
                body: { language, code }
            });
            setHint(res);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not generate AI hint.' });
        } finally {
            setHintLoading(false);
        }
    };

    const requestExplain = async () => {
        if (!activeProblem || explainLoading) return;
        setExplainLoading(true);
        try {
            const res = await api('/ai/engine/coding-explain', {
                method: 'POST',
                body: { language, problemTitle: activeProblem.title, code }
            });
            setExplanation(res);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'AI code explanation is currently unavailable.' });
        } finally {
            setExplainLoading(false);
        }
    };

    const joinContest = async (contestId) => {
        setJoiningId(contestId);
        try {
            await api(`/coding/contests/${contestId}/join`, { method: 'POST' });
            setContests((prev) => prev.map((c) => (c.id === contestId ? { ...c, joined: true } : c)));
            setToast({ variant: 'success', message: 'Joined coding contest.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to join contest.' });
        } finally {
            setJoiningId(null);
        }
    };

    const sampleTests = Array.isArray(activeProblem?.sampleTests) ? activeProblem.sampleTests : [];
    const activeSample = selectedCaseIdx >= 0 ? sampleTests[selectedCaseIdx] : null;
    const isTerminalActive = activeSubmission && TERMINAL_STATUSES.has(activeSubmission.status);

    return (
        <div className="p-4 lg:p-6 max-w-[1600px] mx-auto space-y-4">
            <Header
                eyebrow="Coding Assessment Platform"
                title="SkillBridge Coding Arena"
                description="Multi-language problem solving with isolated judge execution, live progress streaming, contests, and AI guidance."
            />

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <Tabs
                    activeKey={workspaceView}
                    onChange={setWorkspaceView}
                    items={[
                        { key: 'arena', label: 'Coding Workspace', icon: Code2 },
                        { key: 'contests', label: `Contests (${contests.length})`, icon: Trophy },
                        { key: 'leaderboard', label: 'Leaderboard', icon: Sparkles }
                    ]}
                />

                {workspaceView === 'arena' && (
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            aria-label="Filter difficulty"
                            value={difficultyFilter}
                            onChange={(e) => setDifficultyFilter(e.target.value)}
                            className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs"
                        >
                            <option value="all">All Levels</option>
                            <option value="easy">Easy</option>
                            <option value="medium">Medium</option>
                            <option value="hard">Hard</option>
                        </select>
                        <select
                            aria-label="Select Problem"
                            value={activeProblem?.slug || ''}
                            onChange={(e) => loadProblem(e.target.value, language)}
                            className="rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-ink max-w-[260px]"
                        >
                            {filteredProblems.map((p, idx) => (
                                <option key={p.slug} value={p.slug}>
                                    {idx + 1}. {p.title} ({p.difficulty}{p.solved ? ' · Solved' : ''})
                                </option>
                            ))}
                        </select>
                    </div>
                )}
            </div>

            {workspaceView === 'arena' && (
                <div className="flex flex-col lg:flex-row gap-3 items-stretch">
                    {/* LEFT PANEL: Description | Editorial | Submissions */}
                    <div
                        style={{ flexBasis: `${splitPct}%` }}
                        className="w-full lg:shrink-0 lg:grow-0 flex flex-col gap-3 min-w-0"
                    >
                        <Card className="space-y-3 flex-1">
                            <Tabs
                                activeKey={leftTab}
                                onChange={setLeftTab}
                                items={[
                                    { key: 'description', label: 'Description', icon: FileText },
                                    { key: 'editorial', label: 'Editorial', icon: BookOpen },
                                    { key: 'submissions', label: `Submissions (${submissions.length})`, icon: History }
                                ]}
                            />

                            {leftTab === 'description' && activeProblem && (
                                <div className="space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h2 className="text-lg font-bold text-ink">{activeProblem.title}</h2>
                                        <div className="flex items-center gap-1.5">
                                            {activeProblem.solved && (
                                                <Badge variant="default">
                                                    <CheckCircle2 size={12} className="inline mr-1" aria-hidden="true" /> Solved
                                                </Badge>
                                            )}
                                            <Badge variant="amber">{activeProblem.difficulty}</Badge>
                                            <Badge variant="slate">{activeProblem.points} pts</Badge>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap gap-1.5">
                                        {(activeProblem.topicTags || []).map((tag) => (
                                            <Badge key={tag} variant="slate">#{tag}</Badge>
                                        ))}
                                        <Badge variant="slate">Time {activeProblem.timeLimitMs || 1500}ms</Badge>
                                        <Badge variant="slate">Mem {activeProblem.memoryLimitMb || 64}MB</Badge>
                                    </div>

                                    <p className="text-xs sm:text-sm text-ink-soft leading-relaxed">{activeProblem.description}</p>

                                    {activeProblem.inputFormat && (
                                        <p className="text-xs text-ink"><strong>Input Format:</strong> {activeProblem.inputFormat}</p>
                                    )}
                                    {activeProblem.outputFormat && (
                                        <p className="text-xs text-ink"><strong>Output Format:</strong> {activeProblem.outputFormat}</p>
                                    )}

                                    <div className="space-y-2 pt-1">
                                        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Examples</h3>
                                        {sampleTests.map((ex, i) => (
                                            <div key={ex.index || i} className="rounded-xl border border-border bg-paper/60 p-3 text-xs space-y-1">
                                                <div className="font-semibold text-ink">Example {i + 1}</div>
                                                <div className="mono text-[11px] text-ink-soft break-all">
                                                    <strong>Input:</strong> {ex.sqlSetup ? ex.sqlSetup : JSON.stringify(ex.args)}
                                                </div>
                                                <div className="mono text-[11px] text-ink-soft break-all">
                                                    <strong>Output:</strong> {JSON.stringify(ex.expected)}
                                                </div>
                                            </div>
                                        ))}
                                        {activeProblem.sampleExplanation && (
                                            <p className="text-xs text-muted bg-paper/40 rounded-lg p-2.5">
                                                <strong>Explanation:</strong> {activeProblem.sampleExplanation}
                                            </p>
                                        )}
                                    </div>

                                    {activeProblem.constraints && (
                                        <div className="mono text-[11px] text-muted bg-paper p-2.5 rounded-lg">
                                            <strong>Constraints:</strong> {activeProblem.constraints}
                                        </div>
                                    )}

                                    {Array.isArray(activeProblem.hints) && activeProblem.hints.length > 0 && (
                                        <div className="border-t border-border pt-2.5">
                                            <button
                                                type="button"
                                                onClick={() => setShowHints((prev) => !prev)}
                                                className="text-xs font-semibold text-teal hover:underline"
                                            >
                                                {showHints ? 'Hide Hints' : `Show Hints (${activeProblem.hints.length})`}
                                            </button>
                                            {showHints && (
                                                <ul className="mt-2 space-y-1 list-disc list-inside text-xs text-ink-soft">
                                                    {activeProblem.hints.map((h, i) => <li key={i}>{h}</li>)}
                                                </ul>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            {leftTab === 'editorial' && activeProblem && (
                                <div className="space-y-3 text-xs">
                                    {activeProblem.editorial?.locked ? (
                                        <div className="rounded-xl border border-border bg-paper/60 p-4 flex items-start gap-2.5 text-muted">
                                            <Lock size={16} className="shrink-0 mt-0.5 text-amber" aria-hidden="true" />
                                            <div>
                                                <p className="font-semibold text-ink">Editorial Locked</p>
                                                <p className="mt-1">{activeProblem.editorial.message}</p>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-2 rounded-xl border border-border bg-paper/60 p-4">
                                            <div className="flex flex-wrap gap-2">
                                                <Badge variant="default">{activeProblem.editorial?.approach || 'Optimal Solution'}</Badge>
                                                {activeProblem.editorial?.timeComplexity && (
                                                    <Badge variant="slate">Time: {activeProblem.editorial.timeComplexity}</Badge>
                                                )}
                                                {activeProblem.editorial?.spaceComplexity && (
                                                    <Badge variant="slate">Space: {activeProblem.editorial.spaceComplexity}</Badge>
                                                )}
                                            </div>
                                            <p className="text-ink leading-relaxed">{activeProblem.editorial?.summary}</p>
                                        </div>
                                    )}
                                </div>
                            )}

                            {leftTab === 'submissions' && (
                                <div className="space-y-4">
                                    {activeSubmission && (
                                        <div className="rounded-xl border border-border bg-paper/70 p-3.5 space-y-2.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <Badge variant={activeSubmission.status === 'accepted' ? 'default' : (isTerminalActive ? 'coral' : 'amber')}>
                                                        {VERDICT_LABELS[activeSubmission.verdict || activeSubmission.status] || activeSubmission.status}
                                                    </Badge>
                                                    {activeSubmission.runtimeVersion && (
                                                        <Badge variant="slate">{activeSubmission.runtimeVersion}</Badge>
                                                    )}
                                                </div>
                                                {isTerminalActive && (
                                                    <span className="mono text-[11px] text-muted">
                                                        {activeSubmission.runtimeMs ?? 0} ms · {activeSubmission.memoryKb ?? 0} KB
                                                    </span>
                                                )}
                                            </div>

                                            <div className="w-full h-2 rounded-full bg-white border border-border overflow-hidden">
                                                <div
                                                    className={`h-full transition-all duration-200 ${activeSubmission.status === 'accepted' ? 'bg-teal' : (isTerminalActive ? 'bg-coral' : 'bg-amber')}`}
                                                    style={{ width: `${Math.min(100, Math.max(4, activeSubmission.progressPct || 0))}%` }}
                                                />
                                            </div>

                                            <div className="flex flex-wrap items-center justify-between text-xs mono text-ink">
                                                <span>Testcases Passed: {activeSubmission.passedCount ?? 0}/{activeSubmission.totalCount ?? 0}</span>
                                                <span>{activeSubmission.executedCount ?? 0}/{activeSubmission.totalCount ?? 0} Testcases Executed</span>
                                            </div>

                                            {activeSubmission.error && (
                                                <pre className="mono text-[11px] text-coral bg-coralLight/60 p-2 rounded-lg overflow-x-auto whitespace-pre-wrap">
                                                    {activeSubmission.error}
                                                </pre>
                                            )}
                                        </div>
                                    )}

                                    <DataTable
                                        columns={[
                                            { key: 'title', label: 'Problem', sortable: true },
                                            { key: 'language', label: 'Language' },
                                            {
                                                key: 'verdict',
                                                label: 'Verdict',
                                                render: (val) => (
                                                    <Badge variant={val === 'accepted' ? 'default' : 'coral'}>
                                                        {VERDICT_LABELS[val] || val}
                                                    </Badge>
                                                )
                                            },
                                            {
                                                key: 'passed_count',
                                                label: 'Passed',
                                                render: (val, row) => `${val ?? 0}/${row.total_count ?? 0}`
                                            },
                                            { key: 'runtime_ms', label: 'ms' },
                                            { key: 'memory_kb', label: 'KB' }
                                        ]}
                                        rows={submissions}
                                        keyField="id"
                                        onRowClick={async (row) => {
                                            const st = await api(`/coding/submissions/${row.id}/status`).catch(() => null);
                                            if (st?.submission) setInspectedSubmission(st.submission);
                                        }}
                                        emptyTitle="No submissions yet"
                                        emptyDescription="Click Submit in the editor to evaluate your solution across the complete suite."
                                    />

                                    {inspectedSubmission && (
                                        <div className="rounded-xl border border-border bg-paper/60 p-3 space-y-2">
                                            <div className="flex items-center justify-between text-xs">
                                                <strong>{inspectedSubmission.title} ({inspectedSubmission.language})</strong>
                                                <ActionButton type="button" size="sm" variant="outline" onClick={() => setInspectedSubmission(null)}>
                                                    Close
                                                </ActionButton>
                                            </div>
                                            <pre className="mono text-[11px] bg-slate-950 text-slate-100 p-3 rounded-lg overflow-x-auto">
                                                {inspectedSubmission.code}
                                            </pre>
                                        </div>
                                    )}
                                </div>
                            )}
                        </Card>

                        {hint && (
                            <Card className="border-l-4 border-amber">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <span className="text-xs font-semibold text-amber uppercase">AI Hint</span>
                                    <Badge variant="slate">{hint.provider}</Badge>
                                </div>
                                <p className="text-xs text-ink leading-relaxed whitespace-pre-wrap">{hint.hint}</p>
                            </Card>
                        )}

                        {explanation && (
                            <Card className="border-l-4 border-teal">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <span className="text-xs font-semibold text-teal uppercase inline-flex items-center gap-1">
                                        <Wand2 size={12} aria-hidden="true" /> AI Code Walkthrough
                                    </span>
                                    <Badge variant="slate">{explanation.provider} · {explanation.model}</Badge>
                                </div>
                                <p className="text-xs text-ink leading-relaxed whitespace-pre-wrap">{explanation.explanation}</p>
                            </Card>
                        )}
                    </div>

                    {/* DRAGGABLE RESIZER */}
                    <div
                        role="separator"
                        aria-orientation="vertical"
                        aria-label="Resize problem and editor panels"
                        onMouseDown={() => { draggingRef.current = true; }}
                        className="hidden lg:block w-1.5 cursor-col-resize rounded-full bg-border hover:bg-teal transition shrink-0"
                    />

                    {/* RIGHT PANEL: Upper Editor + Lower Testcase/Result Console */}
                    <div className="flex-1 min-w-0 flex flex-col gap-3">
                        <Card>
                            <CodeEditorPane
                                problem={activeProblem}
                                language={language}
                                languageCapabilities={languageCapabilities}
                                onLanguageChange={handleLanguageChange}
                                code={code}
                                onCodeChange={setCode}
                                onReset={handleResetStarter}
                                onNextProblem={nextProblemSlug ? () => loadProblem(nextProblemSlug, language) : null}
                                hasNextProblem={Boolean(nextProblemSlug)}
                                onRun={runSample}
                                onSubmit={submitSolution}
                                onHint={requestHint}
                                onExplain={requestExplain}
                                busy={busy}
                                submitting={submitting}
                                hintLoading={hintLoading}
                                explainLoading={explainLoading}
                            />
                        </Card>

                        <Card className="space-y-3">
                            <Tabs
                                activeKey={consoleTab}
                                onChange={setConsoleTab}
                                items={[
                                    { key: 'testcase', label: 'Testcase', icon: Terminal },
                                    { key: 'result', label: 'Test Result', icon: CheckCircle2 }
                                ]}
                            />

                            {consoleTab === 'testcase' && (
                                <div className="space-y-3">
                                    <div className="flex flex-wrap gap-1.5">
                                        {sampleTests.map((tc, idx) => (
                                            <button
                                                key={tc.index || idx}
                                                type="button"
                                                onClick={() => setSelectedCaseIdx(idx)}
                                                className={`rounded-lg px-2.5 py-1 text-xs font-medium border ${
                                                    selectedCaseIdx === idx
                                                        ? 'border-teal bg-tealLight/60 text-teal'
                                                        : 'border-border bg-white text-ink-soft'
                                                }`}
                                            >
                                                Case {idx + 1}
                                            </button>
                                        ))}
                                        <button
                                            type="button"
                                            onClick={() => setSelectedCaseIdx(-1)}
                                            className={`rounded-lg px-2.5 py-1 text-xs font-medium border ${
                                                selectedCaseIdx === -1
                                                    ? 'border-teal bg-tealLight/60 text-teal'
                                                    : 'border-border bg-white text-ink-soft'
                                            }`}
                                        >
                                            Custom Input
                                        </button>
                                    </div>

                                    {selectedCaseIdx >= 0 && activeSample ? (
                                        <div className="space-y-2 text-xs">
                                            <div className="rounded-lg border border-border bg-paper/60 p-2.5">
                                                <div className="text-[11px] font-semibold uppercase text-muted">Sample Input</div>
                                                <pre className="mono text-xs mt-1 text-ink overflow-x-auto whitespace-pre-wrap">
                                                    {activeSample.sqlSetup || JSON.stringify(activeSample.args)}
                                                </pre>
                                            </div>
                                            <div className="rounded-lg border border-border bg-paper/60 p-2.5">
                                                <div className="text-[11px] font-semibold uppercase text-muted">Expected Output</div>
                                                <pre className="mono text-xs mt-1 text-ink overflow-x-auto whitespace-pre-wrap">
                                                    {JSON.stringify(activeSample.expected)}
                                                </pre>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-1.5">
                                            <label htmlFor="coding-custom-input" className="text-[11px] font-semibold text-muted uppercase">
                                                Custom Input (JSON arguments or SQL fixture INSERTs)
                                            </label>
                                            <textarea
                                                id="coding-custom-input"
                                                rows={3}
                                                value={customInput}
                                                onChange={(e) => setCustomInput(e.target.value)}
                                                placeholder={language === 'sql'
                                                    ? "INSERT INTO employees VALUES (1, 'Neha', 'AI', 150000);"
                                                    : '[[2, 7, 11, 15], 9]'}
                                                className="w-full rounded-lg border border-border bg-paper/60 p-2.5 mono text-xs text-ink"
                                            />
                                        </div>
                                    )}
                                </div>
                            )}

                            {consoleTab === 'result' && (
                                <div className="space-y-3">
                                    {!runResult ? (
                                        <p className="text-xs text-muted">Click Run to execute public sample cases or Custom Input and inspect actual output.</p>
                                    ) : (
                                        <>
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <Badge variant={runResult.status === 'accepted' ? 'default' : 'coral'}>
                                                        {VERDICT_LABELS[runResult.verdict || runResult.status] || runResult.status}
                                                    </Badge>
                                                    <span className="mono text-xs text-ink">
                                                        {runResult.passedCount}/{runResult.totalCount} Sample Cases Passed
                                                    </span>
                                                </div>
                                                <span className="mono text-xs text-muted">
                                                    {runResult.runtimeMs} ms · {runResult.memoryKb || 0} KB
                                                </span>
                                            </div>

                                            {runResult.error && (
                                                <p className="mono text-xs text-coral bg-coralLight/60 p-2.5 rounded-lg">{runResult.error}</p>
                                            )}

                                            {runResult.customResult && (
                                                <div className="rounded-lg border border-border bg-paper/60 p-2.5 text-xs">
                                                    <strong className="uppercase text-[11px] text-muted">Custom Input Output:</strong>
                                                    <pre className="mono text-xs mt-1 text-ink overflow-x-auto">
                                                        {runResult.customResult.ok
                                                            ? JSON.stringify(runResult.customResult.output ?? runResult.customResult.rows)
                                                            : runResult.customResult.error}
                                                    </pre>
                                                </div>
                                            )}

                                            <div className="grid gap-2 sm:grid-cols-3">
                                                {(runResult.testResults || []).map((tc) => (
                                                    <div key={tc.index} className="rounded-lg border border-border p-2.5 text-xs bg-paper/40">
                                                        <div className="flex justify-between font-semibold">
                                                            <span>Case {tc.index}</span>
                                                            <span className={tc.passed ? 'text-teal' : 'text-coral'}>
                                                                {tc.passed ? 'Passed' : 'Failed'}
                                                            </span>
                                                        </div>
                                                        <p className="mono text-[11px] text-muted mt-1 break-all">
                                                            Expected: {JSON.stringify(tc.expected)}
                                                        </p>
                                                        <p className="mono text-[11px] text-ink mt-0.5 break-all">
                                                            Actual: {tc.error ? tc.error : JSON.stringify(tc.actual)}
                                                        </p>
                                                    </div>
                                                ))}
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </Card>
                    </div>
                </div>
            )}

            {workspaceView === 'contests' && (
                <CodingContestsPanel contests={contests} onJoin={joinContest} joiningId={joiningId} />
            )}

            {workspaceView === 'leaderboard' && <CodingLeaderboard entries={leaderboard} />}
        </div>
    );
}
