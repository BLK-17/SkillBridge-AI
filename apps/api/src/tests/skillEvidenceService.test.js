import assert from 'node:assert/strict';
import test from 'node:test';

import { query, closeDatabase } from '../services/db.js';
import { resolveCanonicalSkills } from '../services/skillIntelligenceService.js';
import {
    getStudentSkillEvidence,
    getSkillEvidence,
    getVerifiedStudentSkills,
    getUnverifiedOrWeakSkills
} from '../services/skillEvidenceService.js';
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

const fixtures = createTestFixtureContext();
let populatedStudent;
let sparseStudent;

test.before(async () => {
    const market = await fixtures.ensureMarketRole({
        roleName: 'Backend Developer',
        skillNames: ['Node.js', 'PostgreSQL']
    });
    const firstSkill = market.skills[0];
    const secondSkill = market.skills[1] || market.skills[0];
    populatedStudent = await fixtures.createStudentFixture({
        label: 'evidence-populated',
        targetRole: market.roleName,
        skills: [
            { skillId: firstSkill.id, currentLevel: 55, targetLevel: 85, source: 'self_reported' },
            ...(secondSkill.id !== firstSkill.id
                ? [{ skillId: secondSkill.id, currentLevel: 40, targetLevel: 80, source: 'self_reported' }]
                : [])
        ],
        assessments: [
            {
                name: 'Node.js Practice Assessment',
                score: 82,
                maxScore: 100,
                skillId: firstSkill.id,
                metadata: { skill: firstSkill.name, source: 'server_practice_v1' }
            }
        ],
        roadmapNodes: [
            { skillId: secondSkill.id, title: `Practice ${secondSkill.name}`, status: 'in-progress', progress: 50 }
        ]
    });
    sparseStudent = await fixtures.createStudentFixture({
        label: 'evidence-sparse',
        targetRole: null,
        includeProfile: false
    });
});

test('canonical aliases resolve to existing skills', async () => {
    const resolved = await resolveCanonicalSkills(['nodejs', 'postgresql']);
    assert.ok(resolved.get('nodejs')?.id);
    assert.ok(resolved.get('postgresql')?.id);
    assert.notEqual(resolved.get('nodejs').name, 'nodejs');
});

test('populated student evidence is database-derived and source-labeled', async () => {
    assert.ok(populatedStudent, 'seeded populated student is required');
    const summary = await getStudentSkillEvidence(populatedStudent.id);

    assert.equal(summary.studentId, populatedStudent.id);
    assert.ok(summary.skills.length > 0);
    assert.ok(summary.skills.every(skill => skill.skillId && skill.name));
    assert.ok(summary.skills.every(skill => skill.evidenceCount > 0));
    assert.ok(summary.skills.some(skill => skill.evidenceSources.includes('self_report')));
    assert.ok(summary.skills.every(skill => typeof skill.confidence === 'number'));
    assert.ok(summary.skills.every(skill => skill.latestEvidenceAt));
    assert.deepEqual(summary.unavailableSources, ['resume', 'github']);
});

test('assessment and roadmap evidence are included only when stored mappings exist', async () => {
    assert.ok(populatedStudent, 'seeded populated student is required');
    const summary = await getStudentSkillEvidence(populatedStudent.id);
    const assessmentEvidence = await query(`
        SELECT
            COUNT(*) FILTER (WHERE a.skill_id IS NOT NULL)::int AS linked_assessments,
            COUNT(*) FILTER (WHERE a.metadata ? 'skill')::int AS named_assessments
        FROM assessments a
        WHERE a.user_id = $1
    `, [populatedStudent.id]);
    const roadmapEvidence = await query(`
        SELECT COUNT(*)::int AS active_roadmap_nodes
        FROM roadmap_nodes rn
        INNER JOIN roadmaps r ON r.id = rn.roadmap_id
        WHERE r.user_id = $1
          AND rn.skill_id IS NOT NULL
          AND (rn.progress > 0 OR rn.status = 'completed')
    `, [populatedStudent.id]);
    const counts = {
        ...assessmentEvidence.rows[0],
        ...roadmapEvidence.rows[0]
    };
    if (Number(counts.named_assessments) > 0 || Number(counts.linked_assessments) > 0) {
        assert.ok(summary.skills.some(skill => skill.evidenceSources.includes('assessment')));
    }
    if (Number(counts.active_roadmap_nodes) > 0) {
        assert.ok(summary.skills.some(skill => skill.evidenceSources.includes('roadmap')));
    }
});

test('sparse student returns limited real evidence without invented sources', async () => {
    assert.ok(sparseStudent, 'second seeded student is required');
    const summary = await getStudentSkillEvidence(sparseStudent.id);
    assert.equal(summary.studentId, sparseStudent.id);
    assert.ok(summary.skills.every(skill => !skill.evidenceSources.includes('resume')));
    assert.ok(summary.skills.every(skill => !skill.evidenceSources.includes('project')));
    assert.ok(summary.skills.every(skill => !skill.evidenceSources.includes('github')));
});

test('verified and weak skill views use deterministic evidence status', async () => {
    assert.ok(populatedStudent, 'seeded populated student is required');
    const verified = await getVerifiedStudentSkills(populatedStudent.id);
    const weak = await getUnverifiedOrWeakSkills(populatedStudent.id);
    assert.ok(verified.every(skill => skill.status === 'verified'));
    assert.ok(weak.every(skill => skill.status !== 'verified'));
});

test('invalid skill evidence identifiers are rejected', async () => {
    await assert.rejects(
        () => getSkillEvidence(populatedStudent.id, 'not-a-uuid'),
        error => error.statusCode === 400
    );
});

test.after(async () => {
    await fixtures.cleanup();
    await closeDatabase();
});
