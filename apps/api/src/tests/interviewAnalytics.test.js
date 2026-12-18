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

test('getInterviewAnalyticsSummary computes trend, average, and mode breakdown', async () => {
    const summary = await getInterviewAnalyticsSummary(randomUUID(), async (sql) => {
        if (sql.includes('FROM interview_sessions')) {
            return {
                rows: [
                    { id: 's2', target_role: 'Backend Developer', mode: 'voice', status: 'completed', overall_score: 86, created_at: '2026-12-18' },
                    { id: 's1', target_role: 'Backend Developer', mode: 'text', status: 'completed', overall_score: 74, created_at: '2026-12-17' }
                ]
            };
        }
        return {
            rows: [
                { strengths: ['Clear structure'], weaknesses: ['Edge cases'], score: 86 },
                { strengths: ['Clear structure'], weaknesses: ['SQL depth'], score: 74 }
            ]
        };
    });

    assert.equal(summary.completedSessions, 2);
    assert.equal(summary.averageScore, 80);
    assert.equal(summary.trendDelta, 12);
    assert.equal(summary.modeBreakdown.voice, 1);
    assert.equal(summary.topStrengths[0].label, 'Clear structure');
});

test('buildInterviewSessionPdfReport generates a valid %PDF-1.4 transcript & rubric report', async () => {
    const pdf = await buildInterviewSessionPdfReport(randomUUID(), randomUUID(), async (sql) => {
        if (sql.includes('FROM interview_sessions')) {
            return {
                rows: [{
                    id: randomUUID(),
                    student_name: 'Aarav',
                    target_role: 'Backend Developer',
                    mode: 'voice',
                    status: 'completed',
                    overall_score: 85,
                    summary: 'Strong architectural reasoning.'
                }]
            };
        }
        return {
            rows: [{
                question_order: 1,
                question_text: 'Explain connection pooling.',
                answer_text: 'Connection pooling reuses open PostgreSQL sockets.',
                score: 85,
                feedback: 'Clear and concise.'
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
