import {
    PROVIDER_DEFAULTS,
    PROVIDER_DISPLAY_NAMES,
    PROVIDER_FALLBACK_MODELS,
    getConfiguredProvider,
    getFallbackModelsForProvider,
    getProviderHealthSnapshot,
    getProviderRotationOrder
} from './provider.js';

export const TASK_TYPES = {
    fast: {
        id: 'fast',
        label: 'Fast Response',
        description: 'Low-latency short completions, quick classification, and lightweight suggestions.',
        defaultTemperature: 0.2,
        defaultMaxTokens: 800,
        jsonMode: false
    },
    reasoning: {
        id: 'reasoning',
        label: 'Deep Reasoning',
        description: 'Multi-step analytical planning, career trade-offs, and complex gap evaluation.',
        defaultTemperature: 0.2,
        defaultMaxTokens: 2000,
        jsonMode: false
    },
    structured_json: {
        id: 'structured_json',
        label: 'Structured JSON',
        description: 'Schema-constrained JSON extraction, scoring rubrics, and deterministic parsing.',
        defaultTemperature: 0.1,
        defaultMaxTokens: 1600,
        jsonMode: true
    },
    code: {
        id: 'code',
        label: 'Code & Technical Review',
        description: 'Algorithm mentoring, code review, debugging hints, and architecture feedback.',
        defaultTemperature: 0.15,
        defaultMaxTokens: 2400,
        jsonMode: false
    },
    interview: {
        id: 'interview',
        label: 'Mock Interview',
        description: 'Conversational technical & behavioral interview questioning and evaluation.',
        defaultTemperature: 0.5,
        defaultMaxTokens: 1200,
        jsonMode: false
    },
    resume: {
        id: 'resume',
        label: 'Resume & ATS Studio',
        description: 'Resume bullet crafting, ATS keyword alignment, and portfolio tailoring.',
        defaultTemperature: 0.25,
        defaultMaxTokens: 1600,
        jsonMode: false
    },
    coding_hint: {
        id: 'coding_hint',
        label: 'Coding Hint',
        description: 'Algorithmic hints and edge-case reminders without revealing full solutions.',
        defaultTemperature: 0.2,
        defaultMaxTokens: 420,
        jsonMode: false
    },
    coding_explain: {
        id: 'coding_explain',
        label: 'Code Explanation & Complexity Review',
        description: 'Step-by-step code walkthrough, complexity analysis, and refactoring review.',
        defaultTemperature: 0.2,
        defaultMaxTokens: 900,
        jsonMode: false
    },
    test_generation: {
        id: 'test_generation',
        label: 'Adversarial Test Case Input Synthesis',
        description: 'Structured boundary, edge-case, and stress input generation for verified problem suites.',
        defaultTemperature: 0.1,
        defaultMaxTokens: 1600,
        jsonMode: true
    },
    general: {
        id: 'general',
        label: 'General Copilot',
        description: 'Balanced default SkillBridge AI guidance.',
        defaultTemperature: 0.2,
        defaultMaxTokens: 1200,
        jsonMode: false
    }
};

