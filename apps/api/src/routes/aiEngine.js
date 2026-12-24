import { Router } from 'express';
import { authenticateToken, requireRole } from '../middleware/authMiddleware.js';
import { AppError, ValidationError } from '../middleware/errorHandler.js';
import {
    PROVIDER_DEFAULTS,
    PROVIDER_DISPLAY_NAMES,
    PROVIDER_FALLBACK_MODELS,
    generateAI,
    getCircuitBreakerState,
    getConfiguredProvider,
    getProviderHealthSnapshot,
    getProviderRotationOrder,
    isProviderAvailable
} from '../services/ai/provider.js';
import {
    MODEL_ROUTING_TABLE,
    TASK_TYPES,
    getConfiguredModelsSummary,
    routeModelForTask
} from '../services/ai/modelRouter.js';
import { buildManagedContext } from '../services/ai/contextManager.js';
import { evaluateAiResponse } from '../services/ai/qualityEvaluator.js';
import { getAiUsageSummary } from '../services/ai/telemetry.js';
import { streamAI } from '../services/ai/streamClient.js';

export const aiEngineRouter = Router();

aiEngineRouter.use((req, res, next) => {
    if (req.user?.userId) return next();
    return authenticateToken(req, res, next);
});

aiEngineRouter.use(requireRole('student', 'college', 'industry', 'admin', 'faculty'));

function buildProviderDiagnostics() {
    const snapshot = getProviderHealthSnapshot();
    const rotationOrder = getProviderRotationOrder();
    const now = Date.now();

    const providers = {};
    for (const provider of Object.keys(PROVIDER_DEFAULTS)) {
        const config = getConfiguredProvider(provider);
        const health = snapshot.providers?.[provider] || {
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
            rateLimitCount: 0,
            rateLimitState: null
        };
        const inCooldown = Boolean(health.cooldownUntil && health.cooldownUntil > now);
        const circuitState = getCircuitBreakerState(provider, now);
        const avgLatencyMs = health.successCount > 0
            ? Math.round(health.totalLatencyMs / health.successCount)
            : health.lastLatencyMs;

        providers[provider] = {
            displayName: PROVIDER_DISPLAY_NAMES[provider] || provider,
            configured: Boolean(config),
            available: isProviderAvailable(provider, true),
            circuitState,
            cooldownRemainingMs: inCooldown ? Math.max(0, health.cooldownUntil - now) : 0,
            activeModel: config?.model || PROVIDER_DEFAULTS[provider].defaultModel,
            fallbackModels: PROVIDER_FALLBACK_MODELS[provider] || [],
            avgLatencyMs,
            metrics: {
                requestCount: health.requestCount || 0,
                successCount: health.successCount || 0,
                failureCount: health.failureCount || 0,
                consecutiveFailures: health.consecutiveFailures || 0,
                timeoutCount: health.timeoutCount || 0,
                rateLimitCount: health.rateLimitCount || 0,
                lastFailureType: health.lastFailureType || null,
                lastFailureTime: health.lastFailureTime || null,
                lastLatencyMs: health.lastLatencyMs ?? null,
                rateLimitState: health.rateLimitState || null
            }
        };
    }

    return {
        rotationOrder,
        failoverCount: snapshot.failoverCount || 0,
        providers
    };
}

aiEngineRouter.get('/health', (_req, res) => {
    const diagnostics = buildProviderDiagnostics();
    const routerPreview = routeModelForTask('general');
    const availableCount = Object.values(diagnostics.providers).filter((p) => p.available).length;
    const configuredCount = Object.values(diagnostics.providers).filter((p) => p.configured).length;

    return res.json({
        ok: true,
        timestamp: new Date().toISOString(),
        summary: {
            configuredProviders: configuredCount,
            availableProviders: availableCount,
            failoverCount: diagnostics.failoverCount,
            primaryRoute: routerPreview.primary
        },
        rotationOrder: diagnostics.rotationOrder,
        providers: diagnostics.providers,
        router: {
            taskTypes: Object.keys(TASK_TYPES),
            availableProviders: routerPreview.availableProviders,
            routingOrder: routerPreview.routingOrder
        }
    });
});

aiEngineRouter.get('/models', (_req, res) => {
    return res.json({
        ok: true,
        taskTypes: TASK_TYPES,
        providers: getConfiguredModelsSummary(),
        routingTable: MODEL_ROUTING_TABLE
    });
});

