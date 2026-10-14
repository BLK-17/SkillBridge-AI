import { GoogleGenAI } from '@google/genai';

const PROVIDER_DEFAULTS = {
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
    mistral: {
        key: 'MISTRAL_API_KEY',
        model: 'MISTRAL_MODEL',
        defaultModel: 'mistral-small-latest',
        url: 'https://api.mistral.ai/v1/chat/completions'
    },
    nvidia: {
        key: 'NVIDIA_API_KEY',
        model: 'NVIDIA_MODEL',
        defaultModel: 'meta/llama-3.1-8b-instruct',
        url: 'https://integrate.api.nvidia.com/v1/chat/completions'
    },
    gemini: {
        key: 'GEMINI_API_KEY',
        model: 'GEMINI_MODEL',
        defaultModel: 'gemini-2.5-flash',
        url: null
    }
};

const PROVIDER_DISPLAY_NAMES = {
    openrouter: 'OpenRouter',
    groq: 'Groq',
    mistral: 'Mistral',
    nvidia: 'NVIDIA',
    gemini: 'Gemini'
};

const providerHealth = new Map();
let providerRotationCursor = 0;
let providerFailoverCount = 0;

function getProviderHealth(provider) {
    const safeProvider = String(provider || '').toLowerCase();
    if (!providerHealth.has(safeProvider)) {
        providerHealth.set(safeProvider, {
            successCount: 0,
            failureCount: 0,
            consecutiveFailures: 0,
            lastFailureTime: null,
            lastFailureType: null,
            cooldownUntil: 0,
            requestCount: 0,
            totalLatencyMs: 0,
            lastLatencyMs: null,
            timeoutCount: 0,
            rateLimitCount: 0
        });
    }
    return providerHealth.get(safeProvider);
}

export function resetProviderHealth() {
    providerHealth.clear();
    providerRotationCursor = 0;
    providerFailoverCount = 0;
}

export function getProviderRotationOrder() {
    const configured = String(process.env.AI_PROVIDER_ROTATION || 'groq,mistral,nvidia,openrouter,gemini')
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
        snapshot[provider] = { ...health };
    }
    return { providers: snapshot, failoverCount: providerFailoverCount };
}

export function classifyAiError(error) {
    const text = String(error?.message || error || '').toLowerCase();
    const status = Number(error?.status || 0);
    const providerCode = String(error?.providerCode || '').toLowerCase();

    if (!text) return 'UNKNOWN';
    if (text.includes('missing') || text.includes('not configured') || text.includes('api key')) return 'MISSING_CONFIGURATION';
    if (status === 429 || text.includes('rate limit') || text.includes('429') || text.includes('too many requests') || text.includes('quota') || providerCode.includes('resource_exhausted')) return 'RATE_LIMIT';
    if (status === 401 || status === 403 || text.includes('unauthorized') || text.includes('forbidden') || text.includes('invalid api key') || text.includes('authentication') || providerCode.includes('permission')) return 'AUTH_ERROR';
    if (text.includes('timeout') || text.includes('timed out') || text.includes('abort')) return 'TIMEOUT';
    if (text.includes('network') || text.includes('fetch failed') || text.includes('econnrefused') || text.includes('socket hang up') || text.includes('connection reset')) return 'NETWORK_ERROR';
    if (text.includes('500') || text.includes('502') || text.includes('503') || text.includes('504') || text.includes('server error') || text.includes('temporarily unavailable') || text.includes('overloaded')) return 'SERVER_ERROR';
    if (error?.invalidResponse || text.includes('invalid json') || text.includes('empty response') || text.includes('malformed')) return 'INVALID_RESPONSE';
    return 'UNKNOWN';
}

function parseRetryAfterMs(error) {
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

async function readProviderJson(response, provider, model) {
    let data;
    let rawText = '';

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
            throw error;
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
            throw error;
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
        error.providerCode = data?.error?.code || data?.error?.status || '';
        error.responseKeys = Object.keys(data || {});
        error.retryAfterMs = parseRetryAfterMs({
            message: data?.error?.message,
            retryDelay: data?.error?.details?.find?.((detail) => detail?.retryDelay)?.retryDelay,
            resetAt: data?.error?.metadata?.headers?.['X-RateLimit-Reset']
        });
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

function getConfiguredProvider(provider) {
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

function isProviderAvailable(provider, includeCooldown = true) {
    const health = getProviderHealth(provider);
    const cooldownMs = Number(process.env.AI_PROVIDER_COOLDOWN_MS || 60000);
    if (includeCooldown && health.cooldownUntil && Date.now() < health.cooldownUntil) {
        return false;
    }
    const config = getConfiguredProvider(provider);
    return Boolean(config);
}

function markProviderFailure(provider, error) {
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

    if (failureType === 'RATE_LIMIT' || failureType === 'SERVER_ERROR' || failureType === 'TIMEOUT' || failureType === 'NETWORK_ERROR') {
        health.cooldownUntil = now + Math.max(cooldownMs, retryAfterMs, 0);
    }
}

function markProviderSuccess(provider, latencyMs = null) {
    const health = getProviderHealth(provider);
    health.successCount += 1;
    health.consecutiveFailures = 0;
    health.lastFailureTime = null;
    health.lastFailureType = null;
    health.cooldownUntil = 0;
    if (Number.isFinite(latencyMs)) {
        health.lastLatencyMs = latencyMs;
        health.totalLatencyMs += latencyMs;
    }
}

async function fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

async function callOpenAICompatible(provider, { system, user, temperature, maxTokens, jsonMode }) {
    const config = getConfiguredProvider(provider);
    if (!config) {
        throw new Error(`${PROVIDER_DEFAULTS[provider]?.key || provider} is not configured`);
    }

    const response = await fetchWithTimeout(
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
                model: config.model,
                temperature,
                max_tokens: maxTokens,
                ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
                messages: [
                    { role: 'system', content: system },
                    { role: 'user', content: user }
                ]
            })
        },
        Number(process.env.AI_PROVIDER_TIMEOUT_MS || 30000)
    );

    const providerName = PROVIDER_DISPLAY_NAMES[provider] || provider;
    const data = await readProviderJson(response, providerName, config.model);

    const content = extractMessageContent(data?.choices?.[0]?.message);
    if (!content) {
        const error = new Error(`${providerName} returned an empty AI response`);
        error.status = response.status;
        error.provider = providerName;
        error.model = config.model;
        error.responseKeys = Object.keys(data || {});
        error.invalidResponse = true;
        throw error;
    }

    return {
        content,
        model: data?.model || config.model,
        provider: providerName,
        usage: data?.usage || null,
        raw: data
    };
}

