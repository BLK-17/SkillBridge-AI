import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateSkill, buildRawEvidence } from '../services/skillEvidenceService.js';
import { calculateRoadmapPriority } from '../services/roadmapStateService.js';

const now = Date.parse('2026-10-22T00:00:00Z');
const skill = { skillId: 'skill', name: 'Docker' };
const rows = () => ({ skills: [], assessments: [], roadmap: [], interviews: [], projects: [] });
const signal = (sourceId, strength, confidenceSignal, proficiencySignal = 0.6) => ({
    skillId: 'skill', source: 'assessment', sourceId, strength, confidenceSignal, proficiencySignal,
    timestamp: new Date(now).toISOString(), detail: { serverGraded: true }
});

test('confidence uses weighted signals while weakness-only evidence leaves proficiency unchanged', () => {
    const input = [signal('a', 0.85, 0.85), signal('self', 0.25, 0.3)];
    const before = aggregateSkill(skill, input, now);
    const after = aggregateSkill(skill, [...input, { ...signal('interview', 0.45, 0.25, null), source: 'mock_interview' }], now);
    assert.equal(before.confidence, Number(((0.85 * 0.85 + 0.25 * 0.3) / 1.1).toFixed(2)));
    assert.equal(after.proficiency, before.proficiency);
    assert.ok(after.confidence < before.confidence);
    assert.equal(after.evidenceCount, 3);
    assert.deepEqual(aggregateSkill(skill, input, now), before);
});

test('invalid assessments do not produce proficiency, confidence or extra evidence', () => {
    for (const invalid of [{ score: null, max_score: 100 }, { score: -1, max_score: 100 },
        { score: 101, max_score: 100 }, { score: 90, max_score: 0 }, { score: 'invalid', max_score: 100 }]) {
        const input = rows();
        input.assessments.push({ id: 'invalid', skill_id: 'skill', completed_at: new Date(now), ...invalid });
        assert.equal(buildRawEvidence(input, new Map()).length, 0);
    }
});

test('duplicate source rows and repeated interview aliases contribute once', () => {
    const input = rows();
    input.assessments = [1, 2].map(() => ({ id: 'same', skill_id: 'skill', score: 70, max_score: 100,
        completed_at: new Date(now), metadata: { source: 'server_practice_v1' } }));
    input.interviews = [{ id: 'session', weak_skills: ['Docker', 'docker', 'DOCKER'], ended_at: new Date(now) }];
    const result = buildRawEvidence(input, new Map([['docker', { id: 'skill' }]]));
    assert.equal(result.length, 2);
});

test('missing and malformed timestamps retain finite, bounded confidence', () => {
    const empty = aggregateSkill(skill, [], now);
    assert.equal(empty.proficiency, null);
    assert.equal(empty.confidence, 0);
    assert.equal(empty.status, 'unverified');
    for (const timestamp of [null, 'invalid timestamp', '2099-01-01']) {
        const output = aggregateSkill(skill, [{ ...signal('a', 0.85, 0.85), timestamp }], now);
        assert.ok(Number.isFinite(output.confidence) && output.confidence >= 0 && output.confidence <= 1);
    }
});

test('29 to 39 regression comes from the ten-point interview term, without hardcoded skill results', () => {
    const inputs = { gap: 40, demand: 0, jobUrgency: 40, evidenceConfidence: 0.54 * 100, priorRoadmapProgress: 0 };
    const before = calculateRoadmapPriority({ ...inputs, interviewWeakness: false });
    const after = calculateRoadmapPriority({ ...inputs, evidenceConfidence: 0.50 * 100, interviewWeakness: true });
    // These controlled inputs reproduce the historic rounded scores, not its unavailable full data set.
    assert.equal(before, 26);
    assert.equal(after, 37);
    const historicalExample = { ...inputs, demand: 10 };
    assert.equal(calculateRoadmapPriority({ ...historicalExample, interviewWeakness: false }), 29);
    assert.equal(calculateRoadmapPriority({ ...historicalExample, evidenceConfidence: 50, interviewWeakness: true }), 39);
});

test('confidence percent units and persisted activity reduce priority consistently', () => {
    const input = { gap: 80, demand: 70, jobUrgency: 70, evidenceConfidence: 80, priorRoadmapProgress: 0 };
    assert.equal(calculateRoadmapPriority(input), 64);
    assert.equal(calculateRoadmapPriority({ ...input, priorRoadmapProgress: 100 }), 44);
    assert.equal(calculateRoadmapPriority({ ...input, evidenceConfidence: 0 }), 68);
});