aiEngineRouter.post('/route-preview', (req, res, next) => {
    try {
        const body = req.body || {};
        if (body.taskType !== undefined && typeof body.taskType !== 'string') {
            return next(new ValidationError('taskType must be a string'));
        }
        const taskType = body.taskType || 'general';
        const preferredProvider = body.preferredProvider ? String(body.preferredProvider).trim().toLowerCase() : null;
        if (preferredProvider && !(preferredProvider in PROVIDER_DEFAULTS)) {
            return next(new ValidationError(`Unknown preferredProvider: ${preferredProvider}`));
        }

        const plan = routeModelForTask(taskType, {
            preferredProvider,
            jsonMode: typeof body.jsonMode === 'boolean' ? body.jsonMode : undefined,
            model: typeof body.model === 'string' ? body.model.trim() : undefined
        });

        let contextBudgetPreview = null;
        if (body.messages !== undefined || body.context !== undefined || body.budget !== undefined) {
            const managed = buildManagedContext(
                Array.isArray(body.messages) ? body.messages : [],
                body.context || {},
                body.budget || 4000
            );
            contextBudgetPreview = {
                budget: managed.budget,
                compacted: managed.compacted,
                compressionDetails: managed.compressionDetails,
                entities: managed.entities
            };
        }

        return res.json({
            ok: true,
            plan,
            ...(contextBudgetPreview ? { contextBudgetPreview } : {})
        });
    } catch (error) {
        return next(error);
    }
});

aiEngineRouter.post('/evaluate', (req, res, next) => {
    try {
        const body = req.body || {};
        const target = body.response !== undefined ? body.response : body.content;
        if (target === undefined || target === null) {
            return next(new ValidationError('response or content is required for quality evaluation'));
        }

        const expected = {
            ...(body.expected && typeof body.expected === 'object' ? body.expected : {}),
            ...(body.context !== undefined ? { context: body.context } : {}),
            ...(body.jsonMode !== undefined ? { jsonMode: Boolean(body.jsonMode) } : {}),
            ...(body.schema !== undefined ? { schema: body.schema } : {}),
            ...(Array.isArray(body.requiredKeys) ? { requiredKeys: body.requiredKeys } : {}),
            ...(Array.isArray(body.groundedTerms) ? { groundedTerms: body.groundedTerms } : {}),
            ...(typeof body.taskType === 'string' ? { taskType: body.taskType } : {}),
            ...(Number.isFinite(Number(body.minScore)) ? { minScore: Number(body.minScore) } : {})
        };

        const evaluation = evaluateAiResponse(target, expected);
        return res.json({
            ok: true,
            evaluation
        });
    } catch (error) {
        return next(error);
    }
});

async function handleStreamRequest(req, res, next) {
    const body = req.body || {};
    const rawSystem = body.system !== undefined ? body.system : '';
    const rawUser = body.user !== undefined ? body.user : (body.message !== undefined ? body.message : '');
    const rawMessages = Array.isArray(body.messages) ? body.messages : null;
    const rawContext = body.context;
    const taskType = typeof body.taskType === 'string' && body.taskType.trim() ? body.taskType.trim() : 'general';
    const jsonMode = Boolean(body.jsonMode);
    const preferredProvider = typeof body.preferredProvider === 'string' && body.preferredProvider.trim()
        ? body.preferredProvider.trim().toLowerCase()
        : null;
    const temperature = body.temperature !== undefined ? Number(body.temperature) : 0.2;
    const maxTokens = body.maxTokens !== undefined ? Number(body.maxTokens) : 1200;

    if (typeof rawSystem !== 'string' || typeof rawUser !== 'string') {
        return next(new AppError('system and user/message must be strings.', 400, 'INVALID_AI_REQUEST'));
    }
    if (!rawUser.trim() && (!rawMessages || rawMessages.length === 0)) {
        return next(new AppError('Either user/message or non-empty messages array is required.', 400, 'INVALID_AI_REQUEST'));
    }
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2
        || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 8192) {
        return next(new AppError('Invalid temperature or maxTokens generation limits.', 400, 'INVALID_AI_REQUEST'));
    }
    if (preferredProvider && !(preferredProvider in PROVIDER_DEFAULTS)) {
        return next(new ValidationError(`Unknown preferredProvider: ${preferredProvider}`));
    }

    let effectiveSystem = rawSystem;
    let managedMessages = rawMessages;
    let managedContextInfo = null;

    if ((rawMessages && rawMessages.length > 0) || rawContext !== undefined) {
        const managed = buildManagedContext(rawMessages || [], rawContext || {}, body.budget || 4000);
        managedMessages = managed.messages.length ? managed.messages : null;
        if (managed.systemPromptSuffix) {
            effectiveSystem = `${rawSystem}${managed.systemPromptSuffix}`.trim();
        }
        managedContextInfo = {
            compacted: managed.compacted,
            budget: managed.budget
        };
    }

    const totalLen = effectiveSystem.length
        + rawUser.length
        + (managedMessages ? managedMessages.reduce((s, m) => s + String(m?.content || '').length, 0) : 0);
    if (totalLen > 200000) {
        return next(new AppError('Prompt exceeds maximum allowed character budget.', 400, 'INVALID_AI_REQUEST'));
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    let disconnected = false;
    let completed = false;

    const writeEvent = (eventName, payload) => {
        if (disconnected || res.writableEnded || res.destroyed) return false;
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
        return true;
    };

    const onDisconnect = () => {
        if (!completed && !res.writableEnded) {
            disconnected = true;
            abortController.abort();
        }
    };

    res.on('close', onDisconnect);
    req.on('aborted', onDisconnect);

    try {
        writeEvent('start', {
            requestId: req.requestId || null,
            taskType,
            ...(managedContextInfo ? { contextBudget: managedContextInfo } : {})
        });

        const result = await streamAI(
            {
                system: effectiveSystem,
                user: rawUser,
                messages: managedMessages,
                temperature,
                maxTokens,
                jsonMode,
                taskType,
                preferredProvider,
                signal: abortController.signal,
                userId: req.user?.userId || null,
                requestId: req.requestId || null
            },
            (chunk) => {
                writeEvent('chunk', {
                    delta: chunk.delta,
                    index: chunk.index,
                    provider: chunk.provider,
                    model: chunk.model
                });
            }
        );

        const quality = evaluateAiResponse(result.content, {
            context: rawContext,
            jsonMode,
            taskType
        });

        writeEvent('done', {
            provider: result.provider,
            model: result.model,
            tokenUsage: result.tokenUsage,
            latencyMs: result.latencyMs,
            chunkCount: result.chunkCount,
            failoverUsed: result.failoverUsed,
            quality: {
                score: quality.score,
                grade: quality.grade,
                confidence: quality.confidence,
                passed: quality.passed
            }
        });
    } catch (error) {
        if (!disconnected && error?.code !== 'STREAM_ABORTED' && error?.name !== 'AbortError') {
            writeEvent('error', {
                code: error?.code || 'AI_STREAM_ERROR',
                message: error?.isOperational
                    ? error.message
                    : 'AI streaming failed. Please retry shortly.'
            });
        }
    } finally {
        completed = true;
        res.off('close', onDisconnect);
        req.off('aborted', onDisconnect);
        if (!res.writableEnded && !res.destroyed) {
            res.end();
        }
    }
}

