import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query, closeDatabase } from '../services/db.js';
import { jwtSecret } from '../config/env.js';

const baseUrl = process.env.TEST_API_URL || '';
const cleanupUserIds = [];
const cleanupJobIds = [];

function signAdmin(userId, email) {
    return jwt.sign({ userId, email, role: 'admin', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test.after(async () => {
    for (const jobId of cleanupJobIds) {
        await query('DELETE FROM job_postings WHERE id = $1', [jobId]).catch(() => {});
    }
    for (const userId of cleanupUserIds) {
        await query('DELETE FROM users WHERE id = $1', [userId]).catch(() => {});
    }
    await closeDatabase();
});

test('End-to-End Live PostgreSQL acceptance across all Wave 1 & Wave 2 swarm modules', { skip: !baseUrl }, async () => {
    const suffix = randomUUID().slice(0, 8);
    const password = 'SwarmE2E-Password-2026!';

    const registerUser = async (role) => {
        const res = await fetch(`${baseUrl}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: `Swarm ${role} ${suffix}`,
                email: `swarm-${role}-${suffix}@example.invalid`,
                password,
                role
            })
        });
        assert.equal(res.status, 201, `Failed to register ${role}`);
        const data = await res.json();
        cleanupUserIds.push(data.user.id);
        return data;
    };

    const student = await registerUser('student');
    const college = await registerUser('college');
    const industry = await registerUser('industry');

    // Public self-registration MUST reject admin role
    const adminSignup = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Bad Admin', email: `bad-${suffix}@example.invalid`, password, role: 'admin' })
    });
    assert.equal(adminSignup.status, 400);

    // Seed verified admin directly in PostgreSQL
    const adminId = randomUUID();
    const adminEmail = `swarm-admin-${suffix}@example.invalid`;
    const pwHash = await bcrypt.hash(password, 10);
    await query(
        "INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'admin')",
        [adminId, 'Swarm Super Admin', adminEmail, pwHash]
    );
    cleanupUserIds.push(adminId);
    const adminToken = signAdmin(adminId, adminEmail);

    // 1. AI Engine routes
    const aiHealth = await fetch(`${baseUrl}/ai/engine/health`, {
        headers: { Authorization: `Bearer ${student.token}` }
    });
    assert.equal(aiHealth.status, 200);
    const aiHealthData = await aiHealth.json();
    assert.equal(aiHealthData.ok, true);

    const routePreview = await fetch(`${baseUrl}/ai/engine/route-preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ taskType: 'code' })
    });
    assert.equal(routePreview.status, 200);

    // 2. Reporting (PDF, CSV, XLSX across localized templates)
    for (const [fmt, magic] of [['pdf', '%PDF-1.4'], ['xlsx', 'PK']]) {
        const rep = await fetch(`${baseUrl}/reports/student/career?format=${fmt}&locale=te`, {
            headers: { Authorization: `Bearer ${student.token}` }
        });
        assert.equal(rep.status, 200);
        const buf = Buffer.from(await rep.arrayBuffer());
        assert.ok(buf.toString('latin1').startsWith(magic));
    }

    // 3. Student Career (Goals, Recommendations, Mentor)
    const goalRes = await fetch(`${baseUrl}/students/me/career/goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ title: 'Master PostgreSQL Tuning', category: 'skill', targetSkill: 'PostgreSQL', weeklyHours: 6 })
    });
    assert.equal(goalRes.status, 201);
    const recsRes = await fetch(`${baseUrl}/students/me/career/recommendations`, {
        headers: { Authorization: `Bearer ${student.token}` }
    });
    assert.equal(recsRes.status, 200);
    assert.ok((await recsRes.json()).courses.length > 0);

    // 4. Resume & ATS Studio
    const resumeCreate = await fetch(`${baseUrl}/resumes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({
            title: 'E2E Backend CV',
            templateId: 'modern-teal',
            targetRole: 'Backend Developer',
            data: { fullName: 'Swarm Student', contact: { email: student.user.email }, skills: ['Node.js', 'PostgreSQL', 'Docker'], summary: 'Built scalable Node.js and PostgreSQL services.' }
        })
    });
    assert.equal(resumeCreate.status, 201);
    const resumeId = (await resumeCreate.json()).resume.id;

    const atsRes = await fetch(`${baseUrl}/resumes/${resumeId}/ats-analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ enableAi: false, jobDescription: 'Node.js PostgreSQL Docker REST API' })
    });
    assert.equal(atsRes.status, 200);
    assert.ok((await atsRes.json()).analysis.estimatedAtsScore >= 50);

    const resumePdf = await fetch(`${baseUrl}/resumes/${resumeId}/export?format=pdf`, {
        headers: { Authorization: `Bearer ${student.token}` }
    });
    assert.equal(resumePdf.status, 200);

    // 5. Interview Analytics
    const intAnalytics = await fetch(`${baseUrl}/interview-analytics/summary`, {
        headers: { Authorization: `Bearer ${student.token}` }
    });
    assert.equal(intAnalytics.status, 200);

    // 6. Coding Platform (problems + isolated execution + submission + leaderboard)
    const probRes = await fetch(`${baseUrl}/coding/problems`, {
        headers: { Authorization: `Bearer ${student.token}` }
    });
    assert.equal(probRes.status, 200);
    assert.ok((await probRes.json()).problems.length >= 4);

    const codeSubmit = await fetch(`${baseUrl}/coding/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({
            slug: 'two-sum-indices',
            language: 'javascript',
            code: 'function twoSum(nums, target) { const m = new Map(); for (let i=0;i<nums.length;i++){ if(m.has(target-nums[i])) return [m.get(target-nums[i]),i]; m.set(nums[i],i);} return []; }'
        })
    });
    assert.equal(codeSubmit.status, 201);
    assert.equal((await codeSubmit.json()).status, 'accepted');

    // 7. Job Portal & Recruiter Workflow
    const jobRow = (await query(
        "INSERT INTO job_postings (industry_user_id, title, company_name, employment_type, openings) VALUES ($1, $2, $3, 'Internship', 3) RETURNING id",
        [industry.user.id, `Backend Intern ${suffix}`, 'Swarm Tech']
    )).rows[0];
    cleanupJobIds.push(jobRow.id);

    const applyRes = await fetch(`${baseUrl}/jobs/${jobRow.id}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ status: 'applied' })
    });
    assert.equal(applyRes.status, 201);
    const applicationId = (await applyRes.json()).application.id;

    const recruiterReview = await fetch(`${baseUrl}/jobs/applications/${applicationId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${industry.token}` },
        body: JSON.stringify({ status: 'shortlisted' })
    });
    assert.equal(recruiterReview.status, 200);

    // 8. College Drives & Workforce Analytics
    const driveRes = await fetch(`${baseUrl}/college/drives`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${college.token}` },
        body: JSON.stringify({ companyName: 'Swarm Tech', roleTitle: 'Graduate Engineer', packageLpa: 7.5 })
    });
    assert.equal(driveRes.status, 201);

    const wfRes = await fetch(`${baseUrl}/workforce/analytics`, {
        headers: { Authorization: `Bearer ${industry.token}` }
    });
    assert.equal(wfRes.status, 200);

    // 9. Certificates & Gamification (verified server-graded evidence required; self_reported always blocked)
    const tamperedSelfReported = (await query(
        `INSERT INTO assessments (user_id, name, score, max_score, metadata, verification_level, completed_at)
         VALUES ($1, 'Tampered Self-Reported SQL', 95, 100, $2::jsonb, 'self_reported', NOW())
         RETURNING id`,
        [student.user.id, JSON.stringify({ source: 'server_practice_v1', skill: 'PostgreSQL' })]
    )).rows[0];

    const tamperedCertRes = await fetch(`${baseUrl}/certificates/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ evidenceType: 'assessment', evidenceId: tamperedSelfReported.id, score: 100 })
    });
    assert.equal(tamperedCertRes.status, 403);

    const verifiedAssessment = (await query(
        `INSERT INTO assessments
            (user_id, name, score, max_score, metadata, verification_level, verified_by_service, verified_at, completed_at)
         VALUES ($1, 'Swarm Verified SQL Assessment', 90, 100, $2::jsonb, 'server_verified', 'practice_assessments_router', NOW(), NOW())
         RETURNING id`,
        [student.user.id, JSON.stringify({ source: 'server_practice_v1', skill: 'PostgreSQL' })]
    )).rows[0];

    const forgedCertRes = await fetch(`${baseUrl}/certificates/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ title: 'Forged Credential', skillName: 'PostgreSQL', score: 100 })
    });
    assert.equal(forgedCertRes.status, 400);

    const certRes = await fetch(`${baseUrl}/certificates/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ evidenceType: 'assessment', evidenceId: verifiedAssessment.id, score: 100 })
    });
    assert.equal(certRes.status, 201);
    const cert = (await certRes.json()).certificate;
    assert.equal(Number(cert.score), 90);

    const publicVerify = await fetch(`${baseUrl}/certificates/verify/${cert.verification_code}`);
    assert.equal(publicVerify.status, 200);
    const verifyJson = await publicVerify.json();
    assert.equal(verifyJson.valid, true);
    assert.equal(verifyJson.email, undefined);

    const checkin = await fetch(`${baseUrl}/gamification/check-in`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${student.token}` }
    });
    assert.equal(checkin.status, 200);
    assert.ok((await checkin.json()).profile.xp >= 50);

    // 10. Super Admin, Notifications & Support Tickets
    const ticketRes = await fetch(`${baseUrl}/support/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ subject: 'E2E Verification', description: 'Check support workflow' })
    });
    assert.equal(ticketRes.status, 201);
    const ticketId = (await ticketRes.json()).ticket.id;

    const adminOverview = await fetch(`${baseUrl}/admin/overview`, {
        headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminOverview.status, 200);

    const resolveRes = await fetch(`${baseUrl}/support/tickets/${ticketId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'resolved', adminReply: 'Verified in E2E suite' })
    });
    assert.equal(resolveRes.status, 200);

    const notifRes = await fetch(`${baseUrl}/notifications`, {
        headers: { Authorization: `Bearer ${student.token}` }
    });
    assert.equal(notifRes.status, 200);
    assert.ok((await notifRes.json()).notifications.length >= 1);
});
