import assert from 'node:assert/strict';
import test from 'node:test';

import {
  generateAI,
  getProviderHealthSnapshot,
  resetProviderHealth,
  classifyAiError,
  getProviderRotationOrder,
  probeProvider
} from '../services/ai/provider.js';

const originalEnv = { ...process.env };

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

test('provider rotation falls back from OpenRouter to Groq', async () => {
  resetProviderHealth();
  setEnv({
    OPENROUTER_API_KEY: 'or-key',
    OPENROUTER_MODEL: 'openrouter/free',
    GROQ_API_KEY: 'g-key',
    GROQ_MODEL: 'llama-3.3-70b-versatile',
    GEMINI_API_KEY: 'gem-key',
    GEMINI_MODEL: 'gemini-2.5-flash',
    AI_PROVIDER_ROTATION: 'openrouter,groq,gemini',
    AI_PROVIDER_COOLDOWN_MS: '60000',
    AI_PROVIDER_TIMEOUT_MS: '30000',
    AI_MAX_PROVIDER_ATTEMPTS: '3'
  });

  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, method: options.method });
    if (String(url).includes('openrouter')) {
      return {
        ok: false,
        status: 429,
        text: async () => JSON.stringify({ error: { message: 'rate limited' } })
      };
    }
    if (String(url).includes('groq')) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'Groq answer' } }]
        })
      };
    }
    throw new Error('unexpected provider');
  };

  const result = await generateAI({ system: 'x', user: 'y', temperature: 0.2, maxTokens: 100 });

  assert.equal(result.provider, 'Groq');
  assert.equal(result.content, 'Groq answer');
  assert.equal(calls.length, 3); // One bounded 429 retry, then Groq failover.
});

test('provider orchestrator normalizes response shape', async () => {
  resetProviderHealth();
  setEnv({
    OPENROUTER_API_KEY: 'or-key',
    GROQ_API_KEY: 'g-key',
    GEMINI_API_KEY: 'gem-key',
    AI_PROVIDER_ROTATION: 'openrouter,groq,gemini',
    AI_PROVIDER_COOLDOWN_MS: '60000',
    AI_PROVIDER_TIMEOUT_MS: '30000',
    AI_MAX_PROVIDER_ATTEMPTS: '3'
  });

  global.fetch = async (url) => {
    if (String(url).includes('openrouter')) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'OpenRouter answer' } }]
        })
      };
    }
    throw new Error('should not call');
  };

  const result = await generateAI({ system: 'x', user: 'y' });

  assert.equal(typeof result.content, 'string');
  assert.equal(result.model, process.env.OPENROUTER_MODEL || 'openrouter/free');
  assert.equal(result.provider, 'OpenRouter');
});

test('provider health tracking exposes the cooldown state', async () => {
  resetProviderHealth();
  setEnv({
    OPENROUTER_API_KEY: 'or-key',
    GROQ_API_KEY: 'g-key',
    GEMINI_API_KEY: 'gem-key',
    AI_PROVIDER_ROTATION: 'openrouter,groq,gemini',
    AI_PROVIDER_COOLDOWN_MS: '60000',
    AI_PROVIDER_TIMEOUT_MS: '30000',
    AI_MAX_PROVIDER_ATTEMPTS: '3'
  });

  const error = new Error('429 rate limited');
  const classification = classifyAiError(error);
  assert.equal(classification, 'RATE_LIMIT');

  const snapshot = getProviderHealthSnapshot();
  assert.ok(snapshot && typeof snapshot === 'object');
});

test('provider rotation excludes removed providers even in legacy configuration', async () => {
  setEnv({ AI_PROVIDER_ROTATION: 'groq,mistral,gemini,openrouter' });
  const order = getProviderRotationOrder();
  assert.deepEqual(order, ['groq', 'gemini', 'openrouter', 'nvidia']);
  setEnv({ AI_PROVIDER_ROTATION: '' });
  assert.deepEqual(getProviderRotationOrder(), ['groq', 'nvidia', 'openrouter', 'gemini']);
  await assert.rejects(probeProvider('mistral'), /Unknown AI provider/);
});

