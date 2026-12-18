import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import jwt from 'jsonwebtoken';

// Import modelRouter BEFORE provider to verify zero ESM circular initialization issues.
import {
    MODEL_ROUTING_TABLE,
    TASK_TYPES,
    getConfiguredModelsSummary,
    routeModelForTask,
    scoreProvider
} from '../services/ai/modelRouter.js';
import {
    PROVIDER_FALLBACK_MODELS,
    extractTokenUsage,
    generateAI,
    getCircuitBreakerState,
    getFallbackModelsForProvider,
    getProviderHealthSnapshot,
    markProviderFailure,
    markProviderSuccess,
    resetProviderHealth
} from '../services/ai/provider.js';
import {
    buildManagedContext,
    compactContextObject,
    compressConversation,
    estimateTokens
} from '../services/ai/contextManager.js';
import {
    evaluateAiResponse,
    parseStructuredJson
} from '../services/ai/qualityEvaluator.js';
import {
    getAdminAiUsageDashboard,
    getAiUsageSummary,
    recordAiUsage,
    resetTelemetryBuffer,
    setTelemetryQueryFn
} from '../services/ai/telemetry.js';
import {
    consumeOpenAISseResponse,
    parseSseLine,
    streamAI
} from '../services/ai/streamClient.js';
import { aiEngineRouter } from '../routes/aiEngine.js';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { closeDatabase, pool } from '../services/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const originalEnv = { ...process.env };
const realFetch = global.fetch;

function setEnv(overrides) {
    Object.assign(process.env, overrides);
}

function restoreEnv() {
    for (const key of Object.keys(process.env)) {
        if (!(key in originalEnv)) {
            delete process.env[key];
        }
    }
    Object.assign(process.env, originalEnv);
}

function createSseStreamResponse(chunks, { status = 200, headers = {} } = {}) {
    const encoder = new TextEncoder();
    const body = new ReadableStream({
        start(controller) {
            for (const chunk of chunks) {
                controller.enqueue(encoder.encode(chunk));
            }
            controller.close();
        }
    });
    return new Response(body, {
        status,
        headers: {
            'Content-Type': 'text/event-stream',
            ...headers
        }
    });
}

function resetAllKeys(keys = {}) {
    setEnv({
        GROQ_API_KEY: '',
        NVIDIA_API_KEY: '',
        OPENROUTER_API_KEY: '',
        GEMINI_API_KEY: '',
        GROQ_MODEL: '',
        NVIDIA_MODEL: '',
        OPENROUTER_MODEL: '',
        GEMINI_MODEL: '',
        AI_PROVIDER_ROTATION: 'groq,nvidia,openrouter,gemini',
        AI_PROVIDER_COOLDOWN_MS: '60000',
        AI_PROVIDER_TIMEOUT_MS: '10000',
        AI_MAX_PROVIDER_ATTEMPTS: '4',
        AI_RATE_LIMIT_RETRIES: '0',
        AI_FORCE_ENV_MODELS: '',
        ...keys
    });
}

test('modelRouter routes all task types with provider-specific model overrides', () => {
    resetProviderHealth();
    resetAllKeys({
        GROQ_API_KEY: 'fixture-g',
        NVIDIA_API_KEY: 'fixture-n',
        OPENROUTER_API_KEY: 'fixture-o',
        GEMINI_API_KEY: 'fixture-gem'
    });

    for (const taskType of ['fast', 'reasoning', 'structured_json', 'code', 'interview', 'resume']) {
        const plan = routeModelForTask(taskType);
        assert.equal(plan.taskType, taskType);
        assert.ok(plan.primary, `Expected primary route for ${taskType}`);
        assert.equal(plan.primary.available, true);
        assert.equal(plan.routingOrder.length, 4);

        const expectedPrimaryProvider = MODEL_ROUTING_TABLE[taskType].preferredOrder[0];
        assert.equal(plan.primary.provider, expectedPrimaryProvider);
        assert.equal(
            plan.primary.model,
            MODEL_ROUTING_TABLE[taskType].models[expectedPrimaryProvider]
        );
    }

    const unknownPlan = routeModelForTask('nonexistent-task');
    assert.equal(unknownPlan.taskType, 'general');
    assert.ok(TASK_TYPES.general);

    const summary = getConfiguredModelsSummary();
    assert.equal(summary.groq.configured, true);
    assert.equal(summary.gemini.taskOverrides.fast, 'gemini-2.5-flash-lite');
    assert.equal(summary.nvidia.taskOverrides.code, 'qwen/qwen2.5-coder-32b-instruct');
    assert.equal(summary.openrouter.taskOverrides.code, 'qwen/qwen-2.5-coder-32b-instruct:free');
});

