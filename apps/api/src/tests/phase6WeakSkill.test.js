import assert from 'node:assert/strict';
import test from 'node:test';

import { closeDatabase, query } from '../services/db.js';
import { getStudentSkillEvidence } from '../services/skillEvidenceService.js';
import { getJobSkillMatch, getStudentSkillGraph } from '../services/skillIntelligenceService.js';
import { getStudentCopilotContext } from '../routes/ai.js';
import { refreshAdaptiveRoadmapForStudent } from '../routes/roadmap.js';

let fixture;
let generatedRoadmapId;
let originalRoadmapStatuses = [];

async function loadFixture() {
    const result = await query(`
        SELECT
            u.id AS student_id,
            s.id AS skill_id,
            s.name AS skill_name,
            rn.id AS roadmap_node_id,
            r.id AS roadmap_id,
            jp.id AS job_id
        FROM users u
        INNER JOIN user_skills us ON us.user_id = u.id
        INNER JOIN skills s ON s.id = us.skill_id
        INNER JOIN roadmaps r ON r.user_id = u.id AND r.status = 'active'
        INNER JOIN roadmap_nodes rn ON rn.roadmap_id = r.id AND rn.skill_id = s.id
        INNER JOIN job_posting_skills jps ON jps.skill_id = s.id
        INNER JOIN job_postings jp ON jp.id = jps.job_posting_id
        WHERE u.role = 'student'
        ORDER BY u.email, s.name, jp.id
    `);
    assert.ok(result.rows[0], 'a seeded student skill with job and roadmap mappings is required');
    fixture = result.rows[0];

    const roadmapStatuses = await query(
        'SELECT id, status FROM roadmaps WHERE user_id = $1',
        [fixture.student_id]
    );
    originalRoadmapStatuses = roadmapStatuses.rows;
}

test.before(async () => {
    await loadFixture();
});

