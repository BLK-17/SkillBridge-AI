export const DEFAULT_PROVIDER_MODELS = {
    groq: 'openai/gpt-oss-20b',
    nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    openrouter: 'openrouter/free',
    gemini: 'gemini-3.5-flash-lite'
};

export function classifyAiError(error) {
    const status = Number(error?.status || 0);
    const msg = String(error?.message || error || '').toLowerCase();
    if (status === 401 || status === 403 || /invalid api key|unauthorized|forbidden/.test(msg)) return 'AUTH_ERROR';
    if (status === 402 || /quota|insufficient credits|billing/.test(msg)) return 'QUOTA_EXHAUSTED';
    if (status === 429 || /rate limit|too many requests/.test(msg)) return 'RATE_LIMIT';
    if (status === 404 || status === 410 || /model.*unavailable|model.*not found/.test(msg)) return 'MODEL_UNAVAILABLE';
    if (/timeout|timed out|abort/.test(msg)) return 'TIMEOUT';
    if (status >= 500 || /server error|unavailable/.test(msg)) return 'SERVER_ERROR';
    return 'UNKNOWN';
}

export function computeBackoffDelayMs(attempt = 0, { baseMs = 250, maxMs = 4000, jitterRatio = 0.2 } = {}) {
    const exp = baseMs * (2 ** Math.max(0, attempt));
    const jitter = Math.floor(exp * jitterRatio * Math.random());
    return Math.min(maxMs, exp + jitter);
}

export class CircuitBreaker {
    constructor({ cooldownMs = 60000 } = {}) {
        this.cooldownMs = Math.max(100, Number(cooldownMs) || 60000);
        this.states = new Map();
    }

    getState(provider, now = Date.now()) {
        const entry = this.states.get(String(provider).toLowerCase());
        if (!entry) return 'closed';
        if (entry.cooldownUntil > now) return 'open';
        if (entry.cooldownUntil > 0 && entry.cooldownUntil <= now) return 'half_open';
        return 'closed';
    }

    recordFailure(provider, now = Date.now()) {
        const key = String(provider).toLowerCase();
        const prev = this.states.get(key) || { failures: 0, cooldownUntil: 0 };
        this.states.set(key, { failures: prev.failures + 1, cooldownUntil: now + this.cooldownMs });
    }

    recordSuccess(provider) {
        this.states.set(String(provider).toLowerCase(), { failures: 0, cooldownUntil: 0 });
    }
}

export function parseSseEvents(chunkText) {
    return String(chunkText || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .filter((payload) => payload && payload !== '[DONE]')
        .map((payload) => {
            try { return JSON.parse(payload); } catch { return { raw: payload }; }
        });
}