test('modelRouter scores providers dynamically by cooldown, latency, failures, and rate limits', () => {
    resetProviderHealth();
    resetAllKeys({
        GROQ_API_KEY: 'fixture-g',
        NVIDIA_API_KEY: 'fixture-n',
        OPENROUTER_API_KEY: 'fixture-o',
        GEMINI_API_KEY: 'fixture-gem'
    });

    const now = Date.now();
    const healthSnapshot = {
        providers: {
            groq: {
                successCount: 1,
                failureCount: 0,
                consecutiveFailures: 0,
                cooldownUntil: now + 60000,
                requestCount: 1,
                totalLatencyMs: 250,
                lastLatencyMs: 250,
                timeoutCount: 0,
                rateLimitCount: 0,
                rateLimitState: null
            },
            nvidia: {
                successCount: 5,
                failureCount: 0,
                consecutiveFailures: 0,
                cooldownUntil: 0,
                requestCount: 5,
                totalLatencyMs: 1500,
                lastLatencyMs: 300,
                timeoutCount: 0,
                rateLimitCount: 0,
                rateLimitState: { remainingRequests: 0, limitRequests: 60, resetAt: now + 30000, updatedAt: now }
            },
            gemini: {
                successCount: 5,
                failureCount: 0,
                consecutiveFailures: 0,
                cooldownUntil: 0,
                requestCount: 5,
                totalLatencyMs: 2000,
                lastLatencyMs: 400,
                timeoutCount: 0,
                rateLimitCount: 0,
                rateLimitState: { remainingRequests: 55, limitRequests: 60, resetAt: now + 30000, updatedAt: now }
            },
            openrouter: {
                successCount: 3,
                failureCount: 2,
                consecutiveFailures: 2,
                cooldownUntil: 0,
                requestCount: 5,
                totalLatencyMs: 18000,
                lastLatencyMs: 7000,
                timeoutCount: 1,
                rateLimitCount: 0,
                rateLimitState: null
            }
        }
    };

    const plan = routeModelForTask('fast', { healthSnapshot, now });
    assert.equal(plan.primary.provider, 'gemini');
    const groqScore = scoreProvider('groq', 'fast', { healthSnapshot, now });
    assert.equal(groqScore.inCooldown, true);
    assert.equal(groqScore.available, false);
    assert.ok(groqScore.score < 0);

    const nvidiaScore = scoreProvider('nvidia', 'fast', { healthSnapshot, now });
    assert.ok(nvidiaScore.reasons.includes('rate_limit_exhausted:-80'));
});

