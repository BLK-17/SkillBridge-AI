import { GoogleGenAI } from '@google/genai';
import { AppError } from '../../middleware/errorHandler.js';
import {
    PROVIDER_DEFAULTS,
    PROVIDER_DISPLAY_NAMES,
    classifyAiError,
    extractRateLimitHeaders,
    extractTokenUsage,
    getConfiguredProvider,
    getFallbackModelsForProvider,
    getProviderRotationOrder,
    incrementFailoverCount,
    isProviderAvailable,
    markProviderFailure,
    markProviderSuccess,
    parseRetryAfterMs,
    providerTimeoutMs,
    readProviderJson,
    recordProviderRateLimits,
    recordProviderRequestAttempt,
    validateAssistantContent
} from './provider.js';
import { routeModelForTask } from './modelRouter.js';
import { recordAiUsage } from './telemetry.js';

function combineAbortSignals(externalSignal, timeoutMs) {
    const controller = new AbortController();
    const onExternalAbort = () => {
        if (!controller.signal.aborted) {
            controller.abort(externalSignal?.reason || new Error('Client aborted stream'));
        }
    };
    if (externalSignal) {
        if (externalSignal.aborted) {
            onExternalAbort();
        } else {
            externalSignal.addEventListener('abort', onExternalAbort, { once: true });
        }
    }
    const timer = setTimeout(() => {
        if (!controller.signal.aborted) {
            controller.abort(new Error('AI stream request timed out'));
        }
    }, timeoutMs);

    return {
        signal: controller.signal,
        cleanup: () => {
            clearTimeout(timer);
            if (externalSignal) {
                externalSignal.removeEventListener('abort', onExternalAbort);
            }
        }
    };
}

function buildMessagesPayload({ system = '', user = '', messages = null }) {
    if (Array.isArray(messages) && messages.length > 0) {
        const mapped = messages
            .filter((m) => m && typeof m.content === 'string' && m.content.trim())
            .map((m) => ({
                role: ['system', 'user', 'assistant'].includes(String(m.role).toLowerCase())
                    ? String(m.role).toLowerCase()
                    : 'user',
                content: m.content.trim()
            }));
        const hasSystem = mapped.some((m) => m.role === 'system');
        if (system && !hasSystem) {
            mapped.unshift({ role: 'system', content: system });
        } else if (system && hasSystem) {
            mapped[0] = { role: 'system', content: `${system}\n\n${mapped[0].content}`.trim() };
        }
        if (user && (!mapped.length || mapped[mapped.length - 1].role !== 'user')) {
            mapped.push({ role: 'user', content: user });
        }
        return mapped;
    }

    return [
        { role: 'system', content: String(system || '') },
        { role: 'user', content: String(user || '') }
    ];
}

function buildGeminiContents({ system = '', user = '', messages = null }) {
    if (Array.isArray(messages) && messages.length > 0) {
        const transcript = messages
            .filter((m) => m && typeof m.content === 'string' && m.content.trim())
            .map((m) => `${String(m.role || 'user').toUpperCase()}:\n${m.content.trim()}`)
            .join('\n\n');
        const userPart = user ? `\n\nUSER:\n${user}` : '';
        return `${system ? `${system}\n\n` : ''}${transcript}${userPart}`.trim();
    }
    return `${system}\n\nUSER:\n${user}`;
}

export function parseSseLine(rawLine) {
    const line = String(rawLine || '').trim();
    if (!line || line.startsWith(':') || !line.startsWith('data:')) {
        return null;
    }
    const payload = line.slice(5).trim();
    if (!payload) return null;
    if (payload === '[DONE]') return { done: true };
    try {
        const json = JSON.parse(payload);
        if (json?.error) {
            return { error: json.error };
        }
        const rawDelta = json?.choices?.[0]?.delta?.content ?? json?.choices?.[0]?.text ?? '';
        const delta = Array.isArray(rawDelta)
            ? rawDelta.map((part) => part?.text || part?.content || '').join('')
            : (typeof rawDelta === 'string' ? rawDelta : '');
        const usage = json?.usage || json?.x_groq?.usage || null;
        const model = json?.model || null;
        return {
            done: false,
            delta,
            usage,
            model
        };
    } catch {
        return null;
    }
}

