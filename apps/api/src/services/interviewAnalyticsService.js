import { query as defaultQuery } from './db.js';
import { buildPdfReport } from './reporting/pdfBuilder.js';

export async function getInterviewAnalyticsSummary(userId, dbQuery = defaultQuery) {
    const [sessionsRes, responsesRes] = await Promise.all([
        dbQuery(
            `SELECT id, role, target_role, mode, status, overall_score, created_at, ended_at
             FROM interview_sessions
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT 30`,
            [userId]
        ).catch(() => ({ rows: [] })),
        dbQuery(
            `SELECT ir.session_id, ir.score, ir.strengths, ir.weaknesses, ir.feedback,
                    iq.question_text, iq.topic, ir.created_at
             FROM interview_responses ir
             INNER JOIN interview_sessions s ON s.id = ir.session_id
             LEFT JOIN interview_questions iq ON iq.id = ir.question_id
             WHERE s.user_id = $1
             ORDER BY ir.created_at DESC
             LIMIT 100`,
            [userId]
        ).catch(() => ({ rows: [] }))
    ]);

    const sessions = sessionsRes.rows;
    const responses = responsesRes.rows;
    const completed = sessions.filter((s) => s.status === 'completed');
    const scores = completed
        .map((s) => Number(s.overall_score))
        .filter((n) => Number.isFinite(n));

    const averageScore = scores.length
        ? Math.round(scores.reduce((sum, v) => sum + v, 0) / scores.length)
        : 0;

    const latestScore = scores[0] ?? 0;
    const previousScore = scores[1] ?? latestScore;
    const trendDelta = latestScore - previousScore;

    const modeBreakdown = sessions.reduce(
        (acc, s) => {
            const mode = String(s.mode || 'text').toLowerCase();
            if (mode.includes('voice')) acc.voice += 1;
            else if (mode.includes('video')) acc.video += 1;
            else acc.text += 1;
            return acc;
        },
        { text: 0, voice: 0, video: 0 }
    );

    const strengthCounts = new Map();
    const weaknessCounts = new Map();
    for (const r of responses) {
        const sList = Array.isArray(r.strengths) ? r.strengths : [];
        const wList = Array.isArray(r.weaknesses) ? r.weaknesses : [];
        for (const item of sList) {
            const key = String(item || '').trim();
            if (key) strengthCounts.set(key, (strengthCounts.get(key) || 0) + 1);
        }
        for (const item of wList) {
            const key = String(item || '').trim();
            if (key) weaknessCounts.set(key, (weaknessCounts.get(key) || 0) + 1);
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
            role: s.target_role || s.role || 'General',
            score: Math.round(Number(s.overall_score || 0)),
            mode: s.mode || 'text',
            date: s.ended_at || s.created_at
        }));

    return {
        totalSessions: sessions.length,
        completedSessions: completed.length,
        totalAnswersEvaluated: responses.length,
        averageScore,
        latestScore,
        trendDelta,
        modeBreakdown,
        topStrengths,
        topWeaknesses,
        trendSeries
    };
}

export async function buildInterviewSessionPdfReport(sessionId, userId, dbQuery = defaultQuery) {
    const sessionRes = await dbQuery(
        `SELECT s.*, u.name AS student_name, u.email AS student_email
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
        `SELECT iq.question_order, iq.question_text, iq.topic, ir.answer_text,
                ir.score, ir.feedback, ir.strengths, ir.weaknesses
         FROM interview_questions iq
         LEFT JOIN interview_responses ir ON ir.question_id = iq.id
         WHERE iq.session_id = $1
         ORDER BY iq.question_order ASC, iq.created_at ASC`,
        [sessionId]
    );

    return buildPdfReport({
        title: 'SkillBridge AI Interview Report',
        subtitle: `Target Role: ${session.target_role || session.role || 'Software Engineering'}`,
        generatedAt: new Date().toISOString(),
        metadata: {
            Candidate: session.student_name || '-',
            Mode: session.mode || 'text',
            Status: session.status || 'completed',
            'Overall Score': session.overall_score != null ? `${Math.round(Number(session.overall_score))}%` : 'Pending'
        },
        sections: [
            {
                heading: 'Session Summary',
                description: session.summary || 'Structured transcript and evaluation recorded from SkillBridge mock interview.'
            },
            {
                heading: 'Questions, Transcript & Feedback',
                table: {
                    columns: [
                        { key: 'order', label: '#' },
                        { key: 'question', label: 'Question' },
                        { key: 'answer', label: 'Confirmed Answer' },
                        { key: 'score', label: 'Score' },
                        { key: 'feedback', label: 'Evaluation Feedback' }
                    ],
                    rows: qaRes.rows.map((r, idx) => ({
                        order: r.question_order ?? idx + 1,
                        question: r.question_text || '-',
                        answer: r.answer_text || '(Not answered)',
                        score: r.score != null ? `${Math.round(Number(r.score))}%` : '-',
                        feedback: r.feedback || '-'
                    }))
                }
            }
        ]
    });
}