test('provider fallback model lists recover from 404 MODEL_UNAVAILABLE including Gemini candidates', async () => {
    resetProviderHealth();
    resetAllKeys({
        GEMINI_API_KEY: 'fixture-gem',
        GEMINI_MODEL: 'gemini-retired-exp',
        AI_PROVIDER_ROTATION: 'gemini',
        AI_MAX_PROVIDER_ATTEMPTS: '1'
    });

    assert.deepEqual(
        PROVIDER_FALLBACK_MODELS.gemini,
        ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash']
    );

    const attemptedUrls = [];
    global.fetch = async (url) => {
        const urlStr = String(url);
        attemptedUrls.push(urlStr);
        if (urlStr.includes('gemini-retired-exp')) {
            return new Response(
                JSON.stringify({ error: { code: 404, message: 'Model not found', status: 'NOT_FOUND' } }),
                { status: 404, headers: { 'Content-Type': 'application/json' } }
            );
        }
        return new Response(
            JSON.stringify({
                candidates: [{ content: { parts: [{ text: 'Recovered via gemini-3.5-flash-lite' }], role: 'model' }, finishReason: 'STOP' }],
                usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 8, totalTokenCount: 20 }
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
    };

    const result = await generateAI({ system: 'System', user: 'Explain SQL joins' });
    assert.equal(result.provider, 'Gemini');
    assert.equal(result.model, 'gemini-3.5-flash-lite');
    assert.equal(result.content, 'Recovered via gemini-3.5-flash-lite');
    assert.deepEqual(result.tokenUsage, { promptTokens: 12, completionTokens: 8, totalTokens: 20 });
    assert.equal(attemptedUrls.length, 2);

    const fallbacks = getFallbackModelsForProvider('gemini', 'gemini-3.5-flash-lite');
    assert.ok(fallbacks.includes('gemini-2.5-flash-lite'));
    assert.ok(fallbacks.includes('gemini-2.5-flash'));
});

test('provider supports taskType routing, rate-limit header awareness, token extraction, and validation hook', async () => {
    resetProviderHealth();
    resetAllKeys({
        GROQ_API_KEY: 'fixture-g',
        NVIDIA_API_KEY: 'fixture-n',
        AI_PROVIDER_ROTATION: 'groq,nvidia',
        AI_MAX_PROVIDER_ATTEMPTS: '2'
    });

    const seenRequests = [];
    global.fetch = async (url, options) => {
        const parsedBody = JSON.parse(options.body);
        seenRequests.push({ url: String(url), model: parsedBody.model });
        if (String(url).includes('nvidia')) {
            return new Response(
                JSON.stringify({
                    model: parsedBody.model,
                    choices: [{ message: { content: 'Too short' } }],
                    usage: { prompt_tokens: 15, completion_tokens: 2, total_tokens: 17 }
                }),
                {
                    status: 200,
                    headers: {
                        'x-ratelimit-limit-req-minute': '60',
                        'x-ratelimit-remaining-req-minute': '42',
                        'x-ratelimit-reset-requests': '15s'
                    }
                }
            );
        }
        return new Response(
            JSON.stringify({
                model: parsedBody.model,
                choices: [{ message: { content: 'Detailed code walkthrough with O(n) complexity.' } }],
                usage: { prompt_tokens: 20, completion_tokens: 11, total_tokens: 31 }
            }),
            {
                status: 200,
                headers: {
                    'x-ratelimit-limit-requests': '100',
                    'x-ratelimit-remaining-requests': '95'
                }
            }
        );
    };

    const result = await generateAI({
        system: 'Code reviewer',
        user: 'Review two-sum solution',
        taskType: 'code',
        validateResponse: (text) => text.length >= 20
    });

    assert.equal(seenRequests[0].model, 'qwen/qwen2.5-coder-32b-instruct');
    assert.equal(result.provider, 'Groq');
    assert.equal(result.model, 'llama-3.3-70b-versatile');
    assert.deepEqual(result.tokenUsage, { promptTokens: 20, completionTokens: 11, totalTokens: 31 });

    const snapshot = getProviderHealthSnapshot();
    assert.equal(snapshot.providers.nvidia.lastFailureType, 'INVALID_RESPONSE');
    assert.equal(snapshot.providers.nvidia.rateLimitState.remainingRequests, 42);
    assert.equal(snapshot.providers.groq.rateLimitState.remainingRequests, 95);

    assert.deepEqual(extractTokenUsage({ promptTokenCount: 10, candidatesTokenCount: 5 }), {
        promptTokens: 10,
        completionTokens: 5,
        totalTokens: 15
    });
});

test('SSE parser and streamClient handle chunked OpenAI streams, Gemini streams, and pre-first-token failover', async () => {
    assert.equal(parseSseLine(': keepalive'), null);
    assert.deepEqual(parseSseLine('data: [DONE]'), { done: true });
    assert.deepEqual(parseSseLine('data: {"choices":[{"delta":{"content":"Hi"}}]}'), {
        done: false,
        delta: 'Hi',
        usage: null,
        model: null
    });

    // Split SSE frame across multiple stream chunks
    const splitResponse = createSseStreamResponse([
        'data: {"model":"groq-model","choices":[{"delta":{"con',
        'tent":"Hello "}}]}\n\ndata: {"choices":[{"delta":{"content":"World"}}],"usage":{"prompt_tokens":8,"completion_tokens":2,"total_tokens":10}}\n\ndata: [DONE]\n\n'
    ]);
    const collected = [];
    const consumed = await consumeOpenAISseResponse(
        splitResponse,
        { provider: 'groq', providerName: 'Groq', model: 'groq-model' },
        (delta) => collected.push(delta)
    );
    assert.deepEqual(collected, ['Hello ', 'World']);
    assert.deepEqual(consumed.usage, { prompt_tokens: 8, completion_tokens: 2, total_tokens: 10 });

    // Pre-first-token failover from Groq (503) to OpenRouter (SSE stream)
    resetProviderHealth();
    resetAllKeys({
        GROQ_API_KEY: 'fixture-g',
        OPENROUTER_API_KEY: 'fixture-o',
        AI_PROVIDER_ROTATION: 'groq,openrouter',
        AI_MAX_PROVIDER_ATTEMPTS: '2'
    });

    global.fetch = async (url) => {
        if (String(url).includes('groq')) {
            return new Response('{"error":{"message":"overloaded"}}', { status: 503 });
        }
        return createSseStreamResponse([
            'data: {"choices":[{"delta":{"content":"Streamed "}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"from OpenRouter"}}],"usage":{"prompt_tokens":5,"completion_tokens":4,"total_tokens":9}}\n\n',
            'data: [DONE]\n\n'
        ]);
    };

    const chunks = [];
    const streamRes = await streamAI(
        { system: 'Mentor', user: 'Give SQL advice', taskType: 'fast' },
        (chunk) => chunks.push(chunk)
    );
    assert.equal(streamRes.provider, 'OpenRouter');
    assert.equal(streamRes.content, 'Streamed from OpenRouter');
    assert.equal(streamRes.failoverUsed, true);
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0].text, 'Streamed ');

    // Gemini generateContentStream test
    resetProviderHealth();
    resetAllKeys({
        GEMINI_API_KEY: 'fixture-gem',
        AI_PROVIDER_ROTATION: 'gemini',
        AI_MAX_PROVIDER_ATTEMPTS: '1'
    });

    global.fetch = async (url) => {
        assert.match(String(url), /streamGenerateContent/);
        return createSseStreamResponse([
            `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Gemini ' }] } }] })}\n\n`,
            `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'SSE chunk' }] } }], usageMetadata: { promptTokenCount: 6, candidatesTokenCount: 3, totalTokenCount: 9 } })}\n\n`
        ]);
    };

    const geminiChunks = [];
    const geminiStream = await streamAI(
        { system: 'System', user: 'Hello Gemini' },
        (c) => geminiChunks.push(c.delta)
    );
    assert.equal(geminiStream.provider, 'Gemini');
    assert.equal(geminiStream.content, 'Gemini SSE chunk');
    assert.deepEqual(geminiChunks, ['Gemini ', 'SSE chunk']);
    assert.deepEqual(geminiStream.tokenUsage, { promptTokens: 6, completionTokens: 3, totalTokens: 9 });
});

