import assert from 'node:assert/strict';
import test from 'node:test';
import { closeDatabase } from '../services/db.js';
import { getCareerOutcomeSummary } from '../services/careerOutcomeService.js';
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

const fixtures = createTestFixtureContext();
let studentId;
let otherStudentId;

test.before(async () => {
    const market = await fixtures.ensureMarketRole({
        roleName: 'Backend Developer',
        skillNames: ['Node.js', 'PostgreSQL']
    });
    const primarySkill = market.skills[0];
    const secondarySkill = market.skills[1] || market.skills[0];
    const student = await fixtures.createStudentFixture({
        label: 'career-outcome',
        targetRole: market.roleName,
        skills: [
            { skillId: primarySkill.id, currentLevel: 50, targetLevel: 80, source: 'self_reported' },
            ...(secondarySkill.id !== primarySkill.id
                ? [{ skillId: secondarySkill.id, currentLevel: 40, targetLevel: 80, source: 'self_reported' }]
                : [])
        ],
        assessments: [
            {
                name: 'Backend Practice Quiz',
                score: 76,
                maxScore: 100,
                skillId: primarySkill.id,
                metadata: { skill: primarySkill.name, source: 'server_practice_v1' }
            }
        ],
        roadmapNodes: [
            { skillId: secondarySkill.id, title: `Strengthen ${secondarySkill.name}`, status: 'in-progress', progress: 40 }
        ]
    });
    const otherStudent = await fixtures.createStudentFixture({
        label: 'career-outcome-other',
        targetRole: market.roleName
    });
    studentId = student.id;
    otherStudentId = otherStudent.id;
});

test('career passport is factual, scoped, and categorized by evidence', async () => {
    const passport = await getCareerOutcomeSummary(studentId);
    assert.equal(passport.student.id, studentId);
    assert.ok(passport.student.targetRole);
    assert.ok(Array.isArray(passport.skills));
    assert.ok(passport.skills.every(skill => skill.skillId && skill.name && Number.isInteger(skill.evidenceCount)));
    assert.ok(passport.skills.every(skill => ['verified', 'strong_evidence', 'limited_evidence', 'unverified'].includes(skill.verificationStatus)));
    assert.ok(passport.skills.filter(skill => skill.evidenceSources.length === 1 && skill.evidenceSources[0] === 'self_report').every(skill => skill.verificationStatus !== 'verified'));
    assert.ok(Number.isFinite(passport.readiness.skillReadiness));
    assert.ok(Number.isFinite(passport.readiness.evidenceConfidence));
    assert.ok(Array.isArray(passport.assessments.history));
    assert.ok(Array.isArray(passport.interviews.history));
    assert.ok(Array.isArray(passport.roadmap.history));
    assert.equal(passport.trends.skill.length, 0);
    assert.match(passport.trends.limitations[0], /historical skill/i);
    assert.ok(Array.isArray(passport.unavailableSources));
});

test('passport reload returns the same persisted facts', async () => {
    const first = await getCareerOutcomeSummary(studentId);
    const second = await getCareerOutcomeSummary(studentId);
    assert.deepEqual(second.skills, first.skills);
    assert.deepEqual(second.assessments, first.assessments);
    assert.deepEqual(second.interviews, first.interviews);
    assert.deepEqual(second.jobMatch, first.jobMatch);
});

test('passport does not expose another student record', async () => {
    const passport = await getCareerOutcomeSummary(studentId);
    assert.equal(passport.student.id, studentId);
    assert.notEqual(passport.student.id, otherStudentId);
});

test.after(async () => {
    await fixtures.cleanup();
    await closeDatabase();
});
