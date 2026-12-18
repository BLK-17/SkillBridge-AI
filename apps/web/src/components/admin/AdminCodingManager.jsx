import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Plus, RefreshCw, Shield, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, FormField, ToastBanner } from '../UI';

export default function AdminCodingManager() {
    const [problems, setProblems] = useState([]);
    const [selectedSlug, setSelectedSlug] = useState('');
    const [testCases, setTestCases] = useState([]);
    const [analytics, setAnalytics] = useState(null);
    const [workerHealth, setWorkerHealth] = useState(null);
    const [feedbackItems, setFeedbackItems] = useState([]);
    const [toast, setToast] = useState(null);
    const [busyAction, setBusyAction] = useState(false);

    const [newCaseInput, setNewCaseInput] = useState('[[5, 10], 15]');
    const [newCaseExpected, setNewCaseExpected] = useState('[0, 1]');
    const [newCaseHidden, setNewCaseHidden] = useState(true);
    const [newCaseCategory, setNewCaseCategory] = useState('edge');

    const [newSlug, setNewSlug] = useState('');
    const [newTitle, setNewTitle] = useState('');
    const [newEntry, setNewEntry] = useState('solve');

    const loadAdminData = useCallback(async () => {
        try {
            const [pRes, aRes, wRes, fRes] = await Promise.all([
                api('/coding/admin/problems'),
                api('/coding/admin/analytics'),
                api('/coding/workers/health').catch(() => null),
                api('/coding/admin/feedback').catch(() => ({ feedback: [] }))
            ]);
            const list = Array.isArray(pRes?.problems) ? pRes.problems : [];
            setProblems(list);
            setAnalytics(aRes || null);
            setWorkerHealth(wRes || null);
            setFeedbackItems(Array.isArray(fRes?.feedback) ? fRes.feedback : []);
            if (!selectedSlug && list.length) {
                setSelectedSlug(list[0].slug);
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load coding admin problems.' });
        }
    }, [selectedSlug]);

    const loadTestCases = useCallback(async (slug) => {
        if (!slug) return;
        try {
            const res = await api(`/coding/admin/problems/${slug}/test-cases`);
            setTestCases(Array.isArray(res?.testCases) ? res.testCases : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to fetch test cases.' });
        }
    }, []);

    useEffect(() => {
        loadAdminData();
    }, [loadAdminData]);

    useEffect(() => {
        if (selectedSlug) loadTestCases(selectedSlug);
    }, [selectedSlug, loadTestCases]);

    const createProblem = async (e) => {
        e.preventDefault();
        if (!newSlug.trim() || !newTitle.trim()) return;
        setBusyAction(true);
        try {
            await api('/coding/admin/problems', {
                method: 'POST',
                body: {
                    slug: newSlug.trim().toLowerCase(),
                    title: newTitle.trim(),
                    entryFunction: newEntry.trim() || 'solve',
                    languages: ['python', 'c', 'cpp', 'java', 'javascript', 'typescript']
                }
            });
            setSelectedSlug(newSlug.trim().toLowerCase());
            setNewSlug('');
            setNewTitle('');
            await loadAdminData();
            setToast({ variant: 'success', message: 'Draft problem created. Add cases & validate reference before publishing.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Problem creation failed.' });
        } finally {
            setBusyAction(false);
        }
    };

    const addCase = async (e) => {
        e.preventDefault();
        if (!selectedSlug) return;
        setBusyAction(true);
        try {
            await api(`/coding/admin/problems/${selectedSlug}/test-cases`, {
                method: 'POST',
                body: {
                    isHidden: newCaseHidden,
                    category: newCaseCategory,
                    inputData: JSON.parse(newCaseInput),
                    expectedOutput: JSON.parse(newCaseExpected),
                    published: true
                }
            });
            await loadTestCases(selectedSlug);
            await loadAdminData();
            setToast({ variant: 'success', message: 'Test case added to suite.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Invalid JSON or failed adding test case.' });
        } finally {
            setBusyAction(false);
        }
    };

    const deleteCase = async (id) => {
        if (!selectedSlug) return;
        try {
            await api(`/coding/admin/problems/${selectedSlug}/test-cases/${id}`, { method: 'DELETE' });
            await loadTestCases(selectedSlug);
            await loadAdminData();
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed deleting test case.' });
        }
    };

    const validateReference = async () => {
        if (!selectedSlug) return;
        setBusyAction(true);
        try {
            const res = await api(`/coding/admin/problems/${selectedSlug}/validate-reference`, { method: 'POST', body: {} });
            setToast({
                variant: res.valid ? 'success' : 'warning',
                message: res.valid
                    ? `Reference (${res.language}) passed ${res.passedCount}/${res.totalCount} cases.`
                    : `Validation failed (${res.passedCount}/${res.totalCount}): ${res.reason || res.error || res.status}`
            });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Validation failed.' });
        } finally {
            setBusyAction(false);
        }
    };

    const generateAiCases = async () => {
        if (!selectedSlug) return;
        setBusyAction(true);
        try {
            const res = await api(`/coding/admin/problems/${selectedSlug}/generate-tests`, { method: 'POST', body: { count: 2, seed: 950 } });
            await loadTestCases(selectedSlug);
            setToast({
                variant: res.stagedCount > 0 ? 'success' : 'warning',
                message: res.stagedCount > 0
                    ? `Staged ${res.stagedCount} oracle-verified private tests via ${res.provider}.`
                    : res.message || 'No tests generated.'
            });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'AI test synthesis failed.' });
        } finally {
            setBusyAction(false);
        }
    };

    const togglePublish = async (nextPub) => {
        if (!selectedSlug) return;
        setBusyAction(true);
        try {
            await api(`/coding/admin/problems/${selectedSlug}/publish`, { method: 'POST', body: { published: nextPub } });
            await loadAdminData();
            setToast({ variant: 'success', message: nextPub ? 'Problem published.' : 'Problem unpublished.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Publish update blocked.' });
        } finally {
            setBusyAction(false);
        }
    };

    const rejudgeAll = async () => {
        if (!selectedSlug) return;
        setBusyAction(true);
        try {
            const res = await api(`/coding/admin/problems/${selectedSlug}/rejudge`, { method: 'POST' });
            setToast({ variant: 'success', message: `Rejudged ${res.rejudgedSubmissions} submissions.` });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Rejudge failed.' });
        } finally {
            setBusyAction(false);
        }
    };

    const selectedProblem = problems.find((p) => p.slug === selectedSlug);
    const langs = Array.isArray(workerHealth?.languages) ? workerHealth.languages : [];

    return (
        <div className="space-y-6">
            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <div className="grid gap-4 md:grid-cols-4">
                <Card><p className="text-xs text-muted">Total Problems</p><p className="text-xl font-bold text-ink">{problems.length}</p></Card>
                <Card><p className="text-xs text-muted">Total Submissions</p><p className="text-xl font-bold text-ink">{analytics?.summary?.total_submissions ?? 0}</p></Card>
                <Card><p className="text-xs text-muted">Accepted Submissions</p><p className="text-xl font-bold text-teal">{analytics?.summary?.accepted_submissions ?? 0}</p></Card>
                <Card>
                    <p className="text-xs text-muted">Worker Queue</p>
                    <p className="text-xl font-bold text-ink">
                        {workerHealth?.queue ? `${workerHealth.queue.activeCount}/${workerHealth.queue.maxConcurrency} Active` : 'Ready'}
                    </p>
                    {workerHealth?.durableJobs && (
                        <p className="text-[11px] text-muted mt-0.5">
                            PG Jobs: {workerHealth.durableJobs.queued ?? 0} queued · {workerHealth.durableJobs.processing ?? 0} running · {workerHealth.durableJobs.dead_letter ?? 0} dead-letter
                        </p>
                    )}
                </Card>
            </div>

            {langs.length > 0 && (
                <Card className="space-y-2.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                        <Cpu size={16} className="text-teal" aria-hidden="true" /> Compiler & Runtime Worker Matrix
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {langs.map((item) => (
                            <div key={item.id} className="rounded-lg border border-border p-2 text-xs bg-paper/40 flex items-center justify-between gap-2">
                                <div className="truncate">
                                    <span className="font-semibold text-ink">{item.label}</span>
                                    <span className="text-[10px] text-muted ml-1">({item.tier})</span>
                                </div>
                                <Badge variant={item.runtimeAvailable ? 'default' : 'coral'}>
                                    {item.runtimeAvailable ? 'Available' : 'Blocked'}
                                </Badge>
                            </div>
                        ))}
                    </div>
                </Card>
            )}

            <div className="grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-5 space-y-4">
                    <Card className="space-y-2">
                        <h3 className="text-sm font-semibold text-ink">Manage Problems & Private Suites</h3>
                        <div className="space-y-2 max-h-72 overflow-y-auto">
                            {problems.map((p) => (
                                <button
                                    key={p.slug}
                                    type="button"
                                    onClick={() => setSelectedSlug(p.slug)}
                                    className={`w-full text-left rounded-xl border p-3 transition ${selectedSlug === p.slug ? 'border-teal bg-tealLight/50' : 'border-border bg-white'}`}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-ink">{p.title}</span>
                                        <Badge variant={p.published ? 'default' : 'amber'}>
                                            {p.published ? `v${p.version} Published` : 'Draft'}
                                        </Badge>
                                    </div>
                                    <p className="text-[11px] text-muted mt-1">
                                        Samples: {p.public_cases_count ?? 0} · Private: {p.hidden_cases_count ?? 0} · Subs: {p.submissions_count ?? 0}
                                        {(p.public_cases_count ?? 0) < 3 && (
                                            <span className="ml-1.5 text-amber font-semibold">(&lt;3 samples)</span>
                                        )}
                                    </p>
                                </button>
                            ))}
                        </div>
                    </Card>

                    <Card>
                        <h3 className="text-sm font-semibold text-ink mb-3">Create New Problem</h3>
                        <form onSubmit={createProblem} className="space-y-2.5">
                            <FormField id="adm-prob-slug" label="Slug" required>
                                <input id="adm-prob-slug" value={newSlug} onChange={(e) => setNewSlug(e.target.value)} placeholder="kth-largest-heap" className="w-full rounded-lg border border-border px-3 py-1.5 text-xs" />
                            </FormField>
                            <FormField id="adm-prob-title" label="Title" required>
                                <input id="adm-prob-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Kth Largest Element" className="w-full rounded-lg border border-border px-3 py-1.5 text-xs" />
                            </FormField>
                            <FormField id="adm-prob-entry" label="Entry Function">
                                <input id="adm-prob-entry" value={newEntry} onChange={(e) => setNewEntry(e.target.value)} className="w-full rounded-lg border border-border px-3 py-1.5 text-xs" />
                            </FormField>
                            <ActionButton type="submit" size="sm" variant="primary" icon={Plus} loading={busyAction}>Create Draft</ActionButton>
                        </form>
                    </Card>
                </div>

                <div className="lg:col-span-7 space-y-4">
                    {selectedProblem && (
                        <Card className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h3 className="text-base font-semibold text-ink">{selectedProblem.title}</h3>
                                    <p className="text-xs text-muted">{selectedProblem.slug} · v{selectedProblem.version}</p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <ActionButton type="button" size="sm" variant="outline" icon={CheckCircle2} loading={busyAction} onClick={validateReference}>
                                        Validate Reference
                                    </ActionButton>
                                    <ActionButton type="button" size="sm" variant="outline" icon={Sparkles} loading={busyAction} onClick={generateAiCases}>
                                        AI Generate Cases
                                    </ActionButton>
                                    <ActionButton type="button" size="sm" variant="outline" icon={RefreshCw} loading={busyAction} onClick={rejudgeAll}>
                                        Rejudge
                                    </ActionButton>
                                    <ActionButton type="button" size="sm" variant="primary" icon={Shield} loading={busyAction} onClick={() => togglePublish(!selectedProblem.published)}>
                                        {selectedProblem.published ? 'Unpublish' : 'Publish'}
                                    </ActionButton>
                                </div>
                            </div>

                            <form onSubmit={addCase} className="grid gap-2 md:grid-cols-4 items-end border-t border-border pt-3">
                                <FormField id="tc-in" label="Args JSON">
                                    <input id="tc-in" value={newCaseInput} onChange={(e) => setNewCaseInput(e.target.value)} className="w-full rounded-lg border border-border px-2 py-1 text-xs mono" />
                                </FormField>
                                <FormField id="tc-out" label="Expected JSON">
                                    <input id="tc-out" value={newCaseExpected} onChange={(e) => setNewCaseExpected(e.target.value)} className="w-full rounded-lg border border-border px-2 py-1 text-xs mono" />
                                </FormField>
                                <FormField id="tc-cat" label="Visibility & Category">
                                    <div className="flex gap-1">
                                        <select value={newCaseHidden ? 'private' : 'sample'} onChange={(e) => setNewCaseHidden(e.target.value === 'private')} className="rounded-lg border border-border px-2 py-1 text-xs">
                                            <option value="private">Private</option>
                                            <option value="sample">Sample</option>
                                        </select>
                                        <input value={newCaseCategory} onChange={(e) => setNewCaseCategory(e.target.value)} className="w-20 rounded-lg border border-border px-2 py-1 text-xs" />
                                    </div>
                                </FormField>
                                <ActionButton type="submit" size="sm" variant="secondary" icon={Plus} loading={busyAction}>Add Case</ActionButton>
                            </form>

                            <div className="space-y-1.5 max-h-72 overflow-y-auto">
                                {testCases.map((tc) => (
                                    <div key={tc.id} className="flex items-center justify-between gap-2 rounded-lg border border-border p-2 text-xs bg-paper/40">
                                        <div className="mono text-[11px] truncate">
                                            <Badge variant={tc.is_hidden ? 'slate' : 'default'}>{tc.is_hidden ? 'PRIVATE' : 'SAMPLE'}</Badge>{' '}
                                            <span>#{tc.case_index} ({tc.category})</span>{' '}
                                            <span>in={JSON.stringify(tc.input_data)} out={JSON.stringify(tc.expected_output)}</span>
                                        </div>
                                        <button type="button" onClick={() => deleteCase(tc.id)} aria-label="Delete test case" className="text-coral hover:opacity-80">
                                            <Trash2 size={14} aria-hidden="true" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </Card>
                    )}
                </div>
            </div>

            {feedbackItems.length > 0 && (
                <Card className="space-y-2.5">
                    <h3 className="text-sm font-semibold text-ink">Student Problem Feedback Inbox ({feedbackItems.length})</h3>
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                        {feedbackItems.map((fb) => (
                            <div key={fb.id} className="rounded-xl border border-border p-3 text-xs bg-paper/40 flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-0.5">
                                    <div className="flex items-center gap-2">
                                        <span className="font-semibold text-ink">{fb.title || fb.slug}</span>
                                        <Badge variant="amber">{fb.category}</Badge>
                                        <Badge variant="slate">{fb.status}</Badge>
                                    </div>
                                    <p className="text-ink-soft">{fb.message}</p>
                                </div>
                                <span className="text-[11px] text-muted">{fb.created_at ? new Date(fb.created_at).toLocaleDateString() : ''}</span>
                            </div>
                        ))}
                    </div>
                </Card>
            )}
        </div>
    );
}
