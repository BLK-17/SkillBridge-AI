import assert from 'node:assert/strict';
import test from 'node:test';
import { closeDatabase, query } from '../services/db.js';

test('PostgreSQL integrity has no duplicate canonical or orphaned core records', async () => {
    const duplicateSkills = await query(`
        SELECT LOWER(name) AS normalized_name, COUNT(*)::int AS count
        FROM skills GROUP BY LOWER(name) HAVING COUNT(*) > 1
    `);
    const duplicateMappings = await query(`
        SELECT course_id, skill_id, COUNT(*)::int AS count
        FROM course_skill_mappings GROUP BY course_id, skill_id HAVING COUNT(*) > 1
    `);
    const orphanRoadmapNodes = await query(`
        SELECT COUNT(*)::int AS count FROM roadmap_nodes rn
        LEFT JOIN roadmaps r ON r.id = rn.roadmap_id WHERE r.id IS NULL
    `);
    const orphanInterviewResponses = await query(`
        SELECT COUNT(*)::int AS count FROM interview_responses ir
        LEFT JOIN interview_sessions s ON s.id = ir.session_id
        LEFT JOIN interview_questions q ON q.id = ir.question_id
        WHERE s.id IS NULL OR q.id IS NULL
    `);
    const orphanInterviewQuestions = await query(`
        SELECT COUNT(*)::int AS count FROM interview_questions iq
        LEFT JOIN interview_sessions s ON s.id = iq.session_id WHERE s.id IS NULL
    `);

    assert.equal(duplicateSkills.rows.length, 0);
    assert.equal(duplicateMappings.rows.length, 0);
    assert.equal(Number(orphanRoadmapNodes.rows[0].count), 0);
    assert.equal(Number(orphanInterviewResponses.rows[0].count), 0);
    assert.equal(Number(orphanInterviewQuestions.rows[0].count), 0);
});

test.after(async () => {
    await closeDatabase();
});