aiEngineRouter.post('/stream', handleStreamRequest);
aiEngineRouter.post('/', handleStreamRequest);

aiEngineRouter.post('/coding-explain', async (req, res, next) => {
    try {
        const {
            code = '',
            language = 'javascript',
            problemTitle = 'Coding Problem',
            uiLanguage = 'en'
        } = req.body || {};

        if (typeof code !== 'string' || !code.trim() || code.length > 32000) {
            throw new ValidationError('Non-empty source code (<= 32000 chars) is required.');
        }

        const langHint = { en: 'English', te: 'Telugu', hi: 'Hindi', mr: 'Marathi' }[String(uiLanguage || 'en').toLowerCase()] || 'English';
        const result = await generateAI({
            system: `You are a senior algorithms engineer reviewing ${language} code for "${problemTitle}". Explain time complexity, space complexity, readability, and concrete edge-case improvements concisely in ${langHint}. Never invent hidden test inputs or claim execution passed.`,
            user: `Language: ${language}\nProblem: ${problemTitle}\nCode:\n${code.slice(0, 6000)}`,
            temperature: 0.2,
            maxTokens: 700,
            taskType: 'coding_explain',
            userId: req.user?.userId || null,
            requestId: req.requestId || null
        });

        const evaluation = evaluateAiResponse(result.content, {
            context: `${problemTitle} ${language}`,
            taskType: 'coding_explain'
        });

        return res.json({
            ok: true,
            explanation: result.content,
            provider: result.provider,
            model: result.model,
            latencyMs: result.latencyMs,
            tokenUsage: result.tokenUsage,
            quality: evaluation
        });
    } catch (error) {
        return next(error);
    }
});

aiEngineRouter.get('/usage', async (req, res, next) => {
    try {
        const requestedScope = String(req.query?.scope || 'me').trim().toLowerCase();
        const requestedUserId = req.query?.userId ? String(req.query.userId).trim() : null;
        const isAdmin = req.user?.role === 'admin';

        if (requestedScope === 'global' || (requestedUserId && requestedUserId !== req.user?.userId)) {
            if (!isAdmin) {
                return res.status(403).json({
                    success: false,
                    error: {
                        code: 'FORBIDDEN',
                        message: 'Admin role is required to inspect global or other user AI telemetry.'
                    }
                });
            }
        }

        const days = Math.max(1, Math.min(365, Math.round(Number(req.query?.days) || 30)));
        const provider = req.query?.provider ? String(req.query.provider).trim() : null;
        const taskType = req.query?.taskType ? String(req.query.taskType).trim() : null;

        const targetUserId = requestedScope === 'global'
            ? (requestedUserId || null)
            : (requestedUserId || req.user.userId);

        const summary = await getAiUsageSummary({
            userId: targetUserId,
            days,
            provider,
            taskType
        });

        return res.json({
            ok: true,
            scope: requestedScope === 'global' ? 'global' : 'user',
            summary
        });
    } catch (error) {
        return next(error);
    }
});

export default aiEngineRouter;