export async function consumeOpenAISseResponse(response, { provider, providerName, model, signal }, onDelta) {
    const rateHeaderInfo = extractRateLimitHeaders(response?.headers);
    if (Object.keys(rateHeaderInfo.extended).length > 0 || rateHeaderInfo.resetAfterMs > 0) {
        recordProviderRateLimits(provider, { ...rateHeaderInfo.extended, resetAfterMs: rateHeaderInfo.resetAfterMs });
    }

    if (!response?.ok) {
        await readProviderJson(response, providerName, model, provider);
    }

    const reader = response?.body?.getReader?.();
    if (!reader) {
        // Fallback if a test or proxy returns standard JSON without ReadableStream
        if (typeof response?.json === 'function') {
            const fallbackJson = await response.json();
            const fullText = String(fallbackJson?.choices?.[0]?.message?.content || '').trim();
            if (!fullText) {
                throw Object.assign(new Error(`${providerName} returned an empty AI stream`), {
                    invalidResponse: true,
                    status: 200,
                    provider: providerName,
                    model
                });
            }
            await onDelta(fullText, { model: fallbackJson?.model || model, usage: fallbackJson?.usage || null });
            return {
                model: fallbackJson?.model || model,
                usage: fallbackJson?.usage || null
            };
        }
        throw Object.assign(new Error(`${providerName} stream body is unavailable`), {
            invalidResponse: true,
            provider: providerName,
            model
        });
    }

    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let resolvedModel = model;
    let resolvedUsage = null;
    let streamDone = false;

    try {
        while (!streamDone) {
            if (signal?.aborted) {
                throw Object.assign(new Error('Stream aborted'), { name: 'AbortError' });
            }
            const { done, value } = await reader.read();
            if (done) {
                buffer += decoder.decode();
                break;
            }
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() || '';

            for (const line of lines) {
                const parsed = parseSseLine(line);
                if (!parsed) continue;
                if (parsed.done) {
                    streamDone = true;
                    break;
                }
                if (parsed.error) {
                    const err = new Error(parsed.error?.message || `${providerName} stream error`);
                    err.status = Number(parsed.error?.code) || 502;
                    err.provider = providerName;
                    err.model = resolvedModel;
                    throw err;
                }
                if (parsed.model) resolvedModel = parsed.model;
                if (parsed.usage) resolvedUsage = parsed.usage;
                if (parsed.delta) {
                    await onDelta(parsed.delta, { model: resolvedModel, usage: resolvedUsage });
                }
            }
        }

        if (!streamDone && buffer.trim()) {
            for (const trailing of buffer.split(/\r?\n/)) {
                const parsed = parseSseLine(trailing);
                if (!parsed || parsed.done) continue;
                if (parsed.error) {
                    const err = new Error(parsed.error?.message || `${providerName} stream error`);
                    err.status = Number(parsed.error?.code) || 502;
                    err.provider = providerName;
                    err.model = resolvedModel;
                    throw err;
                }
                if (parsed.model) resolvedModel = parsed.model;
                if (parsed.usage) resolvedUsage = parsed.usage;
                if (parsed.delta) {
                    await onDelta(parsed.delta, { model: resolvedModel, usage: resolvedUsage });
                }
            }
        }
    } finally {
        try {
            reader.releaseLock();
        } catch {
            // ignore already released lock
        }
    }

    return {
        model: resolvedModel,
        usage: resolvedUsage
    };
}