test('streamAI refuses mid-stream failover after first token and honors client AbortSignal', async () => {
    resetProviderHealth();
    resetAllKeys({
        GROQ_API_KEY: 'fixture-g',
        OPENROUTER_API_KEY: 'fixture-o',
        AI_PROVIDER_ROTATION: 'groq,openrouter',
        AI_MAX_PROVIDER_ATTEMPTS: '2'
    });

    let openrouterCalled = false;
    global.fetch = async (url) => {
        if (String(url).includes('openrouter')) {
            openrouterCalled = true;
            return createSseStreamResponse(['data: {"choices":[{"delta":{"content":"Backup"}}]}\n\n']);
        }
        return createSseStreamResponse([
            'data: {"choices":[{"delta":{"content":"Partial "}}]}\n\n',
            'data: {"error":{"code":502,"message":"Upstream reset"}}\n\n'
        ]);
    };

    await assert.rejects(
        () => streamAI({ system: 'x', user: 'y' }),
        (err) => err.code === 'AI_STREAM_INTERRUPTED' && err.partialContent === 'Partial '
    );
    assert.equal(openrouterCalled, false);

    // AbortSignal stops stream without provider failover
    resetProviderHealth();
    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
        () => streamAI({ system: 'x', user: 'y', signal: ac.signal }),
        (err) => err.name === 'AbortError' || err.code === 'STREAM_ABORTED'
    );
});

