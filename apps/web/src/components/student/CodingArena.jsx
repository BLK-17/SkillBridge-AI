import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    Bookmark,
    BookOpen,
    ChevronDown,
    ChevronUp,
    Code2,
    CheckCircle2,
    Download,
    Eye,
    Flame,
    History,
    MessageSquarePlus,
    Plus,
    RefreshCw,
    RotateCcw,
    Search,
    Share2,
    Sparkles,
    Terminal,
    ThumbsUp,
    Trophy,
    Wand2,
    X
} from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, Header, Tabs, ToastBanner } from '../UI';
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

const EXT_BY_LANGUAGE = {
    javascript: 'js',
    typescript: 'ts',
    python: 'py',
    sql: 'sql',
    c: 'c',
    cpp: 'cpp',
    java: 'java',
    csharp: 'cs',
    go: 'go',
    rust: 'rs',
    kotlin: 'kt',
    ruby: 'rb',
    php: 'php',
    swift: 'swift',
    r: 'r',
    bash: 'sh'
};

function formatMemoryKb(memKb, measured) {
    if (measured === false || memKb === null || memKb === undefined || Number(memKb) <= 0) {
        return 'Unavailable';
    }
    return `${memKb} KB`;
}

function createIdempotencyKey(prefix = 'sb') {
    const webCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (webCrypto && typeof webCrypto.randomUUID === 'function') {
        return webCrypto.randomUUID();
    }
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const SUPERSCRIPTS = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };

function formatMathNotation(text) {
    return String(text || '').replace(/\^(-?\d+)/g, (_, digits) =>
        digits.split('').map((ch) => SUPERSCRIPTS[ch] || ch).join('')
    );
}

function difficultyBadgeVariant(diff) {
    const d = String(diff || '').toLowerCase();
    if (d === 'easy') return 'default';
    if (d === 'hard') return 'coral';
    return 'amber';
}

function statusMeta(studentStatus) {
    if (studentStatus === 'solved') return { label: 'Solved', variant: 'default' };
    if (studentStatus === 'processing') return { label: 'Processing', variant: 'amber' };
    if (studentStatus === 'attempted') return { label: 'Attempted', variant: 'amber' };
    return { label: 'Not Attempted', variant: 'slate' };
}

