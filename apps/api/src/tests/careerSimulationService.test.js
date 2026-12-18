import assert from 'node:assert/strict';
import test from 'node:test';

import { closeDatabase, query } from '../services/db.js';
import { getStudentSkillGraph } from '../services/skillIntelligenceService.js';
import {
    simulateSkillImprovement,
    simulateSkillAddition,
    simulateTargetRoleChange,
    simulateStudyTimeChange
} from '../services/careerSimulationService.js';

let studentId;
let existingSkillId;
let additionSkillId;
let alternateRole;
let beforeCounts;

async function loadFixture() {
    const student = await query(`
        SELECT u.id
        FROM users u
        INNER JOIN student_profiles sp ON sp.user_id = u.id
        INNER JOIN user_skills us ON us.user_id = u.id
        WHERE u.role = 'student'
        ORDER BY u.email
        LIMIT 1
    `);
    studentId = student.rows[0]?.id;
    assert.ok(studentId, 'seeded student is required');
    const graph = await getStudentSkillGraph(studentId);
    existingSkillId = graph.skills.find(skill => Number(skill.currentLevel) < 100)?.skillId || graph.skills[0]?.skillId;
    assert.ok(existingSkillId, 'seeded student skill is required');
    const addition = await query(`
        SELECT jps.skill_id
        FROM job_posting_skills jps
        INNER JOIN job_postings jp ON jp.id = jps.job_posting_id
        LEFT JOIN user_skills us ON us.user_id = $1 AND us.skill_id = jps.skill_id
        WHERE us.skill_id IS NULL
        ORDER BY jp.posted_at DESC NULLS LAST
        LIMIT 1
    `, [studentId]);
    additionSkillId = addition.rows[0]?.skill_id || existingSkillId;
    const role = await query(`
        SELECT jr.name
        FROM job_postings jp
        INNER JOIN job_roles jr ON jr.id = jp.job_role_id
        WHERE LOWER(jr.name) <> LOWER($1)
        ORDER BY jp.posted_at DESC NULLS LAST
        LIMIT 1
    `, [graph.targetRole?.name || '']);
    alternateRole = role.rows[0]?.name;
    beforeCounts = (await query(`
        SELECT
            (SELECT COUNT(*) FROM user_skills WHERE user_id = $1) AS skills,
            (SELECT target_role FROM student_profiles WHERE user_id = $1) AS target_role,
            (SELECT COUNT(*) FROM roadmaps WHERE user_id = $1) AS roadmaps
    `, [studentId])).rows[0];
}

test.before(loadFixture);

test('career simulations are deterministic and non-persisting', async () => {
    const current = await simulateSkillImprovement(studentId, { skillId: existingSkillId, simulatedLevel: 90 });
    const repeated = await simulateSkillImprovement(studentId, { skillId: existingSkillId, simulatedLevel: 90 });
    assert.deepEqual(repeated, current);
    assert.equal(current.label, 'SIMULATION - NOT SAVED');
    assert.equal(current.simulated.level, 90);

    const addition = await simulateSkillAddition(studentId, { skillId: additionSkillId, simulatedLevel: 75 });
    assert.equal(addition.label, 'SIMULATION - NOT SAVED');
    assert.equal(addition.simulated.level, 75);

    const role = await simulateTargetRoleChange(studentId, { targetRole: alternateRole });
    assert.equal(role.label, 'SIMULATION - NOT SAVED');
    assert.equal(role.simulated.targetRole, alternateRole);

    const time = await simulateStudyTimeChange(studentId, { hoursPerWeek: 20 });
    assert.equal(time.label, 'SIMULATION - NOT SAVED');
    assert.equal(time.simulated.hoursPerWeek, 20);

    const afterCounts = (await query(`
        SELECT
            (SELECT COUNT(*) FROM user_skills WHERE user_id = $1) AS skills,
            (SELECT target_role FROM student_profiles WHERE user_id = $1) AS target_role,
            (SELECT COUNT(*) FROM roadmaps WHERE user_id = $1) AS roadmaps
    `, [studentId])).rows[0];
    assert.deepEqual(afterCounts, beforeCounts);
});

test('career simulations reject unsupported inputs', async () => {
    await assert.rejects(
        () => simulateSkillImprovement(studentId, { skillId: 'not-a-uuid', simulatedLevel: 90 }),
        error => error.statusCode === 400
    );
    await assert.rejects(
        () => simulateTargetRoleChange(studentId, { targetRole: 'Role Not Stored In PostgreSQL' }),
        error => error.statusCode === 404
    );
    await assert.rejects(
        () => simulateStudyTimeChange(studentId, { hoursPerWeek: 0 }),
        error => error.statusCode === 400
    );
});

test.after(async () => {
    await closeDatabase();
});