export const MODEL_ROUTING_TABLE = {
    fast: {
        preferredOrder: ['groq', 'gemini', 'nvidia', 'openrouter'],
        models: {
            groq: 'llama-3.1-8b-instant',
            gemini: 'gemini-2.5-flash-lite',
            nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
            openrouter: 'google/gemini-2.0-flash-exp:free'
        }
    },
    reasoning: {
        preferredOrder: ['nvidia', 'openrouter', 'gemini', 'groq'],
        models: {
            groq: 'openai/gpt-oss-20b',
            gemini: 'gemini-2.5-flash',
            nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
            openrouter: 'nvidia/nemotron-3.5-super-vl:free'
        }
    },
    structured_json: {
        preferredOrder: ['groq', 'gemini', 'nvidia', 'openrouter'],
        models: {
            groq: 'llama-3.3-70b-versatile',
            gemini: 'gemini-2.5-flash',
            nvidia: 'meta/llama-3.3-70b-instruct',
            openrouter: 'meta-llama/llama-3.3-70b-instruct:free'
        }
    },
    code: {
        preferredOrder: ['nvidia', 'groq', 'gemini', 'openrouter'],
        models: {
            groq: 'llama-3.3-70b-versatile',
            gemini: 'gemini-2.5-flash',
            nvidia: 'qwen/qwen2.5-coder-32b-instruct',
            openrouter: 'qwen/qwen-2.5-coder-32b-instruct:free'
        }
    },
    interview: {
        preferredOrder: ['groq', 'gemini', 'nvidia', 'openrouter'],
        models: {
            groq: 'llama-3.3-70b-versatile',
            gemini: 'gemini-2.5-flash',
            nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
            openrouter: 'nvidia/nemotron-3.5-super-vl:free'
        }
    },
    resume: {
        preferredOrder: ['gemini', 'groq', 'openrouter', 'nvidia'],
        models: {
            groq: 'llama-3.3-70b-versatile',
            gemini: 'gemini-3.5-flash-lite',
            nvidia: 'meta/llama-3.3-70b-instruct',
            openrouter: 'openrouter/free'
        }
    },
    coding_hint: {
        preferredOrder: ['groq', 'gemini', 'nvidia', 'openrouter'],
        models: {
            groq: 'openai/gpt-oss-20b',
            gemini: 'gemini-3.5-flash-lite',
            nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
            openrouter: 'openrouter/free'
        }
    },
    coding_explain: {
        preferredOrder: ['nvidia', 'groq', 'gemini', 'openrouter'],
        models: {
            groq: 'openai/gpt-oss-20b',
            gemini: 'gemini-3.5-flash-lite',
            nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
            openrouter: 'openrouter/free'
        }
    },
    test_generation: {
        preferredOrder: ['groq', 'gemini', 'nvidia', 'openrouter'],
        models: {
            groq: 'openai/gpt-oss-20b',
            gemini: 'gemini-3.5-flash-lite',
            nvidia: 'nvidia/nemotron-3.5-lightning-30b-a3b',
            openrouter: 'openrouter/free'
        }
    },
    general: {
        preferredOrder: null,
        models: {}
    }
};

export function normalizeTaskType(taskType) {
    const raw = String(taskType || 'general').trim().toLowerCase();
    if (raw in TASK_TYPES) return raw;
    return 'general';
}

function resolveModelForProvider(provider, normalizedTask, options = {}) {
    const configured = getConfiguredProvider(provider);
    const defaultModel = PROVIDER_DEFAULTS[provider]?.defaultModel || '';
    const envConfiguredModel = configured?.model
        || String(process.env[PROVIDER_DEFAULTS[provider]?.model] || '').trim()
        || defaultModel;

    if (options.model && (!options.preferredProvider || String(options.preferredProvider).toLowerCase() === provider)) {
        const override = String(options.model).trim();
        if (override) {
            return {
                selectedModel: override,
                fallbackModels: getFallbackModelsForProvider(provider, override)
            };
        }
    }

    const forceEnv = process.env.AI_FORCE_ENV_MODELS === 'true';
    const taskModel = MODEL_ROUTING_TABLE[normalizedTask]?.models?.[provider];
    const selectedModel = (!forceEnv && normalizedTask !== 'general' && taskModel)
        ? taskModel
        : envConfiguredModel;

    const fallbackSet = [];
    for (const candidate of [envConfiguredModel, ...getFallbackModelsForProvider(provider, selectedModel)]) {
        if (candidate && candidate !== selectedModel && !fallbackSet.includes(candidate)) {
            fallbackSet.push(candidate);
        }
    }

    return {
        selectedModel,
        fallbackModels: fallbackSet
    };
}

