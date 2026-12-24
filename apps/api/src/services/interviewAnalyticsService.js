import { query as defaultQuery } from './db.js';
import { buildPdfReport } from './reporting/pdfBuilder.js';

function normalizeLabelList(value) {
    if (!Array.isArray(value)) return [];
    return value
        .map((item) => {
            if (typeof item === 'string') return item.trim();
            if (item && typeof item === 'object') {
                return String(item.skill || item.name || item.title || item.label || '').trim();
            }
            return '';
        })
        .filter(Boolean);
}

function extractStrengths(responseRow) {
    const evaluation = responseRow?.evaluation && typeof responseRow.evaluation === 'object'
        ? responseRow.evaluation
        : null;
    return [...new Set(normalizeLabelList(evaluation?.strengths))];
}

function extractWeaknesses(responseRow) {
    const evaluation = responseRow?.evaluation && typeof responseRow.evaluation === 'object'
        ? responseRow.evaluation
        : null;
    const fromEval = normalizeLabelList(evaluation?.missingConcepts);
    const fromWeakSkills = normalizeLabelList(responseRow?.weak_skills);
    return [...new Set([...fromEval, ...fromWeakSkills])];
}

export async function getInterviewAnalyticsSummary(userId, dbQuery = defaultQuery) {
    const [sessionsRes, responsesRes] = await Promise.all([
        dbQuery(
            `SELECT id, target_role, interview_type, difficulty, duration, status,
                    overall_score, feedback_summary, weak_skills, created_at, ended_at,
                    dsa_score, system_design_score, code_efficiency_score, tradeoff_score,
                    communication_score, rubric_breakdown, assessment_verification_level, is_proctored
             FROM interview_sessions
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT 30`,
            [userId]
        ),
        dbQuery(
            `SELECT ir.session_id, ir.score, ir.feedback, ir.weak_skills, ir.evaluation,
                    ir.rubric_scores, iq.question_text, iq.category, ir.created_at
             FROM interview_responses ir
             INNER JOIN interview_sessions s ON s.id = ir.session_id
             LEFT JOIN interview_questions iq ON iq.id = ir.question_id
             WHERE s.user_id = $1
             ORDER BY ir.created_at DESC
             LIMIT 100`,
            [userId]
        )
    ]);

    const remediationRes = await dbQuery(
        `SELECT status FROM remediation_tasks WHERE student_id = $1 AND source_type = 'mock_interview'`,
        [userId]
    ).catch(() => ({ rows: [] }));

    const sessions = sessionsRes.rows || [];
    const responses = responsesRes.rows || [];
    const completed = sessions.filter((s) => s.status === 'completed');
    const scores = completed
        .filter((s) => s.overall_score != null && Number.isFinite(Number(s.overall_score)))
        .map((s) => Number(s.overall_score));

    const averageScore = scores.length
        ? Math.round(scores.reduce((sum, v) => sum + v, 0) / scores.length)
        : 0;

    const latestScore = scores[0] ?? 0;
    const previousScore = scores[1] ?? latestScore;
    const trendDelta = latestScore - previousScore;

    const avgOf = (rows, getter) => {
        const vals = rows.map(getter).filter((v) => v != null && Number.isFinite(Number(v))).map(Number);
        return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    };

    const dsaSessions = completed.filter((s) => String(s.interview_type || '').toLowerCase().includes('dsa'));
    const sdSessions = completed.filter((s) => String(s.interview_type || '').toLowerCase().includes('system design'));
    const behSessions = completed.filter((s) => {
        const t = String(s.interview_type || '').toLowerCase();
        return t.includes('behavior') || t === 'hr';
    });

    const criterionSums = new Map();
    const criterionCounts = new Map();
    const criterionLabels = new Map();
    for (const s of completed) {
        const items = Array.isArray(s.rubric_breakdown?.criteria) ? s.rubric_breakdown.criteria : [];
        for (const item of items) {
            if (!item || typeof item.key !== 'string' || !Number.isFinite(Number(item.score))) continue;
            criterionSums.set(item.key, (criterionSums.get(item.key) || 0) + Number(item.score));
            criterionCounts.set(item.key, (criterionCounts.get(item.key) || 0) + 1);
            criterionLabels.set(item.key, item.label || item.key);
        }
    }
    const rubricCriterionAverages = [...criterionSums.entries()]
        .map(([key, total]) => ({
            key,
            label: criterionLabels.get(key) || key,
            averageScore: Math.round(total / Math.max(1, criterionCounts.get(key) || 1)),
            samples: criterionCounts.get(key) || 0
        }))
        .sort((a, b) => a.averageScore - b.averageScore);

    const remediationRows = Array.isArray(remediationRes?.rows)
        ? remediationRes.rows.filter((row) => row && ['pending', 'in_progress', 'completed', 'dismissed'].includes(row.status))
        : [];
    const remediationCompleted = remediationRows.filter((r) => r.status === 'completed').length;
    const remediationCompletionRatePct = remediationRows.length
        ? Math.round((remediationCompleted / remediationRows.length) * 100)
        : 0;
    const completionRatePct = sessions.length
        ? Math.round((completed.length / sessions.length) * 100)
        : 0;

    const modeBreakdown = sessions.reduce(
        (acc, s) => {
            const typeLabel = String(s.interview_type || 'General').toLowerCase();
            if (typeLabel.includes('voice')) acc.voice += 1;
            else if (typeLabel.includes('video')) acc.video += 1;
            else acc.text += 1;
            return acc;
        },
        { text: 0, voice: 0, video: 0 }
    );

    const typeBreakdown = sessions.reduce((acc, s) => {
        const key = String(s.interview_type || 'General').trim() || 'General';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
    }, {});

    const strengthCounts = new Map();
    const weaknessCounts = new Map();
    for (const r of responses) {
        for (const key of extractStrengths(r)) {
            strengthCounts.set(key, (strengthCounts.get(key) || 0) + 1);
        }
        for (const key of extractWeaknesses(r)) {
            weaknessCounts.set(key, (weaknessCounts.get(key) || 0) + 1);
        }
    }

    const topStrengths = [...strengthCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([label, count]) => ({ label, count }));
    const topWeaknesses = [...weaknessCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([label, count]) => ({ label, count }));

    const trendSeries = completed
        .slice(0, 10)
        .reverse()
        .map((s, idx) => ({
            label: `Session ${idx + 1}`,
            sessionId: s.id,
            role: s.target_role || 'General',
            score: s.overall_score != null && Number.isFinite(Number(s.overall_score))
                ? Math.round(Number(s.overall_score))
                : 0,
            mode: s.interview_type || 'General',
            difficulty: s.difficulty || null,
            verificationLevel: s.assessment_verification_level || 'ai_assisted',
            isProctored: Boolean(s.is_proctored),
            date: s.ended_at || s.created_at
        }));

    return {
        totalSessions: sessions.length,
        completedSessions: completed.length,
        totalAnswersEvaluated: responses.length,
        averageScore,
        latestScore,
        trendDelta,
        completionRatePct,
        dsaPerformance: avgOf(dsaSessions, (s) => s.dsa_score ?? s.overall_score),
        systemDesignPerformance: avgOf(sdSessions, (s) => s.system_design_score ?? s.overall_score),
        behavioralPerformance: avgOf(behSessions, (s) => s.overall_score),
        codeEfficiencyAvg: avgOf(completed, (s) => s.code_efficiency_score),
        tradeoffAvg: avgOf(completed, (s) => s.tradeoff_score),
        communicationAvg: avgOf(completed, (s) => s.communication_score),
        remediationTasksSummary: {
            total: remediationRows.length,
            completed: remediationCompleted,
            completionRatePct: remediationCompletionRatePct
        },
        remediationCompletionRatePct,
        rubricCriterionAverages,
        modeBreakdown,
        typeBreakdown,
        topStrengths,
        topWeaknesses,
        trendSeries
    };
}

