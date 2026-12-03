import { pool } from './db.js';
import { AppError } from '../middleware/errorHandler.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const bounded = value => Math.max(0, Math.min(100, Number(value) || 0));

export function calculateRoadmapPriority({ gap, demand, jobUrgency, interviewWeakness, evidenceConfidence, priorRoadmapProgress }) {
    // Confidence is stored on a 0-100 scale in roadmap metadata.
    return Math.round(bounded(gap) * 0.35 + bounded(demand) * 0.25 + bounded(jobUrgency) * 0.25
        + (interviewWeakness ? 10 : 0) + (100 - bounded(evidenceConfidence)) * 0.05
        - Math.min(20, bounded(priorRoadmapProgress) * 0.2));
}

export function preserveRoadmapProgress(nodes, savedRows) {
    const byKey = new Map();
    for (const row of savedRows) {
        const key = row.metadata?.roadmapKey || row.title;
        if (!byKey.has(key)) byKey.set(key, row);
    }
    const result = nodes.map(node => {
        const saved = byKey.get(node.key) || byKey.get(node.title);
        const complete = saved?.status === 'completed' || Number(saved?.progress) >= 100;
        return { ...node, isRecommended: complete ? false : node.isRecommended,
            status: complete ? 'completed' : saved?.status === 'in-progress' || node.status === 'in-progress' ? 'in-progress' : 'available',
            progress: complete ? 100 : bounded(saved?.progress), completedAt: complete ? saved?.completed_at || null : null,
            practiceProblems: saved?.metadata?.practiceProblems || node.practiceProblems || [],
            activityUpdatedAt: saved?.activity_at || saved?.updated_at || node.activityUpdatedAt || null };
    });
    const byNode = new Map(result.map(node => [node.key, node]));
    for (const node of result) {
        if (node.status === 'completed') continue;
        const ready = (node.prerequisites || []).every(key => byNode.get(key)?.status === 'completed');
        if (!ready) { node.status = 'locked'; node.isRecommended = false; }
    }
    return result;
}

export async function saveRoadmapPractice(userId, nodeId, input) {
    if (!uuid.test(String(nodeId))) throw new AppError('Invalid roadmap step.', 400, 'INVALID_ROADMAP_STEP');
    const problems = input?.problems;
    if (!Array.isArray(problems) || !problems.length || problems.length > 30
        || new Set(problems.map(problem => problem?.id)).size !== problems.length
        || problems.some(problem => !problem || typeof problem.id !== 'string' || problem.id.length > 160
            || typeof problem.title !== 'string' || problem.title.length > 250 || typeof problem.solved !== 'boolean'
            || problem.exerciseIndex !== undefined && (!Number.isInteger(problem.exerciseIndex) || problem.exerciseIndex < 0 || problem.exerciseIndex > 100))) {
        throw new AppError('Invalid practice activity.', 400, 'INVALID_PRACTICE');
    }
    const safe = problems.map(({ id, title, solved, exerciseIndex, difficulty, phase }) => ({ id, title, solved, exerciseIndex,
        difficulty: ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Medium',
        ...(typeof phase === 'string' ? { phase: phase.slice(0, 100) } : {}) }));
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`roadmap:${userId}`]);
        const node = (await client.query(`SELECT rn.* FROM roadmap_nodes rn JOIN roadmaps r ON r.id=rn.roadmap_id
            WHERE rn.id=$1 AND r.user_id=$2 AND r.status='active' FOR UPDATE OF rn`, [nodeId, userId])).rows[0];
        if (!node) throw new AppError('Roadmap step not found.', 404, 'NOT_FOUND');
        const blocked = await client.query(`SELECT 1 FROM roadmap_edges e JOIN roadmap_nodes p ON p.id=e.source_node_id
            WHERE e.target_node_id=$1 AND p.status<>'completed' LIMIT 1`, [nodeId]);
        if (node.status === 'locked' || blocked.rows.length) throw new AppError('Complete prerequisite steps first.', 409, 'PREREQUISITES_INCOMPLETE');
        if (node.status === 'completed') throw new AppError('Completed practice cannot be rewritten.', 409, 'STEP_COMPLETED');
        // Explicit step completion is separate from self-reported practice checkmarks.
        const progress = Math.min(99, Math.round(safe.filter(problem => problem.solved).length / safe.length * 100));
        const updated = (await client.query(`UPDATE roadmap_nodes SET progress=$2,status='in-progress',
            metadata=jsonb_set(COALESCE(metadata,'{}'::jsonb),'{practiceProblems}',$3::jsonb),activity_at=NOW(),updated_at=NOW()
            WHERE id=$1 RETURNING id,status,progress,metadata`, [nodeId, progress, JSON.stringify(safe)])).rows[0];
        await client.query('COMMIT');
        return { node: updated, source: 'self_reported_practice' };
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
}

export async function changeRoadmapStep(userId, nodeId, action) {
    if (!uuid.test(String(nodeId))) throw new AppError('Invalid roadmap step identifier.', 400, 'INVALID_ROADMAP_STEP');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`roadmap:${userId}`]);
        const found = await client.query(`SELECT rn.* FROM roadmap_nodes rn JOIN roadmaps r ON r.id=rn.roadmap_id
            WHERE rn.id=$1 AND r.user_id=$2 AND r.status='active' FOR UPDATE OF rn`, [nodeId, userId]);
        const node = found.rows[0];
        if (!node) throw new AppError('Roadmap step not found.', 404, 'NOT_FOUND');
        if (node.status !== 'completed') {
            const blocked = await client.query(`SELECT 1 FROM roadmap_edges re JOIN roadmap_nodes prerequisite ON prerequisite.id=re.source_node_id
                WHERE re.roadmap_id=$1 AND re.target_node_id=$2 AND prerequisite.status<>'completed' LIMIT 1`, [node.roadmap_id, nodeId]);
            if (node.status === 'locked' || blocked.rows.length) throw new AppError('Complete the prerequisite steps first.', 409, 'PREREQUISITES_INCOMPLETE');
            Object.assign(node, (await client.query(`UPDATE roadmap_nodes SET status=$2,
                progress=CASE WHEN $2='completed' THEN 100 ELSE progress END,
                completed_at=CASE WHEN $2='completed' THEN COALESCE(completed_at,NOW()) ELSE completed_at END,
                updated_at=NOW(),activity_at=NOW() WHERE id=$1 RETURNING *`, [nodeId, action === 'complete' ? 'completed' : 'in-progress'])).rows[0]);
        }
        const unlocked = node.status === 'completed' ? (await client.query(`UPDATE roadmap_nodes target SET status='available',updated_at=NOW()
            WHERE target.roadmap_id=$1 AND target.status='locked'
            AND EXISTS(SELECT 1 FROM roadmap_edges edge WHERE edge.roadmap_id=$1 AND edge.source_node_id=$2 AND edge.target_node_id=target.id)
            AND NOT EXISTS(SELECT 1 FROM roadmap_edges edge JOIN roadmap_nodes prerequisite ON prerequisite.id=edge.source_node_id
                WHERE edge.roadmap_id=$1 AND edge.target_node_id=target.id AND prerequisite.status<>'completed')
            RETURNING target.id,target.title,target.status,target.progress`, [node.roadmap_id, nodeId])).rows : [];
        await client.query('UPDATE roadmaps SET updated_at=NOW() WHERE id=$1', [node.roadmap_id]);
        await client.query('COMMIT');
        return { success: true, node, unlocked };
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
}