test('interview weakness updates evidence, job match, roadmap priority, and copilot context', async () => {
    const beforeEvidence = await getStudentSkillEvidence(fixture.student_id);
    const beforeSkill = beforeEvidence.skills.find(skill => skill.skillId === fixture.skill_id);
    const beforeGraph = await getStudentSkillGraph(fixture.student_id);
    const beforeJobMatch = await getJobSkillMatch(fixture.student_id, fixture.job_id);
    const beforeJobSkill = beforeJobMatch.skills.find(skill => skill.skillId === fixture.skill_id);
    const beforeRoadmap = await query(
        'SELECT priority, (metadata->>\'priorityScore\')::int AS priority_score FROM roadmap_nodes WHERE id = $1',
        [fixture.roadmap_node_id]
    );
    assert.ok(beforeSkill && beforeJobSkill && beforeRoadmap.rows[0], 'baseline state must exist');

    const session = await query(`
        INSERT INTO interview_sessions (
            user_id, target_role, interview_type, status, overall_score,
            feedback_summary, weak_skills, ended_at
        )
        VALUES ($1, 'Phase 6 Test Role', 'Technical', 'completed', 40,
                'Test-only controlled evaluation', $2::jsonb, NOW())
        RETURNING id
    `, [fixture.student_id, JSON.stringify([fixture.skill_name])]);
    const sessionId = session.rows[0].id;
    const question = await query(`
        INSERT INTO interview_questions (session_id, question_text, category, order_index)
        VALUES ($1, 'Test question', 'Technical', 0)
        RETURNING id
    `, [sessionId]);
    await query(`
        INSERT INTO interview_responses (
            session_id, question_id, response_text, feedback, score, weak_skills
        )
        VALUES ($1, $2, 'Test response', 'Explicit weakness in the supported skill.', 40, $3::jsonb)
    `, [sessionId, question.rows[0].id, JSON.stringify([fixture.skill_name])]);

    try {
        const afterEvidence = await getStudentSkillEvidence(fixture.student_id);
        const afterSkill = afterEvidence.skills.find(skill => skill.skillId === fixture.skill_id);
        const afterGraph = await getStudentSkillGraph(fixture.student_id);
        const afterJobMatch = await getJobSkillMatch(fixture.student_id, fixture.job_id);
        const afterJobSkill = afterJobMatch.skills.find(skill => skill.skillId === fixture.skill_id);

        assert.ok(afterSkill.evidenceSources.includes('mock_interview'));
        assert.equal(afterSkill.evidenceCount, beforeSkill.evidenceCount + 1);
        assert.ok(afterSkill.evidence.some(item => item.sourceId === sessionId));
        assert.ok(afterSkill.confidence <= beforeSkill.confidence);
        assert.ok(afterGraph.interviewEvidence.some(item => item.session_id === sessionId));
        const beforeGap = beforeGraph.gaps.find(gap => gap.skillId === fixture.skill_id);
        const afterGap = afterGraph.gaps.find(gap => gap.skillId === fixture.skill_id);
        assert.ok(beforeGap && afterGap);
        assert.equal(afterGap?.gap, beforeGap?.gap);
        assert.ok(afterJobSkill.evidenceSources.includes('mock_interview'));
        assert.ok(
            afterJobSkill.confidence < beforeJobSkill.confidence,
            'job match skill confidence must consume the updated interview evidence'
        );
        assert.equal(new Set(afterEvidence.skills.map(skill => skill.skillId)).size, afterEvidence.skills.length);
        assert.ok(afterSkill.evidenceSources.includes('assessment') || beforeSkill.evidenceSources.includes('assessment'));

        const roadmap = await refreshAdaptiveRoadmapForStudent(fixture.student_id, 'system');
        generatedRoadmapId = roadmap.id;
        const afterRoadmap = await query(
            'SELECT priority, (metadata->>\'priorityScore\')::int AS priority_score FROM roadmap_nodes WHERE roadmap_id = $1 AND skill_id = $2',
            [generatedRoadmapId, fixture.skill_id]
        );
        assert.ok(afterRoadmap.rows[0], 'the affected skill must remain in the regenerated roadmap');
        assert.ok(Number(afterRoadmap.rows[0].priority_score) > Number(beforeRoadmap.rows[0].priority_score));

        const copilotContext = await getStudentCopilotContext(fixture.student_id, fixture.job_id);
        assert.ok(copilotContext.interviews.some(item => item.session_id === sessionId));
        assert.ok(copilotContext.skills.some(skill => (
            skill.skillId === fixture.skill_id && skill.evidenceSources.includes('mock_interview')
        )));

        const persisted = await query(
            'SELECT weak_skills, status FROM interview_sessions WHERE id = $1 AND user_id = $2',
            [sessionId, fixture.student_id]
        );
        assert.deepEqual(persisted.rows[0].weak_skills, [fixture.skill_name]);
        assert.equal(persisted.rows[0].status, 'completed');
        const unauthorized = await query(
            'SELECT id FROM interview_sessions WHERE id = $1 AND user_id <> $2',
            [sessionId, fixture.student_id]
        );
        assert.equal(unauthorized.rows.length, 0);
        console.log('PHASE6_TRANSITION', JSON.stringify({
            skill: fixture.skill_name,
            skillBefore: {
                confidence: beforeSkill.confidence,
                evidenceStrength: beforeSkill.evidenceStrength,
                evidenceCount: beforeSkill.evidenceCount
            },
            skillAfter: {
                confidence: afterSkill.confidence,
                evidenceStrength: afterSkill.evidenceStrength,
                evidenceCount: afterSkill.evidenceCount
            },
            jobBefore: {
                status: beforeJobSkill.status,
                confidence: beforeJobSkill.confidence,
                matchScore: beforeJobMatch.matchScore
            },
            jobAfter: {
                status: afterJobSkill.status,
                confidence: afterJobSkill.confidence,
                matchScore: afterJobMatch.matchScore
            },
            roadmapBefore: beforeRoadmap.rows[0],
            roadmapAfter: afterRoadmap.rows[0]
        }));
    } finally {
        await query('DELETE FROM interview_sessions WHERE id = $1', [sessionId]);
        if (generatedRoadmapId) {
            await query('DELETE FROM roadmaps WHERE id = $1', [generatedRoadmapId]);
        }
        for (const roadmap of originalRoadmapStatuses) {
            await query('UPDATE roadmaps SET status = $2 WHERE id = $1', [roadmap.id, roadmap.status]);
        }
    }
});

test.after(async () => {
    await closeDatabase();
});