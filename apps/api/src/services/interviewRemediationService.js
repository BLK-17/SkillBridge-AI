import { query as defaultQuery } from './db.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';

export const DEFAULT_REMEDIATION_THRESHOLD_PCT = 60;
export const DEFAULT_REMEDIATION_MINUTES = 60;

const CRITERION_SKILL_HINTS = Object.freeze({
    problem_understanding: ['Problem Solving', 'Data Structures', 'Algorithms'],
    correctness: ['Data Structures', 'Algorithms', 'Problem Solving'],
    time_complexity: ['Algorithms', 'Data Structures', 'Problem Solving'],
    space_complexity: ['Data Structures', 'Algorithms'],
    code_efficiency: ['Algorithms', 'Data Structures', 'JavaScript', 'Python'],
    edge_cases: ['Testing', 'Problem Solving', 'Algorithms'],
    requirement_understanding: ['System Design', 'Software Architecture'],
    architecture_design: ['System Design', 'Software Architecture', 'Microservices'],
    scalability: ['System Design', 'Caching', 'Redis', 'Distributed Systems'],
    database_api_design: ['PostgreSQL', 'SQL', 'REST APIs', 'Database Design'],
    architectural_tradeoffs: ['System Design', 'Software Architecture', 'Distributed Systems'],
    communication: ['Communication', 'Technical Communication'],
    relevance: ['Communication', 'Interview Preparation'],
    communication_clarity: ['Communication', 'Technical Communication'],
    structured_response: ['Communication', 'Problem Solving'],
    problem_solving: ['Problem Solving', 'System Design'],
    professionalism: ['Communication', 'Teamwork']
});

const CRITERION_EXERCISES = Object.freeze({
    architectural_tradeoffs: 'Complete a 60-minute tradeoff memo comparing consistency vs availability, caching invalidation, and cost vs latency for your recent design prompt.',
    scalability: 'Run a 60-minute capacity estimation and horizontal scaling drill (load balancer, read replicas, cache-aside, queue backpressure).',
    database_api_design: 'Spend 60 minutes normalizing a relational schema, adding composite indexes, and writing idempotent REST API contracts with pagination.',
    architecture_design: 'Diagram a 60-minute end-to-end architecture identifying single points of failure, retries, circuit breakers, and component boundaries.',
    requirement_understanding: 'Practice 60 minutes of requirements scoping: list functional vs non-functional SLOs, QPS/storage estimates, and constraints before drawing.',
    time_complexity: 'Solve 2 targeted Coding Arena problems in 60 minutes, explicitly deriving best/average/worst-case Big-O runtime and eliminating nested loops.',
    space_complexity: 'Spend 60 minutes refactoring an existing O(n) space solution into an in-place or rolling-array implementation and documenting tradeoffs.',
    code_efficiency: 'Refactor 2 accepted solutions in 60 minutes for modularity, cleaner data-structure selection, and fewer redundant passes.',
    correctness: 'Complete a 60-minute Coding Arena debugging set focusing on off-by-one errors, loop invariants, and dry-running sample traces.',
    edge_cases: 'Spend 60 minutes writing boundary test cases (empty, single element, duplicates, overflow, negative inputs) and re-running the isolated judge.',
    communication_clarity: 'Record or draft 3 two-minute structured answers in 60 minutes, removing filler and leading with your headline takeaway.',
    structured_response: 'Rewrite 3 project stories in 60 minutes using STAR (Situation, Task, Action, Result) with concrete metrics and personal ownership.'
});

function resolvePriority(score, threshold) {
    if (score < 35) return 'critical';
    if (score < 50) return 'high';
    if (score < threshold) return 'medium';
    return 'low';
}

async function resolveSkillAndNode({ studentId, criterionKey, label, dbQuery }) {
    const hints = [...(CRITERION_SKILL_HINTS[criterionKey] || []), label].filter(Boolean);
    let skillRow = null;
    for (const hint of hints) {
        const res = await dbQuery(
            `SELECT id, name FROM skills WHERE LOWER(name) = LOWER($1) OR name ILIKE $2 ORDER BY CASE WHEN LOWER(name) = LOWER($1) THEN 0 ELSE 1 END LIMIT 1`,
            [hint, `%${hint}%`]
        );
        if (res.rows?.[0]) {
            skillRow = res.rows[0];
            break;
        }
    }

    let roadmapNodeId = null;
    if (skillRow) {
        const nodeRes = await dbQuery(
            `SELECT rn.id
             FROM roadmap_nodes rn
             INNER JOIN roadmaps rm ON rm.id = rn.roadmap_id
             WHERE rm.user_id = $1 AND rn.skill_id = $2
             ORDER BY rn.updated_at DESC
             LIMIT 1`,
            [studentId, skillRow.id]
        );
        roadmapNodeId = nodeRes.rows?.[0]?.id || null;
    }

    return { skillId: skillRow?.id || null, skillName: skillRow?.name || null, roadmapNodeId };
}

/**
 * Direct Roadmap Remediation Loop (PDF §2.2).
 * Creates deduplicated 60-minute learning exercises in `remediation_tasks` for any rubric
 * criterion scoring strictly below `thresholdPct` (default 60%).
 * Never marks tasks completed automatically or fabricates learning progress.
 */
