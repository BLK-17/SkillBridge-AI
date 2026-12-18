import test from 'node:test';
import assert from 'node:assert/strict';
import { DESIGN_TOKENS, SUPPORTED_UI_LOCALES, formatRuntimeMemory, getVerdictBadgeMeta } from '../src/index.js';

test('ui tokens, locales, and verdict formatters expose verified contract values', () => {
    assert.equal(DESIGN_TOKENS.theme, 'light');
    assert.deepEqual(SUPPORTED_UI_LOCALES, ['en', 'te', 'hi', 'mr']);
    assert.equal(getVerdictBadgeMeta('accepted').variant, 'teal');
    assert.equal(getVerdictBadgeMeta('infrastructure_unavailable').label, 'Compiler Unavailable');
    assert.equal(formatRuntimeMemory(14, 512), '14 ms · 512 KB');
    assert.equal(formatRuntimeMemory(14, null), '14 ms · Unavailable');
});