test('contextManager compresses sliding-window conversations and compacts grounded entities within token caps', () => {
    assert.equal(estimateTokens('12345678'), 2);

    const longMessages = [];
    for (let i = 1; i <= 10; i += 1) {
        longMessages.push({ role: 'user', content: `Turn ${i}: How do I improve Docker and PostgreSQL skills for Backend Engineer? ${'detail '.repeat(25)}` });
        longMessages.push({ role: 'assistant', content: `Advice ${i}: Build a containerized REST API with PostgreSQL indexing and connection pooling. ${'notes '.repeat(25)}` });
    }
    const snapshotBefore = JSON.stringify(longMessages);

    const compressed = compressConversation(longMessages, 350, { preserveRecentTurns: 2 });
    assert.equal(compressed.compressed, true);
    assert.equal(compressed.summaryInserted, true);
    assert.ok(compressed.droppedTurns >= 16);
    assert.ok(compressed.finalTokens <= 350, `Expected <= 350 tokens, got ${compressed.finalTokens}`);
    assert.match(compressed.messages[0].content, /compressed/i);
    assert.equal(JSON.stringify(longMessages), snapshotBefore);

    const bloatedContext = {
        role: 'student',
        intent: 'next_learning',
        livePlatformData: {
            student: { targetRole: 'Backend Developer', hoursPerWeek: 12, targetTimelineWeeks: 16 },
            skills: Array.from({ length: 30 }, (_, idx) => ({
                name: idx === 0 ? 'PostgreSQL' : `Skill-${idx}`,
                currentLevel: 40 + idx,
                targetLevel: 85,
                gap: 45 - idx,
                metadata: { hugeBlob: 'x'.repeat(300) }
            })),
            skillGaps: [{ skillName: 'Docker', gap: 55 }, { skillName: 'Kubernetes', gap: 40 }],
            adaptiveRoadmap: {
                nextFocus: 'Docker',
                nextReason: 'Required for container deployment.',
                nodes: Array.from({ length: 20 }, (_, i) => ({ title: `Node ${i}`, node_status: 'available', metadata: { extra: 'y'.repeat(120) } }))
            },
            selectedJob: { title: 'Platform Backend Engineer' },
            jobMatch: { matchScore: 72 },
            evidenceRules: { verbose: 'z'.repeat(800) }
        }
    };

    const compacted = compactContextObject(bloatedContext, 260);
    assert.equal(compacted.compacted, true);
    assert.ok(compacted.finalTokens <= 260, `Expected <= 260 context tokens, got ${compacted.finalTokens}`);
    assert.equal(compacted.preservedEntities.targetRole, 'Backend Developer');
    assert.equal(compacted.preservedEntities.nextFocus, 'Docker');

    const managed = buildManagedContext(longMessages, bloatedContext, 600);
    assert.equal(managed.budget.withinBudget, true);
    assert.ok(managed.budget.finalTokens <= 600);
    assert.ok(managed.systemPromptSuffix.includes('GROUNDED CONTEXT:'));
    assert.ok(managed.entities.entitiesList.includes('Backend Developer'));
});

test('qualityEvaluator validates grounding, JSON schema conformity, classifier rejection, and 0-100 scoring', () => {
    const emptyEval = evaluateAiResponse('');
    assert.equal(emptyEval.isUsable, false);
    assert.equal(emptyEval.passed, false);
    assert.ok(emptyEval.score <= 15);

    const classifierEval = evaluateAiResponse({ content: 'User Safety: safe', model: 'nvidia/nemotron-content-safety' });
    assert.equal(classifierEval.isUsable, false);
    assert.equal(classifierEval.checks.nonClassifier.passed, false);

    const badJsonEval = evaluateAiResponse('Here is the data: not-valid-json', { jsonMode: true });
    assert.equal(badJsonEval.isUsable, false);
    assert.equal(badJsonEval.checks.jsonSchema.jsonValid, false);

    const repairedJson = parseStructuredJson('```json\n{"score": 88, "feedback": "Strong SQL indexing example",}\n```');
    assert.equal(repairedJson.ok, true);
    assert.equal(repairedJson.parsed.score, 88);

    const schemaEval = evaluateAiResponse(
        '```json\n{"score": 85, "feedback": "Improve Docker networking knowledge", "recommendations": ["Practice Docker Compose"]}\n```',
        {
            jsonMode: true,
            schema: {
                required: ['score', 'feedback', 'recommendations'],
                properties: {
                    score: { type: 'number' },
                    feedback: { type: 'string' },
                    recommendations: { type: 'array' }
                }
            },
            groundedTerms: ['Docker']
        }
    );
    assert.equal(schemaEval.passed, true);
    assert.equal(schemaEval.checks.jsonSchema.passed, true);
    assert.ok(schemaEval.score >= 85);

    const groundedProseEval = evaluateAiResponse(
        'Focus next on Docker and PostgreSQL for your Backend Developer roadmap:\n1. Build a containerized REST API.\n2. Complete the Docker assessment.',
        {
            context: {
                livePlatformData: {
                    student: { targetRole: 'Backend Developer' },
                    skillGaps: [{ skillName: 'Docker', gap: 50 }, { skillName: 'PostgreSQL', gap: 30 }]
                }
            }
        }
    );
    assert.equal(groundedProseEval.passed, true);
    assert.equal(groundedProseEval.checks.grounding.passed, true);
    assert.ok(groundedProseEval.score >= 85);
});