export function scoreProvider(provider, taskType = 'general', options = {}) {
    const safeProvider = String(provider || '').trim().toLowerCase();
    const normalizedTask = normalizeTaskType(taskType);
    const now = Number.isFinite(options.now) ? options.now : Date.now();
    const configured = getConfiguredProvider(safeProvider);
    const snapshot = options.healthSnapshot || getProviderHealthSnapshot();
    const health = snapshot.providers?.[safeProvider] || {
        successCount: 0,
        failureCount: 0,
        consecutiveFailures: 0,
        cooldownUntil: 0,
        requestCount: 0,
        totalLatencyMs: 0,
        lastLatencyMs: null,
        timeoutCount: 0,
        rateLimitCount: 0,
        rateLimitState: null
    };

    const rotationOrder = getProviderRotationOrder();
    const taskPreferred = MODEL_ROUTING_TABLE[normalizedTask]?.preferredOrder || rotationOrder;
    const { selectedModel, fallbackModels } = resolveModelForProvider(safeProvider, normalizedTask, options);
    const reasons = [];

    if (!configured) {
        return {
            provider: safeProvider,
            displayName: PROVIDER_DISPLAY_NAMES[safeProvider] || safeProvider,
            configured: false,
            available: false,
            inCooldown: false,
            cooldownRemainingMs: 0,
            score: -1000,
            selectedModel,
            fallbackModels,
            reasons: ['not_configured'],
            metrics: {
                avgLatencyMs: null,
                lastLatencyMs: null,
                successCount: health.successCount || 0,
                failureCount: health.failureCount || 0,
                consecutiveFailures: health.consecutiveFailures || 0,
                rateLimitState: health.rateLimitState || null
            }
        };
    }

    let score = 100;
    const taskIdx = taskPreferred.indexOf(safeProvider);
    if (taskIdx !== -1) {
        const affinityBonus = (taskPreferred.length - taskIdx) * 10;
        score += affinityBonus;
        reasons.push(`task_affinity:+${affinityBonus}`);
    }

    const rotationIdx = rotationOrder.indexOf(safeProvider);
    if (rotationIdx !== -1) {
        score += (rotationOrder.length - rotationIdx);
    }

    if (options.preferredProvider && String(options.preferredProvider).toLowerCase() === safeProvider) {
        score += 30;
        reasons.push('preferred_provider:+30');
    }

    const inCooldown = Boolean(health.cooldownUntil && health.cooldownUntil > now);
    const cooldownRemainingMs = inCooldown ? Math.max(0, health.cooldownUntil - now) : 0;
    if (inCooldown) {
        score -= 500;
        reasons.push('in_cooldown:-500');
    }

    if (health.consecutiveFailures > 0) {
        const penalty = Math.min(80, health.consecutiveFailures * 20);
        score -= penalty;
        reasons.push(`consecutive_failures:-${penalty}`);
    }

    if (health.requestCount > 0 && health.failureCount > 0) {
        const failRatio = health.failureCount / health.requestCount;
        const ratioPenalty = Math.round(failRatio * 25);
        if (ratioPenalty > 0) {
            score -= ratioPenalty;
            reasons.push(`failure_ratio:-${ratioPenalty}`);
        }
    }

    if (health.timeoutCount > 0) {
        const timeoutPenalty = Math.min(20, health.timeoutCount * 5);
        score -= timeoutPenalty;
        reasons.push(`timeouts:-${timeoutPenalty}`);
    }

    const avgLatencyMs = health.successCount > 0
        ? Math.round(health.totalLatencyMs / health.successCount)
        : (health.lastLatencyMs ?? null);

    if (avgLatencyMs != null) {
        if (avgLatencyMs < 800) {
            score += 10;
            reasons.push('low_latency:+10');
        } else if (avgLatencyMs < 2000) {
            score += 4;
            reasons.push('moderate_latency:+4');
        } else if (avgLatencyMs > 10000) {
            score -= 25;
            reasons.push('very_high_latency:-25');
        } else if (avgLatencyMs > 5000) {
            score -= 12;
            reasons.push('high_latency:-12');
        }
    }

    const rl = health.rateLimitState;
    if (rl) {
        const rateFresh = rl.resetAt > now || (rl.updatedAt && (now - rl.updatedAt) < 60000);
        if (rateFresh) {
            if (rl.remainingRequests === 0 || rl.remainingTokens === 0) {
                score -= 80;
                reasons.push('rate_limit_exhausted:-80');
            } else {
                const reqRatio = rl.limitRequests > 0 && rl.remainingRequests != null
                    ? rl.remainingRequests / rl.limitRequests
                    : 1;
                const tokRatio = rl.limitTokens > 0 && rl.remainingTokens != null
                    ? rl.remainingTokens / rl.limitTokens
                    : 1;
                const minRatio = Math.min(reqRatio, tokRatio);
                if (minRatio < 0.1) {
                    score -= 25;
                    reasons.push('rate_limit_low:-25');
                } else if (minRatio < 0.25) {
                    score -= 10;
                    reasons.push('rate_limit_tight:-10');
                }
            }
        }
    }

    return {
        provider: safeProvider,
        displayName: PROVIDER_DISPLAY_NAMES[safeProvider] || safeProvider,
        configured: true,
        available: !inCooldown,
        inCooldown,
        cooldownRemainingMs,
        score,
        selectedModel,
        fallbackModels,
        reasons,
        metrics: {
            avgLatencyMs,
            lastLatencyMs: health.lastLatencyMs ?? null,
            successCount: health.successCount || 0,
            failureCount: health.failureCount || 0,
            consecutiveFailures: health.consecutiveFailures || 0,
            rateLimitState: rl ? { ...rl } : null
        }
    };
}

