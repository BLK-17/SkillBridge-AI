export const SUPPORTED_LANGUAGES = ['python', 'c', 'cpp', 'java', 'javascript', 'typescript', 'sql'];

export const EXTENDED_LANGUAGES = ['csharp', 'go', 'rust', 'kotlin', 'ruby', 'php', 'swift', 'r', 'bash'];

export const ALL_LANGUAGES = [...SUPPORTED_LANGUAGES, ...EXTENDED_LANGUAGES];

export const JUDGE_VERDICTS = [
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
    'queued',
    'compiling',
    'running',
    'cancelled'
];

export function redactHiddenTestCases(result = {}) {
    const tests = Array.isArray(result.testResults) ? result.testResults : [];
    return {
        ...result,
        testResults: tests.map((tc) => (tc.hidden
            ? {
                index: tc.index,
                testCaseId: tc.testCaseId || `hidden-${tc.index}`,
                hidden: true,
                category: tc.category || 'hidden',
                passed: Boolean(tc.passed),
                verdict: tc.verdict || (tc.passed ? 'accepted' : 'wrong_answer')
            }
            : tc)),
        hiddenTestsConfidential: true
    };
}

export function formatVerdictSummary(result = {}) {
    const verdict = result.verdict || result.status || 'unknown';
    const pub = `${result.publicPassed ?? result.passedCount ?? 0}/${result.publicTotal ?? result.totalCount ?? 0}`;
    const hid = result.hiddenTotal ? ` · Hidden ${result.hiddenPassed ?? 0}/${result.hiddenTotal}` : '';
    return `${verdict} · Public ${pub}${hid} · Total ${result.passedCount ?? 0}/${result.totalCount ?? 0}`;
}

export class SkillBridgeJudgeClient {
    constructor({ baseUrl = 'http://localhost:4000/api/coding', token = null, fetchImpl = globalThis.fetch } = {}) {
        this.baseUrl = String(baseUrl || '').replace(/\/+$/, '');
        this.token = token;
        this.fetchImpl = fetchImpl;
    }

    async _call(endpoint, method = 'GET', body = null, extraHeaders = {}) {
        const res = await this.fetchImpl(`${this.baseUrl}${endpoint}`, {
            method,
            headers: {
                ...(body ? { 'Content-Type': 'application/json' } : {}),
                ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
                ...extraHeaders
            },
            ...(body ? { body: JSON.stringify(body) } : {})
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error?.message || data?.error || `HTTP ${res.status}`);
        return data;
    }

    getLanguages() {
        return this._call('/languages');
    }

    listProblems(queryString = '') {
        const suffix = queryString ? `?${String(queryString).replace(/^\?/, '')}` : '';
        return this._call(`/problems${suffix}`);
    }

    toggleBookmark(slug) {
        return this._call(`/problems/${encodeURIComponent(slug)}/bookmark`, 'POST');
    }

    getDraft(slug, language) {
        return this._call(`/problems/${encodeURIComponent(slug)}/draft?language=${encodeURIComponent(language)}`);
    }

    saveDraft({ slug, language, code }) {
        return this._call(`/problems/${encodeURIComponent(slug)}/draft`, 'PUT', { language, code });
    }

    shareSubmission(submissionId) {
        return this._call(`/submissions/${encodeURIComponent(submissionId)}/share`, 'POST');
    }

    listPublicSubmissions({ slug = '', language = '' } = {}) {
        const qs = new URLSearchParams();
        if (slug) qs.set('slug', slug);
        if (language) qs.set('language', language);
        const s = qs.toString();
        return this._call(`/submissions/public${s ? `?${s}` : ''}`);
    }

    runSample({ slug, language, code, customInput }) {
        return this._call('/run', 'POST', { slug, language, code, customInput });
    }

    async submitSolution({ slug, language, code, async = false, idempotencyKey = null }) {
        const headers = idempotencyKey ? { 'Idempotency-Key': String(idempotencyKey) } : {};
        const res = await this._call('/submit', 'POST', {
            slug,
            language,
            code,
            async: Boolean(async),
            ...(idempotencyKey ? { idempotencyKey: String(idempotencyKey) } : {})
        }, headers);
        return redactHiddenTestCases(res);
    }

    async cancelSubmission(submissionId) {
        if (!submissionId) throw new Error('submissionId is required');
        return this._call(`/submissions/${encodeURIComponent(submissionId)}/cancel`, 'POST');
    }

    async retrySubmission(submissionId, { idempotencyKey = null } = {}) {
        if (!submissionId) throw new Error('submissionId is required');
        const headers = idempotencyKey ? { 'Idempotency-Key': String(idempotencyKey) } : {};
        const body = idempotencyKey ? { idempotencyKey: String(idempotencyKey) } : {};
        const res = await this._call(`/submissions/${encodeURIComponent(submissionId)}/retry`, 'POST', body, headers);
        return redactHiddenTestCases(res);
    }

    async getSubmissionStatus(submissionId) {
        if (!submissionId) throw new Error('submissionId is required');
        const res = await this._call(`/submissions/${encodeURIComponent(submissionId)}/status`);
        return redactHiddenTestCases(res);
    }

    getWorkerHealth() {
        return this._call('/workers/health');
    }
}