async function streamOpenAICompatible(provider, payload, onDelta) {
    const config = getConfiguredProvider(provider);
    if (!config) {
        throw new Error(`${PROVIDER_DEFAULTS[provider]?.key || provider} is not configured`);
    }

    const activeModel = String(payload.model || config.model || '').trim() || config.model;
    const providerName = PROVIDER_DISPLAY_NAMES[provider] || provider;
    const { signal, cleanup } = combineAbortSignals(payload.signal, providerTimeoutMs());

    try {
        const response = await fetch(config.url, {
            method: 'POST',
            signal,
            headers: {
                Authorization: `Bearer ${config.apiKey}`,
                'Content-Type': 'application/json',
                Accept: 'text/event-stream',
                ...(provider === 'openrouter' ? {
                    'HTTP-Referer': 'https://skillbridge.local',
                    'X-Title': 'SkillBridge AI'
                } : {})
            },
            body: JSON.stringify({
                model: activeModel,
                temperature: payload.temperature,
                max_tokens: payload.maxTokens,
                stream: true,
                ...(payload.jsonMode ? { response_format: { type: 'json_object' } } : {}),
                messages: buildMessagesPayload(payload)
            })
        });

        const meta = await consumeOpenAISseResponse(
            response,
            { provider, providerName, model: activeModel, signal },
            onDelta
        );
        return {
            provider: providerName,
            model: meta.model || activeModel,
            usage: meta.usage || null
        };
    } finally {
        cleanup();
    }
}

async function streamGemini(payload, onDelta) {
    const config = getConfiguredProvider('gemini');
    if (!config) {
        throw new Error('GEMINI_API_KEY is not configured');
    }

    const activeModel = String(payload.model || config.model || '').trim() || config.model;
    const { signal, cleanup } = combineAbortSignals(payload.signal, providerTimeoutMs());
    const gemini = new GoogleGenAI({ apiKey: config.apiKey, httpOptions: { timeout: providerTimeoutMs() } });

    try {
        let stream;
        try {
            stream = await gemini.models.generateContentStream({
                model: activeModel,
                contents: buildGeminiContents(payload),
                config: {
                    temperature: payload.temperature,
                    maxOutputTokens: payload.maxTokens,
                    abortSignal: signal,
                    ...(payload.jsonMode ? { responseMimeType: 'application/json' } : {})
                }
            });
        } catch (error) {
            error.provider = 'Gemini';
            error.model = activeModel;
            error.providerCode = error.status || error.code || '';
            error.retryAfterMs = parseRetryAfterMs(error);
            throw error;
        }

        let usage = null;
        for await (const chunk of stream) {
            if (signal.aborted) {
                throw Object.assign(new Error('Stream aborted'), { name: 'AbortError' });
            }
            if (chunk?.usageMetadata) {
                usage = chunk.usageMetadata;
            }
            const delta = typeof chunk?.text === 'string' && chunk.text
                ? chunk.text
                : (chunk?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('') || '');
            if (delta) {
                await onDelta(delta, { model: activeModel, usage });
            }
        }

        return {
            provider: 'Gemini',
            model: activeModel,
            usage
        };
    } finally {
        cleanup();
    }
}

const STREAM_CALLERS = {
    openrouter: (payload, onDelta) => streamOpenAICompatible('openrouter', payload, onDelta),
    groq: (payload, onDelta) => streamOpenAICompatible('groq', payload, onDelta),
    nvidia: (payload, onDelta) => streamOpenAICompatible('nvidia', payload, onDelta),
    gemini: (payload, onDelta) => streamGemini(payload, onDelta)
};

function emitStreamTelemetrySafe(entry, queryFn) {
    try {
        Promise.resolve(recordAiUsage(entry, queryFn ? { queryFn } : {})).catch(() => {});
    } catch {
        // Fail-open
    }
}