test('OpenRouter and NVIDIA use the normalized response shape', async () => {
  for (const [provider, key, model, urlPart] of [
    ['openrouter', 'OPENROUTER_API_KEY', 'openrouter-test', 'openrouter.ai'],
    ['nvidia', 'NVIDIA_API_KEY', 'nvidia-test', 'nvidia.com']
  ]) {
    resetProviderHealth();
    setEnv({
      [key]: `${provider}-key`,
      [`${provider.toUpperCase()}_MODEL`]: model,
      AI_PROVIDER_ROTATION: provider,
      AI_MAX_PROVIDER_ATTEMPTS: '1'
    });

    global.fetch = async (url, options) => {
      assert.match(String(url), new RegExp(urlPart));
      const request = JSON.parse(options.body);
      assert.equal(request.model, model);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model,
          choices: [{ message: { content: `${provider} answer` } }],
          usage: { total_tokens: 2 }
        })
      };
    };

    const result = await generateAI({ system: 'x', user: 'y' });
    assert.deepEqual({
      content: result.content,
      provider: result.provider,
      model: result.model,
      usage: result.usage
    }, {
      content: `${provider} answer`,
      provider: provider === 'nvidia' ? 'NVIDIA' : 'OpenRouter',
      model,
      usage: { total_tokens: 2 }
    });
  }
});

test('all configured providers unavailable return a clear operational error', async () => {
  resetProviderHealth();
  setEnv({
    GROQ_API_KEY: 'g-key',
    NVIDIA_API_KEY: 'n-key',
    OPENROUTER_API_KEY: 'o-key',
    GEMINI_API_KEY: 'g-key',
    AI_PROVIDER_ROTATION: 'groq,nvidia,openrouter,gemini',
    AI_MAX_PROVIDER_ATTEMPTS: '4',
    AI_PROVIDER_COOLDOWN_MS: '0'
  });
  global.fetch = async () => ({
    ok: false,
    status: 503,
    text: async () => JSON.stringify({ error: { message: 'temporarily unavailable' } })
  });

  await assert.rejects(generateAI({ system: 'x', user: 'y' }), error => error.statusCode === 503 && error.code === 'AI_PROVIDERS_UNAVAILABLE');
});

test('provider failures are classified for failover decisions', () => {
  assert.equal(classifyAiError(new Error('NVIDIA_API_KEY is not configured')), 'MISSING_CONFIGURATION');
  assert.equal(classifyAiError(Object.assign(new Error('request failed'), { status: 401 })), 'AUTH_ERROR');
  assert.equal(classifyAiError(new Error('The request timed out')), 'TIMEOUT');
  assert.equal(classifyAiError(Object.assign(new Error('request failed'), { status: 429 })), 'RATE_LIMIT');
  assert.equal(classifyAiError(Object.assign(new Error('invalid response'), { invalidResponse: true })), 'INVALID_RESPONSE');
  assert.equal(classifyAiError(Object.assign(new Error('retired model'), { status: 410 })), 'MODEL_UNAVAILABLE');
});

test('health probes leave a bounded visible-output budget for reasoning models', async () => {
  setEnv({ GROQ_API_KEY: 'fixture-key' });
  global.fetch = async (_url, options) => {
    assert.equal(JSON.parse(options.body).max_tokens, 256);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'OK' } }] }) };
  };
  assert.equal((await probeProvider('groq')).status, 'OK');
});

test('unconfigured providers do not consume the actual provider-call budget', async () => {
  resetProviderHealth();
  setEnv({ GROQ_API_KEY: 'fixture-key', NVIDIA_API_KEY: '', OPENROUTER_API_KEY: '', GEMINI_API_KEY: '', AI_PROVIDER_ROTATION: 'nvidia,openrouter,groq,gemini', AI_MAX_PROVIDER_ATTEMPTS: '1' });
  let calls = 0;
  global.fetch = async url => {
    calls++;
    assert.match(String(url), /groq/);
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Available provider answer' } }] }) };
  };
  assert.equal((await generateAI({ user: 'Hello' })).provider, 'Groq');
  assert.equal(calls, 1);
});

