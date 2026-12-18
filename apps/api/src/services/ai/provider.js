import { GoogleGenAI } from '@google/genai';
import { createHash } from 'node:crypto';
import { AppError } from '../../middleware/errorHandler.js';
import { sharedSecurityEnabled, runSharedGeneration } from '../sharedSecurityStore.js';
import { routeModelForTask } from './modelRouter.js';
import { recordAiUsage } from './telemetry.js';

export const PROVIDER_DEFAULTS = {
    openrouter: {
        key: 'OPENROUTER_API_KEY',
        model: 'OPENROUTER_MODEL',
        defaultModel: 'openrouter/free',
        url: 'https://openrouter.ai/api/v1/chat/completions'
    },
    groq: {
        key: 'GROQ_API_KEY',
        model: 'GROQ_MODEL',
        defaultModel: 'openai/gpt-oss-20b',
        url: 'https://api.groq.com/openai/v1/chat/completions'
    },
    nvidia: {
        key: 'NVIDIA_API_KEY',
        model: 'NVIDIA_MODEL',
        defaultModel: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        url: 'https://integrate.api.nvidia.com/v1/chat/completions'
    },
    gemini: {
        key: 'GEMINI_API_KEY',
        model: 'GEMINI_MODEL',
        defaultModel: 'gemini-3.5-flash-lite',
        url: null
    }
};

