import assert from 'node:assert/strict';
import test from 'node:test';

import {
  generateAI,
  getProviderHealthSnapshot,
  resetProviderHealth,
  classifyAiError,
  getProviderRotationOrder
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
  assert.equal(calls.length, 2);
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

test('provider rotation order is configurable via env', () => {
  setEnv({ AI_PROVIDER_ROTATION: 'groq,gemini,openrouter' });
  const order = getProviderRotationOrder();
  assert.deepEqual(order, ['groq', 'gemini', 'openrouter', 'mistral', 'nvidia']);
});

test('Mistral and NVIDIA use the normalized response shape', async () => {
  for (const [provider, key, model, urlPart] of [
    ['mistral', 'MISTRAL_API_KEY', 'mistral-test', 'mistral.ai'],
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
      provider: provider === 'nvidia' ? 'NVIDIA' : 'Mistral',
      model,
      usage: { total_tokens: 2 }
    });
  }
});

test('all configured providers unavailable return a clean platform fallback', async () => {
  resetProviderHealth();
  setEnv({
    GROQ_API_KEY: 'g-key',
    MISTRAL_API_KEY: 'm-key',
    NVIDIA_API_KEY: 'n-key',
    OPENROUTER_API_KEY: 'o-key',
    GEMINI_API_KEY: 'g-key',
    AI_PROVIDER_ROTATION: 'groq,mistral,nvidia,openrouter,gemini',
    AI_MAX_PROVIDER_ATTEMPTS: '5',
    AI_PROVIDER_COOLDOWN_MS: '0'
  });
  global.fetch = async () => ({
    ok: false,
    status: 503,
    text: async () => JSON.stringify({ error: { message: 'temporarily unavailable' } })
  });

  const result = await generateAI({ system: 'x', user: 'y' });
  assert.equal(result.provider, 'SkillBridge Platform Engine');
  assert.equal(result.model, 'skillbridge-platform-fallback');
});

test('provider failures are classified for failover decisions', () => {
  assert.equal(classifyAiError(new Error('MISTRAL_API_KEY is not configured')), 'MISSING_CONFIGURATION');
  assert.equal(classifyAiError(Object.assign(new Error('request failed'), { status: 401 })), 'AUTH_ERROR');
  assert.equal(classifyAiError(new Error('The request timed out')), 'TIMEOUT');
  assert.equal(classifyAiError(Object.assign(new Error('request failed'), { status: 429 })), 'RATE_LIMIT');
  assert.equal(classifyAiError(Object.assign(new Error('invalid response'), { invalidResponse: true })), 'INVALID_RESPONSE');
});

test.after(() => {
  restoreEnv();
  delete global.fetch;
});