export function routeModelForTask(taskType = 'general', options = {}) {
    const requestedTaskType = String(taskType || 'general').trim() || 'general';
    const normalizedTask = normalizeTaskType(requestedTaskType);
    const taskSpec = TASK_TYPES[normalizedTask];
    const healthSnapshot = options.healthSnapshot || getProviderHealthSnapshot();

    const allProviders = Object.keys(PROVIDER_DEFAULTS);
    const candidates = allProviders
        .map((provider) => scoreProvider(provider, normalizedTask, { ...options, healthSnapshot }))
        .sort((a, b) => {
            if (a.available !== b.available) return a.available ? -1 : 1;
            if (a.configured !== b.configured) return a.configured ? -1 : 1;
            return b.score - a.score;
        });

    const configuredCandidates = candidates.filter((item) => item.configured);
    const availableCandidates = configuredCandidates.filter((item) => item.available);
    const primary = availableCandidates[0] || configuredCandidates[0] || candidates[0] || null;

    return {
        requestedTaskType,
        taskType: normalizedTask,
        taskProfile: {
            ...taskSpec,
            jsonMode: options.jsonMode ?? taskSpec.jsonMode
        },
        primary: primary ? {
            provider: primary.provider,
            displayName: primary.displayName,
            model: primary.selectedModel,
            fallbackModels: primary.fallbackModels,
            score: primary.score,
            available: primary.available,
            reasons: primary.reasons
        } : null,
        routingOrder: configuredCandidates.map((item) => item.provider),
        availableProviders: availableCandidates.map((item) => item.provider),
        candidates
    };
}

export function getConfiguredModelsSummary() {
    const providers = {};
    for (const [provider, defaults] of Object.entries(PROVIDER_DEFAULTS)) {
        const configured = getConfiguredProvider(provider);
        const envModel = String(process.env[defaults.model] || '').trim();
        const taskOverrides = {};
        for (const [task, spec] of Object.entries(MODEL_ROUTING_TABLE)) {
            if (spec.models?.[provider]) {
                taskOverrides[task] = spec.models[provider];
            }
        }
        providers[provider] = {
            displayName: PROVIDER_DISPLAY_NAMES[provider] || provider,
            configured: Boolean(configured),
            activeModel: configured?.model || envModel || defaults.defaultModel,
            defaultModel: defaults.defaultModel,
            fallbackModels: PROVIDER_FALLBACK_MODELS[provider] || [],
            taskOverrides
        };
    }
    return providers;
}