test('classifier-only text and malformed JSON fall through to a usable provider', async () => {
  for (const [invalidContent, validContent, jsonMode] of [['User Safety: safe', 'Use HTTP status codes for API errors.', false], ['not-json', '{"answer":"Validated"}', true]]) {
    resetProviderHealth();
    setEnv({ OPENROUTER_API_KEY: 'fixture-key', GROQ_API_KEY: 'fixture-key', AI_PROVIDER_ROTATION: 'openrouter,groq', AI_MAX_PROVIDER_ATTEMPTS: '2' });
    global.fetch = async url => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: String(url).includes('openrouter') ? invalidContent : validContent } }] }) });
    const result = await generateAI({ user: 'Explain API errors', jsonMode });
    assert.equal(result.provider, 'Groq');
    assert.equal(result.content, validContent);
  }
});

test('identical concurrent generations share one request and retain no completed cache', async () => {
  resetProviderHealth();
  setEnv({
    GROQ_API_KEY: 'fixture-key',
    AI_PROVIDER_ROTATION: 'groq',
    AI_MAX_PROVIDER_ATTEMPTS: '1',
    SHARED_COORDINATION_BACKEND: 'memory'
  });
  let calls = 0;
  global.fetch = async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 15));
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'A valid response' } }] }) };
  };
  const payload = { user: 'A unique concurrent prompt' };
  const [first, second] = await Promise.all([generateAI(payload), generateAI(payload)]);
  assert.equal(calls, 1);
  assert.deepEqual(first, second);
  assert.notEqual(first, second);
  resetProviderHealth();
  await generateAI(payload);
  assert.equal(calls, 2);
});

test('generation rejects invalid limits before any provider request', async () => {
  let calls = 0;
  global.fetch = async () => { calls++; throw new Error('Unexpected request'); };
  for (const payload of [{ user: [] }, { user: 'x'.repeat(200001) }, { maxTokens: Infinity }, { maxTokens: 9000 }, { temperature: -1 }]) {
    await assert.rejects(() => generateAI(payload), error => error.statusCode === 400);
  }
  assert.equal(calls, 0);
});

test('health probes reject classifier responses rather than reporting conversational readiness', async () => {
  resetProviderHealth();
  setEnv({ OPENROUTER_API_KEY: 'fixture-key' });
  global.fetch = async () => new Response(JSON.stringify({ model: 'nvidia/nemotron-content-safety', choices: [{ message: { content: 'User Safety: safe' } }] }), { status: 200 });
  const result = await probeProvider('openrouter');
  assert.equal(result.status, 'FAILED');
  assert.equal(result.errorType, 'INVALID_RESPONSE');
});

test('provider backoff respects standard Retry-After seconds and dates', async () => {
  for (const header of ['120', new Date(Date.now() + 120000).toUTCString()]) {
    resetProviderHealth();
    setEnv({ GROQ_API_KEY: 'fixture-key' });
    global.fetch = async () => new Response('{"error":{"message":"Rate limited"}}', { status: 429, headers: { 'Retry-After': header } });
    const before = Date.now();
    const result = await probeProvider('groq');
    assert.equal(result.status, 'FAILED');
    assert.ok(getProviderHealthSnapshot().providers.groq.cooldownUntil - before > 110000);
  }
});

test('a short 429 retry uses backoff and recovers within the total call budget', async () => {
  resetProviderHealth();
  setEnv({ GROQ_API_KEY: 'fixture-key', NVIDIA_API_KEY: '', OPENROUTER_API_KEY: '', GEMINI_API_KEY: '', AI_PROVIDER_ROTATION: 'groq', AI_MAX_PROVIDER_ATTEMPTS: '2', AI_RATE_LIMIT_RETRIES: '1' });
  let calls = 0;
  const started = Date.now();
  global.fetch = async () => ++calls === 1
    ? new Response('{"error":{"message":"Rate limit"}}', { status: 429, headers: { 'Retry-After': '0.01' } })
    : new Response('{"choices":[{"message":{"content":"Recovered assistant response"}}]}', { status: 200 });
  assert.equal((await generateAI({ user: 'Retry fixture' })).provider, 'Groq');
  assert.equal(calls, 2); assert.ok(Date.now() - started >= 200);
});

