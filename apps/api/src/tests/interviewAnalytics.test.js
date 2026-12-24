import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import {
    buildInterviewSessionPdfReport,
    getInterviewAnalyticsSummary
} from '../services/interviewAnalyticsService.js';
import { createInterviewAnalyticsRouter } from '../routes/interviewAnalytics.js';

function signStudent() {
    return jwt.sign({ userId: randomUUID(), role: 'student', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('getInterviewAnalyticsSummary computes trend, average, and type breakdown using schema columns', async () => {
    const summary = await getInterviewAnalyticsSummary(randomUUID(), async (sql) => {
        assert.doesNotMatch(sql, /\b(role|mode|strengths|weaknesses|topic|question_order|answer_text)\b/);
        if (sql.includes('FROM interview_sessions')) {
            assert.match(sql, /target_role/);
            assert.match(sql, /interview_type/);
            return {
                rows: [
                    { id: 's2', target_role: 'Backend Developer', interview_type: 'Technical', difficulty: 'Medium', status: 'completed', overall_score: 86, created_at: '2026-12-18' },
                    { id: 's1', target_role: 'Backend Developer', interview_type: 'Behavioral', difficulty: 'Easy', status: 'completed', overall_score: 74, created_at: '2026-12-17' }
                ]
            };
        }
        assert.match(sql, /ir\.evaluation/);
        assert.match(sql, /ir\.weak_skills/);
        assert.match(sql, /iq\.category/);
        return {
            rows: [
                { evaluation: { strengths: ['Clear structure'], missingConcepts: ['Edge cases'] }, weak_skills: ['SQL'], score: 86 },
                { evaluation: { strengths: ['Clear structure'], missingConcepts: ['SQL depth'] }, weak_skills: [], score: 74 }
            ]
        };
    });

    assert.equal(summary.completedSessions, 2);
    assert.equal(summary.averageScore, 80);
    assert.equal(summary.trendDelta, 12);
    assert.equal(summary.typeBreakdown.Technical, 1);
    assert.equal(summary.typeBreakdown.Behavioral, 1);
    assert.equal(summary.topStrengths[0].label, 'Clear structure');
    assert.ok(summary.topWeaknesses.some((item) => item.label === 'SQL'));
});

test('buildInterviewSessionPdfReport generates a valid %PDF-1.4 report using schema columns', async () => {
    const pdf = await buildInterviewSessionPdfReport(randomUUID(), randomUUID(), async (sql) => {
        assert.doesNotMatch(sql, /\b(question_order|topic|answer_text|ir\.strengths|ir\.weaknesses|session\.mode)\b/);
        if (sql.includes('FROM interview_sessions')) {
            assert.match(sql, /s\.target_role/);
            assert.match(sql, /s\.interview_type/);
            assert.match(sql, /s\.feedback_summary/);
            return {
                rows: [{
                    id: randomUUID(),
                    student_name: 'Aarav',
                    target_role: 'Backend Developer',
                    interview_type: 'Technical',
                    difficulty: 'Medium',
                    status: 'completed',
                    overall_score: 85,
                    feedback_summary: 'Strong architectural reasoning.'
                }]
            };
        }
        assert.match(sql, /iq\.order_index/);
        assert.match(sql, /iq\.category/);
        assert.match(sql, /ir\.response_text/);
        return {
            rows: [{
                order_index: 0,
                category: 'Database · SQL · Medium',
                question_text: 'Explain connection pooling.',
                response_text: 'Connection pooling reuses open PostgreSQL sockets.',
                score: 85,
                feedback: 'Clear and concise.',
                weak_skills: [],
                evaluation: { strengths: ['Concise'], missingConcepts: ['Max pool sizing'] }
            }]
        };
    });

    assert.ok(Buffer.isBuffer(pdf));
    assert.ok(pdf.toString('latin1').startsWith('%PDF-1.4'));
});

test('interviewAnalyticsRouter enforces student role and returns summary + PDF report', async (t) => {
    const sessionId = randomUUID();
    const app = express();
    app.use((req, _res, next) => {
        const header = req.headers.authorization;
        if (header?.startsWith('Bearer ')) req.user = jwt.verify(header.slice(7), jwtSecret);
        next();
    });
    app.use('/api/interview-analytics', createInterviewAnalyticsRouter({
        getInterviewAnalyticsSummary: async () => ({ completedSessions: 1, averageScore: 88, trendSeries: [] }),
        buildInterviewSessionPdfReport: async () => Buffer.from('%PDF-1.4\n%%EOF')
    }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const token = signStudent();
    const res = await fetch(`${base}/api/interview-analytics/summary`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).summary.averageScore, 88);

    const pdf = await fetch(`${base}/api/interview-analytics/sessions/${sessionId}/report`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
});
