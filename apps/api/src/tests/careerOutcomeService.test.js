import assert from 'node:assert/strict';
import test from 'node:test';
import { closeDatabase, query } from '../services/db.js';
import { getCareerOutcomeSummary } from '../services/careerOutcomeService.js';

let studentId;

test.before(async () => {
    const result = await query(`
        SELECT u.id
        FROM users u
        INNER JOIN student_profiles sp ON sp.user_id = u.id
        ORDER BY u.email
        LIMIT 1
    `);
    studentId = result.rows[0]?.id;
    assert.ok(studentId, 'seeded student is required');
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
    const other = await query(`SELECT id FROM users WHERE role = 'student' AND id <> $1 LIMIT 1`, [studentId]);
    if (other.rows[0]) {
        const passport = await getCareerOutcomeSummary(studentId);
        assert.notEqual(passport.student.id, other.rows[0].id);
    }
});

test.after(async () => {
    await closeDatabase();
});
