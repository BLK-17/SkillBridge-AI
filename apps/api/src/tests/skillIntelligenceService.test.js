import assert from 'node:assert/strict';
import test from 'node:test';

import { query } from '../services/db.js';

import {
    getStudentSkillGraph,
    getStudentSkillGaps,
    getSkillDependencies,
    getRoleSkillRequirements,
    getJobSkillMatch,
    getIndustrySkillSignal,
    getCurriculumSkillCoverage
} from '../services/skillIntelligenceService.js';

const invalid = 'not-a-uuid';

for (const [name, operation] of [
    ['student graph', () => getStudentSkillGraph(invalid)],
    ['student gaps', () => getStudentSkillGaps(invalid)],
    ['skill dependencies', () => getSkillDependencies(invalid)],
    ['role requirements', () => getRoleSkillRequirements(invalid)],
    ['job match student id', () => getJobSkillMatch(invalid, invalid)],
    ['industry signal', () => getIndustrySkillSignal(invalid)],
    ['curriculum coverage skill id', () => getCurriculumSkillCoverage(invalid, { collegeUserId: invalid })]
]) {
    test(`${name} rejects invalid identifiers before database access`, async () => {
        await assert.rejects(operation, error => {
            assert.equal(error.statusCode, 400);
            assert.match(error.message, /Invalid/);
            return true;
        });
    });
}

test('curriculum coverage requires a college context identifier', async () => {
    await assert.rejects(
        () => getCurriculumSkillCoverage('00000000-0000-4000-8000-000000000000', {}),
        error => error.statusCode === 400
    );
});

test('job match returns explainable evidence-based categories and reasons', async () => {
    const studentResult = await query(`
        SELECT u.id
        FROM users u
        WHERE u.role = 'student'
        ORDER BY u.email ASC
        LIMIT 1
    `);
    const studentId = studentResult.rows[0]?.id;
    assert.ok(studentId, 'seeded student is required for this test');

    const jobResult = await query(`
        SELECT jp.id
        FROM job_postings jp
        ORDER BY jp.posted_at DESC NULLS LAST, jp.created_at DESC
        LIMIT 1
    `);
    const jobId = jobResult.rows[0]?.id;
    assert.ok(jobId, 'seeded job posting is required for this test');

    const match = await getJobSkillMatch(studentId, jobId);

    assert.equal(typeof match.matchScore, 'number');
    assert.ok(Array.isArray(match.skills));
    assert.ok(Array.isArray(match.matchedSkills));
    assert.ok(Array.isArray(match.weakSkills));
    assert.ok(Array.isArray(match.missingSkills));
    assert.ok(Array.isArray(match.unverifiedSkills));
    assert.ok(Array.isArray(match.blockers));
    assert.ok(Array.isArray(match.reasons));
    assert.ok(Array.isArray(match.roadmapLinks));
    assert.ok(match.reasons.length > 0 || match.blockers.length > 0 || match.skills.length > 0);
    assert.ok(match.skills.every(skill => skill.status));
});