const callOpenRouter = (payload) => callOpenAICompatible('openrouter', payload);
const callGroq = (payload) => callOpenAICompatible('groq', payload);
const callMistral = (payload) => callOpenAICompatible('mistral', payload);
const callNvidia = (payload) => callOpenAICompatible('nvidia', payload);

async function callGemini({ system, user, temperature, maxTokens, jsonMode }) {
    const config = getConfiguredProvider('gemini');
    if (!config) {
        throw new Error('GEMINI_API_KEY is not configured');
    }

    const gemini = new GoogleGenAI({ apiKey: config.apiKey });
    let response;
    try {
        response = await gemini.models.generateContent({
            model: config.model,
            contents: `${system}\n\nUSER:\n${user}`,
            config: {
                temperature,
                maxOutputTokens: maxTokens,
                ...(jsonMode ? { responseMimeType: 'application/json' } : {})
            }
        });
    } catch (error) {
        error.provider = 'Gemini';
        error.model = config.model;
        error.providerCode = error.status || error.code || '';
        error.retryAfterMs = parseRetryAfterMs(error);
        throw error;
    }

    const content = String(response?.text || '').trim();
    if (!content) {
        throw new Error('Gemini returned an empty response');
    }

    return {
        content,
        model: config.model,
        provider: 'Gemini',
        usage: response?.usageMetadata || null,
        raw: response
    };
}

const PROVIDER_CALLERS = {
    openrouter: callOpenRouter,
    groq: callGroq,
    mistral: callMistral,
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
            maxTokens: 8,
            jsonMode: false
        });
        markProviderSuccess(normalizedProvider);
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
            error
        };
    }
}

export async function generateAI({
    system = '',
    user = '',
    temperature = 0.2,
    maxTokens = 1200,
    jsonMode = false,
    fallbackText
}) {
    const rotation = getProviderRotationOrder();
    const maxAttempts = Number(process.env.AI_MAX_PROVIDER_ATTEMPTS || 3);
    const startIndex = providerRotationCursor % rotation.length;
    const attempted = new Set();

    for (let offset = 0; offset < Math.min(rotation.length, maxAttempts); offset += 1) {
        const provider = rotation[(startIndex + offset) % rotation.length];
        if (!provider || attempted.has(provider)) continue;
        attempted.add(provider);

        if (!isProviderAvailable(provider, true)) {
            continue;
        }

        const startedAt = Date.now();
        const hadPreviousAttempt = attempted.size > 1;
        const health = getProviderHealth(provider);
        health.requestCount += 1;
        try {
            const result = await PROVIDER_CALLERS[provider]({
                system: String(system || ''),
                user: String(user || ''),
                temperature,
                maxTokens,
                jsonMode
            });
            markProviderSuccess(provider, Date.now() - startedAt);
            if (hadPreviousAttempt) providerFailoverCount += 1;
            providerRotationCursor = (providerRotationCursor + 1) % rotation.length;
            return {
                content: String(result.content || '').trim(),
                model: result.model || provider,
                provider: result.provider || provider,
                usage: result.usage || null,
                raw: result.raw || null
            };
        } catch (error) {
            const providerName = provider.charAt(0).toUpperCase() + provider.slice(1);
            const failureType = classifyAiError(error);
            console.warn('[AI] Provider failed', JSON.stringify({
                provider: providerName,
                model: error.model || getConfiguredProvider(provider)?.model || provider,
                status: error.status || null,
                category: failureType,
                responseKeys: error.responseKeys || [],
                providerCode: error.providerCode || null,
                retryAfterMs: error.retryAfterMs || 0
            }));
            markProviderFailure(provider, error);
        }
    }

    const fallbackMessage = fallbackText || 'SkillBridge AI is temporarily unavailable. Please try again in a moment.';
    return {
        content: fallbackMessage,
        model: 'skillbridge-platform-fallback',
        provider: 'SkillBridge Platform Engine',
        usage: null,
        raw: null
    };
}
