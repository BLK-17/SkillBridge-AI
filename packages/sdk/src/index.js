export class SkillBridgeApiError extends Error {
    constructor(message, { status = 500, code = 'API_ERROR', details = null } = {}) {
        super(message);
        this.name = 'SkillBridgeApiError';
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

export class SkillBridgeClient {
    constructor({ baseUrl = 'http://localhost:4000/api', token = null, getToken = null, timeoutMs = 15000, fetchImpl = globalThis.fetch } = {}) {
        this.baseUrl = String(baseUrl || '').replace(/\/+$/, '');
        this.token = token;
        this.getToken = typeof getToken === 'function' ? getToken : () => this.token;
        this.timeoutMs = Math.max(500, Number(timeoutMs) || 15000);
        this.fetchImpl = fetchImpl;
    }

    setToken(nextToken) {
        this.token = nextToken || null;
    }

    async request(endpoint, { method = 'GET', body = null, headers = {} } = {}) {
        if (typeof this.fetchImpl !== 'function') {
            throw new SkillBridgeApiError('Fetch implementation is unavailable.', { status: 0, code: 'NO_FETCH' });
        }
        const auth = this.getToken();
        const url = `${this.baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);
        try {
            const res = await this.fetchImpl(url, {
                method,
                signal: controller.signal,
                headers: {
                    ...(body !== null ? { 'Content-Type': 'application/json' } : {}),
                    ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
                    ...headers
                },
                ...(body !== null ? { body: JSON.stringify(body) } : {})
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const msg = data?.error?.message || data?.error || data?.message || `HTTP ${res.status}`;
                const code = data?.error?.code || 'HTTP_ERROR';
                throw new SkillBridgeApiError(String(msg), { status: res.status, code, details: data });
            }
            return data;
        } finally {
            clearTimeout(timer);
        }
    }

    health() {
        return this.request('/health');
    }

    login(email, password) {
        return this.request('/auth/login', { method: 'POST', body: { email, password } });
    }

    verifyCertificate(code) {
        return this.request(`/certificates/verify/${encodeURIComponent(code)}`);
    }

    getAiHealth() {
        return this.request('/ai/engine/health');
    }

    routeAiPreview(payload) {
        return this.request('/ai/engine/route-preview', { method: 'POST', body: payload });
    }

    explainCode(payload) {
        return this.request('/ai/engine/coding-explain', { method: 'POST', body: payload });
    }

    listCodingLanguages() {
        return this.request('/coding/languages');
    }

    listCodingProblems() {
        return this.request('/coding/problems');
    }

    getCodingProblem(slug) {
        return this.request(`/coding/problems/${encodeURIComponent(slug)}`);
    }

    runCode(payload) {
        return this.request('/coding/run', { method: 'POST', body: payload });
    }

    submitCode(payload) {
        return this.request('/coding/submit', { method: 'POST', body: payload });
    }
}