test('a long Retry-After does not block or spend a repeated call before provider fallback', async () => {
  resetProviderHealth();
  setEnv({ GROQ_API_KEY: 'fixture-key', OPENROUTER_API_KEY: 'fixture-key', AI_PROVIDER_ROTATION: 'groq,openrouter', AI_MAX_PROVIDER_ATTEMPTS: '2', AI_RATE_LIMIT_RETRIES: '1' });
  const calls = [];
  global.fetch = async url => {
    calls.push(String(url));
    return String(url).includes('groq')
      ? new Response('{"error":{"message":"Rate limited"}}', { status: 429, headers: { 'Retry-After': '120' } })
      : new Response('{"choices":[{"message":{"content":"Fallback assistant response"}}]}', { status: 200 });
  };
  assert.equal((await generateAI({ user: 'Long retry fixture' })).provider, 'OpenRouter');
  assert.equal(calls.filter(url => url.includes('groq')).length, 1);
});

test('provider classification separates missing settings, rejected credentials and exhausted quota', () => {
  assert.equal(classifyAiError(Object.assign(new Error('Invalid API key'), { status: 401 })), 'AUTH_ERROR');
  assert.equal(classifyAiError(Object.assign(new Error('API key permission denied'), { status: 403 })), 'AUTH_ERROR');
  assert.equal(classifyAiError(Object.assign(new Error('API key not valid'), { status: 400 })), 'AUTH_ERROR');
  assert.equal(classifyAiError(Object.assign(new Error('request failed'), { status: 400, providerCode: 'API_KEY_INVALID' })), 'AUTH_ERROR');
  assert.equal(classifyAiError(Object.assign(new Error('request failed'), { status: 429, quotaExhausted: true })), 'QUOTA_EXHAUSTED');
  assert.equal(classifyAiError(Object.assign(new Error('request failed'), { providerCode: 'insufficient_quota' })), 'QUOTA_EXHAUSTED');
  assert.equal(classifyAiError(Object.assign(new Error(''), { status: 503 })), 'SERVER_ERROR');
  assert.equal(classifyAiError(new Error('GROQ_API_KEY is not configured')), 'MISSING_CONFIGURATION');
});

test('quota exhaustion skips repeated calls, reports quota and uses an eligible fallback', async () => {
  resetProviderHealth();
  setEnv({ GROQ_API_KEY: 'fixture-key', OPENROUTER_API_KEY: 'fixture-key', AI_PROVIDER_ROTATION: 'groq,openrouter', AI_MAX_PROVIDER_ATTEMPTS: '3', AI_RATE_LIMIT_RETRIES: '2', AI_PROVIDER_COOLDOWN_MS: '60000' });
  const calls = [];
  global.fetch = async url => {
    calls.push(String(url));
    return String(url).includes('groq')
      ? new Response('{"error":{"code":"insufficient_quota","message":"Credits exhausted"}}', { status: 429 })
      : new Response('{"choices":[{"message":{"content":"Available fallback response"}}]}', { status: 200 });
  };
  assert.equal((await generateAI({ user: 'Quota fixture' })).provider, 'OpenRouter');
  assert.equal(calls.filter(url => url.includes('groq')).length, 1);
  assert.equal(getProviderHealthSnapshot().providers.groq.lastFailureType, 'QUOTA_EXHAUSTED');
  assert.ok(getProviderHealthSnapshot().providers.groq.cooldownUntil > Date.now());
});

test('rejected credentials and retired models enter cooldown without being reported healthy', async () => {
  for (const status of [401, 410]) {
    resetProviderHealth(); setEnv({ GROQ_API_KEY: 'fixture-key', AI_PROVIDER_COOLDOWN_MS: '60000' });
    global.fetch = async () => new Response('{"error":{"message":"Unavailable"}}', { status });
    const result = await probeProvider('groq');
    assert.equal(result.status, 'FAILED');
    assert.equal(result.errorType, status === 401 ? 'AUTH_ERROR' : 'MODEL_UNAVAILABLE');
    assert.ok(getProviderHealthSnapshot().providers.groq.cooldownUntil > Date.now());
  }
});