export async function streamAI(options = {}, onChunk = () => {}) {
    const {
        system = '',
        user = '',
        messages = null,
        temperature = 0.2,
        maxTokens = 1200,
        jsonMode = false,
        taskType = 'general',
        preferredProvider = null,
        model = null,
        signal = null,
        allowModelFallback = true,
        userId = null,
        requestId = null,
        recordTelemetry = true,
        _telemetryQueryFn = null
    } = options;

    const messagesTextLen = Array.isArray(messages)
        ? messages.reduce((sum, m) => sum + String(m?.content || '').length, 0)
        : 0;
    if (typeof system !== 'string' || typeof user !== 'string' || (system.length + user.length + messagesTextLen) > 200000
        || (user.length === 0 && messagesTextLen === 0)
        || !Number.isFinite(temperature) || temperature < 0 || temperature > 2
        || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192) {
        throw new AppError('Invalid AI streaming request content or generation limits.', 400, 'INVALID_AI_REQUEST');
    }

    if (signal?.aborted) {
        throw Object.assign(new AppError('Stream aborted by client.', 499, 'STREAM_ABORTED'), { name: 'AbortError' });
    }

    const plan = taskType && String(taskType).trim().toLowerCase() !== 'default'
        ? routeModelForTask(taskType, { preferredProvider, jsonMode, model })
        : null;

    const baseRotation = plan
        ? plan.routingOrder
        : getProviderRotationOrder();
    const rotation = preferredProvider && !plan && baseRotation.includes(String(preferredProvider).toLowerCase())
        ? [String(preferredProvider).toLowerCase(), ...baseRotation.filter((p) => p !== String(preferredProvider).toLowerCase())]
        : baseRotation;

    const candidateMap = new Map((plan?.candidates || []).map((c) => [c.provider, c]));
    const configuredAttempts = Number(process.env.AI_MAX_PROVIDER_ATTEMPTS || 3);
    const maxAttempts = Number.isFinite(configuredAttempts) && configuredAttempts >= 1
        ? Math.min(rotation.length, Math.floor(configuredAttempts))
        : 3;

    const attempted = new Set();
    let calls = 0;

    for (let offset = 0; offset < rotation.length && calls < maxAttempts; offset += 1) {
        const provider = rotation[offset];
        if (!provider || attempted.has(provider) || !isProviderAvailable(provider, true)) continue;
        attempted.add(provider);
        calls += 1;

        const hadPreviousAttempt = attempted.size > 1;
        const startedAt = Date.now();
        recordProviderRequestAttempt(provider);

        const routedCandidate = candidateMap.get(provider);
        const primaryModel = model || routedCandidate?.selectedModel || getConfiguredProvider(provider)?.model;
        const fallbackModels = allowModelFallback === false
            ? []
            : (routedCandidate?.fallbackModels || getFallbackModelsForProvider(provider, primaryModel));
        const modelCandidates = [primaryModel, ...fallbackModels.filter((m) => m && m !== primaryModel)].slice(0, 3);

        let firstTokenEmitted = false;
        let accumulated = '';
        let chunkCount = 0;
        let activeModel = primaryModel;
        let streamMeta = null;

        try {
            for (let modelIndex = 0; modelIndex < modelCandidates.length; modelIndex += 1) {
                activeModel = modelCandidates[modelIndex];
                firstTokenEmitted = false;
                accumulated = '';
                chunkCount = 0;
                streamMeta = null;

                try {
                    streamMeta = await STREAM_CALLERS[provider](
                        { system, user, messages, temperature, maxTokens, jsonMode, model: activeModel, signal },
                        async (delta, meta = {}) => {
                            if (!delta) return;
                            firstTokenEmitted = true;
                            accumulated += delta;
                            const index = chunkCount;
                            chunkCount += 1;
                            await onChunk({
                                text: delta,
                                delta,
                                content: accumulated,
                                index,
                                provider: PROVIDER_DISPLAY_NAMES[provider] || provider,
                                model: meta.model || activeModel
                            });
                        }
                    );

                    if (!accumulated.trim()) {
                        throw Object.assign(new Error(`${PROVIDER_DISPLAY_NAMES[provider] || provider} returned an empty stream`), {
                            invalidResponse: true,
                            status: 200,
                            provider: PROVIDER_DISPLAY_NAMES[provider] || provider,
                            model: activeModel
                        });
                    }
                    break;
                } catch (modelError) {
                    if (signal?.aborted) {
                        throw modelError;
                    }
                    const category = classifyAiError(modelError);
                    const canFallbackModel = !firstTokenEmitted && category === 'MODEL_UNAVAILABLE' && (modelIndex + 1 < modelCandidates.length);
                    if (canFallbackModel) {
                        console.warn('[AI Stream] Model unavailable, trying fallback model', JSON.stringify({
                            provider: PROVIDER_DISPLAY_NAMES[provider] || provider,
                            failedModel: activeModel,
                            nextModel: modelCandidates[modelIndex + 1]
                        }));
                        continue;
                    }
                    throw modelError;
                }
            }

            const finalContent = validateAssistantContent({
                content: accumulated,
                model: streamMeta?.model || activeModel
            });
            const latencyMs = Date.now() - startedAt;
            markProviderSuccess(provider, latencyMs);
            if (hadPreviousAttempt) incrementFailoverCount();

            const rawUsage = streamMeta?.usage || null;
            const extracted = extractTokenUsage(rawUsage);
            const promptTokens = extracted.promptTokens || Math.ceil((system.length + user.length + messagesTextLen) / 4);
            const completionTokens = extracted.completionTokens || Math.ceil(finalContent.length / 4);
            const tokenUsage = {
                promptTokens,
                completionTokens,
                totalTokens: extracted.totalTokens || (promptTokens + completionTokens)
            };

            if (recordTelemetry !== false) {
                emitStreamTelemetrySafe({
                    userId,
                    provider: streamMeta?.provider || PROVIDER_DISPLAY_NAMES[provider] || provider,
                    model: streamMeta?.model || activeModel,
                    taskType: taskType || 'general',
                    promptTokens: tokenUsage.promptTokens,
                    completionTokens: tokenUsage.completionTokens,
                    totalTokens: tokenUsage.totalTokens,
                    latencyMs,
                    status: 'stream_success',
                    streamed: true,
                    failoverUsed: hadPreviousAttempt,
                    requestId
                }, _telemetryQueryFn);
            }

            return {
                content: finalContent,
                provider: streamMeta?.provider || PROVIDER_DISPLAY_NAMES[provider] || provider,
                model: streamMeta?.model || activeModel,
                usage: rawUsage,
                tokenUsage,
                latencyMs,
                chunkCount,
                failoverUsed: hadPreviousAttempt
            };
        } catch (error) {
            const latencyMs = Date.now() - startedAt;
            const providerDisplay = PROVIDER_DISPLAY_NAMES[provider] || provider;

            if (signal?.aborted) {
                if (recordTelemetry !== false) {
                    emitStreamTelemetrySafe({
                        userId,
                        provider: providerDisplay,
                        model: activeModel,
                        taskType: taskType || 'general',
                        promptTokens: Math.ceil((system.length + user.length + messagesTextLen) / 4),
                        completionTokens: Math.ceil(accumulated.length / 4),
                        totalTokens: Math.ceil((system.length + user.length + messagesTextLen + accumulated.length) / 4),
                        latencyMs,
                        status: 'aborted',
                        streamed: true,
                        failoverUsed: hadPreviousAttempt,
                        requestId
                    }, _telemetryQueryFn);
                }
                throw Object.assign(new AppError('Stream aborted by client.', 499, 'STREAM_ABORTED'), { name: 'AbortError' });
            }

            const failureType = classifyAiError(error);
            markProviderFailure(provider, error);
            console.warn('[AI Stream] Provider failed', JSON.stringify({
                provider: providerDisplay,
                model: error.model || activeModel,
                status: error.status || null,
                category: failureType,
                firstTokenEmitted
            }));

            if (recordTelemetry !== false) {
                emitStreamTelemetrySafe({
                    userId,
                    provider: providerDisplay,
                    model: error.model || activeModel,
                    taskType: taskType || 'general',
                    promptTokens: 0,
                    completionTokens: Math.ceil(accumulated.length / 4),
                    totalTokens: Math.ceil(accumulated.length / 4),
                    latencyMs,
                    status: 'stream_failed',
                    errorCategory: failureType,
                    streamed: true,
                    failoverUsed: hadPreviousAttempt,
                    requestId
                }, _telemetryQueryFn);
            }

            if (firstTokenEmitted) {
                throw Object.assign(
                    new AppError('AI stream was interrupted after partial output.', 502, 'AI_STREAM_INTERRUPTED'),
                    { partialContent: accumulated, provider: providerDisplay, model: activeModel }
                );
            }
        }
    }

    throw new AppError('AI streaming is temporarily unavailable. Please retry shortly.', 503, 'AI_PROVIDERS_UNAVAILABLE');
}