export const PROVIDER_FALLBACK_MODELS = {
    gemini: ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'],
    groq: ['openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    nvidia: ['nvidia/nemotron-3.5-lightning-30b-a3b', 'meta/llama-3.3-70b-instruct', 'qwen/qwen2.5-coder-32b-instruct'],
    openrouter: ['openrouter/free', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 'nvidia/nemotron-3.5-super-vl:free']
};

export const providerTimeoutMs = () => Math.max(500, Math.min(60000, Number(process.env.AI_PROVIDER_TIMEOUT_MS) || 30000));

export const PROVIDER_DISPLAY_NAMES = {
    openrouter: 'OpenRouter',
    groq: 'Groq',
    nvidia: 'NVIDIA',
    gemini: 'Gemini'
};

const RATE_LIMIT_DIAGNOSTIC_HEADERS = [
    'x-ratelimit-limit-req-minute',
    'x-ratelimit-remaining-req-minute',
    'x-ratelimit-limit-tokens-minute',
    'x-ratelimit-remaining-tokens-minute'
];

const EXTENDED_RATE_LIMIT_HEADERS = [
    ...RATE_LIMIT_DIAGNOSTIC_HEADERS,
    'x-ratelimit-limit-requests',
    'x-ratelimit-remaining-requests',
    'x-ratelimit-limit-tokens',
    'x-ratelimit-remaining-tokens'
];

const providerHealth = new Map();
const pendingGenerations = new Map();
let providerRotationCursor = 0;
let providerFailoverCount = 0;

function getProviderHealth(provider) {
    const safeProvider = String(provider || '').toLowerCase();
    if (!providerHealth.has(safeProvider)) {
        providerHealth.set(safeProvider, {
            successCount: 0,
            failureCount: 0,
            consecutiveFailures: 0,
            circuitState: 'closed',
            lastFailureTime: null,
            lastFailureType: null,
            cooldownUntil: 0,
            requestCount: 0,
            totalLatencyMs: 0,
            lastLatencyMs: null,
            timeoutCount: 0,
            rateLimitCount: 0,
            rateLimitState: null
        });
    }
    return providerHealth.get(safeProvider);
}

export function getCircuitBreakerState(provider, now = Date.now()) {
    const health = getProviderHealth(provider);
    if (health.cooldownUntil && now < health.cooldownUntil) {
        return 'open';
    }
    if (health.circuitState === 'open' && health.cooldownUntil && now >= health.cooldownUntil) {
        return 'half_open';
    }
    return health.circuitState || 'closed';
}

export function resetProviderHealth() {
    providerHealth.clear();
    providerRotationCursor = 0;
    providerFailoverCount = 0;
}

export function incrementFailoverCount() {
    providerFailoverCount += 1;
    return providerFailoverCount;
}

export function advanceRotationCursor(rotationLength) {
    if (rotationLength > 0) {
        providerRotationCursor = (providerRotationCursor + 1) % rotationLength;
    }
    return providerRotationCursor;
}

export function getProviderRotationOrder() {
    const configured = String(process.env.AI_PROVIDER_ROTATION || 'groq,nvidia,openrouter,gemini')
        .split(',')
        .map((value) => String(value || '').trim().toLowerCase())
        .filter(Boolean);

    const ordered = [];
    for (const name of configured) {
        if (name in PROVIDER_DEFAULTS && !ordered.includes(name)) {
            ordered.push(name);
        }
    }

    for (const provider of Object.keys(PROVIDER_DEFAULTS)) {
        if (!ordered.includes(provider)) {
            ordered.push(provider);
        }
    }

    return ordered;
}

export function getProviderHealthSnapshot() {
    const snapshot = {};
    for (const [provider, health] of providerHealth.entries()) {
        snapshot[provider] = {
            ...health,
            rateLimitState: health.rateLimitState ? { ...health.rateLimitState } : null
        };
    }
    return { providers: snapshot, failoverCount: providerFailoverCount };
}

export function classifyAiError(error) {
    const text = String(error?.message || error || '').toLowerCase();
    const status = Number(error?.status || 0);
    const providerCode = String(error?.providerCode || '').toLowerCase();

    if (status === 401 || status === 403 || text.includes('unauthorized') || text.includes('forbidden')
        || /invalid api key|api key (?:not valid|invalid)|authentication/.test(text)
        || /permission|unauthenticated|api_key_invalid|invalid_api_key/.test(providerCode)) return 'AUTH_ERROR';
    if (status === 402 || error?.quotaExhausted || /insufficient_quota|billing|credit|budget|subscription/.test(providerCode)
        || /quota|billing|credits? (?:exhausted|depleted)|insufficient credits|budget exceeded/.test(text)) return 'QUOTA_EXHAUSTED';
    if (text.includes('missing') || text.includes('not configured')) return 'MISSING_CONFIGURATION';
    if (status === 429 || text.includes('rate limit') || text.includes('429') || text.includes('too many requests') || providerCode.includes('resource_exhausted')) return 'RATE_LIMIT';
    if (status === 404 || status === 410 || /model.*not found|model.*unavailable|does not exist/.test(text)) return 'MODEL_UNAVAILABLE';
    if (text.includes('timeout') || text.includes('timed out') || text.includes('abort')) return 'TIMEOUT';
    if (text.includes('network') || text.includes('fetch failed') || text.includes('econnrefused') || text.includes('socket hang up') || text.includes('connection reset')) return 'NETWORK_ERROR';
    if (status >= 500 || text.includes('500') || text.includes('502') || text.includes('503') || text.includes('504') || text.includes('server error') || text.includes('temporarily unavailable') || text.includes('overloaded')) return 'SERVER_ERROR';
    if (error?.invalidResponse || text.includes('invalid json') || text.includes('empty response') || text.includes('malformed')) return 'INVALID_RESPONSE';
    return 'UNKNOWN';
}

export function parseRetryAfterMs(error) {
    if (Number.isFinite(Number(error?.retryAfterMs))) {
        return Math.max(0, Number(error.retryAfterMs));
    }

    const resetAt = Number(error?.resetAt);
    if (Number.isFinite(resetAt) && resetAt > Date.now()) {
        return resetAt - Date.now();
    }

    const retryDelay = error?.retryDelay || error?.details?.find?.((detail) => detail?.retryDelay)?.retryDelay;
    const retryText = String(retryDelay || error?.message || '');
    const match = retryText.match(/(\d+(?:\.\d+)?)\s*(ms|s|sec|secs|seconds?)/i);
    if (!match) return 0;

    const amount = Number(match[1]);
    return Math.ceil(amount * (match[2].toLowerCase() === 'ms' ? 1 : 1000));
}

function parseDurationHeaderMs(raw) {
    if (raw == null) return 0;
    const text = String(raw).trim();
    if (!text) return 0;
    if (/^\d+(?:\.\d+)?$/.test(text)) {
        const numeric = Number(text);
        if (numeric > 1e12) return Math.max(0, numeric - Date.now());
        if (numeric > 1e9) return Math.max(0, numeric * 1000 - Date.now());
        return Math.ceil(numeric * 1000);
    }
    let totalMs = 0;
    const compound = text.matchAll(/(\d+(?:\.\d+)?)\s*(ms|s|m|h)/gi);
    for (const part of compound) {
        const amount = Number(part[1]);
        const unit = part[2].toLowerCase();
        if (unit === 'ms') totalMs += amount;
        else if (unit === 's') totalMs += amount * 1000;
        else if (unit === 'm') totalMs += amount * 60000;
        else if (unit === 'h') totalMs += amount * 3600000;
    }
    if (totalMs > 0) return Math.ceil(totalMs);
    const parsedDate = Date.parse(text);
    return Number.isFinite(parsedDate) ? Math.max(0, parsedDate - Date.now()) : 0;
}

export function extractRateLimitHeaders(headers) {
    if (!headers || typeof headers.get !== 'function') {
        return { diagnostics: {}, extended: {}, resetAfterMs: 0 };
    }
    const diagnostics = {};
    const extended = {};
    for (const name of EXTENDED_RATE_LIMIT_HEADERS) {
        const value = headers.get(name);
        if (value != null && /^\d{1,12}$/.test(String(value).trim())) {
            const parsed = Number(String(value).trim());
            extended[name] = parsed;
            if (RATE_LIMIT_DIAGNOSTIC_HEADERS.includes(name)) {
                diagnostics[name] = parsed;
            }
        }
    }
    const resetHeader = headers.get('x-ratelimit-reset-requests')
        || headers.get('x-ratelimit-reset-tokens')
        || headers.get('x-ratelimit-reset');
    const resetAfterMs = parseDurationHeaderMs(resetHeader);
    return { diagnostics, extended, resetAfterMs };
}

export function recordProviderRateLimits(provider, rateLimits = {}, retryAfterMs = 0) {
    const safeProvider = String(provider || '').toLowerCase();
    if (!(safeProvider in PROVIDER_DEFAULTS)) return null;
    const health = getProviderHealth(safeProvider);
    const limitRequests = rateLimits['x-ratelimit-limit-req-minute'] ?? rateLimits['x-ratelimit-limit-requests'] ?? null;
    const remainingRequests = rateLimits['x-ratelimit-remaining-req-minute'] ?? rateLimits['x-ratelimit-remaining-requests'] ?? null;
    const limitTokens = rateLimits['x-ratelimit-limit-tokens-minute'] ?? rateLimits['x-ratelimit-limit-tokens'] ?? null;
    const remainingTokens = rateLimits['x-ratelimit-remaining-tokens-minute'] ?? rateLimits['x-ratelimit-remaining-tokens'] ?? null;

    if (limitRequests === null && remainingRequests === null && limitTokens === null && remainingTokens === null && !retryAfterMs) {
        return health.rateLimitState;
    }

    const now = Date.now();
    const resetAfter = Number(retryAfterMs) || Number(rateLimits.resetAfterMs) || 0;
    health.rateLimitState = {
        limitRequests: limitRequests ?? health.rateLimitState?.limitRequests ?? null,
        remainingRequests: remainingRequests ?? health.rateLimitState?.remainingRequests ?? null,
        limitTokens: limitTokens ?? health.rateLimitState?.limitTokens ?? null,
        remainingTokens: remainingTokens ?? health.rateLimitState?.remainingTokens ?? null,
        resetAt: resetAfter > 0 ? now + resetAfter : (health.rateLimitState?.resetAt || 0),
        updatedAt: now
    };
    return health.rateLimitState;
}

export function extractTokenUsage(usage) {
    if (!usage || typeof usage !== 'object') {
        return { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    }
    const promptTokens = Math.max(
        0,
        Math.round(Number(usage.prompt_tokens ?? usage.promptTokenCount ?? usage.input_tokens ?? 0) || 0)
    );
    const completionTokens = Math.max(
        0,
        Math.round(Number(usage.completion_tokens ?? usage.candidatesTokenCount ?? usage.output_tokens ?? 0) || 0)
    );
    const rawTotal = Number(usage.total_tokens ?? usage.totalTokenCount ?? 0) || 0;
    const totalTokens = Math.max(0, Math.round(rawTotal || (promptTokens + completionTokens)));
    return { promptTokens, completionTokens, totalTokens };
}

export function validateAssistantContent(result) {
    const content = String(result.content || '').trim();
    if (!content || /^(?:user|agent|assistant)\s+safety\s*:\s*(?:safe|unsafe)\b/i.test(content)
        || /(?:content[-_ ]?safety|moderation|guardrail)/i.test(String(result.model || '')) || content.length > 200000) {
        throw Object.assign(new Error('Provider returned an unusable assistant response'), { invalidResponse: true, status: 200, model: result.model });
    }
    return content;
}

export async function readProviderJson(response, provider, model, providerKey = null) {
    let data;
    let rawText = '';

    const rateHeaderInfo = extractRateLimitHeaders(response?.headers);
    const normalizedKey = String(providerKey || provider || '').toLowerCase();
    if (normalizedKey in PROVIDER_DEFAULTS && (Object.keys(rateHeaderInfo.extended).length > 0 || rateHeaderInfo.resetAfterMs > 0)) {
        recordProviderRateLimits(normalizedKey, { ...rateHeaderInfo.extended, resetAfterMs: rateHeaderInfo.resetAfterMs });
    }

    if (typeof response?.text === 'function') {
        rawText = await response.text();
        try {
            data = rawText ? JSON.parse(rawText) : null;
        } catch {
            const error = new Error(`${provider} returned invalid JSON`);
            error.status = response?.status;
            error.provider = provider;
            error.model = model;
            error.responseKeys = [];
            error.invalidResponse = true;
            if (response?.ok) throw error;
        }
    } else if (typeof response?.json === 'function') {
        try {
            data = await response.json();
        } catch {
            const error = new Error(`${provider} returned invalid JSON`);
            error.status = response?.status;
            error.provider = provider;
            error.model = model;
            error.responseKeys = [];
            error.invalidResponse = true;
            if (response?.ok) throw error;
        }
    } else {
        const error = new Error(`${provider} returned an invalid response object`);
        error.status = response?.status;
        error.provider = provider;
        error.model = model;
        error.responseKeys = [];
        error.invalidResponse = true;
        throw error;
    }

    if (!response?.ok) {
        const error = new Error(`${provider} request failed with HTTP ${response?.status || 'unknown'}`);
        error.status = response?.status;
        error.provider = provider;
        error.model = model;
        const safeToken = value => /^[a-z0-9_.:-]{1,80}$/i.test(String(value ?? '')) ? String(value) : '';
        error.providerCode = safeToken(data?.error?.code ?? data?.code ?? data?.error?.status);
        error.providerType = safeToken(data?.error?.type ?? data?.type);
        error.rateLimits = { ...rateHeaderInfo.diagnostics };
        error.extendedRateLimits = { ...rateHeaderInfo.extended };
        error.rateLimitUnavailable = Object.entries(error.rateLimits)
            .some(([name, value]) => name.startsWith('x-ratelimit-limit-') && value === 0);
        error.quotaExhausted = /quota|billing|credit|budget|subscription/i.test(String(data?.error?.message || data?.message || ''));
        error.responseKeys = Object.keys(data || {});
        const retryHeader = response.headers?.get?.('retry-after');
        const headerMs = retryHeader == null ? 0 : /^\d+(?:\.\d+)?$/.test(retryHeader)
            ? Number(retryHeader) * 1000 : Math.max(0, Date.parse(retryHeader) - Date.now()) || 0;
        error.retryAfterMs = Math.max(headerMs, parseRetryAfterMs({
            message: data?.error?.message || data?.message,
            retryDelay: data?.error?.details?.find?.((detail) => detail?.retryDelay)?.retryDelay,
            resetAt: data?.error?.metadata?.headers?.['X-RateLimit-Reset']
        }));
        if (normalizedKey in PROVIDER_DEFAULTS) {
            recordProviderRateLimits(normalizedKey, { ...rateHeaderInfo.extended, resetAfterMs: rateHeaderInfo.resetAfterMs }, error.retryAfterMs);
        }
        throw error;
    }

    return data;
}

function extractMessageContent(message) {
    const content = message?.content;
    if (typeof content === 'string') return content.trim();
    if (Array.isArray(content)) {
        return content.map((item) => item?.text || item?.content || '').join('').trim();
    }
    return String(content?.text || content?.content || '').trim();
}

export function getConfiguredProvider(provider) {
    const spec = PROVIDER_DEFAULTS[provider];
    if (!spec) return null;

    const key = String(process.env[spec.key] || '').trim();
    if (!key || key.includes('your_') || key.includes('replace_me')) {
        return null;
    }

    return {
        name: provider,
        apiKey: key,
        model: String(process.env[spec.model] || spec.defaultModel || '').trim() || spec.defaultModel,
        url: spec.url,
        keyName: spec.key,
        defaultModel: spec.defaultModel
    };
}

export function getFallbackModelsForProvider(provider, primaryModel = null) {
    const safeProvider = String(provider || '').toLowerCase();
    const configured = getConfiguredProvider(safeProvider)?.model
        || String(process.env[PROVIDER_DEFAULTS[safeProvider]?.model] || '').trim()
        || PROVIDER_DEFAULTS[safeProvider]?.defaultModel;
    const pool = [
        configured,
        ...(PROVIDER_FALLBACK_MODELS[safeProvider] || [])
    ].filter(Boolean);

    const unique = [];
    for (const candidate of pool) {
        if (candidate !== primaryModel && !unique.includes(candidate)) {
            unique.push(candidate);
        }
    }
    return unique;
}

export function isProviderAvailable(provider, includeCooldown = true) {
    const now = Date.now();
    const health = getProviderHealth(provider);
    if (includeCooldown && health.cooldownUntil && now < health.cooldownUntil) {
        return false;
    }
    const config = getConfiguredProvider(provider);
    return Boolean(config);
}

export function markProviderFailure(provider, error) {
    const health = getProviderHealth(provider);
    const now = Date.now();
    const cooldownMs = Number(process.env.AI_PROVIDER_COOLDOWN_MS || 60000);
    const retryAfterMs = parseRetryAfterMs(error);
    const failureType = classifyAiError(error);

    health.failureCount += 1;
    health.consecutiveFailures += 1;
    health.lastFailureTime = now;
    health.lastFailureType = failureType;
    if (failureType === 'TIMEOUT') health.timeoutCount += 1;
    if (failureType === 'RATE_LIMIT') health.rateLimitCount += 1;
    if (error?.extendedRateLimits || error?.rateLimits) {
        recordProviderRateLimits(provider, error.extendedRateLimits || error.rateLimits, retryAfterMs);
    }

    if (['RATE_LIMIT', 'QUOTA_EXHAUSTED', 'AUTH_ERROR', 'MODEL_UNAVAILABLE', 'SERVER_ERROR', 'TIMEOUT', 'NETWORK_ERROR'].includes(failureType)) {
        health.cooldownUntil = now + Math.max(cooldownMs, retryAfterMs, 0);
        health.circuitState = 'open';
    }
}

export function markProviderSuccess(provider, latencyMs = null) {
    const health = getProviderHealth(provider);
    health.successCount += 1;
    health.consecutiveFailures = 0;
    health.circuitState = 'closed';
    health.lastFailureTime = null;
    health.lastFailureType = null;
    health.cooldownUntil = 0;
    if (Number.isFinite(latencyMs)) {
        health.lastLatencyMs = latencyMs;
        health.totalLatencyMs += latencyMs;
    }
}

export function recordProviderRequestAttempt(provider) {
    const health = getProviderHealth(provider);
    health.requestCount += 1;
    return health.requestCount;
}

export async function fetchWithTimeout(url, options, timeoutMs, consume = (response) => response) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        return await consume(response);
    } finally {
        clearTimeout(timer);
    }
}

