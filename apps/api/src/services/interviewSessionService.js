import { getClient } from './db.js';
import { AppError } from '../middleware/errorHandler.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const actions = new Set(['warn', 'tab_warning', 'terminate']);
const reasons = new Set(['TIME_LIMIT', 'TAB_SWITCH', 'TAB_SWITCH_SECOND_OCCURRENCE', 'EXIT']);

export async function endInterview(userId, body = {}) {
    const { sessionId, action = 'warn', reason = 'EXIT' } = body || {};
    if (typeof sessionId !== 'string' || !uuid.test(sessionId) || !actions.has(action)) {
        throw new AppError('Choose a valid interview session and end action.', 400, 'INVALID_INTERVIEW_ACTION');
    }
    let terminationReason = reasons.has(reason) ? reason : 'EXIT';
    const client = await getClient();
    try {
        await client.query('BEGIN');
        // The answer handler locks this same row: ending and answering cannot overwrite one another.
        const session = (await client.query('SELECT * FROM interview_sessions WHERE id=$1 AND user_id=$2 FOR UPDATE', [sessionId, userId])).rows[0];
        if (!session) throw new AppError('Interview session not found.', 404, 'SESSION_NOT_FOUND');
        if (session.status === 'completed') throw new AppError('The interview is already completed.', 409, 'INTERVIEW_NOT_ACTIVE');
        if (session.status !== 'terminated' && (action === 'warn' || action === 'tab_warning' && Number(session.tab_switch_count) === 0)) {
            const field = action === 'warn' ? 'exit_warning_count' : 'tab_switch_count';
            const updated = (await client.query(`UPDATE interview_sessions SET ${field}=COALESCE(${field},0)+1,updated_at=NOW()
                WHERE id=$1 RETURNING *`, [sessionId])).rows[0];
            await client.query('COMMIT');
            return { sessionId, status: updated.status, warningShown: true,
                exitWarningCount: Number(updated.exit_warning_count), tabSwitchCount: Number(updated.tab_switch_count),
                message: action === 'warn'
                    ? 'Leaving now will terminate this interview. Recorded answers will be saved.'
                    : 'Returning to another tab again will terminate this interview.' };
        }
        if (action === 'tab_warning') terminationReason = 'TAB_SWITCH_SECOND_OCCURRENCE';
        const responses = (await client.query('SELECT score,weak_skills FROM interview_responses WHERE session_id=$1 ORDER BY created_at', [sessionId])).rows;
        const question = (await client.query('SELECT question_text,category,order_index FROM interview_questions WHERE session_id=$1 ORDER BY order_index DESC LIMIT 1', [sessionId])).rows[0] || null;
        const attempted = responses.length;
        const score = attempted ? Math.round(responses.reduce((sum, row) => sum + Math.max(0, Math.min(100, Number(row.score) || 0)), 0) / attempted) : 0;
        const weaknesses = [...new Set(responses.flatMap(row => Array.isArray(row.weak_skills) ? row.weak_skills.filter(item => typeof item === 'string') : []))];
        const summary = attempted
            ? `Interview ended early. ${attempted} of 5 questions were answered. The average recorded practice score is ${score}/100. A complete interview assessment is unavailable.`
            : 'Interview ended before any answers were recorded. There is insufficient evidence to assess performance.';
        let saved = session;
        if (session.status !== 'terminated') {
            saved = (await client.query(`UPDATE interview_sessions SET status='terminated',exit_warning_count=GREATEST(COALESCE(exit_warning_count,0),1),
                tab_switch_count=CASE WHEN $2='TAB_SWITCH_SECOND_OCCURRENCE' THEN GREATEST(COALESCE(tab_switch_count,0),2) ELSE tab_switch_count END,
                termination_reason=$2,overall_score=$3,feedback_summary=$4,weak_skills=$5,ended_at=NOW(),updated_at=NOW() WHERE id=$1 RETURNING *`,
            [sessionId, terminationReason, score, summary, JSON.stringify(weaknesses)])).rows[0];
        }
        await client.query('COMMIT');
        return { sessionId, status: 'terminated', terminated: true, terminationReason: saved.termination_reason,
            reason: saved.termination_reason === 'TIME_LIMIT' ? 'The interview time limit was reached.'
                : saved.termination_reason === 'TAB_SWITCH_SECOND_OCCURRENCE' ? 'Your interview was terminated because the interview tab was left again.'
                : 'The interview ended before completion.',
            questionsAttempted: attempted, questionsRemaining: Math.max(0, 5 - attempted), currentQuestion: question,
            score: Number(saved.overall_score), overallScore: Number(saved.overall_score), aiGenerated: false, generationSource: 'recorded',
            feedbackSummary: saved.feedback_summary, strengths: [], weakAreas: [], technicalSkillsToImprove: saved.weak_skills || [],
            communicationObservations: '', problemSolvingObservations: '', roleReadiness: 'A complete assessment is unavailable.', recommendedPractice: [],
            exitWarningCount: Number(saved.exit_warning_count), tabSwitchCount: Number(saved.tab_switch_count) };
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
}
