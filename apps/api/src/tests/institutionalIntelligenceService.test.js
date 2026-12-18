import assert from 'node:assert/strict';
import test from 'node:test';

import { closeDatabase, query } from '../services/db.js';
import {
    getCollegeCurriculumGaps,
    getIndustrySkillSignals,
    getStudentIndustryImpact
} from '../services/institutionalIntelligenceService.js';

let collegeUserId;
let studentUserId;

async function loadTenants() {
    const college = await query(`
        SELECT u.id
        FROM users u
        INNER JOIN college_courses cc ON cc.college_user_id = u.id
        WHERE u.role = 'college'
        GROUP BY u.id
        ORDER BY COUNT(cc.id) DESC
        LIMIT 1
    `);
    const student = await query(`
        SELECT u.id
        FROM users u
        INNER JOIN student_profiles sp ON sp.user_id = u.id
        INNER JOIN user_skills us ON us.user_id = u.id
        WHERE u.role = 'student'
        GROUP BY u.id
        ORDER BY COUNT(us.skill_id) DESC
        LIMIT 1
    `);
    collegeUserId = college.rows[0]?.id;
    studentUserId = student.rows[0]?.id;
    assert.ok(collegeUserId, 'seeded college with curriculum is required');
    assert.ok(studentUserId, 'seeded student with profile and skills is required');
}

test.before(loadTenants);

test('industry signals and college curriculum gaps use canonical real data', async () => {
    const [signals, collegeGaps] = await Promise.all([
        getIndustrySkillSignals(),
        getCollegeCurriculumGaps(collegeUserId)
    ]);
    assert.ok(signals.length > 0);
    assert.ok(collegeGaps.skills.length > 0);
    assert.ok(collegeGaps.skills.some(skill => ['covered', 'partially_covered', 'not_covered'].includes(skill.status)));
    assert.ok(collegeGaps.gaps.every(skill => skill.status !== 'covered'));
    assert.ok(signals.every(signal => signal.skillId && signal.skillName));
    assert.ok(signals.every(signal => signal.postingCount >= 0 && signal.totalOpenings >= 0));
    assert.ok(signals.every(signal => ['covered', 'partially_covered', 'not_covered'].includes(signal.collegeCoverage.status)));

    const surveyBacked = signals.filter(signal => signal.employerSignals.surveyCount > 0);
    if (surveyBacked.length > 0) {
        assert.ok(surveyBacked.every(signal => signal.employerSignals.averageDemand !== null));
    }

    const canonical = collegeGaps.skills.find(skill => skill.courseCount > 0) || collegeGaps.skills[0];
    const consistency = await query(`
        SELECT
            (SELECT COUNT(*) FROM skills WHERE id = $1) AS skill_count,
            (SELECT COUNT(*) FROM job_posting_skills WHERE skill_id = $1) AS job_requirement_count,
            (SELECT COUNT(*) FROM skill_demand_scores WHERE skill_id = $1) AS demand_count,
            (SELECT COUNT(*) FROM course_skill_mappings WHERE skill_id = $1) AS curriculum_count
    `, [canonical.skillId]);
    const row = consistency.rows[0];
    assert.equal(Number(row.skill_count), 1);
    assert.ok(Number(row.job_requirement_count) > 0 || Number(row.demand_count) > 0 || Number(row.curriculum_count) > 0);
});

test('student industry impact reuses target-role gaps and roadmap links', async () => {
    const impact = await getStudentIndustryImpact(studentUserId);
    assert.equal(impact.studentId, studentUserId);
    assert.ok(impact.targetRole);
    assert.ok(Array.isArray(impact.affectedSkills));
    assert.equal(impact.collegeCoverage, null);
    assert.match(impact.limitation, /college foreign key/i);
    assert.ok(impact.affectedSkills.every(skill => skill.skillId && skill.skillName));
    assert.ok(impact.affectedSkills.every(skill => !Object.hasOwn(skill, 'studentEmail')));
});

test.after(async () => {
    await closeDatabase();
});