export async function generateRemediationTasksFromInterview({
    studentId,
    sessionId,
    interviewType,
    targetRole,
    rubricScorecard,
    thresholdPct = DEFAULT_REMEDIATION_THRESHOLD_PCT,
    dbQuery = defaultQuery
}) {
    const safeThreshold = Math.max(10, Math.min(95, Number(thresholdPct) || DEFAULT_REMEDIATION_THRESHOLD_PCT));
    const criteria = Array.isArray(rubricScorecard?.criteria) ? rubricScorecard.criteria : [];
    const weakCriteria = criteria.filter((c) => Number.isFinite(Number(c.score)) && Number(c.score) < safeThreshold);

    const createdTasks = [];
    const skippedDuplicates = [];

    for (const criterion of weakCriteria.sort((a, b) => Number(a.score) - Number(b.score)).slice(0, 4)) {
        const score = Math.round(Number(criterion.score));
        const dedupeKey = `mock_interview:${String(criterion.key || '').toLowerCase()}`;

        const existingRes = await dbQuery(
            `SELECT id, title, status, estimated_minutes
             FROM remediation_tasks
             WHERE student_id = $1 AND dedupe_key = $2 AND status IN ('pending', 'in_progress')
             LIMIT 1`,
            [studentId, dedupeKey]
        );
        if (existingRes.rows?.length) {
            skippedDuplicates.push({ criterionKey: criterion.key, existingTaskId: existingRes.rows[0].id });
            continue;
        }

        const { skillId, skillName, roadmapNodeId } = await resolveSkillAndNode({
            studentId,
            criterionKey: criterion.key,
            label: criterion.label,
            dbQuery
        });

        const exerciseText = CRITERION_EXERCISES[criterion.key]
            || `Complete a focused 60-minute practice drill on ${criterion.label} tailored to ${targetRole || 'your target role'}, then re-attempt a ${interviewType || 'mock'} interview to verify improvement.`;

        const title = `Improve ${criterion.label} (${interviewType || 'Interview'})`;
        const description = `${exerciseText}\n\nTrigger: scored ${score}% (below ${safeThreshold}% threshold) in ${targetRole || 'target role'} ${interviewType || ''} interview.${skillName ? ` Linked skill: ${skillName}.` : ''}`;
        const priority = resolvePriority(score, safeThreshold);

        const insertedRes = await dbQuery(
            `INSERT INTO remediation_tasks
                (student_id, created_by_id, source_type, source_id, title, description, skill_id,
                 roadmap_node_id, estimated_minutes, due_at, status, priority, rubric_criterion, trigger_score, dedupe_key)
             VALUES ($1, NULL, 'mock_interview', $2, $3, $4, $5, $6, $7, NOW() + INTERVAL '3 days', 'pending', $8, $9, $10, $11)
             ON CONFLICT DO NOTHING
             RETURNING *`,
            [
                studentId,
                String(sessionId),
                title.slice(0, 180),
                description.slice(0, 2000),
                skillId,
                roadmapNodeId,
                DEFAULT_REMEDIATION_MINUTES,
                priority,
                criterion.key,
                score,
                dedupeKey
            ]
        );
        if (insertedRes.rows?.[0]) {
            createdTasks.push(insertedRes.rows[0]);
        } else {
            skippedDuplicates.push({ criterionKey: criterion.key, existingTaskId: null });
        }
    }

    await dbQuery(
        `UPDATE interview_sessions SET remediation_generated_at = NOW(), updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [sessionId, studentId]
    ).catch(() => {});

    return {
        thresholdPct: safeThreshold,
        weakCriteriaCount: weakCriteria.length,
        createdTasks,
        skippedDuplicates
    };
}

export async function listStudentRemediationTasks(studentId, filters = {}, dbQuery = defaultQuery) {
    const params = [studentId];
    const where = ['rt.student_id = $1'];

    const status = String(filters.status || '').trim().toLowerCase();
    if (status && ['pending', 'in_progress', 'completed', 'dismissed'].includes(status)) {
        params.push(status);
        where.push(`rt.status = $${params.length}`);
    }
    const sourceType = String(filters.sourceType || '').trim().toLowerCase();
    if (sourceType && ['mock_interview', 'faculty_review', 'drift_alert', 'manual'].includes(sourceType)) {
        params.push(sourceType);
        where.push(`rt.source_type = $${params.length}`);
    }
    if (filters.sessionId) {
        params.push(String(filters.sessionId));
        where.push(`rt.source_id = $${params.length}`);
    }

    const res = await dbQuery(
        `SELECT rt.*, s.name AS skill_name, rn.title AS roadmap_node_title, rn.status AS roadmap_node_status
         FROM remediation_tasks rt
         LEFT JOIN skills s ON s.id = rt.skill_id
         LEFT JOIN roadmap_nodes rn ON rn.id = rt.roadmap_node_id
         WHERE ${where.join(' AND ')}
         ORDER BY
           CASE rt.status WHEN 'in_progress' THEN 0 WHEN 'pending' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
           CASE rt.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
           rt.created_at DESC
         LIMIT 50`,
        params
    );
    return res.rows;
}

export async function updateStudentRemediationTask({ taskId, studentId, status, dbQuery = defaultQuery }) {
    const normalized = String(status || '').trim().toLowerCase();
    if (!['pending', 'in_progress', 'completed', 'dismissed'].includes(normalized)) {
        throw new ValidationError('Invalid remediation task status.');
    }
    const res = await dbQuery(
        `UPDATE remediation_tasks
         SET status = $3,
             completed_at = CASE WHEN $3 = 'completed' THEN NOW() ELSE NULL END,
             updated_at = NOW()
         WHERE id = $1 AND student_id = $2
         RETURNING *`,
        [taskId, studentId, normalized]
    );
    if (!res.rows?.length) {
        throw new NotFoundError('Remediation task');
    }
    return res.rows[0];
}