test('telemetry records sanitized usage, aggregates PostgreSQL analytics, and fails open when DB table is missing', async () => {
    resetTelemetryBuffer();
    setTelemetryQueryFn(null);

    const migrationPath = path.resolve(__dirname, '../sql/020_ai_engine_telemetry.sql');
    const sqlText = fs.readFileSync(migrationPath, 'utf8');
    assert.match(sqlText, /CREATE TABLE IF NOT EXISTS ai_usage_logs/i);
    assert.match(sqlText, /CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user_id/i);
    assert.match(sqlText, /CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_provider/i);
    assert.match(sqlText, /CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_created_at/i);
    assert.match(sqlText, /CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_task_type/i);

    const userId = randomUUID();
    const recordedCalls = [];
    const mockDb = async (sql, params) => {
        recordedCalls.push({ sql, params });
        if (sql.includes('INSERT INTO ai_usage_logs')) {
            return { rows: [{ id: randomUUID(), created_at: new Date().toISOString() }] };
        }
        if (sql.includes('GROUP BY provider')) {
            return {
                rows: [{
                    provider: 'Groq',
                    requests: 3,
                    success_count: 3,
                    failure_count: 0,
                    prompt_tokens: 120,
                    completion_tokens: 80,
                    total_tokens: 200,
                    avg_latency_ms: 310,
                    avg_quality_score: 90
                }]
            };
        }
        if (sql.includes('GROUP BY task_type')) {
            return { rows: [{ task_type: 'code', requests: 3, total_tokens: 200, avg_latency_ms: 310 }] };
        }
        if (sql.includes("DATE_TRUNC('day'")) {
            return {
                rows: [{
                    date: '2026-12-18',
                    requests: 3,
                    success_count: 3,
                    failed_count: 0,
                    prompt_tokens: 120,
                    completion_tokens: 80,
                    total_tokens: 200,
                    avg_latency_ms: 310
                }]
            };
        }
        return {
            rows: [{
                total_requests: 3,
                successful_requests: 3,
                failed_requests: 0,
                streamed_requests: 1,
                failover_count: 0,
                prompt_tokens: 120,
                completion_tokens: 80,
                total_tokens: 200,
                avg_latency_ms: 310,
                avg_quality_score: 90
            }]
        };
    };

    const insertResult = await recordAiUsage({
        userId,
        provider: 'Groq',
        model: 'llama-3.3-70b-versatile',
        taskType: 'code',
        promptTokens: 40,
        completionTokens: 20,
        latencyMs: 280,
        qualityScore: 92,
        metadata: {
            apiKey: 'secret-should-strip',
            prompt: 'private-should-strip',
            route: 'ai-engine'
        }
    }, { queryFn: mockDb });

    assert.equal(insertResult.persisted, true);
    assert.equal(insertResult.entry.totalTokens, 60);
    assert.equal('apiKey' in insertResult.entry.metadata, false);
    assert.equal('prompt' in insertResult.entry.metadata, false);
    assert.equal(insertResult.entry.metadata.route, 'ai-engine');

    const adminDashboard = await getAdminAiUsageDashboard({ days: 7, queryFn: mockDb });
    assert.equal(adminDashboard.source, 'postgres');
    assert.equal(adminDashboard.totals.totalTokens, 200);
    assert.equal(adminDashboard.byProvider[0].provider, 'Groq');
    assert.equal(adminDashboard.daily[0].date, '2026-12-18');

    // Fail-open when table isn't migrated yet (42P01)
    const missingTableQuery = async () => {
        throw Object.assign(new Error('relation "ai_usage_logs" does not exist'), { code: '42P01' });
    };
    const failOpenWrite = await recordAiUsage({
        userId,
        provider: 'Gemini',
        model: 'gemini-2.5-flash',
        taskType: 'resume',
        promptTokens: 30,
        completionTokens: 25,
        latencyMs: 410,
        status: 'stream_success',
        streamed: true
    }, { queryFn: missingTableQuery });

    assert.equal(failOpenWrite.recorded, true);
    assert.equal(failOpenWrite.persisted, false);
    assert.equal(failOpenWrite.reason, '42P01');

    const failOpenSummary = await getAiUsageSummary({ userId, queryFn: missingTableQuery });
    assert.equal(failOpenSummary.source, 'memory');
    assert.equal(failOpenSummary.totals.totalRequests, 2);
    assert.equal(failOpenSummary.totals.totalTokens, 115);
});

