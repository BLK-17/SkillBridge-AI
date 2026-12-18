import test from 'node:test';
import assert from 'node:assert/strict';
import { CircuitBreaker, classifyAiError, computeBackoffDelayMs, parseSseEvents } from '../src/index.js';

test('CircuitBreaker transitions closed -> open -> half_open -> closed and parses SSE events', () => {
    const cb = new CircuitBreaker({ cooldownMs: 500 });
    assert.equal(cb.getState('groq', 1000), 'closed');
    cb.recordFailure('groq', 1000);
    assert.equal(cb.getState('groq', 1200), 'open');
    assert.equal(cb.getState('groq', 1600), 'half_open');
    cb.recordSuccess('groq');
    assert.equal(cb.getState('groq', 1700), 'closed');

    assert.equal(classifyAiError({ status: 429, message: 'Too many requests' }), 'RATE_LIMIT');
    assert.ok(computeBackoffDelayMs(2) >= 1000);

    const parsed = parseSseEvents('data: {"delta":"hi"}\n\ndata: [DONE]\n');
    assert.deepEqual(parsed, [{ delta: 'hi' }]);
});