function triggerFileDownload(filename, content) {
    const blob = new Blob([String(content || '')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

export default function CodingArena() {
    // Opening view defaults to 'hub' (Question Dashboard); 'arena' is the 3-pane workspace
    const [workspaceView, setWorkspaceView] = useState('hub');
    const [leftTab, setLeftTab] = useState('description');
    const [submissionsScope, setSubmissionsScope] = useState('mine');
    const [consoleTab, setConsoleTab] = useState('testcase');
    const [selectedCaseIdx, setSelectedCaseIdx] = useState(0);
    const [splitPct, setSplitPct] = useState(42);
    const [consoleHeightPx, setConsoleHeightPx] = useState(230);
    const [descriptionCollapsed, setDescriptionCollapsed] = useState(false);
    const [showTopics, setShowTopics] = useState(false);
    const [showCompanies, setShowCompanies] = useState(false);

    const draggingRef = useRef(false);
    const horizontalDragRef = useRef(false);
    const hubScrollRef = useRef(0);

    // Hub catalog & filters preserved across Hub <-> Workspace transitions
    const [problems, setProblems] = useState([]);
    const [overview, setOverview] = useState(null);
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
    const [searchText, setSearchText] = useState('');
    const [difficultyFilter, setDifficultyFilter] = useState('all');
    const [topicFilter, setTopicFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [companyFilter, setCompanyFilter] = useState('all');
    const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
    const [recommendedOnly, setRecommendedOnly] = useState(false);
    const [sortBy, setSortBy] = useState('order');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [hubLoading, setHubLoading] = useState(false);

    const [languageCapabilities, setLanguageCapabilities] = useState([]);
    const [activeProblem, setActiveProblem] = useState(null);
    const [language, setLanguage] = useState('javascript');
    const [code, setCode] = useState('');
    const [baselineCode, setBaselineCode] = useState('');
    const [savedAt, setSavedAt] = useState(null);
    const [customInput, setCustomInput] = useState('');
    const [runResult, setRunResult] = useState(null);
    const [activeSubmission, setActiveSubmission] = useState(null);
    const [inspectedSubmission, setInspectedSubmission] = useState(null);
    const [compareIds, setCompareIds] = useState([]);
    const [compareOpen, setCompareOpen] = useState(false);

    const [showFeedback, setShowFeedback] = useState(false);
    const [feedbackCategory, setFeedbackCategory] = useState('unclear_description');
    const [feedbackMessage, setFeedbackMessage] = useState('');
    const [feedbackBusy, setFeedbackBusy] = useState(false);

    const [hint, setHint] = useState(null);
    const [showHints, setShowHints] = useState(false);
    const [explanation, setExplanation] = useState(null);
    const [submissions, setSubmissions] = useState([]);
    const [publicSubmissions, setPublicSubmissions] = useState([]);
    const [contests, setContests] = useState([]);
    const [leaderboard, setLeaderboard] = useState([]);
    const [busy, setBusy] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [hintLoading, setHintLoading] = useState(false);
    const [explainLoading, setExplainLoading] = useState(false);
    const [joiningId, setJoiningId] = useState(null);
    const [toast, setToast] = useState(null);

    const isDirty = code !== baselineCode;

    const resolveLocalDraftOrStarter = useCallback((prob, targetLang) => {
        try {
            const saved = window.localStorage.getItem(`sb:coding:${prob.slug}:${targetLang}`);
            if (saved && saved.trim()) return saved;
        } catch { /* ignore */ }
        return prob.starterCode?.[targetLang] || '';
    }, []);

    const fetchCatalog = useCallback(async () => {
        setHubLoading(true);
        try {
            const params = new URLSearchParams();
            if (searchText.trim()) params.set('search', searchText.trim());
            if (difficultyFilter !== 'all') params.set('difficulty', difficultyFilter);
            if (topicFilter !== 'all') params.set('topic', topicFilter);
            if (statusFilter !== 'all') params.set('status', statusFilter);
            if (companyFilter !== 'all') params.set('company', companyFilter);
            if (bookmarkedOnly) params.set('bookmarked', 'true');
            if (recommendedOnly) params.set('recommended', 'true');
            if (sortBy !== 'order') params.set('sort', sortBy);
            params.set('page', String(page));
            params.set('limit', String(pageSize));
            const res = await api(`/coding/problems?${params.toString()}`);
            setProblems(Array.isArray(res?.problems) ? res.problems : []);
            if (res?.overview) setOverview(res.overview);
            if (res?.pagination) setPagination(res.pagination);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load coding catalog.' });
        } finally {
            setHubLoading(false);
        }
    }, [bookmarkedOnly, companyFilter, difficultyFilter, page, pageSize, recommendedOnly, searchText, sortBy, statusFilter, topicFilter]);

    const refreshSecondary = useCallback(async (slugForPublic = null) => {
        const targetSlug = slugForPublic || activeProblem?.slug || '';
        const [subsRes, pubRes, contestsRes, lbRes] = await Promise.all([
            api('/coding/submissions').catch(() => ({ submissions: [] })),
            api(`/coding/submissions/public${targetSlug ? `?slug=${encodeURIComponent(targetSlug)}` : ''}`).catch(() => ({ submissions: [] })),
            api('/coding/contests').catch(() => ({ contests: [] })),
            api('/coding/leaderboard').catch(() => ({ leaderboard: [] }))
        ]);
        setSubmissions(Array.isArray(subsRes?.submissions) ? subsRes.submissions : []);
        setPublicSubmissions(Array.isArray(pubRes?.submissions) ? pubRes.submissions : []);
        setContests(Array.isArray(contestsRes?.contests) ? contestsRes.contests : []);
        setLeaderboard(Array.isArray(lbRes?.leaderboard) ? lbRes.leaderboard : []);
    }, [activeProblem?.slug]);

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

            let initial = resolveLocalDraftOrStarter(prob, nextLang);
            try {
                const draftRes = await api(`/coding/problems/${slug}/draft?language=${encodeURIComponent(nextLang)}`);
                if (draftRes?.draft?.code) {
                    initial = draftRes.draft.code;
                    setSavedAt(new Date(draftRes.draft.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
                } else {
                    setSavedAt(null);
                }
            } catch {
                setSavedAt(null);
            }

            setCode(initial);
            setBaselineCode(initial);
            setSelectedCaseIdx(0);
            setRunResult(null);
            setHint(null);
            setExplanation(null);
            setShowFeedback(false);
            refreshSecondary(slug);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load problem.' });
        }
    }, [refreshSecondary, resolveLocalDraftOrStarter]);

    const openWorkspaceForProblem = useCallback((slug) => {
        hubScrollRef.current = window.scrollY || 0;
        setLeftTab('description');
        setConsoleTab('testcase');
        setWorkspaceView('arena');
        loadProblem(slug, language);
    }, [language, loadProblem]);

    const returnToHub = useCallback(() => {
        setWorkspaceView('hub');
        fetchCatalog();
        requestAnimationFrame(() => {
            window.scrollTo(0, hubScrollRef.current || 0);
        });
    }, [fetchCatalog]);

    const pollSubmissionStatus = useCallback(async (submissionId) => {
        try {
            const res = await api(`/coding/submissions/${submissionId}/status`);
            const sub = res?.submission;
            if (!sub) return null;
            setActiveSubmission(sub);
            if (TERMINAL_STATUSES.has(sub.status)) {
                try { window.localStorage.removeItem('sb:activeSubmissionId'); } catch { /* ignore */ }
                setSubmitting(false);
                await Promise.all([refreshSecondary(sub.slug), fetchCatalog()]);
                if (sub.status === 'accepted') {
                    setActiveProblem((prev) => (prev && prev.slug === sub.slug ? { ...prev, solved: true } : prev));
                    loadProblem(sub.slug, sub.language);
                    setToast({ variant: 'success', message: `Accepted! Testcases Passed: ${sub.passedCount}/${sub.totalCount}.` });
                }
            }
            return sub;
        } catch {
            return null;
        }
    }, [fetchCatalog, loadProblem, refreshSecondary]);

    useEffect(() => {
        api('/coding/languages')
            .then((res) => setLanguageCapabilities(Array.isArray(res?.languages) ? res.languages : []))
            .catch(() => {});
        refreshSecondary();
        try {
            const savedSubId = window.localStorage.getItem('sb:activeSubmissionId');
            if (savedSubId) pollSubmissionStatus(savedSubId);
        } catch { /* ignore */ }
    }, [pollSubmissionStatus, refreshSecondary]);

    useEffect(() => {
        fetchCatalog();
    }, [fetchCatalog]);

    useEffect(() => {
        if (!activeSubmission?.submissionId || TERMINAL_STATUSES.has(activeSubmission.status)) return undefined;
        const timer = setInterval(() => {
            pollSubmissionStatus(activeSubmission.submissionId);
        }, 450);
        return () => clearInterval(timer);
    }, [activeSubmission, pollSubmissionStatus]);

    useEffect(() => {
        const onMove = (e) => {
            if (draggingRef.current) {
                const next = Math.min(62, Math.max(30, Math.round((e.clientX / window.innerWidth) * 100)));
                setSplitPct(next);
            }
            if (horizontalDragRef.current) {
                const nextH = Math.min(460, Math.max(150, Math.round(window.innerHeight - e.clientY - 40)));
                setConsoleHeightPx(nextH);
            }
        };
        const onUp = () => {
            draggingRef.current = false;
            horizontalDragRef.current = false;
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, []);

    const handleLanguageChange = async (nextLang) => {
        if (isDirty && activeProblem && typeof window !== 'undefined' && typeof window.confirm === 'function') {
            // Save current draft automatically before switching languages
            api(`/coding/problems/${activeProblem.slug}/draft`, {
                method: 'PUT',
                body: { language, code }
            }).catch(() => {});
        }
        setLanguage(nextLang);
        if (!activeProblem) return;
        let nextCode = resolveLocalDraftOrStarter(activeProblem, nextLang);
        try {
            const draftRes = await api(`/coding/problems/${activeProblem.slug}/draft?language=${encodeURIComponent(nextLang)}`);
            if (draftRes?.draft?.code) nextCode = draftRes.draft.code;
        } catch { /* fallback to local draft or starter */ }
        setCode(nextCode);
        setBaselineCode(nextCode);
    };

    const handleSaveDraft = async () => {
        if (!activeProblem) return;
        try {
            const res = await api(`/coding/problems/${activeProblem.slug}/draft`, {
                method: 'PUT',
                body: { language, code }
            });
            window.localStorage.setItem(`sb:coding:${activeProblem.slug}:${language}`, String(code || ''));
            const ts = res?.draft?.updated_at
                ? new Date(res.draft.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            setSavedAt(ts);
            setBaselineCode(code);
            setToast({ variant: 'success', message: 'Draft saved cleanly.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to save draft.' });
        }
    };

    const handleResetStarter = () => {
        if (!activeProblem) return;
        if (isDirty && typeof window !== 'undefined' && typeof window.confirm === 'function') {
            if (!window.confirm('Discard unsaved edits and restore the starter template?')) return;
        }
        const starter = activeProblem.starterCode?.[language] || '';
        setCode(starter);
        setBaselineCode(starter);
        try { window.localStorage.removeItem(`sb:coding:${activeProblem.slug}:${language}`); } catch { /* ignore */ }
        api(`/coding/problems/${activeProblem.slug}/draft`, {
            method: 'PUT',
            body: { language, code: starter }
        }).catch(() => {});
    };

    const nextProblemSlug = useMemo(() => {
        if (!activeProblem || problems.length < 2) return null;
        const idx = problems.findIndex((p) => p.slug === activeProblem.slug);
        if (idx === -1) return problems[0]?.slug || null;
        return problems[(idx + 1) % problems.length]?.slug || null;
    }, [activeProblem, problems]);

    const handleToggleBookmark = async (slug) => {
        try {
            const res = await api(`/coding/problems/${slug}/bookmark`, { method: 'POST' });
            setProblems((prev) => prev.map((p) => (p.slug === slug ? { ...p, bookmarked: res.bookmarked } : p)));
            setActiveProblem((prev) => (prev && prev.slug === slug ? { ...prev, bookmarked: res.bookmarked } : prev));
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to update bookmark.' });
        }
    };

    const handleToggleHelpful = async () => {
        if (!activeProblem) return;
        try {
            const res = await api(`/coding/problems/${activeProblem.slug}/helpful`, { method: 'POST' });
            setActiveProblem((prev) => (prev ? { ...prev, helpfulCount: res.helpfulCount, userVotedHelpful: res.userVotedHelpful } : prev));
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to update helpful vote.' });
        }
    };

    const handleSubmitFeedback = async (e) => {
        e.preventDefault();
        if (!activeProblem || !feedbackMessage.trim() || feedbackBusy) return;
        setFeedbackBusy(true);
        try {
            await api(`/coding/problems/${activeProblem.slug}/feedback`, {
                method: 'POST',
                body: { category: feedbackCategory, message: feedbackMessage.trim() }
            });
            setFeedbackMessage('');
            setShowFeedback(false);
            setToast({ variant: 'success', message: 'Thank you — feedback recorded for curriculum admins.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to submit feedback.' });
        } finally {
            setFeedbackBusy(false);
        }
    };

    const handleToggleShareSubmission = async (subId) => {
        try {
            const res = await api(`/coding/submissions/${subId}/share`, { method: 'POST' });
            setSubmissions((prev) => prev.map((s) => (s.id === subId ? { ...s, is_shared: res.is_shared } : s)));
            await refreshSecondary(activeProblem?.slug);
            setToast({ variant: 'success', message: res.is_shared ? 'Submission shared to Public Submissions.' : 'Removed from Public Submissions.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to share submission.' });
        }
    };

    const handleRestoreSubmissionCode = async (subRow) => {
        let codeToLoad = subRow.code;
        if (!codeToLoad && subRow.id) {
            const st = await api(`/coding/submissions/${subRow.id}/status`).catch(() => null);
            codeToLoad = st?.submission?.code;
        }
        if (!codeToLoad) return;
        if (isDirty && typeof window !== 'undefined' && typeof window.confirm === 'function') {
            if (!window.confirm('Replace current editor code with this submission?')) return;
        }
        if (subRow.language && subRow.language !== language) setLanguage(subRow.language);
        setCode(codeToLoad);
        setBaselineCode(codeToLoad);
        setToast({ variant: 'info', message: `Restored ${subRow.language} code into the editor.` });
    };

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
        setLeftTab('submissions');
        setSubmissionsScope('mine');
        setSubmitting(true);
        const idemKey = createIdempotencyKey('sb-sub');
        try {
            const res = await api('/coding/submit', {
                method: 'POST',
                headers: { 'Idempotency-Key': idemKey },
                body: {
                    slug: activeProblem.slug,
                    language,
                    code,
                    async: true,
                    idempotencyKey: idemKey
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
                totalCount: res.totalCount || activeProblem.totalEvaluationCases || 15,
                progressPct: res.progressPct ?? 0,
                memoryKb: res.memoryKb ?? null,
                memoryMeasured: Boolean(res.memoryMeasured),
                runtimeVersion: res.runtimeVersion
            };
            setActiveSubmission(initial);
            if (res.submissionId) {
                try { window.localStorage.setItem('sb:activeSubmissionId', res.submissionId); } catch { /* ignore */ }
                setTimeout(() => pollSubmissionStatus(res.submissionId), 150);
            }
        } catch (err) {
            setSubmitting(false);
            setToast({ variant: 'error', message: err?.message || 'Submission failed.' });
        }
    };

    const handleCancelSubmission = async (subId) => {
        if (!subId) return;
        try {
            await api(`/coding/submissions/${subId}/cancel`, { method: 'POST' });
            try { window.localStorage.removeItem('sb:activeSubmissionId'); } catch { /* ignore */ }
            setSubmitting(false);
            setActiveSubmission((prev) => (prev && prev.submissionId === subId ? { ...prev, status: 'cancelled', verdict: 'cancelled', progressPct: 100 } : prev));
            await refreshSecondary(activeProblem?.slug);
            setToast({ variant: 'info', message: 'Submission cancelled cleanly.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to cancel submission.' });
        }
    };

    const handleRetrySubmission = async (subId) => {
        if (!subId || submitting) return;
        setSubmitting(true);
        const idemKey = createIdempotencyKey('sb-retry');
        try {
            const res = await api(`/coding/submissions/${subId}/retry`, {
                method: 'POST',
                headers: { 'Idempotency-Key': idemKey },
                body: { idempotencyKey: idemKey }
            });
            setActiveSubmission({
                submissionId: res.submissionId,
                slug: activeProblem?.slug,
                language: res.submission?.language || language,
                status: res.status || 'queued',
                verdict: res.verdict || 'queued',
                passedCount: 0,
                executedCount: 0,
                totalCount: res.totalCount || activeProblem?.totalEvaluationCases || 15,
                progressPct: 0,
                runtimeVersion: res.runtimeVersion
            });
            if (res.submissionId) {
                try { window.localStorage.setItem('sb:activeSubmissionId', res.submissionId); } catch { /* ignore */ }
                setTimeout(() => pollSubmissionStatus(res.submissionId), 150);
            }
            setToast({ variant: 'info', message: 'Retrying submission against evaluation suite.' });
        } catch (err) {
            setSubmitting(false);
            setToast({ variant: 'error', message: err?.message || 'Unable to retry submission.' });
        }
    };

    const toggleCompareSelection = (subId) => {
        setCompareIds((prev) => {
            if (prev.includes(subId)) return prev.filter((id) => id !== subId);
            if (prev.length >= 2) return [prev[1], subId];
            return [...prev, subId];
        });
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
            setToast({ variant: 'error', message: err?.message || 'AI Hint request failed.' });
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
                body: { slug: activeProblem.slug, language, code }
            });
            setExplanation(res);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'AI walkthrough is currently unavailable.' });
        } finally {
            setExplainLoading(false);
        }
    };

    const joinContest = async (contestId) => {
        setJoiningId(contestId);
        try {
            await api(`/coding/contests/${contestId}/join`, { method: 'POST' });
            await refreshSecondary();
            setToast({ variant: 'success', message: 'Registered for coding contest.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to register for contest.' });
        } finally {
            setJoiningId(null);
        }
    };

    const sampleTests = useMemo(() => activeProblem?.sampleTests || [], [activeProblem]);
    const activeSample = selectedCaseIdx >= 0 ? (sampleTests[selectedCaseIdx] || sampleTests[0]) : null;
    const isTerminalActive = activeSubmission && TERMINAL_STATUSES.has(activeSubmission.status);
    const problemSubmissions = useMemo(() => (
        activeProblem ? submissions.filter((s) => s.slug === activeProblem.slug) : submissions
    ), [activeProblem, submissions]);

    const visibleSubmissionRows = submissionsScope === 'public' ? publicSubmissions : problemSubmissions;

    return (
        <div className="space-y-4 pb-20">
            <Header
                title="SkillBridge Coding Arena"
                subtitle="Multi-language practice hub, starter-stub workspace, and real-time isolated evaluation."
            />

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <Tabs
                    activeKey={workspaceView === 'arena' ? 'hub' : workspaceView}
                    onChange={(k) => {
                        setWorkspaceView(k);
                        if (k === 'hub') fetchCatalog();
                    }}
                    items={[
                        { key: 'hub', label: 'Practice Hub', icon: Code2 },
                        { key: 'contests', label: 'Coding Contests', icon: Trophy },
                        { key: 'leaderboard', label: 'Leaderboard', icon: Sparkles }
                    ]}
                />

                {workspaceView === 'arena' && activeProblem && (
                    <div className="flex flex-wrap items-center gap-2">
                        <ActionButton type="button" size="sm" variant="outline" icon={ArrowLeft} onClick={returnToHub}>
                            Back to Questions
                        </ActionButton>
                        <label htmlFor="coding-problem-select" className="sr-only">Select Problem</label>
                        <select
                            id="coding-problem-select"
                            value={activeProblem.slug}
                            onChange={(e) => loadProblem(e.target.value, language)}
                            className="rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-semibold text-ink max-w-[260px]"
                        >
                            {problems.map((p, idx) => (
                                <option key={p.slug} value={p.slug}>
                                    {idx + 1}. {p.title} ({p.difficulty}{p.solved ? ' · Solved' : ''})
                                </option>
                            ))}
                        </select>
                        <button
                            type="button"
                            onClick={() => handleToggleBookmark(activeProblem.slug)}
                            aria-label="Toggle bookmark"
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 ${
                                activeProblem.bookmarked
                                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                                    : 'border-border bg-white text-ink-soft hover:border-teal'
                            }`}
                        >
                            <Bookmark size={13} fill={activeProblem.bookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
                            {activeProblem.bookmarked ? 'Bookmarked' : 'Bookmark'}
                        </button>
                    </div>
                )}
            </div>

            {workspaceView === 'hub' && (
                <div className="space-y-4">
                    {overview && (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <Card className="space-y-1.5">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Solved Progress</div>
                                <div className="flex items-baseline justify-between">
                                    <span className="text-2xl font-bold text-ink">{overview.solvedCount}/{overview.totalProblems}</span>
                                    <span className="mono text-xs font-semibold text-blue-600">{overview.completionPct}%</span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-paper overflow-hidden border border-border">
                                    <div className="h-full bg-blue-600 transition-all" style={{ width: `${overview.completionPct}%` }} />
                                </div>
                                <div className="text-[11px] text-muted">
                                    Attempted {overview.attemptedCount} · Not Attempted {overview.notAttemptedCount}
                                </div>
                            </Card>

                            <Card className="space-y-1.5">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Earned Score</div>
                                <div className="flex items-baseline justify-between">
                                    <span className="text-2xl font-bold text-ink">{overview.totalEarnedScore}/{overview.maxAvailableScore}</span>
                                    <Badge variant="default">{overview.acceptanceRate}% Acc.</Badge>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-paper overflow-hidden border border-border">
                                    <div
                                        className="h-full bg-teal transition-all"
                                        style={{ width: `${overview.maxAvailableScore ? Math.min(100, Math.round((overview.totalEarnedScore / overview.maxAvailableScore) * 100)) : 0}%` }}
                                    />
                                </div>
                                <div className="text-[11px] text-muted">Capped best marks per problem</div>
                            </Card>

                            <Card className="space-y-2">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Difficulty Breakdown</div>
                                <div className="flex flex-wrap gap-1.5 text-xs">
                                    <Badge variant="default">Easy {overview.difficultyStats?.easy?.solved || 0}/{overview.difficultyStats?.easy?.total || 0}</Badge>
                                    <Badge variant="amber">Medium {overview.difficultyStats?.medium?.solved || 0}/{overview.difficultyStats?.medium?.total || 0}</Badge>
                                    <Badge variant="coral">Hard {overview.difficultyStats?.hard?.solved || 0}/{overview.difficultyStats?.hard?.total || 0}</Badge>
                                </div>
                            </Card>

                            <Card className="space-y-1.5">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Coding Streak</div>
                                <div className="flex items-center gap-2">
                                    <Flame size={20} className="text-amber" aria-hidden="true" />
                                    <span className="text-2xl font-bold text-ink">{overview.streakDays || 0} day{overview.streakDays === 1 ? '' : 's'}</span>
                                </div>
                                <div className="text-[11px] text-muted">Calculated from verified submissions</div>
                            </Card>
                        </div>
                    )}

                    <Card className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative flex-1 min-w-[200px]">
                                <Search size={14} className="absolute left-2.5 top-2.5 text-muted" aria-hidden="true" />
                                <input
                                    type="search"
                                    aria-label="Search coding questions"
                                    value={searchText}
                                    onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
                                    placeholder="Search questions by title or topic..."
                                    className="w-full rounded-lg border border-border bg-white pl-8 pr-3 py-1.5 text-xs text-ink"
                                />
                            </div>
                            <select
                                aria-label="Filter by difficulty"
                                value={difficultyFilter}
                                onChange={(e) => { setDifficultyFilter(e.target.value); setPage(1); }}
                                className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-ink"
                            >
                                <option value="all">All Difficulties</option>
                                <option value="easy">Easy</option>
                                <option value="medium">Medium</option>
                                <option value="hard">Hard</option>
                            </select>
                            <select
                                aria-label="Filter by topic"
                                value={topicFilter}
                                onChange={(e) => { setTopicFilter(e.target.value); setPage(1); }}
                                className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-ink"
                            >
                                <option value="all">All Topics</option>
                                {(overview?.availableTopics || []).map((t) => (
                                    <option key={t} value={t}>#{t}</option>
                                ))}
                            </select>
                            <select
                                aria-label="Filter by status"
                                value={statusFilter}
                                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                                className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-ink"
                            >
                                <option value="all">All Statuses</option>
                                <option value="solved">Solved</option>
                                <option value="attempted">Attempted</option>
                                <option value="not_attempted">Not Attempted</option>
                            </select>
                            {(overview?.availableCompanies || []).length > 0 && (
                                <select
                                    aria-label="Filter by company"
                                    value={companyFilter}
                                    onChange={(e) => { setCompanyFilter(e.target.value); setPage(1); }}
                                    className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-ink"
                                >
                                    <option value="all">All Companies</option>
                                    {overview.availableCompanies.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </select>
                            )}
                            <button
                                type="button"
                                onClick={() => { setBookmarkedOnly((p) => !p); setPage(1); }}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 ${
                                    bookmarkedOnly ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-border bg-white text-ink-soft'
                                }`}
                            >
                                <Bookmark size={12} aria-hidden="true" /> Bookmarked
                            </button>
                            <button
                                type="button"
                                onClick={() => { setRecommendedOnly((p) => !p); setPage(1); }}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                                    recommendedOnly ? 'border-teal bg-tealLight/60 text-teal' : 'border-border bg-white text-ink-soft'
                                }`}
                            >
                                Recommended
                            </button>
                            <select
                                aria-label="Sort problems"
                                value={sortBy}
                                onChange={(e) => { setSortBy(e.target.value); setPage(1); }}
                                className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs text-ink"
                            >
                                <option value="order">Sort: Default</option>
                                <option value="difficulty">Sort: Difficulty</option>
                                <option value="score">Sort: Best Score</option>
                                <option value="recent">Sort: Recent Activity</option>
                                <option value="completion">Sort: Completion</option>
                            </select>
                        </div>

                        <div className="overflow-x-auto rounded-xl border border-border">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead className="bg-paper text-[11px] uppercase tracking-wide text-muted border-b border-border">
                                    <tr>
                                        <th className="py-2 px-2 font-semibold">QUESTION</th>
                                        <th className="py-2 px-2 font-semibold">DIFFICULTY</th>
                                        <th className="py-2 px-2 font-semibold">TESTCASES PASSED</th>
                                        <th className="py-2 px-2 font-semibold">SCORE</th>
                                        <th className="py-2 px-2 font-semibold">STATUS</th>
                                        <th className="py-2 px-2 font-semibold text-center">BOOKMARK</th>
                                        <th className="py-2 px-2 font-semibold text-right">OPEN</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border bg-white">
                                    {problems.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="py-8 text-center text-muted">
                                                No matching questions found. Adjust your filters to explore all problems.
                                            </td>
                                        </tr>
                                    ) : (
                                        problems.map((row) => {
                                            const st = statusMeta(row.studentStatus);
                                            const tcPct = row.totalTests ? Math.min(100, Math.round((row.bestPassed / row.totalTests) * 100)) : 0;
                                            const scPct = row.maxScore ? Math.min(100, Math.round((row.bestScore / row.maxScore) * 100)) : 0;
                                            return (
                                                <tr key={row.slug} className="hover:bg-paper/60 transition">
                                                    <td className="py-2.5 px-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => openWorkspaceForProblem(row.slug)}
                                                            className="font-semibold text-ink hover:text-blue-600 text-left"
                                                        >
                                                            {row.title}
                                                        </button>
                                                        <div className="flex flex-wrap items-center gap-1 mt-1">
                                                            {(row.topicTags || []).slice(0, 2).map((t) => (
                                                                <span key={t} className="rounded bg-paper px-1.5 py-0.5 text-[10px] text-muted">#{t}</span>
                                                            ))}
                                                            {(row.companies || []).slice(0, 1).map((c) => (
                                                                <span key={c} className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700">{c}</span>
                                                            ))}
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-2 whitespace-nowrap">
                                                        <Badge variant={difficultyBadgeVariant(row.difficulty)}>
                                                            {row.difficulty}
                                                        </Badge>
                                                    </td>
                                                    <td className="py-2.5 px-2 w-[118px]">
                                                        <div className="flex justify-between mono text-[11px] font-semibold text-ink">
                                                            <span>{row.bestPassed ?? 0}/{row.totalTests ?? 0}</span>
                                                            <span className="text-muted">{tcPct}%</span>
                                                        </div>
                                                        <div className="h-1.5 w-full rounded-full bg-paper overflow-hidden my-1">
                                                            <div className="h-full bg-blue-600" style={{ width: `${tcPct}%` }} />
                                                        </div>
                                                        <div className="text-[10px] text-muted mono">
                                                            Latest Attempt: {row.latestPassed ?? 0}/{row.latestTotal ?? row.totalTests ?? 0}
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-2 w-[112px]">
                                                        <div className="flex justify-between mono text-[11px] font-semibold text-ink">
                                                            <span>{Math.min(row.maxScore || 100, row.bestScore ?? 0)}/{row.maxScore || 100}</span>
                                                            <span className="text-muted">{scPct}%</span>
                                                        </div>
                                                        <div className="h-1.5 w-full rounded-full bg-paper overflow-hidden my-1">
                                                            <div className="h-full bg-teal" style={{ width: `${scPct}%` }} />
                                                        </div>
                                                        <div className="text-[10px] text-muted mono">
                                                            Latest Score: {Math.min(row.maxScore || 100, row.latestScore ?? 0)}/{row.maxScore || 100}
                                                        </div>
                                                    </td>
                                                    <td className="py-2.5 px-2 whitespace-nowrap">
                                                        <Badge variant={st.variant}>{st.label}</Badge>
                                                    </td>
                                                    <td className="py-2.5 px-2 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleBookmark(row.slug)}
                                                            aria-label={`Bookmark ${row.title}`}
                                                            className={`p-1.5 rounded-lg border transition ${
                                                                row.bookmarked
                                                                    ? 'border-blue-400 bg-blue-50 text-blue-600'
                                                                    : 'border-border bg-white text-muted hover:text-ink'
                                                            }`}
                                                        >
                                                            <Bookmark size={13} fill={row.bookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
                                                        </button>
                                                    </td>
                                                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                                                        <ActionButton
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            icon={ArrowRight}
                                                            onClick={() => openWorkspaceForProblem(row.slug)}
                                                        >
                                                            Open
                                                        </ActionButton>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted pt-1 pr-16 sm:pr-20">
                            <span>
                                {hubLoading ? 'Refreshing problem catalog… · ' : ''}Page {pagination.page} of {pagination.totalPages} · {pagination.total} questions
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                                <select
                                    aria-label="Questions per page"
                                    value={pageSize}
                                    onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                                    className="rounded-lg border border-border bg-white px-2 py-1 text-xs text-ink"
                                >
                                    <option value={10}>10 / page</option>
                                    <option value={20}>20 / page</option>
                                    <option value={50}>50 / page</option>
                                </select>
                                <ActionButton
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={pagination.page <= 1}
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                >
                                    Prev
                                </ActionButton>
                                <ActionButton
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={pagination.page >= pagination.totalPages}
                                    onClick={() => setPage((p) => p + 1)}
                                >
                                    Next
                                </ActionButton>
                            </div>
                        </div>
                    </Card>
                </div>
            )}

            {workspaceView === 'arena' && (
                <div className="flex flex-col lg:flex-row gap-3 items-stretch">
                    {/* LEFT PANEL (~42% width, independently scrollable) */}
                    {!descriptionCollapsed && (
                        <div
                            style={{ flexBasis: `${splitPct}%` }}
                            className="w-full lg:w-auto lg:shrink-0 lg:grow-0 flex flex-col gap-3 min-w-0 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto"
                        >
                            <Card className="space-y-3 flex-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Tabs
                                        activeKey={leftTab}
                                        onChange={setLeftTab}
                                        items={[
                                            { key: 'description', label: 'Description', icon: BookOpen },
                                            { key: 'editorial', label: 'Editorial', icon: Sparkles },
                                            { key: 'submissions', label: `Submissions (${problemSubmissions.length})`, icon: History }
                                        ]}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setDescriptionCollapsed(true)}
                                        className="rounded-lg border border-border px-2 py-1 text-[11px] text-muted hover:text-ink"
                                        title="Collapse description panel"
                                    >
                                        Collapse
                                    </button>
                                </div>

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
                                                <Badge variant={difficultyBadgeVariant(activeProblem.difficulty)}>
                                                    {activeProblem.difficulty}
                                                </Badge>
                                                <Badge variant="slate">{activeProblem.points} pts</Badge>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                                            <Badge variant="slate">Time Limit: {activeProblem.timeLimitMs || 1500} ms</Badge>
                                            <Badge variant="slate">Memory Limit: {activeProblem.memoryLimitMb || 64} MB</Badge>
                                            <Badge variant="slate">Best Score: {activeProblem.bestScore || 0}/{activeProblem.maxScore || activeProblem.points}</Badge>
                                        </div>

                                        <p className="text-xs sm:text-sm text-ink-soft leading-relaxed whitespace-pre-line">
                                            {formatMathNotation(activeProblem.description)}
                                        </p>

                                        <div className="rounded-xl border border-border bg-paper/70 p-3 text-xs space-y-1">
                                            <div className="font-semibold text-ink uppercase text-[11px]">Your Task & Function Signature</div>
                                            <p className="mono text-[11px] text-ink">
                                                {language === 'sql'
                                                    ? 'Write a single read-only SELECT / WITH SQL query against the defined schema tables.'
                                                    : `Implement function \`${activeProblem.entryFunction || 'solution'}\` cleanly inside the provided starter scaffold. Return the expected output directly (no custom stdin/stdout parsing needed for function problems).`}
                                            </p>
                                        </div>

                                        {activeProblem.inputFormat && (
                                            <p className="text-xs text-ink"><strong>Input Format:</strong> {formatMathNotation(activeProblem.inputFormat)}</p>
                                        )}
                                        {activeProblem.outputFormat && (
                                            <p className="text-xs text-ink"><strong>Output Format:</strong> {formatMathNotation(activeProblem.outputFormat)}</p>
                                        )}

                                        <div className="space-y-2 pt-1">
                                            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Examples</h3>
                                            {sampleTests.map((ex, i) => (
                                                <div key={ex.index || i} className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs space-y-1">
                                                    <div className="font-semibold text-ink">Example {i + 1}</div>
                                                    <div className="mono text-[11px] text-ink break-all">
                                                        <strong>Input:</strong> {ex.sqlSetup ? ex.sqlSetup : JSON.stringify(ex.args)}
                                                    </div>
                                                    <div className="mono text-[11px] text-ink break-all">
                                                        <strong>Output:</strong> {JSON.stringify(ex.expected)}
                                                    </div>
                                                </div>
                                            ))}
                                            {activeProblem.sampleExplanation && (
                                                <p className="text-xs text-muted bg-paper/50 rounded-lg p-2.5">
                                                    <strong>Explanation:</strong> {formatMathNotation(activeProblem.sampleExplanation)}
                                                </p>
                                            )}
                                        </div>

                                        {activeProblem.constraints && (
                                            <div className="mono text-[11px] text-ink bg-paper p-2.5 rounded-lg border border-border">
                                                <strong>Constraints:</strong> {formatMathNotation(activeProblem.constraints)}
                                            </div>
                                        )}

                                        <div className="space-y-2 border-t border-border pt-2.5 text-xs">
                                            <button
                                                type="button"
                                                onClick={() => setShowTopics((p) => !p)}
                                                className="flex w-full items-center justify-between font-semibold text-ink"
                                            >
                                                <span>Topics ({(activeProblem.topicTags || []).length})</span>
                                                {showTopics ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                            </button>
                                            {showTopics && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {(activeProblem.topicTags || []).map((tag) => (
                                                        <Badge key={tag} variant="slate">#{tag}</Badge>
                                                    ))}
                                                </div>
                                            )}

                                            {Array.isArray(activeProblem.companies) && activeProblem.companies.length > 0 && (
                                                <div>
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowCompanies((p) => !p)}
                                                        className="flex w-full items-center justify-between font-semibold text-ink"
                                                    >
                                                        <span>Companies ({activeProblem.companies.length})</span>
                                                        {showCompanies ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                                    </button>
                                                    {showCompanies && (
                                                        <div className="flex flex-wrap gap-1.5 mt-1">
                                                            {activeProblem.companies.map((c) => (
                                                                <Badge key={c} variant="slate">{c}</Badge>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {Array.isArray(activeProblem.hints) && activeProblem.hints.length > 0 && (
                                                <div>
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

                                        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
                                            <ActionButton
                                                type="button"
                                                size="sm"
                                                variant={activeProblem.userVotedHelpful ? 'primary' : 'outline'}
                                                icon={ThumbsUp}
                                                onClick={handleToggleHelpful}
                                            >
                                                Helpful ({activeProblem.helpfulCount || 0})
                                            </ActionButton>
                                            <ActionButton
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                icon={MessageSquarePlus}
                                                onClick={() => setShowFeedback((p) => !p)}
                                            >
                                                Give Feedback
                                            </ActionButton>
                                        </div>

                                        {showFeedback && (
                                            <form onSubmit={handleSubmitFeedback} className="rounded-xl border border-border bg-paper/70 p-3 space-y-2 text-xs">
                                                <div className="font-semibold text-ink">Report Issue or Suggest Improvement</div>
                                                <select
                                                    aria-label="Feedback category"
                                                    value={feedbackCategory}
                                                    onChange={(e) => setFeedbackCategory(e.target.value)}
                                                    className="w-full rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs"
                                                >
                                                    <option value="unclear_description">Unclear description</option>
                                                    <option value="incorrect_example">Incorrect example</option>
                                                    <option value="incorrect_constraint">Incorrect constraint</option>
                                                    <option value="starter_template">Starter template issue</option>
                                                    <option value="judge_issue">Judge evaluation issue</option>
                                                    <option value="other">Other</option>
                                                </select>
                                                <textarea
                                                    rows={2}
                                                    required
                                                    value={feedbackMessage}
                                                    onChange={(e) => setFeedbackMessage(e.target.value)}
                                                    placeholder="Describe what needs attention..."
                                                    className="w-full rounded-lg border border-border bg-white p-2 text-xs"
                                                />
                                                <div className="flex gap-2 justify-end">
                                                    <ActionButton type="button" size="sm" variant="outline" onClick={() => setShowFeedback(false)}>
                                                        Cancel
                                                    </ActionButton>
                                                    <ActionButton type="submit" size="sm" variant="primary" loading={feedbackBusy}>
                                                        Submit Feedback
                                                    </ActionButton>
                                                </div>
                                            </form>
                                        )}
                                    </div>
                                )}

                                {leftTab === 'editorial' && activeProblem && (
                                    <div className="space-y-3 text-xs">
                                        {activeProblem.editorial?.locked ? (
                                            <div className="rounded-xl border border-border bg-paper p-4 space-y-1.5">
                                                <div className="font-semibold text-ink">Editorial Locked</div>
                                                <p className="text-muted">{activeProblem.editorial.message}</p>
                                            </div>
                                        ) : (
                                            <div className="space-y-2.5">
                                                <div className="flex flex-wrap gap-1.5">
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
                                    <div className="space-y-3">
                                        {activeSubmission && (
                                            <div className="rounded-xl border border-border bg-paper/70 p-3.5 space-y-2">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <Badge variant={activeSubmission.status === 'accepted' ? 'default' : (isTerminalActive ? 'coral' : 'amber')}>
                                                            {VERDICT_LABELS[activeSubmission.verdict || activeSubmission.status] || activeSubmission.status}
                                                        </Badge>
                                                        {activeSubmission.runtimeVersion && (
                                                            <Badge variant="slate">{activeSubmission.runtimeVersion}</Badge>
                                                        )}
                                                    </div>
                                                    {isTerminalActive ? (
                                                        <span className="mono text-[11px] text-muted">
                                                            {activeSubmission.runtimeMs ?? 0} ms · {formatMemoryKb(activeSubmission.memoryKb, activeSubmission.memoryMeasured)}
                                                        </span>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCancelSubmission(activeSubmission.submissionId)}
                                                            className="rounded-lg border border-coral/40 bg-white px-2.5 py-1 text-[11px] font-semibold text-coral hover:bg-coralLight/50"
                                                        >
                                                            Cancel
                                                        </button>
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

                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setSubmissionsScope('mine')}
                                                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold border ${
                                                        submissionsScope === 'mine' ? 'border-teal bg-tealLight/60 text-teal' : 'border-border bg-white text-ink-soft'
                                                    }`}
                                                >
                                                    Your Submissions ({problemSubmissions.length})
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setSubmissionsScope('public')}
                                                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold border ${
                                                        submissionsScope === 'public' ? 'border-teal bg-tealLight/60 text-teal' : 'border-border bg-white text-ink-soft'
                                                    }`}
                                                >
                                                    Public Submissions ({publicSubmissions.length})
                                                </button>
                                            </div>
                                            {submissionsScope === 'mine' && compareIds.length === 2 && (
                                                <ActionButton type="button" size="sm" variant="outline" onClick={() => setCompareOpen(true)}>
                                                    Compare Attempts (2)
                                                </ActionButton>
                                            )}
                                        </div>

                                        <div className="overflow-x-auto rounded-xl border border-border">
                                            <table className="w-full text-left border-collapse text-[11px]">
                                                <thead className="bg-paper text-[10px] uppercase tracking-wide text-muted border-b border-border">
                                                    <tr>
                                                        <th className="py-2 px-2.5">DATE</th>
                                                        <th className="py-2 px-2.5">RUNTIME</th>
                                                        <th className="py-2 px-2.5">MEMORY</th>
                                                        <th className="py-2 px-2.5">LANGUAGE</th>
                                                        <th className="py-2 px-2.5">STATUS</th>
                                                        <th className="py-2 px-2.5 text-right">ACTIONS</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-border bg-white">
                                                    {visibleSubmissionRows.length === 0 ? (
                                                        <tr>
                                                            <td colSpan={6} className="py-6 text-center text-muted">
                                                                {submissionsScope === 'public'
                                                                    ? 'No publicly shared accepted submissions for this problem yet.'
                                                                    : 'No submissions yet for this problem. Click Submit to evaluate.'}
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        visibleSubmissionRows.map((row) => {
                                                            const verdictKey = row.verdict || row.status;
                                                            const ext = EXT_BY_LANGUAGE[row.language] || 'txt';
                                                            return (
                                                                <tr key={row.id} className="hover:bg-paper/60">
                                                                    <td className="py-2 px-2.5 whitespace-nowrap text-muted">
                                                                        {row.created_at ? new Date(row.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Just now'}
                                                                        {row.author_alias && <span className="block text-[10px]">by {row.author_alias}</span>}
                                                                    </td>
                                                                    <td className="py-2 px-2.5 mono">{row.runtime_ms ?? 0} ms</td>
                                                                    <td className="py-2 px-2.5 mono">{formatMemoryKb(row.memory_kb, row.memory_measured)}</td>
                                                                    <td className="py-2 px-2.5 font-medium">{row.language}</td>
                                                                    <td className="py-2 px-2.5">
                                                                        <Badge variant={verdictKey === 'accepted' ? 'default' : 'coral'}>
                                                                            {VERDICT_LABELS[verdictKey] || verdictKey}
                                                                        </Badge>
                                                                        <span className="ml-1 mono text-[10px] text-muted">{row.passed_count ?? 0}/{row.total_count ?? 0}</span>
                                                                    </td>
                                                                    <td className="py-2 px-2.5 text-right whitespace-nowrap">
                                                                        <div className="inline-flex items-center gap-1">
                                                                            <button
                                                                                type="button"
                                                                                title="View submission details"
                                                                                aria-label="View submission details"
                                                                                onClick={async () => {
                                                                                    if (row.code) {
                                                                                        setInspectedSubmission({
                                                                                            submissionId: row.id,
                                                                                            title: row.title || activeProblem?.title,
                                                                                            language: row.language,
                                                                                            runtimeVersion: row.runtime_version,
                                                                                            status: row.status,
                                                                                            verdict: verdictKey,
                                                                                            passedCount: row.passed_count,
                                                                                            executedCount: row.executed_count || row.total_count,
                                                                                            totalCount: row.total_count,
                                                                                            runtimeMs: row.runtime_ms,
                                                                                            memoryKb: row.memory_kb,
                                                                                            code: row.code,
                                                                                            createdAt: row.created_at
                                                                                        });
                                                                                    } else {
                                                                                        const st = await api(`/coding/submissions/${row.id}/status`).catch(() => null);
                                                                                        if (st?.submission) setInspectedSubmission(st.submission);
                                                                                    }
                                                                                }}
                                                                                className="p-1 rounded border border-border hover:border-teal text-ink-soft"
                                                                            >
                                                                                <Eye size={12} aria-hidden="true" />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                title="Restore code into editor"
                                                                                aria-label="Restore code into editor"
                                                                                onClick={() => handleRestoreSubmissionCode(row)}
                                                                                className="p-1 rounded border border-border hover:border-teal text-ink-soft"
                                                                            >
                                                                                <RotateCcw size={12} aria-hidden="true" />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                title="Download code file"
                                                                                aria-label="Download code file"
                                                                                onClick={async () => {
                                                                                    let dlCode = row.code;
                                                                                    if (!dlCode) {
                                                                                        const st = await api(`/coding/submissions/${row.id}/status`).catch(() => null);
                                                                                        dlCode = st?.submission?.code || '';
                                                                                    }
                                                                                    triggerFileDownload(`${row.slug || activeProblem?.slug || 'solution'}.${ext}`, dlCode);
                                                                                }}
                                                                                className="p-1 rounded border border-border hover:border-teal text-ink-soft"
                                                                            >
                                                                                <Download size={12} aria-hidden="true" />
                                                                            </button>
                                                                            {submissionsScope === 'mine' && (
                                                                                <>
                                                                                    <button
                                                                                        type="button"
                                                                                        title="Retry submission"
                                                                                        aria-label="Retry submission"
                                                                                        onClick={() => handleRetrySubmission(row.id)}
                                                                                        className="p-1 rounded border border-border hover:border-teal text-ink-soft"
                                                                                    >
                                                                                        <RefreshCw size={12} aria-hidden="true" />
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        title={compareIds.includes(row.id) ? 'Remove from comparison' : 'Select attempt to compare (pick 2)'}
                                                                                        aria-label="Select attempt to compare"
                                                                                        onClick={() => toggleCompareSelection(row.id)}
                                                                                        className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                                                                            compareIds.includes(row.id) ? 'border-teal bg-tealLight/60 text-teal' : 'border-border text-muted hover:border-teal'
                                                                                        }`}
                                                                                    >
                                                                                        Cmp
                                                                                    </button>
                                                                                </>
                                                                            )}
                                                                            {submissionsScope === 'mine' && row.status === 'accepted' && (
                                                                                <button
                                                                                    type="button"
                                                                                    title={row.is_shared ? 'Unshare from Public Submissions' : 'Share to Public Submissions'}
                                                                                    aria-label="Share submission"
                                                                                    onClick={() => handleToggleShareSubmission(row.id)}
                                                                                    className={`p-1 rounded border ${row.is_shared ? 'border-blue-500 bg-blue-50 text-blue-600' : 'border-border text-ink-soft hover:border-teal'}`}
                                                                                >
                                                                                    <Share2 size={12} aria-hidden="true" />
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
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
                    )}

                    {descriptionCollapsed && (
                        <div className="flex items-start">
                            <ActionButton type="button" size="sm" variant="outline" onClick={() => setDescriptionCollapsed(false)}>
                                Show Description
                            </ActionButton>
                        </div>
                    )}

                    {/* DRAGGABLE VERTICAL RESIZER */}
                    {!descriptionCollapsed && (
                        <div
                            role="separator"
                            aria-orientation="vertical"
                            aria-label="Resize problem and editor panels"
                            onMouseDown={() => { draggingRef.current = true; }}
                            className="hidden lg:block w-1.5 cursor-col-resize rounded-full bg-border hover:bg-teal transition shrink-0"
                        />
                    )}

                    {/* RIGHT PANEL (~58% width): Editor + Draggable Horizontal Divider + Console */}
                    <div className="flex-1 min-w-0 flex flex-col gap-2">
                        <Card>
                            <CodeEditorPane
                                problem={activeProblem}
                                language={language}
                                languageCapabilities={languageCapabilities}
                                onLanguageChange={handleLanguageChange}
                                code={code}
                                onCodeChange={setCode}
                                onSaveDraft={handleSaveDraft}
                                savedAt={savedAt}
                                dirty={isDirty}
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

                        <div
                            role="separator"
                            aria-orientation="horizontal"
                            aria-label="Resize editor and testcase console"
                            onMouseDown={() => { horizontalDragRef.current = true; }}
                            className="hidden lg:block h-1.5 cursor-row-resize rounded-full bg-border hover:bg-teal transition shrink-0"
                        />

                        <Card style={{ minHeight: `${consoleHeightPx}px` }} className="space-y-3 overflow-y-auto">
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
                                                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                                                        : 'border-border bg-white text-ink-soft'
                                                }`}
                                            >
                                                Case {idx + 1}
                                            </button>
                                        ))}
                                        <button
                                            type="button"
                                            onClick={() => setSelectedCaseIdx(-1)}
                                            className={`rounded-lg px-2.5 py-1 text-xs font-medium border inline-flex items-center gap-1 ${
                                                selectedCaseIdx === -1
                                                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                                                    : 'border-border bg-white text-ink-soft'
                                            }`}
                                        >
                                            <Plus size={12} aria-hidden="true" /> Custom Input
                                        </button>
                                    </div>

                                    {selectedCaseIdx >= 0 && activeSample ? (
                                        <div className="space-y-2 text-xs">
                                            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-2.5">
                                                <div className="text-[11px] font-semibold uppercase text-muted">Input</div>
                                                <pre className="mono text-xs mt-1 text-ink overflow-x-auto whitespace-pre-wrap">
                                                    {activeSample.sqlSetup || JSON.stringify(activeSample.args)}
                                                </pre>
                                            </div>
                                            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-2.5">
                                                <div className="text-[11px] font-semibold uppercase text-muted">Expected Output</div>
                                                <pre className="mono text-xs mt-1 text-ink overflow-x-auto whitespace-pre-wrap">
                                                    {JSON.stringify(activeSample.expected)}
                                                </pre>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between">
                                                <label htmlFor="coding-custom-input" className="text-[11px] font-semibold text-muted uppercase">
                                                    Custom Input (JSON arguments or SQL fixture INSERTs)
                                                </label>
                                                {customInput && (
                                                    <button type="button" onClick={() => setCustomInput('')} className="text-[11px] text-coral hover:underline">
                                                        Clear
                                                    </button>
                                                )}
                                            </div>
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
                                                    {runResult.runtimeMs} ms · {formatMemoryKb(runResult.memoryKb, runResult.memoryMeasured)}
                                                </span>
                                            </div>

                                            {runResult.error && (
                                                <p className="mono text-xs text-coral bg-coralLight/60 p-2.5 rounded-lg">{runResult.error}</p>
                                            )}

                                            {runResult.customResult && (
                                                <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-2.5 text-xs">
                                                    <strong className="uppercase text-[11px] text-muted">Your Custom Output:</strong>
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
                                                            Your Output: {tc.error ? tc.error : JSON.stringify(tc.actual)}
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

            {/* Submission Details Modal */}
            {inspectedSubmission && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
                    <div className="w-full max-w-2xl rounded-2xl border border-border bg-white p-5 shadow-xl space-y-3 max-h-[85vh] overflow-y-auto">
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <h3 className="text-base font-bold text-ink">{inspectedSubmission.title}</h3>
                                <div className="mono text-[11px] text-muted">Submission ID: {inspectedSubmission.submissionId || inspectedSubmission.id}</div>
                            </div>
                            <button
                                type="button"
                                aria-label="Close submission details"
                                onClick={() => setInspectedSubmission(null)}
                                className="rounded-lg border border-border p-1.5 text-muted hover:text-ink"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="flex flex-wrap gap-2 text-xs">
                            <Badge variant={inspectedSubmission.status === 'accepted' ? 'default' : 'coral'}>
                                {VERDICT_LABELS[inspectedSubmission.verdict || inspectedSubmission.status] || inspectedSubmission.status}
                            </Badge>
                            <Badge variant="slate">{inspectedSubmission.language}</Badge>
                            {inspectedSubmission.runtimeVersion && <Badge variant="slate">{inspectedSubmission.runtimeVersion}</Badge>}
                            <Badge variant="slate">Passed {inspectedSubmission.passedCount}/{inspectedSubmission.totalCount}</Badge>
                            <Badge variant="slate">{inspectedSubmission.runtimeMs ?? 0} ms · {formatMemoryKb(inspectedSubmission.memoryKb, inspectedSubmission.memoryMeasured)}</Badge>
                        </div>

                        {inspectedSubmission.error && (
                            <pre className="mono text-[11px] text-coral bg-coralLight/60 p-2.5 rounded-lg overflow-x-auto whitespace-pre-wrap">
                                {inspectedSubmission.error}
                            </pre>
                        )}

                        <pre className="mono text-xs bg-slate-950 text-slate-100 p-3.5 rounded-xl overflow-x-auto whitespace-pre">
                            {inspectedSubmission.code}
                        </pre>
                    </div>
                </div>
            )}
            {/* Compare Two Attempts Modal */}
            {compareOpen && compareIds.length === 2 && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
                    <div className="w-full max-w-4xl rounded-2xl border border-border bg-white p-5 shadow-xl space-y-4 max-h-[85vh] overflow-y-auto">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-bold text-ink">Compare Attempts</h3>
                            <button
                                type="button"
                                aria-label="Close comparison modal"
                                onClick={() => setCompareOpen(false)}
                                className="rounded-lg border border-border p-1.5 text-muted hover:text-ink"
                            >
                                <X size={16} />
                            </button>
                        </div>
                        <div className="grid gap-4 md:grid-cols-2">
                            {compareIds.map((cid, idx) => {
                                const item = submissions.find((s) => s.id === cid);
                                if (!item) return null;
                                return (
                                    <div key={cid} className="rounded-xl border border-border p-3 space-y-2 bg-paper/40">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <span className="font-semibold text-ink">Attempt #{idx + 1} · {item.language}</span>
                                            <Badge variant={item.status === 'accepted' ? 'default' : 'coral'}>
                                                {VERDICT_LABELS[item.verdict || item.status] || item.status}
                                            </Badge>
                                        </div>
                                        <div className="mono text-[11px] text-muted">
                                            Passed {item.passed_count ?? 0}/{item.total_count ?? 0} · {item.runtime_ms ?? 0} ms · {formatMemoryKb(item.memory_kb, item.memory_measured)}
                                        </div>
                                        <pre className="mono text-[11px] bg-slate-950 text-slate-100 p-3 rounded-lg overflow-x-auto max-h-64 whitespace-pre">
                                            {item.code || '// View submission details to inspect source'}
                                        </pre>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