test('aiEngineRouter exposes health, models, route-preview, evaluate, SSE stream, and usage with strict authz', async (t) => {
    resetProviderHealth();
    resetTelemetryBuffer();
    resetAllKeys({
        GROQ_API_KEY: 'super-secret-groq-key',
        GEMINI_API_KEY: 'super-secret-gemini-key',
        AI_PROVIDER_ROTATION: 'groq,gemini'
    });
    t.mock.method(pool, 'query', async (sql) => {
        if (String(sql).includes('revoked_access_tokens')) {
            return { rows: [] };
        }
        return { rows: [] };
    });

    const app = express();
    app.use(express.json());
    app.use('/api/ai/engine', aiEngineRouter);
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const studentId = randomUUID();
    const otherStudentId = randomUUID();
    const studentToken = jwt.sign({ userId: studentId, role: 'student' }, jwtSecret, { expiresIn: '1h' });

    try {
        // 1. Unauthenticated -> 401
        const unauthRes = await realFetch(`${base}/api/ai/engine/health`);
        assert.equal(unauthRes.status, 401);

        // 2. GET /health never exposes API keys
        const healthRes = await realFetch(`${base}/api/ai/engine/health`, {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(healthRes.status, 200);
        const healthText = await healthRes.text();
        assert.equal(healthText.includes('super-secret-groq-key'), false);
        assert.equal(healthText.includes('super-secret-gemini-key'), false);
        const healthJson = JSON.parse(healthText);
        assert.equal(healthJson.ok, true);
        assert.equal(healthJson.providers.groq.configured, true);
        assert.equal(healthJson.providers.nvidia.configured, false);

        // 3. GET /models
        const modelsRes = await realFetch(`${base}/api/ai/engine/models`, {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(modelsRes.status, 200);
        const modelsText = await modelsRes.text();
        assert.equal(modelsText.includes('super-secret'), false);
        const modelsJson = JSON.parse(modelsText);
        assert.ok(modelsJson.taskTypes.code);
        assert.ok(modelsJson.routingTable.interview);

        // 4. POST /route-preview
        const previewRes = await realFetch(`${base}/api/ai/engine/route-preview`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${studentToken}`
            },
            body: JSON.stringify({
                taskType: 'code',
                context: { targetRole: 'Backend Developer', skills: [{ name: 'Node.js' }] },
                budget: 500
            })
        });
        assert.equal(previewRes.status, 200);
        const previewJson = await previewRes.json();
        assert.equal(previewJson.plan.taskType, 'code');
        assert.equal(previewJson.contextBudgetPreview.budget.withinBudget, true);

        // 5. POST /evaluate
        const evalRes = await realFetch(`${base}/api/ai/engine/evaluate`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${studentToken}`
            },
            body: JSON.stringify({
                response: 'Practice Node.js async error handling and complete the assessment:\n- Review Promises',
                groundedTerms: ['Node.js']
            })
        });
        assert.equal(evalRes.status, 200);
        const evalJson = await evalRes.json();
        assert.equal(evalJson.evaluation.passed, true);
        assert.ok(evalJson.evaluation.score >= 70);

        // 6. POST /stream validation (400 before SSE headers)
        const badStreamRes = await realFetch(`${base}/api/ai/engine/stream`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${studentToken}`
            },
            body: JSON.stringify({ user: '' })
        });
        assert.equal(badStreamRes.status, 400);

        // 7. POST /stream real SSE output
        global.fetch = async (url, init) => {
            if (String(url).startsWith(base)) {
                return realFetch(url, init);
            }
            return createSseStreamResponse([
                'data: {"choices":[{"delta":{"content":"First token. "}}]}\n\n',
                'data: {"choices":[{"delta":{"content":"Second token."}}],"usage":{"prompt_tokens":10,"completion_tokens":4,"total_tokens":14}}\n\n',
                'data: [DONE]\n\n'
            ]);
        };

        const streamRes = await realFetch(`${base}/api/ai/engine/stream`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${studentToken}`
            },
            body: JSON.stringify({
                message: 'How should I practice Node.js?',
                taskType: 'fast',
                context: { targetRole: 'Backend Developer', skills: [{ name: 'Node.js' }] }
            })
        });
        assert.equal(streamRes.status, 200);
        assert.match(streamRes.headers.get('content-type') || '', /text\/event-stream/);
        const sseBody = await streamRes.text();
        assert.match(sseBody, /event: start/);
        assert.match(sseBody, /event: chunk/);
        assert.match(sseBody, /First token\. /);
        assert.match(sseBody, /event: done/);

        // 8. GET /usage ownership & admin guard
        const usageSelfRes = await realFetch(`${base}/api/ai/engine/usage`, {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(usageSelfRes.status, 200);
        const usageSelfJson = await usageSelfRes.json();
        assert.equal(usageSelfJson.scope, 'user');
        assert.equal(usageSelfJson.summary.totals.totalRequests, 1);

        const usageGlobalForbidden = await realFetch(`${base}/api/ai/engine/usage?scope=global`, {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(usageGlobalForbidden.status, 403);

        const usageOtherForbidden = await realFetch(`${base}/api/ai/engine/usage?userId=${otherStudentId}`, {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(usageOtherForbidden.status, 403);

        // Verify admin access path via isolated router test app (since authMiddleware allows student/college/industry until integration)
        const adminApp = express();
        adminApp.use(express.json());
        adminApp.use((req, _res, next) => {
            req.user = { userId: randomUUID(), role: 'admin' };
            next();
        });
        adminApp.use('/api/ai/engine', aiEngineRouter);
        const adminServer = adminApp.listen(0, '127.0.0.1');
        await new Promise((resolve) => adminServer.once('listening', resolve));
        const adminBase = `http://127.0.0.1:${adminServer.address().port}`;
        try {
            const adminUsageRes = await realFetch(`${adminBase}/api/ai/engine/usage?scope=global`);
            assert.equal(adminUsageRes.status, 200);
            const adminUsageJson = await adminUsageRes.json();
            assert.equal(adminUsageJson.scope, 'global');
            assert.ok(adminUsageJson.summary.totals.totalRequests >= 1);
        } finally {
            adminServer.closeAllConnections?.();
            await new Promise((resolve) => adminServer.close(resolve));
        }

        // 9. POST /stream aborts cleanly when HTTP client disconnects mid-stream
        let upstreamAborted = false;
        global.fetch = async (url, init) => {
            if (String(url).startsWith(base)) {
                return realFetch(url, init);
            }
            const body = new ReadableStream({
                start(controller) {
                    const encoder = new TextEncoder();
                    controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Chunk 1 "}}]}\n\n'));
                    init?.signal?.addEventListener('abort', () => {
                        upstreamAborted = true;
                        try { controller.close(); } catch { /* ignore */ }
                    }, { once: true });
                }
            });
            return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        };

        const clientAbort = new AbortController();
        const abortStreamRes = await realFetch(`${base}/api/ai/engine/stream`, {
            method: 'POST',
            signal: clientAbort.signal,
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${studentToken}`
            },
            body: JSON.stringify({ message: 'Stream until abort' })
        });
        assert.equal(abortStreamRes.status, 200);
        const reader = abortStreamRes.body.getReader();
        await reader.read();
        clientAbort.abort();
        await reader.cancel().catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 40));
        assert.equal(upstreamAborted, true);

        // 10. POST /coding-explain returns structured analysis when provider responds and 503 when offline
        global.fetch = async (url, init) => {
            if (String(url).startsWith(base)) {
                return realFetch(url, init);
            }
            return new Response(
                JSON.stringify({
                    model: 'openai/gpt-oss-20b',
                    choices: [{ message: { content: 'Time complexity is O(n) using a hash map with O(n) space.' } }],
                    usage: { prompt_tokens: 18, completion_tokens: 15, total_tokens: 33 }
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        };
        const explainRes = await realFetch(`${base}/api/ai/engine/coding-explain`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${studentToken}`
            },
            body: JSON.stringify({
                language: 'javascript',
                problemTitle: 'Two Sum',
                code: 'function twoSum(a, t) { return [0, 1]; }'
            })
        });
        assert.equal(explainRes.status, 200);
        const explainJson = await explainRes.json();
        assert.equal(explainJson.ok, true);
        assert.match(explainJson.explanation, /O\(n\)/);
    } finally {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
    }
});

test('circuit breaker transitions closed -> open -> half_open -> closed and retries transient 503 errors', async () => {
    resetProviderHealth();
    resetAllKeys({
        GROQ_API_KEY: 'fixture-groq',
        AI_PROVIDER_ROTATION: 'groq',
        AI_PROVIDER_COOLDOWN_MS: '50',
        AI_MAX_PROVIDER_ATTEMPTS: '2',
        AI_RATE_LIMIT_RETRIES: '1'
    });

    assert.equal(getCircuitBreakerState('groq'), 'closed');
    markProviderFailure('groq', Object.assign(new Error('HTTP 503'), { status: 503 }));
    assert.equal(getCircuitBreakerState('groq'), 'open');
    await new Promise((r) => setTimeout(r, 70));
    assert.equal(getCircuitBreakerState('groq'), 'half_open');
    markProviderSuccess('groq', 120);
    assert.equal(getCircuitBreakerState('groq'), 'closed');

    let attempts = 0;
    global.fetch = async () => {
        attempts += 1;
        if (attempts === 1) {
            return new Response(JSON.stringify({ error: { message: 'Temporary 503' } }), { status: 503 });
        }
        return new Response(JSON.stringify({
            model: 'openai/gpt-oss-20b',
            choices: [{ message: { content: 'Recovered after exponential backoff' } }],
            usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 }
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const res = await generateAI({ system: 'Sys', user: 'Ping', taskType: 'coding_hint' });
    assert.equal(attempts, 2);
    assert.equal(res.content, 'Recovered after exponential backoff');
});

test.after(async () => {
    setTelemetryQueryFn(null);
    resetTelemetryBuffer();
    resetProviderHealth();
    restoreEnv();
    global.fetch = realFetch;
    await closeDatabase();
});
