import { useCallback, useEffect, useState } from 'react';
import { Code2, History, Sparkles, Trophy, Wand2 } from 'lucide-react';
import { api } from '../../lib/api';
import { Badge, Card, DataTable, Header, Tabs, ToastBanner } from '../UI';
import CodeEditorPane from './CodeEditorPane';
import CodingContestsPanel from './CodingContestsPanel';
import CodingLeaderboard from './CodingLeaderboard';

export default function CodingArena() {
    const [tab, setTab] = useState('arena');
    const [problems, setProblems] = useState([]);
    const [languageCapabilities, setLanguageCapabilities] = useState([]);
    const [difficultyFilter, setDifficultyFilter] = useState('all');
    const [activeProblem, setActiveProblem] = useState(null);
    const [language, setLanguage] = useState('javascript');
    const [code, setCode] = useState('');
    const [customInput, setCustomInput] = useState('');
    const [execResult, setExecResult] = useState(null);
    const [hint, setHint] = useState(null);
    const [explanation, setExplanation] = useState(null);
    const [submissions, setSubmissions] = useState([]);
    const [contests, setContests] = useState([]);
    const [leaderboard, setLeaderboard] = useState([]);
    const [busy, setBusy] = useState(false);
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
            setExecResult(null);
            setHint(null);
            setExplanation(null);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load problem.' });
        }
    }, [resolveInitialCode]);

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
    }, [loadProblem, refreshSecondary]);

    const handleLanguageChange = (nextLang) => {
        setLanguage(nextLang);
        if (activeProblem) {
            setCode(resolveInitialCode(activeProblem, nextLang));
        }
    };

    const handleResetStarter = () => {
        if (!activeProblem) return;
        const starter = activeProblem.starterCode?.[language] || '';
        setCode(starter);
        try {
            window.localStorage.removeItem(`sb:coding:${activeProblem.slug}:${language}`);
        } catch { /* ignore */ }
    };

    const runOrSubmit = async (submit) => {
        if (!activeProblem || busy) return;
        setBusy(true);
        try {
            const res = await api(submit ? '/coding/submit' : '/coding/run', {
                method: 'POST',
                body: {
                    slug: activeProblem.slug,
                    language,
                    code,
                    ...(submit ? {} : { customInput })
                }
            });
            setExecResult(res);
            if (submit) {
                await refreshSecondary();
                if (res.status === 'accepted') {
                    setProblems((prev) => prev.map((p) => (p.slug === activeProblem.slug ? { ...p, solved: true } : p)));
                    setToast({ variant: 'success', message: `Accepted! ${res.passedCount}/${res.totalCount} mandatory test cases passed.` });
                } else {
                    setToast({ variant: 'warning', message: `Verdict: ${res.verdict || res.status} (${res.passedCount}/${res.totalCount} passed).` });
                }
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Code execution failed.' });
        } finally {
            setBusy(false);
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

    const filteredProblems = problems.filter((p) => (
        difficultyFilter === 'all' ? true : p.difficulty === difficultyFilter
    ));

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Coding Assessment Platform"
                title="Isolated 7-Language Coding Arena, Contests & Leaderboard"
                description="Solve verified algorithmic and SQL problems in isolated worker processes with public samples, confidential hidden test suites, and AI complexity reviews."
            />

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <Tabs
                activeKey={tab}
                onChange={setTab}
                items={[
                    { key: 'arena', label: 'Code Editor & Problems', icon: Code2 },
                    { key: 'submissions', label: `Submission History (${submissions.length})`, icon: History },
                    { key: 'contests', label: `Contests (${contests.length})`, icon: Trophy },
                    { key: 'leaderboard', label: 'Leaderboard', icon: Sparkles }
                ]}
            />

            {tab === 'arena' && (
                <div className="grid gap-6 lg:grid-cols-12">
                    <div className="lg:col-span-4 space-y-3">
                        <Card className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-sm font-semibold text-ink">Problem Library ({filteredProblems.length})</h3>
                                <select
                                    aria-label="Filter difficulty"
                                    value={difficultyFilter}
                                    onChange={(e) => setDifficultyFilter(e.target.value)}
                                    className="rounded-lg border border-border bg-white px-2 py-1 text-[11px]"
                                >
                                    <option value="all">All Levels</option>
                                    <option value="easy">Easy</option>
                                    <option value="medium">Medium</option>
                                    <option value="hard">Hard</option>
                                </select>
                            </div>
                            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                                {filteredProblems.map((p) => (
                                    <button
                                        key={p.slug}
                                        type="button"
                                        onClick={() => loadProblem(p.slug, language)}
                                        className={`w-full text-left rounded-xl border p-3 transition ${
                                            activeProblem?.slug === p.slug
                                                ? 'border-teal bg-tealLight/50'
                                                : 'border-border bg-white hover:border-teal'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-semibold text-ink">{p.title}</span>
                                            <Badge variant={p.solved ? 'default' : 'slate'}>
                                                {p.solved ? 'Solved' : p.difficulty}
                                            </Badge>
                                        </div>
                                        <p className="text-[11px] text-muted mt-1">
                                            {p.category} · {p.points} pts{p.acceptanceRate != null ? ` · ${p.acceptanceRate}% AC` : ''}
                                        </p>
                                    </button>
                                ))}
                            </div>
                        </Card>

                        {activeProblem && (
                            <Card className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-base font-semibold text-ink">{activeProblem.title}</h3>
                                    <Badge variant="amber">{activeProblem.points} pts</Badge>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {(activeProblem.topicTags || []).map((tag) => (
                                        <Badge key={tag} variant="slate">#{tag}</Badge>
                                    ))}
                                    <Badge variant="slate">Time {activeProblem.timeLimitMs || 1500}ms</Badge>
                                    <Badge variant="slate">Mem {activeProblem.memoryLimitMb || 64}MB</Badge>
                                    {activeProblem.testSuiteSummary && (
                                        <Badge variant="default">
                                            {activeProblem.testSuiteSummary.publicCount} Public + {activeProblem.testSuiteSummary.hiddenCount} Hidden
                                        </Badge>
                                    )}
                                </div>
                                <p className="text-xs text-ink-soft leading-relaxed">{activeProblem.description}</p>
                                {activeProblem.inputFormat && (
                                    <p className="text-[11px] text-ink">
                                        <strong>Input:</strong> {activeProblem.inputFormat}
                                    </p>
                                )}
                                {activeProblem.outputFormat && (
                                    <p className="text-[11px] text-ink">
                                        <strong>Output:</strong> {activeProblem.outputFormat}
                                    </p>
                                )}
                                {activeProblem.constraints && (
                                    <p className="mono text-[11px] text-muted bg-paper p-2 rounded-lg">
                                        Constraints: {activeProblem.constraints}
                                    </p>
                                )}
                                {activeProblem.sampleExplanation && (
                                    <p className="text-[11px] text-muted bg-paper/50 p-2 rounded-lg">
                                        <strong>Explanation:</strong> {activeProblem.sampleExplanation}
                                    </p>
                                )}
                            </Card>
                        )}
                    </div>

                    <div className="lg:col-span-8 space-y-4">
                        <Card>
                            <CodeEditorPane
                                problem={activeProblem}
                                language={language}
                                languageCapabilities={languageCapabilities}
                                onLanguageChange={handleLanguageChange}
                                code={code}
                                onCodeChange={setCode}
                                onReset={handleResetStarter}
                                customInput={customInput}
                                onCustomInputChange={setCustomInput}
                                onRun={() => runOrSubmit(false)}
                                onSubmit={() => runOrSubmit(true)}
                                onHint={requestHint}
                                onExplain={requestExplain}
                                busy={busy}
                                hintLoading={hintLoading}
                                explainLoading={explainLoading}
                            />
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

                        {execResult && (
                            <Card className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Badge variant={execResult.status === 'accepted' ? 'default' : 'coral'}>
                                            Final Verdict: {execResult.verdict || execResult.status}
                                        </Badge>
                                        <span className="mono text-xs text-ink">
                                            Public: {execResult.publicPassed ?? execResult.passedCount}/{execResult.publicTotal ?? execResult.totalCount}
                                        </span>
                                        {execResult.mode === 'submit' && (
                                            <span className="mono text-xs text-ink">
                                                Hidden: {execResult.hiddenPassed ?? 0}/{execResult.hiddenTotal ?? 0}
                                            </span>
                                        )}
                                        <span className="mono text-xs font-semibold text-ink">
                                            Total: {execResult.passedCount}/{execResult.totalCount}
                                        </span>
                                    </div>
                                    <span className="mono text-xs text-muted">
                                        {execResult.runtimeMs} ms · {execResult.memoryKb || 0} KB
                                    </span>
                                </div>

                                {execResult.error && (
                                    <p className="mono text-xs text-coral bg-coralLight/60 p-2.5 rounded-lg">{execResult.error}</p>
                                )}

                                {execResult.customResult && (
                                    <div className="rounded-lg border border-border bg-paper/60 p-2.5 text-xs">
                                        <strong className="uppercase text-[11px] text-muted">Custom Input Output:</strong>
                                        <pre className="mono text-xs mt-1 text-ink overflow-x-auto">
                                            {execResult.customResult.ok
                                                ? JSON.stringify(execResult.customResult.output ?? execResult.customResult.rows)
                                                : execResult.customResult.error}
                                        </pre>
                                    </div>
                                )}

                                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {(execResult.testResults || []).map((tc) => (
                                        <div key={tc.index} className="rounded-lg border border-border p-2.5 text-xs bg-paper/40">
                                            <div className="flex justify-between font-semibold">
                                                <span>Test #{tc.index} {tc.hidden ? '(Hidden)' : '(Sample)'}</span>
                                                <span className={tc.passed ? 'text-teal' : 'text-coral'}>
                                                    {tc.passed ? 'PASS' : (tc.verdict || 'FAIL')}
                                                </span>
                                            </div>
                                            {!tc.hidden && (
                                                <p className="mono text-[11px] text-muted mt-1 break-all">
                                                    Expected: {JSON.stringify(tc.expected)} · Actual: {JSON.stringify(tc.actual)}
                                                </p>
                                            )}
                                            {tc.hidden && (
                                                <p className="text-[11px] text-muted mt-1">
                                                    Confidential test · Category: {tc.category || 'hidden'}
                                                </p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}
                    </div>
                </div>
            )}

            {tab === 'submissions' && (
                <Card>
                    <DataTable
                        columns={[
                            { key: 'title', label: 'Problem', sortable: true },
                            { key: 'language', label: 'Language' },
                            { key: 'verdict', label: 'Verdict' },
                            { key: 'passed_count', label: 'Passed' },
                            { key: 'runtime_ms', label: 'Runtime (ms)' },
                            { key: 'memory_kb', label: 'Memory (KB)' },
                            { key: 'points_earned', label: 'Points' }
                        ]}
                        rows={submissions}
                        keyField="id"
                        emptyTitle="No submissions yet"
                        emptyDescription="Submit code in the Coding Arena to record evaluated runs."
                    />
                </Card>
            )}

            {tab === 'contests' && (
                <CodingContestsPanel contests={contests} onJoin={joinContest} joiningId={joiningId} />
            )}

            {tab === 'leaderboard' && <CodingLeaderboard entries={leaderboard} />}
        </div>
    );
}