async function callOpenAICompatible(provider, { system, user, temperature, maxTokens, jsonMode, model }) {
    const config = getConfiguredProvider(provider);
    if (!config) {
        throw new Error(`${PROVIDER_DEFAULTS[provider]?.key || provider} is not configured`);
    }

    const activeModel = String(model || config.model || '').trim() || config.model;
    const providerName = PROVIDER_DISPLAY_NAMES[provider] || provider;
    const data = await fetchWithTimeout(
        config.url,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${config.apiKey}`,
                'Content-Type': 'application/json',
                ...(provider === 'openrouter' ? {
                    'HTTP-Referer': 'https://skillbridge.local',
                    'X-Title': 'SkillBridge AI'
                } : {})
            },
            body: JSON.stringify({
                model: activeModel,
                temperature,
                max_tokens: maxTokens,
                ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: user }
                ]
            })
        },
        providerTimeoutMs(),
        (response) => readProviderJson(response, providerName, activeModel, provider)
    );

    const content = extractMessageContent(data?.choices?.[0]?.message);
    if (!content) {
        const error = new Error(`${providerName} returned an empty AI response`);
        error.status = 200;
        error.provider = providerName;
        error.model = activeModel;
        error.responseKeys = Object.keys(data || {});
        error.invalidResponse = true;
        throw error;
    }

    return {
        content,
        model: data?.model || activeModel,
        provider: providerName,
        usage: data?.usage || null,
        raw: data
    };
}

const callOpenRouter = (payload) => callOpenAICompatible('openrouter', payload);
const callGroq = (payload) => callOpenAICompatible('groq', payload);
const callNvidia = (payload) => callOpenAICompatible('nvidia', payload);

async function callGemini({ system, user, temperature, maxTokens, jsonMode, model }) {
    const config = getConfiguredProvider('gemini');
    if (!config) {
        throw new Error('GEMINI_API_KEY is not configured');
    }

    const activeModel = String(model || config.model || '').trim() || config.model;
    const gemini = new GoogleGenAI({ apiKey: config.apiKey, httpOptions: { timeout: providerTimeoutMs() } });
    let response;
    try {
        response = await gemini.models.generateContent({
            model: activeModel,
            contents: `${system}\n\nUSER:\n${user}`,
            config: {
                temperature,
                maxOutputTokens: maxTokens,
                ...(jsonMode ? { responseMimeType: 'application/json' } : {})
            }
        });
    } catch (error) {
        error.provider = 'Gemini';
        error.model = activeModel;
        error.providerCode = error.status || error.code || '';
        error.retryAfterMs = parseRetryAfterMs(error);
        throw error;
    }

    const content = String(response?.text || '').trim();
    if (!content) {
        const emptyError = new Error('Gemini returned an empty response');
        emptyError.provider = 'Gemini';
        emptyError.model = activeModel;
        emptyError.status = 200;
        emptyError.invalidResponse = true;
        throw emptyError;
    }

    return {
        content,
        model: activeModel,
        provider: 'Gemini',
        usage: response?.usageMetadata || null,
        raw: response
    };
}

const PROVIDER_CALLERS = {
    openrouter: callOpenRouter,
    groq: callGroq,
    nvidia: callNvidia,
    gemini: callGemini
};

export async function probeProvider(provider, payload = {}) {
    const normalizedProvider = String(provider || '').trim().toLowerCase();
    const caller = PROVIDER_CALLERS[normalizedProvider];
    if (!caller) throw new Error(`Unknown AI provider: ${provider}`);

    const startedAt = Date.now();
    try {
        const result = await caller({
            system: payload.system || 'You are a provider health check.',
            user: payload.user || 'Reply with the single word OK.',
            temperature: 0,
            // Reasoning-capable providers consume part of this budget before visible text.
            maxTokens: 256,
            jsonMode: false,
            model: payload.model
        });
        validateAssistantContent(result);
        markProviderSuccess(normalizedProvider, Date.now() - startedAt);
        return { ...result, status: 'OK', http: 200, latencyMs: Date.now() - startedAt, errorType: null };
    } catch (error) {
        markProviderFailure(normalizedProvider, error);
        return {
            provider: normalizedProvider,
            model: error.model || getConfiguredProvider(normalizedProvider)?.model || null,
            status: 'FAILED',
            http: error.status || null,
            latencyMs: Date.now() - startedAt,
            errorType: classifyAiError(error),
            diagnostics: {
                providerCode: /^[a-z0-9_.:-]{1,80}$/i.test(String(error.providerCode || '')) ? String(error.providerCode) : null,
                providerType: error.providerType || null,
                retryAfterMs: parseRetryAfterMs(error),
                requiresAccountReview: Boolean(error.rateLimitUnavailable),
                rateLimits: error.rateLimits || {}
            },
            error
        };
    }
}

function resolveExecutionPlan({ taskType, preferredProvider, jsonMode, model }) {
    if (taskType && String(taskType).trim() && String(taskType).trim().toLowerCase() !== 'default') {
        const plan = routeModelForTask(taskType, { preferredProvider, jsonMode, model });
        const orderedProviders = [];
        const modelMap = new Map();
        const fallbackMap = new Map();

        for (const candidate of plan.candidates) {
            if (!orderedProviders.includes(candidate.provider)) {
                orderedProviders.push(candidate.provider);
                modelMap.set(candidate.provider, candidate.selectedModel);
                fallbackMap.set(candidate.provider, candidate.fallbackModels || []);
            }
        }
        return {
            orderedProviders,
            useCursorOffset: false,
            modelFor: (p) => modelMap.get(p) || getConfiguredProvider(p)?.model,
            fallbacksFor: (p, primary) => {
                const list = fallbackMap.get(p) || getFallbackModelsForProvider(p, primary);
                return list.filter((item) => item && item !== primary);
            }
        };
    }

    const baseRotation = getProviderRotationOrder();
    let orderedProviders = baseRotation;
    if (preferredProvider && baseRotation.includes(String(preferredProvider).toLowerCase())) {
        const norm = String(preferredProvider).toLowerCase();
        orderedProviders = [norm, ...baseRotation.filter((item) => item !== norm)];
    }

    return {
        orderedProviders,
        useCursorOffset: !preferredProvider,
        modelFor: (p) => model || getConfiguredProvider(p)?.model,
        fallbacksFor: (p, primary) => getFallbackModelsForProvider(p, primary)
    };
}

function validateStructuredJsonContent(content) {
    let cleaned = String(content || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
    // Repair common trailing commas before closing braces/brackets
    cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Expected a JSON object');
    }
    return parsed;
}

function emitTelemetrySafe(entry, queryFn) {
    try {
        Promise.resolve(recordAiUsage(entry, queryFn ? { queryFn } : {})).catch(() => {});
    } catch {
        // Fail-open telemetry
    }
}

async function generateAIRequest({
    system = '',
    user = '',
    temperature = 0.2,
    maxTokens = 1200,
    jsonMode = false,
    taskType = null,
    preferredProvider = null,
    model = null,
    allowModelFallback = true,
    validateResponse = null,
    userId = null,
    requestId = null,
    recordTelemetry = true,
    _telemetryQueryFn = null
}) {
    const plan = resolveExecutionPlan({ taskType, preferredProvider, jsonMode, model });
    const rotation = plan.orderedProviders;
    const configuredAttempts = Number(process.env.AI_MAX_PROVIDER_ATTEMPTS || 3);
    const maxAttempts = Number.isFinite(configuredAttempts) && configuredAttempts >= 1
        ? Math.min(rotation.length, Math.floor(configuredAttempts)) : 3;
    const startIndex = plan.useCursorOffset ? (providerRotationCursor % rotation.length) : 0;
    const attempted = new Set();
    let calls = 0;

    for (let offset = 0; offset < rotation.length && calls < maxAttempts; offset += 1) {
        const provider = rotation[(startIndex + offset) % rotation.length];
        if (!provider || attempted.has(provider)) continue;

        if (!isProviderAvailable(provider, true)) {
            continue;
        }
        attempted.add(provider);
        calls++;

        const startedAt = Date.now();
        const hadPreviousAttempt = attempted.size > 1;
        const health = getProviderHealth(provider);
        health.requestCount += 1;
        const primaryModel = plan.modelFor(provider);
        const fallbackCandidates = allowModelFallback === false ? [] : plan.fallbacksFor(provider, primaryModel);
        const modelCandidates = [primaryModel, ...fallbackCandidates].slice(0, 3);

        try {
            let result;
            const retries = Math.max(0, Math.min(2, Number(process.env.AI_RATE_LIMIT_RETRIES ?? 1) || 0));

            for (let modelIndex = 0; modelIndex < modelCandidates.length; modelIndex += 1) {
                const candidateModel = modelCandidates[modelIndex];
                const payload = {
                    system: String(system || ''),
                    user: String(user || ''),
                    temperature,
                    maxTokens,
                    jsonMode,
                    model: candidateModel
                };
                try {
                    for (let retry = 0; ; retry++) {
                        try {
                            result = await PROVIDER_CALLERS[provider](payload);
                            break;
                        } catch (error) {
                            const category = classifyAiError(error);
                            const retryable = ['RATE_LIMIT', 'SERVER_ERROR', 'TIMEOUT'].includes(category);
                            const wait = Math.max(parseRetryAfterMs(error), Math.min(1000, 250 * 2 ** retry + Math.floor(Math.random() * 250)));
                            const hasFallback = rotation.some(candidate => candidate !== provider && !attempted.has(candidate) && isProviderAvailable(candidate, true));
                            if (!retryable || error.quotaExhausted || error.rateLimitUnavailable || retry >= retries || calls >= maxAttempts
                                || (hasFallback && calls + 1 >= maxAttempts) || wait > 1000) {
                                throw error;
                            }
                            // Retries consume the same total call budget as provider failover.
                            calls++;
                            health.requestCount++;
                            await new Promise(resolve => setTimeout(resolve, wait));
                        }
                    }
                    break;
                } catch (modelError) {
                    const errCategory = classifyAiError(modelError);
                    const hasNextModel = modelIndex + 1 < modelCandidates.length;
                    if (errCategory === 'MODEL_UNAVAILABLE' && hasNextModel) {
                        console.warn('[AI] Model unavailable, trying fallback model', JSON.stringify({
                            provider: PROVIDER_DISPLAY_NAMES[provider] || provider,
                            failedModel: candidateModel,
                            nextModel: modelCandidates[modelIndex + 1]
                        }));
                        continue;
                    }
                    throw modelError;
                }
            }

            const content = validateAssistantContent(result);
            if (jsonMode) {
                try {
                    validateStructuredJsonContent(content);
                } catch {
                    throw Object.assign(new Error('Provider returned malformed structured output'), { invalidResponse: true });
                }
            }
            if (typeof validateResponse === 'function') {
                let hookResult;
                try {
                    hookResult = await validateResponse(content, result);
                } catch (hookError) {
                    throw Object.assign(
                        new Error(hookError?.message || 'Provider response failed validation hook'),
                        { invalidResponse: true, status: 200, model: result.model }
                    );
                }
                if (hookResult === false || (hookResult && typeof hookResult === 'object' && hookResult.valid === false)) {
                    throw Object.assign(
                        new Error(hookResult?.reason || 'Provider response failed validation hook'),
                        { invalidResponse: true, status: 200, model: result.model }
                    );
                }
            }

            const latencyMs = Date.now() - startedAt;
            markProviderSuccess(provider, latencyMs);
            if (hadPreviousAttempt) providerFailoverCount += 1;
            if (plan.useCursorOffset) {
                providerRotationCursor = (providerRotationCursor + 1) % rotation.length;
            }
            const tokenUsage = extractTokenUsage(result.usage);
            if (recordTelemetry !== false) {
                emitTelemetrySafe({
                    userId,
                    provider: result.provider || PROVIDER_DISPLAY_NAMES[provider] || provider,
                    model: result.model || primaryModel || provider,
                    taskType: taskType || 'general',
                    promptTokens: tokenUsage.promptTokens,
                    completionTokens: tokenUsage.completionTokens,
                    totalTokens: tokenUsage.totalTokens,
                    latencyMs,
                    status: 'success',
                    streamed: false,
                    failoverUsed: hadPreviousAttempt,
                    requestId
                }, _telemetryQueryFn);
            }
            return {
                content,
                model: result.model || provider,
                provider: result.provider || provider,
                usage: result.usage || null,
                tokenUsage,
                latencyMs,
                raw: result.raw || null
            };
        } catch (error) {
            const providerName = provider.charAt(0).toUpperCase() + provider.slice(1);
            const failureType = classifyAiError(error);
            const latencyMs = Date.now() - startedAt;
            console.warn('[AI] Provider failed', JSON.stringify({
                provider: providerName,
                model: error.model || primaryModel || getConfiguredProvider(provider)?.model || provider,
                status: error.status || null,
                category: failureType,
                responseKeys: error.responseKeys || [],
                providerCode: error.providerCode || null,
                retryAfterMs: error.retryAfterMs || 0
            }));
            markProviderFailure(provider, error);
            if (recordTelemetry !== false) {
                emitTelemetrySafe({
                    userId,
                    provider: PROVIDER_DISPLAY_NAMES[provider] || providerName,
                    model: error.model || primaryModel || provider,
                    taskType: taskType || 'general',
                    promptTokens: 0,
                    completionTokens: 0,
                    totalTokens: 0,
                    latencyMs,
                    status: 'failed',
                    errorCategory: failureType,
                    streamed: false,
                    failoverUsed: hadPreviousAttempt,
                    requestId
                }, _telemetryQueryFn);
            }
        }
    }

    // Route-level guided practice may handle this error explicitly and label its source.
    // A provider outage itself is never a successful generated answer.
    throw new AppError('AI generation is temporarily unavailable. Please retry shortly.', 503, 'AI_PROVIDERS_UNAVAILABLE');
}

export async function generateAI(options = {}) {
    const { system = '', user = '', temperature = 0.2, maxTokens = 1200 } = options;
    if (typeof system !== 'string' || typeof user !== 'string' || system.length + user.length > 200000
        || !Number.isFinite(temperature) || temperature < 0 || temperature > 2
        || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192) {
        throw new AppError('Invalid AI request content or generation limits.', 400, 'INVALID_AI_REQUEST');
    }

    if (typeof options.validateResponse === 'function') {
        return generateAIRequest(options);
    }

    // Hash configuration and prompts; retain only pending work, never completed personal answers.
    const config = Object.entries(PROVIDER_DEFAULTS).map(([provider, settings]) =>
        [provider, process.env[settings.key], process.env[settings.model]]);
    const key = createHash('sha256').update(JSON.stringify([options, config,
        process.env.AI_PROVIDER_ROTATION, process.env.AI_MAX_PROVIDER_ATTEMPTS, process.env.AI_PROVIDER_TIMEOUT_MS])).digest('hex');
    if (pendingGenerations.has(key)) return structuredClone(await pendingGenerations.get(key));
    if (pendingGenerations.size >= 256) throw new AppError('AI requests are busy. Please try again shortly.', 503, 'AI_BUSY');
    const loader = () => generateAIRequest(options);
    const callBudget = Math.max(1, Math.min(5, Number(process.env.AI_MAX_PROVIDER_ATTEMPTS) || 3));
    const budgetMs = providerTimeoutMs() * callBudget + 3000;
    const pending = sharedSecurityEnabled() ? runSharedGeneration(key, loader, { waitMs: budgetMs + 5000, leaseMs: budgetMs + 10000 }) : loader();
    pendingGenerations.set(key, pending);
    try { return structuredClone(await pending); }
    finally { if (pendingGenerations.get(key) === pending) pendingGenerations.delete(key); }
}
