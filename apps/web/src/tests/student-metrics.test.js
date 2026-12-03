import test from 'node:test';
import assert from 'node:assert/strict';
import { studentMetrics } from '../lib/studentMetrics.js';

test('recorded proficiency, evidence confidence, readiness and verification remain distinct', () => {
    assert.deepEqual(studentMetrics([{ have: 80, need: 100 }], [{ confidence: 0.25, status: 'limited_evidence' }]),
        { averageRecordedLevel: 80, confidence: 25, readiness: 80, verified: 0 });
    assert.equal(studentMetrics([{ have: 50, need: 60 }], [{ confidence: 0.85, status: 'verified' }]).verified, 1);
});
test('an unmet evidence requirement is never invented from a high recorded level', () => {
    assert.equal(studentMetrics([{ have: 100, need: 100 }]).confidence, 0);
    assert.equal(studentMetrics([{ have: 100, need: 100 }]).verified, 0);
});
test('empty data and invalid numeric inputs yield bounded metrics', () => {
    assert.deepEqual(studentMetrics(), { averageRecordedLevel: 0, confidence: 0, readiness: 0, verified: 0 });
    assert.ok(studentMetrics([{ have: 200, need: 10 }]).readiness <= 100);
    assert.equal(studentMetrics([], [{ confidence: 'bad' }]).confidence, 0);
});