export async function buildInterviewSessionPdfReport(sessionId, userId, dbQuery = defaultQuery) {
    const sessionRes = await dbQuery(
        `SELECT s.id, s.user_id, s.target_role, s.interview_type, s.difficulty, s.duration,
                s.status, s.overall_score, s.feedback_summary, s.weak_skills,
                s.rubric_version, s.rubric_breakdown, s.assessment_verification_level, s.is_proctored,
                s.evaluation_report, s.created_at, s.ended_at,
                u.name AS student_name, u.email AS student_email
         FROM interview_sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.id = $1 AND s.user_id = $2
         LIMIT 1`,
        [sessionId, userId]
    );
    if (!sessionRes.rows.length) {
        return null;
    }
    const session = sessionRes.rows[0];
    const qaRes = await dbQuery(
        `SELECT iq.order_index, iq.question_text, iq.category,
                ir.response_text, ir.score, ir.feedback, ir.weak_skills, ir.evaluation,
                ir.time_complexity, ir.space_complexity
         FROM interview_questions iq
         LEFT JOIN interview_responses ir ON ir.question_id = iq.id
         WHERE iq.session_id = $1
         ORDER BY iq.order_index ASC, iq.created_at ASC`,
        [sessionId]
    );

    const remediationRes = await dbQuery(
        `SELECT title, status, priority, estimated_minutes, trigger_score
         FROM remediation_tasks
         WHERE student_id = $1 AND source_type = 'mock_interview' AND source_id = $2
         ORDER BY created_at ASC`,
        [userId, String(sessionId)]
    ).catch(() => ({ rows: [] }));

    const reportSummary =
        session.feedback_summary ||
        (typeof session.evaluation_report?.summary === 'string' ? session.evaluation_report.summary : '') ||
        'Structured transcript and evaluation recorded from SkillBridge mock interview.';

    const sections = [
        {
            heading: 'Session Summary & Verification Notice',
            description: `${reportSummary} | Assessment Type: ${session.is_proctored ? 'Proctored Verified' : 'AI-Assisted Practice (Not Formally Proctored)'}.`
        }
    ];

    const rubricCriteria = Array.isArray(session.rubric_breakdown?.criteria)
        ? session.rubric_breakdown.criteria
        : [];
    if (rubricCriteria.length > 0) {
        sections.push({
            heading: `Weighted Rubric Scorecard (${session.rubric_version || 'v2'})`,
            table: {
                columns: [
                    { key: 'criterion', label: 'Criterion' },
                    { key: 'weight', label: 'Weight' },
                    { key: 'score', label: 'Score' },
                    { key: 'weighted', label: 'Weighted Pts' },
                    { key: 'notes', label: 'Evaluation Notes' }
                ],
                rows: rubricCriteria.map((c) => ({
                    criterion: c.label || c.key,
                    weight: `${c.weight}%`,
                    score: `${Math.round(Number(c.score || 0))}%`,
                    weighted: String(c.weightedContribution ?? '-'),
                    notes: c.explanation || '-'
                }))
            }
        });
    }

    sections.push({
        heading: 'Questions, Transcript & Feedback',
        table: {
            columns: [
                { key: 'order', label: '#' },
                { key: 'category', label: 'Category' },
                { key: 'question', label: 'Question' },
                { key: 'answer', label: 'Confirmed Answer' },
                { key: 'score', label: 'Score' },
                { key: 'feedback', label: 'Evaluation Feedback' }
            ],
            rows: qaRes.rows.map((r, idx) => {
                const weaknesses = extractWeaknesses(r);
                const feedbackParts = [r.feedback || ''];
                if (r.time_complexity || r.space_complexity) {
                    feedbackParts.push(`Complexity: Time ${r.time_complexity || '-'}, Space ${r.space_complexity || '-'}`);
                }
                if (weaknesses.length) {
                    feedbackParts.push(`Focus areas: ${weaknesses.slice(0, 3).join(', ')}`);
                }
                return {
                    order: r.order_index != null ? Number(r.order_index) + 1 : idx + 1,
                    category: r.category || '-',
                    question: r.question_text || '-',
                    answer: r.response_text || '(Not answered)',
                    score: r.score != null && Number.isFinite(Number(r.score))
                        ? `${Math.round(Number(r.score))}%`
                        : '-',
                    feedback: feedbackParts.filter(Boolean).join(' | ') || '-'
                };
            })
        }
    });

    const remRows = Array.isArray(remediationRes?.rows)
        ? remediationRes.rows.filter((t) => t && t.title)
        : [];
    if (remRows.length > 0) {
        sections.push({
            heading: 'Assigned Roadmap Remediation Tasks',
            table: {
                columns: [
                    { key: 'title', label: 'Task' },
                    { key: 'priority', label: 'Priority' },
                    { key: 'minutes', label: 'Est. Time' },
                    { key: 'trigger', label: 'Trigger Score' },
                    { key: 'status', label: 'Status' }
                ],
                rows: remRows.map((t) => ({
                    title: t.title,
                    priority: t.priority || 'medium',
                    minutes: `${t.estimated_minutes || 60} min`,
                    trigger: t.trigger_score != null ? `${Math.round(Number(t.trigger_score))}%` : '-',
                    status: t.status || 'pending'
                }))
            }
        });
    }

    return buildPdfReport({
        title: 'SkillBridge AI Interview Report',
        subtitle: `Target Role: ${session.target_role || 'Software Engineering'}`,
        generatedAt: new Date().toISOString(),
        metadata: {
            Candidate: session.student_name || '-',
            'Interview Type': session.interview_type || 'General',
            Difficulty: session.difficulty || '-',
            Status: session.status || 'completed',
            Verification: session.is_proctored ? 'Proctored Verified' : 'AI-Assisted Practice',
            'Overall Score': session.overall_score != null && Number.isFinite(Number(session.overall_score))
                ? `${Math.round(Number(session.overall_score))}%`
                : 'Pending'
        },
        sections
    });
}
