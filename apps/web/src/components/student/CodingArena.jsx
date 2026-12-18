import { useCallback, useEffect, useState } from 'react';
import { Code2, History, Sparkles, Trophy } from 'lucide-react';
import { api } from '../../lib/api';
import { Badge, Card, DataTable, Header, Tabs, ToastBanner } from '../UI';
import CodeEditorPane from './CodeEditorPane';
import CodingContestsPanel from './CodingContestsPanel';
import CodingLeaderboard from './CodingLeaderboard';

export default function CodingArena() {
    const [tab, setTab] = useState('arena');
    const [problems, setProblems] = useState([]);
    const [activeProblem, setActiveProblem] = useState(null);
    const [language, setLanguage] = useState('javascript');
    const [code, setCode] = useState('');
    const [execResult, setExecResult] = useState(null);
    const [hint, setHint] = useState(null);
    const [submissions, setSubmissions] = useState([]);
    const [contests, setContests] = useState([]);
    const [leaderboard, setLeaderboard] = useState([]);
    const [busy, setBusy] = useState(false);
    const [hintLoading, setHintLoading] = useState(false);
    const [joiningId, setJoiningId] = useState(null);
    const [toast, setToast] = useState(null);

    const loadProblem = useCallback(async (slug, preferredLang = 'javascript') => {
        try {
            const res = await api(`/coding/problems/${slug}`);
            const prob = res?.problem;
            if (!prob) return;
            setActiveProblem(prob);
            const nextLang = prob.languages?.includes(preferredLang) ? preferredLang : (prob.languages?.[0] || 'javascript');
            setLanguage(nextLang);
            setCode(prob.starterCode?.[nextLang] || '');
            setExecResult(null);
            setHint(null);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load problem.' });
        }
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

    useEffect(() => {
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
        if (activeProblem?.starterCode?.[nextLang]) {
            setCode(activeProblem.starterCode[nextLang]);
        }
    };

    const runOrSubmit = async (submit) => {
        if (!activeProblem || busy) return;
        setBusy(true);
        try {
            const res = await api(submit ? '/coding/submit' : '/coding/run', {
                method: 'POST',
                body: { slug: activeProblem.slug, language, code }
            });
            setExecResult(res);
            if (submit) {
                await refreshSecondary();
                if (res.status === 'accepted') {
                    setProblems((prev) => prev.map((p) => (p.slug === activeProblem.slug ? { ...p, solved: true } : p)));
                    setToast({ variant: 'success', message: `Accepted! ${res.passedCount}/${res.totalCount} test cases passed.` });
                } else {
                    setToast({ variant: 'warning', message: `Submission status: ${res.status} (${res.passedCount}/${res.totalCount}).` });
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

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Coding Assessment Platform"
                title="Isolated Coding Arena, Contests & Leaderboard"
                description="Solve multi-language problems in an isolated sandbox with hidden test evaluation, AI hints, and submission history."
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
                        <Card className="space-y-2">
                            <h3 className="text-sm font-semibold text-ink mb-2">Problem Set</h3>
                            {problems.map((p) => (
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
                                    <p className="text-[11px] text-muted mt-1">{p.category} · {p.points} pts</p>
                                </button>
                            ))}
                        </Card>

                        {activeProblem && (
                            <Card className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-base font-semibold text-ink">{activeProblem.title}</h3>
                                    <Badge variant="amber">{activeProblem.points} pts</Badge>
                                </div>
                                <p className="text-xs text-ink-soft leading-relaxed">{activeProblem.description}</p>
                                {activeProblem.constraints && (
                                    <p className="mono text-[11px] text-muted bg-paper p-2 rounded-lg">
                                        Constraints: {activeProblem.constraints}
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
                                onLanguageChange={handleLanguageChange}
                                code={code}
                                onCodeChange={setCode}
                                onRun={() => runOrSubmit(false)}
                                onSubmit={() => runOrSubmit(true)}
                                onHint={requestHint}
                                busy={busy}
                                hintLoading={hintLoading}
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

                        {execResult && (
                            <Card className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <Badge variant={execResult.status === 'accepted' ? 'default' : 'coral'}>
                                            {execResult.status}
                                        </Badge>
                                        <span className="mono text-xs text-ink">
                                            {execResult.passedCount}/{execResult.totalCount} test cases passed
                                        </span>
                                    </div>
                                    <span className="mono text-xs text-muted">{execResult.runtimeMs} ms</span>
                                </div>
                                {execResult.error && (
                                    <p className="mono text-xs text-coral bg-coralLight/60 p-2.5 rounded-lg">{execResult.error}</p>
                                )}
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {(execResult.testResults || []).map((tc) => (
                                        <div key={tc.index} className="rounded-lg border border-border p-2.5 text-xs bg-paper/40">
                                            <div className="flex justify-between font-semibold">
                                                <span>Test #{tc.index} {tc.hidden ? '(Hidden)' : ''}</span>
                                                <span className={tc.passed ? 'text-teal' : 'text-coral'}>
                                                    {tc.passed ? 'PASS' : 'FAIL'}
                                                </span>
                                            </div>
                                            {!tc.hidden && (
                                                <p className="mono text-[11px] text-muted mt-1">
                                                    Expected: {JSON.stringify(tc.expected)} · Actual: {JSON.stringify(tc.actual)}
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
                            { key: 'status', label: 'Status' },
                            { key: 'passed_count', label: 'Passed' },
                            { key: 'runtime_ms', label: 'Runtime (ms)' },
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
