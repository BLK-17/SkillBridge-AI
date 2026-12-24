import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { jwtSecret } from '../config/env.js';
import { query, closeDatabase } from '../services/db.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createInterviewEngineRouter } from '../routes/interviewEngine.js';
import { createInterviewAnalyticsRouter } from '../routes/interviewAnalytics.js';
import {
    DEFAULT_RUBRICS,
    SUPPORTED_TARGET_ROLES,
    computeRubricScorecard,
    validateRubricCriteria
} from '../services/interviewRubricService.js';
import { generateOpeningQuestion, generateRubricAnswerEvaluationAndFollowUp } from '../services/interviewQuestionBankService.js';
import { generateRemediationTasksFromInterview } from '../services/interviewRemediationService.js';
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

function signToken(userId, role) {
    return jwt.sign({ userId, role, email: `${role}@example.invalid`, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('Unit: Rubric validation, weighted scoring, judge anchoring, AI-failure fallbacks, and role coverage', async () => {
    // All 11 prompt roles covered
    for (const r of [
        'Frontend Developer', 'Backend Developer', 'Full-Stack Developer', 'MERN Stack Developer',
        'Java Developer', 'Python Developer', 'Data Analyst', 'Data Scientist',
        'AI/ML Engineer', 'DevOps Engineer', 'Software Engineer'
    ]) {
        assert.ok(SUPPORTED_TARGET_ROLES.includes(r), `Missing role ${r}`);
    }

    // Default rubric weights sum strictly to 100
    for (const mode of ['DSA', 'System Design', 'Behavioral']) {
        const validated = validateRubricCriteria(DEFAULT_RUBRICS[mode].criteria);
        const sum = validated.reduce((acc, c) => acc + c.weight, 0);
        assert.equal(Math.round(sum), 100);
    }

    // Invalid rubric rejected
    assert.throws(() => validateRubricCriteria([{ key: 'a', label: 'A', weight: 60 }, { key: 'b', label: 'B', weight: 30 }]));
    assert.throws(() => validateRubricCriteria([{ key: 'a', label: 'A', weight: 50 }, { key: 'a', label: 'Dup', weight: 50 }]));
    assert.throws(() => validateRubricCriteria([{ key: 'a', label: 'A', weight: 0 }, { key: 'b', label: 'B', weight: 100 }]));

    // DSA scoring anchored to isolated Coding Judge (2/4 = 50% correctness)
    const dsaCard = computeRubricScorecard({
        interviewType: 'DSA',
        rubricTemplate: DEFAULT_RUBRICS.DSA,
        source: 'ai',
        rawCriteriaScores: {
            problem_understanding: { score: 80, explanation: 'Clear constraints.' },
            correctness: { score: 100, explanation: 'AI tried to inflate correctness' },
            time_complexity: { score: 70, explanation: 'O(n) stated' },
            space_complexity: { score: 80, explanation: 'O(n) map' },
            code_efficiency: { score: 75, explanation: 'Clean' },
            edge_cases: { score: 40, explanation: 'Missed empty array' }
        },
        codingJudgeResult: { status: 'wrong_answer', verdict: 'wrong_answer', passed_count: 2, total_count: 4 }
    });
    const correctnessItem = dsaCard.criteria.find((c) => c.key === 'correctness');
    assert.equal(correctnessItem.score, 50, 'Judge pass ratio must override inflated AI correctness');
    assert.equal(correctnessItem.anchoredByJudge, true);
    assert.equal(dsaCard.verificationLevel, 'ai_assisted');
    assert.equal(dsaCard.isProctored, false);

    // AI timeout / invalid JSON falls back safely without crashing
    const openFallback = await generateOpeningQuestion({
        mode: 'System Design',
        targetRole: 'Backend Developer',
        generateAI: async () => { throw new Error('Simulated provider timeout'); }
    });
    assert.equal(openFallback.generationSource, 'fallback');
    assert.ok(openFallback.question.length > 20);

    const evalFallback = await generateRubricAnswerEvaluationAndFollowUp({
        mode: 'Behavioral',
        targetRole: 'Software Engineer',
        question: 'Describe a conflict.',
        answerText: 'I listened and we agreed on metrics.',
        rubricTemplate: DEFAULT_RUBRICS.Behavioral,
        askedQuestions: ['Describe a conflict.'],
        needFollowUp: true,
        generateAI: async () => ({ content: 'NOT VALID JSON {{{' })
    });
    assert.equal(evalFallback.source, 'fallback');
    assert.ok(evalFallback.nextQuestion?.question);
    assert.notEqual(evalFallback.nextQuestion.question, 'Describe a conflict.');
});

test('Integration: Full Module 2 DSA/System Design/Behavioral lifecycle, timer, idempotency, remediation dedupe, analytics, PDF, and RBAC', async (t) => {
    const fixtures = createTestFixtureContext();
    const student = await fixtures.createStudentFixture({ label: 'm2-student', branch: 'Computer Science' });
    const otherStudent = await fixtures.createStudentFixture({ label: 'm2-other', branch: 'Computer Science' });
    const admin = (await query(
        `INSERT INTO users (name, email, password_hash, role, is_active)
         VALUES ($1, $2, $3, 'admin', TRUE)
         RETURNING id, email`,
        [`M2 Admin ${randomUUID().slice(0, 6)}`, `m2-admin-${randomUUID().slice(0, 8)}@example.invalid`, 'unused-hash-in-jwt-test']
    )).rows[0];

    const createdSessionIds = [];
    const createdSubmissionIds = [];
    let judgeCallCount = 0;

    const fakeRunOrSubmitCode = async ({ userId, slug, language, code, submit }) => {
        judgeCallCount += 1;
        if (!submit) {
            return { ok: true, mode: 'run', verdict: 'accepted', passed_count: 2, total_count: 2, runtime_ms: 12 };
        }
        const prob = (await query('SELECT id FROM coding_problems WHERE slug = $1 LIMIT 1', [slug])).rows[0];
        const sub = (await query(
            `INSERT INTO coding_submissions (user_id, problem_id, language, code, status, verdict, passed_count, total_count, runtime_ms)
             VALUES ($1, $2, $3, $4, 'accepted', 'accepted', 4, 4, 18)
             RETURNING id, status, verdict, passed_count, total_count, runtime_ms`,
            [userId, prob.id, language, code]
        )).rows[0];
        createdSubmissionIds.push(sub.id);
        return { submission: sub };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) {
            req.user = jwt.verify(auth.slice(7), jwtSecret);
        }
        next();
    });
    app.use('/api/interviews', createInterviewEngineRouter({
        generateAI: async ({ system }) => {
            if (system.includes('opening question')) {
                return { content: JSON.stringify({ question: 'Design a multi-tenant placement notification queue with retries and DLQ.', topic: 'Distributed Systems', difficulty: 'Medium' }) };
            }
            // Deliberately return low tradeoff score (< 60%) to trigger 60-min remediation!
            return {
                content: JSON.stringify({
                    feedback: 'Solid component layout, but architectural tradeoffs need deeper comparison.',
                    strengths: ['Clear queue separation'],
                    weakAreas: ['Architectural tradeoffs'],
                    improvementAdvice: ['Compare Kafka vs Redis Streams vs PostgreSQL queues.'],
                    criteriaScores: {
                        requirement_understanding: { score: 80, explanation: 'Good scope.' },
                        architecture_design: { score: 78, explanation: 'Clear components.' },
                        scalability: { score: 75, explanation: 'Handled fan-out.' },
                        database_api_design: { score: 72, explanation: 'Sound tables.' },
                        architectural_tradeoffs: { score: 40, explanation: 'Missed consistency vs latency tradeoffs.' },
                        communication: { score: 82, explanation: 'Clear walkthrough.' }
                    },
                    nextQuestion: { question: 'How would your queue handle Redis outages without losing placement offers?', topic: 'Fault Tolerance' }
                })
            };
        },
        runOrSubmitCode: fakeRunOrSubmitCode
    }));
    app.use('/api/interview-analytics', createInterviewAnalyticsRouter());
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    t.after(async () => {
        await new Promise((resolve) => server.close(resolve));
        if (createdSubmissionIds.length) {
            await query('DELETE FROM coding_submissions WHERE id = ANY($1::uuid[])', [createdSubmissionIds]).catch(() => {});
        }
        await query('DELETE FROM remediation_tasks WHERE student_id = ANY($1::uuid[])', [[student.id, otherStudent.id]]).catch(() => {});
        await query('DELETE FROM notifications WHERE user_id = ANY($1::uuid[])', [[student.id, otherStudent.id]]).catch(() => {});
        if (createdSessionIds.length) {
            await query('DELETE FROM interview_sessions WHERE id = ANY($1::uuid[])', [createdSessionIds]).catch(() => {});
        }
        if (admin?.id) {
            await query('DELETE FROM users WHERE id = $1', [admin.id]).catch(() => {});
        }
        await fixtures.cleanup();
        await closeDatabase();
    });

    const tokStu = signToken(student.id, 'student');
    const tokOther = signToken(otherStudent.id, 'student');
    const tokAdmin = signToken(admin.id, 'admin');

    // 1. Config & rubric RBAC
    const cfgRes = await fetch(`${base}/api/interviews/config`, { headers: { Authorization: `Bearer ${tokStu}` } });
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.equal(cfg.modes.length, 3);
    assert.ok(cfg.roles.length >= 11);
    assert.ok(cfg.rubrics.length >= 3);

    const sdRubric = cfg.rubrics.find((r) => r.interview_type === 'System Design');
    assert.equal((await fetch(`${base}/api/interviews/rubrics/${sdRubric.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({ criteria: sdRubric.criteria })
    })).status, 403);

    assert.equal((await fetch(`${base}/api/interviews/rubrics/${sdRubric.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokAdmin}` },
        body: JSON.stringify({ criteria: [{ key: 'only', label: 'Only', weight: 50 }] })
    })).status, 422);

    // 2. System Design session lifecycle + remediation trigger + deduplication
    const sdStartRes = await fetch(`${base}/api/interviews/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({ mode: 'System Design', targetRole: 'Backend Developer', difficulty: 'Medium', durationMinutes: 30, questionCount: 2 })
    });
    assert.equal(sdStartRes.status, 201);
    const sdStart = await sdStartRes.json();
    createdSessionIds.push(sdStart.session.id);
    assert.equal(sdStart.session.assessment_verification_level, 'ai_assisted');
    assert.equal(sdStart.session.is_proctored, false);
    assert.ok(sdStart.timer.remainingSeconds > 1700);

    // Cross-student isolation: other student gets 404
    assert.equal((await fetch(`${base}/api/interviews/sessions/${sdStart.session.id}`, {
        headers: { Authorization: `Bearer ${tokOther}` }
    })).status, 404);

    // Answer submission + idempotent replay + conflict detection
    const ansPayload = {
        questionId: sdStart.currentQuestion.id,
        answerText: 'I would use an API gateway, stateless workers, Redis cache, and PostgreSQL durable queue tables.'
    };
    const ans1Res = await fetch(`${base}/api/interviews/sessions/${sdStart.session.id}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify(ansPayload)
    });
    assert.equal(ans1Res.status, 200);
    const ans1 = await ans1Res.json();
    assert.equal(ans1.alreadySaved, false);
    assert.ok(ans1.nextQuestion?.id);

    const replayRes = await fetch(`${base}/api/interviews/sessions/${sdStart.session.id}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify(ansPayload)
    });
    assert.equal(replayRes.status, 200);
    assert.equal((await replayRes.json()).alreadySaved, true);

    const conflictRes = await fetch(`${base}/api/interviews/sessions/${sdStart.session.id}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({ questionId: sdStart.currentQuestion.id, answerText: 'Completely different answer text.' })
    });
    assert.equal(conflictRes.status, 409);

    // Finalize System Design -> creates 60-min remediation task for architectural_tradeoffs (40% < 60%)
    const finRes = await fetch(`${base}/api/interviews/sessions/${sdStart.session.id}/finalize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({})
    });
    assert.equal(finRes.status, 200);
    const fin = await finRes.json();
    assert.equal(fin.report.isProctored, false);
    assert.equal(fin.report.verificationLevel, 'ai_assisted');
    assert.ok(fin.remediation.createdTasks.length >= 1);
    const tradeoffTask = fin.remediation.createdTasks.find((tk) => tk.rubric_criterion === 'architectural_tradeoffs');
    assert.ok(tradeoffTask, 'Expected remediation task for architectural_tradeoffs < 60%');
    assert.equal(tradeoffTask.estimated_minutes, 60);

    // Duplicate remediation prevention on second invocation
    const dedupeCheck = await generateRemediationTasksFromInterview({
        studentId: student.id,
        sessionId: sdStart.session.id,
        interviewType: 'System Design',
        targetRole: 'Backend Developer',
        rubricScorecard: fin.report.rubricBreakdown,
        dbQuery: query
    });
    assert.equal(dedupeCheck.createdTasks.length, 0);
    assert.ok(dedupeCheck.skippedDuplicates.length >= 1);

    // Cross-student cannot update task; owner marks complete
    assert.equal((await fetch(`${base}/api/interviews/remediation-tasks/${tradeoffTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokOther}` },
        body: JSON.stringify({ status: 'completed' })
    })).status, 404);
    const completeTask = await fetch(`${base}/api/interviews/remediation-tasks/${tradeoffTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({ status: 'completed' })
    });
    assert.equal(completeTask.status, 200);
    assert.ok((await completeTask.json()).task.completed_at);

    // 3. DSA session with isolated Coding Judge delegation & server timer expiry check
    const dsaRes = await fetch(`${base}/api/interviews/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({ mode: 'DSA', targetRole: 'Software Engineer', difficulty: 'Easy', durationMinutes: 30, questionCount: 2, preferredLanguage: 'javascript' })
    });
    assert.equal(dsaRes.status, 201);
    const dsaStart = await dsaRes.json();
    createdSessionIds.push(dsaStart.session.id);
    assert.ok(dsaStart.codingProblem?.slug, 'DSA session must link an existing Coding Arena problem');
    // Confirm hidden tests are never returned
    assert.ok((dsaStart.codingProblem.test_cases || []).every((tc) => !tc.hidden));

    const judgeSubmit = await fetch(`${base}/api/interviews/sessions/${dsaStart.session.id}/code/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({ slug: dsaStart.codingProblem.slug, language: 'javascript', code: 'function solution(x){return x;}' })
    });
    assert.equal(judgeSubmit.status, 201);
    assert.equal(judgeCallCount, 1);

    // Force timer expiration on DB -> answer rejected with 409 INTERVIEW_TIME_EXPIRED
    await query("UPDATE interview_sessions SET expires_at = NOW() - INTERVAL '5 seconds' WHERE id = $1", [dsaStart.session.id]);
    const expiredAns = await fetch(`${base}/api/interviews/sessions/${dsaStart.session.id}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({ questionId: dsaStart.currentQuestion.id, answerText: 'Too late submission' })
    });
    assert.equal(expiredAns.status, 409);
    assert.equal((await expiredAns.json()).error.code, 'INTERVIEW_TIME_EXPIRED');

    // Timeout finalize succeeds cleanly
    const timeoutFin = await fetch(`${base}/api/interviews/sessions/${dsaStart.session.id}/finalize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({ reason: 'TIME_LIMIT' })
    });
    assert.equal(timeoutFin.status, 200);
    assert.equal((await timeoutFin.json()).report.timedOut, true);

    // 4. Enriched Analytics & PDF Export
    const analyticsRes = await fetch(`${base}/api/interviews/analytics`, { headers: { Authorization: `Bearer ${tokStu}` } });
    assert.equal(analyticsRes.status, 200);
    const summary = (await analyticsRes.json()).summary;
    assert.equal(summary.completedSessions, 2);
    assert.equal(summary.completionRatePct, 100);
    assert.ok(summary.systemDesignPerformance != null);
    assert.equal(summary.remediationCompletionRatePct, 100);
    assert.ok(summary.rubricCriterionAverages.length > 0);

    const pdfRes = await fetch(`${base}/api/interview-analytics/sessions/${sdStart.session.id}/report`, {
        headers: { Authorization: `Bearer ${tokStu}` }
    });
    assert.equal(pdfRes.status, 200);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(pdfBuf.toString('latin1').startsWith('%PDF-1.4'));
});
