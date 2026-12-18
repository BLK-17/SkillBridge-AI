import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORTED_LANGUAGES, formatVerdictSummary, redactHiddenTestCases } from '../src/index.js';

test('judge-client enforces 7 languages, hidden redaction, and verdict formatting', () => {
    assert.equal(SUPPORTED_LANGUAGES.length, 7);
    const cleaned = redactHiddenTestCases({
        verdict: 'wrong_answer',
        passedCount: 3,
        totalCount: 15,
        publicPassed: 3,
        publicTotal: 3,
        hiddenPassed: 0,
        hiddenTotal: 12,
        testResults: [
            { index: 1, hidden: false, passed: true, verdict: 'accepted', input: [[1, 2], 3], expected: [0, 1] },
            { index: 4, hidden: true, passed: false, verdict: 'wrong_answer', input: [[99, 1], 100], expected: [0, 1] }
        ]
    });
    assert.equal('input' in cleaned.testResults[1], false);
    assert.equal('expected' in cleaned.testResults[1], false);
    assert.match(formatVerdictSummary(cleaned), /Public 3\/3 · Hidden 0\/12 · Total 3\/15/);
});
