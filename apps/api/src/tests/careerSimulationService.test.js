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
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

const fixtures = createTestFixtureContext();
let studentId;
let existingSkillId;
let additionSkillId;
let alternateRole;
let beforeCounts;

async function loadFixture() {
    const market = await fixtures.ensureMarketRole({
        roleName: 'Backend Developer',
        skillNames: ['Node.js', 'PostgreSQL']
    });
    const student = await fixtures.createStudentFixture({
        label: 'career-simulation',
        targetRole: market.roleName,
        hoursPerWeek: 10,
        skills: [
            { skillId: market.skills[0].id, currentLevel: 45, targetLevel: 85, source: 'self_reported' }
        ],
        roadmapNodes: [
            { skillId: market.skills[0].id, title: `Master ${market.skills[0].name}`, status: 'in-progress', progress: 35 }
        ]
    });
    studentId = student.id;
    const graph = await getStudentSkillGraph(studentId);
    existingSkillId = graph.skills.find(skill => Number(skill.currentLevel) < 100)?.skillId || graph.skills[0]?.skillId;
    assert.ok(existingSkillId, 'fixture student skill is required');
    additionSkillId = await fixtures.ensureUnassignedPostingSkill(student.skills.map(skill => skill.skillId));
    alternateRole = await fixtures.ensureAlternateMarketRole(graph.targetRole?.name || market.roleName);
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
    await fixtures.cleanup();
    await closeDatabase();
});