test('Provider top-level rate errors retain safe account diagnostics and never retry a zero allowance', async () => {
  resetProviderHealth();
  setEnv({ GROQ_API_KEY: 'fixture-key', OPENROUTER_API_KEY: 'fixture-key', AI_PROVIDER_ROTATION: 'groq,openrouter', AI_MAX_PROVIDER_ATTEMPTS: '3', AI_RATE_LIMIT_RETRIES: '2', AI_PROVIDER_COOLDOWN_MS: '60000' });
  const calls = [];
  global.fetch = async url => {
    calls.push(String(url));
    return String(url).includes('groq')
      ? new Response('{"message":"Rate limit exceeded","type":"rate_limited","code":"1300"}', { status: 429, headers: { 'x-ratelimit-limit-req-minute': '0', 'x-ratelimit-remaining-req-minute': '0', 'set-cookie': 'private-fixture' } })
      : new Response('{"choices":[{"message":{"content":"Working fallback"}}]}', { status: 200 });
  };
  const probe = await probeProvider('groq');
  assert.equal(probe.errorType, 'RATE_LIMIT');
  assert.deepEqual(probe.diagnostics, { providerCode: '1300', providerType: 'rate_limited', retryAfterMs: 0, requiresAccountReview: true, rateLimits: { 'x-ratelimit-limit-req-minute': 0, 'x-ratelimit-remaining-req-minute': 0 } });
  resetProviderHealth(); calls.length = 0;
  assert.equal((await generateAI({ user: 'Zero allowance fixture' })).provider, 'OpenRouter');
  assert.equal(calls.filter(url => url.includes('groq')).length, 1);
  assert.ok(getProviderHealthSnapshot().providers.groq.cooldownUntil > Date.now());
});

test('non-JSON rate errors retain Retry-After and payment-required responses never retry', async () => {
  for (const status of [429, 402]) {
    resetProviderHealth(); setEnv({ GROQ_API_KEY: 'fixture-key', AI_PROVIDER_COOLDOWN_MS: '60000' });
    global.fetch = async () => new Response('upstream error', { status, headers: { 'retry-after': '120' } });
    const result = await probeProvider('groq');
    assert.equal(result.errorType, status === 429 ? 'RATE_LIMIT' : 'QUOTA_EXHAUSTED');
    assert.equal(result.diagnostics.retryAfterMs, 120000);
    assert.ok(getProviderHealthSnapshot().providers.groq.cooldownUntil > Date.now() + 110000);
  }
});

test('OpenRouter 502 fails over once, enters cooldown and is not reported healthy', async () => {
  resetProviderHealth();
  setEnv({ OPENROUTER_API_KEY: 'fixture-key', GROQ_API_KEY: 'fixture-key',
    AI_PROVIDER_ROTATION: 'openrouter,groq,nvidia,gemini', AI_MAX_PROVIDER_ATTEMPTS: '2',
    AI_PROVIDER_COOLDOWN_MS: '60000' });
  const calls = [];
  global.fetch = async url => {
    calls.push(String(url));
    return String(url).includes('openrouter')
      ? new Response('{"error":{"code":502,"message":"Upstream unavailable"}}', { status: 502 })
      : new Response('{"choices":[{"message":{"content":"Working provider answer"}}]}', { status: 200 });
  };
  assert.equal((await generateAI({ user: 'Bounded upstream outage fixture' })).provider, 'Groq');
  assert.equal(calls.length, 2); assert.equal(calls.filter(url => url.includes('openrouter')).length, 1);
  const health = getProviderHealthSnapshot();
  assert.equal(health.providers.openrouter.lastFailureType, 'SERVER_ERROR');
  assert.equal(health.providers.openrouter.successCount, 0);
  assert.ok(health.providers.openrouter.cooldownUntil > Date.now());
  assert.equal(health.failoverCount, 1);
  await generateAI({ user: 'Different request during upstream cooldown' });
  assert.equal(calls.filter(url => url.includes('openrouter')).length, 1);
});

test.after(() => {
  restoreEnv();
  delete global.fetch;
});
