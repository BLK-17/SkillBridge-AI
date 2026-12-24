import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query, pool } from '../services/db.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { facultyRouter } from '../routes/faculty.js';
import { officeHoursRouter } from '../routes/officeHours.js';
import { studentMentoringRouter } from '../routes/studentMentoring.js';
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

function makeToken(userId, email, role) {
    return jwt.sign(
        { userId, email, role },
        process.env.JWT_SECRET || 'dev-secret-change-in-production',
        { expiresIn: '1h' }
    );
}

function fakeAuth(req, _res, next) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) return next();
    try {
        const decoded = jwt.verify(auth.slice(7), process.env.JWT_SECRET || 'dev-secret-change-in-production');
        req.user = decoded;
    } catch {
        return next();
    }
    return next();
}

async function startTestServer() {
    const app = express();
    app.use(express.json());
    app.use('/api/faculty', fakeAuth, facultyRouter);
    app.use('/api/office-hours', fakeAuth, officeHoursRouter);
    app.use('/api/students/me', fakeAuth, studentMentoringRouter);
    app.use(errorHandler);

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    return {
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((resolve) => server.close(resolve))
    };
}

async function reqJson(baseUrl, path, { method = 'GET', token = null, body = undefined } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, data: json };
}

async function createFacultyUser({ prefix, collegeUserId, name, department = 'CSE' }) {
    const email = `${prefix}-${crypto.randomUUID().slice(0, 8)}@faculty.test`;
    const uRes = await query(
        `INSERT INTO users (name, email, password_hash, role, is_active)
         VALUES ($1, $2, 'hash-placeholder', 'faculty', TRUE)
         RETURNING id, email, role`,
        [name, email]
    );
    const user = uRes.rows[0];
    await query(
        `INSERT INTO faculty_profiles (user_id, college_user_id, department, designation, specialization, office_location)
         VALUES ($1, $2, $3, 'Assistant Professor', 'Distributed Systems', 'Block B-204')`,
        [user.id, collegeUserId, department]
    );
    return user;
}

test('Module 4 — Faculty Review, Annotations, Private Feedback Isolation, Remediation & Concurrent Office Hours', async (t) => {
    const runTag = `m4-${crypto.randomUUID().slice(0, 8)}`;
    const fixtures = createTestFixtureContext(query);
    const srv = await startTestServer();
    const extraUserIds = [];

    t.after(async () => {
        await srv.close();
        try {
            if (extraUserIds.length) {
                await query('DELETE FROM notifications WHERE user_id = ANY($1::uuid[])', [extraUserIds]).catch(() => {});
                await query('DELETE FROM audit_log WHERE user_id = ANY($1::uuid[])', [extraUserIds]).catch(() => {});
                await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [extraUserIds]).catch(() => {});
            }
            await fixtures.cleanup();
        } finally {
            await pool.end().catch(() => {});
        }
    });

    // Seed two isolated colleges + students + faculty mentors
    const collegeA = await fixtures.createCollegeFixture({ name: `${runTag} College A` });
    const collegeB = await fixtures.createCollegeFixture({ name: `${runTag} College B` });

    const studentA1 = await fixtures.createStudentFixture({ name: `${runTag} Alice`, branch: 'CSE', targetRole: 'Backend Developer' });
    const studentA2 = await fixtures.createStudentFixture({ name: `${runTag} Bob`, branch: 'CSE', targetRole: 'Full-Stack Developer' });
    const studentB1 = await fixtures.createStudentFixture({ name: `${runTag} Carol`, branch: 'ECE', targetRole: 'Systems Engineer' });

    await query('UPDATE student_profiles SET cohort_year = 2026, cgpa = 8.4 WHERE user_id = $1', [studentA1.id]);
    await query('UPDATE student_profiles SET cohort_year = 2026, cgpa = 7.2 WHERE user_id = $1', [studentA2.id]);
    await query('UPDATE student_profiles SET cohort_year = 2026, cgpa = 9.0 WHERE user_id = $1', [studentB1.id]);

    await query(
        `INSERT INTO college_verifications (college_id, verified_by, verification_reference)
         VALUES ($1, 'test-op', 'm4-ref-a'), ($2, 'test-op', 'm4-ref-b')
         ON CONFLICT (college_id) DO NOTHING`,
        [collegeA.id, collegeB.id]
    );
    const enrollStudent = async (sid, cid) => {
        const inv = (await query(
            `INSERT INTO college_enrollment_invitations (college_id, invited_email, token_hash, expires_at)
             VALUES ($1, $2, $3, NOW() + INTERVAL '1 day') RETURNING id`,
            [cid, `${sid}@example.invalid`, crypto.randomBytes(32).toString('hex')]
        )).rows[0];
        await query(
            `INSERT INTO college_enrollments (student_id, college_id, invitation_id, status, sharing_consent)
             VALUES ($1, $2, $3, 'approved', TRUE)`,
            [sid, cid, inv.id]
        );
    };
    await enrollStudent(studentA1.id, collegeA.id);
    await enrollStudent(studentA2.id, collegeA.id);
    await enrollStudent(studentB1.id, collegeB.id);

    const skills = await fixtures.resolveOrCreateSkills(['PostgreSQL', 'Node.js']);
    await query(
        `INSERT INTO user_skills (user_id, skill_id, current_level, target_level, source, confidence)
         VALUES ($1, $2, 55, 85, 'manual', 55), ($1, $3, 72, 85, 'assessment', 82)`,
        [studentA1.id, skills[0].id, skills[1].id]
    );

    // Seed one resume + one roadmap node + one AI mock interview remediation task
    const resumeRes = await query(
        `INSERT INTO resumes (user_id, title, target_role, current_data, last_ats_score)
         VALUES ($1, 'Backend Resume v1', 'Backend Developer', '{"summary":"Node dev"}'::jsonb, 74)
         RETURNING id`,
        [studentA1.id]
    );
    const resumeId = resumeRes.rows[0].id;

    const rmRes = await query(
        `INSERT INTO roadmaps (user_id, version, status, target_role)
         VALUES ($1, 1, 'active', 'Backend Developer')
         RETURNING id`,
        [studentA1.id]
    );
    const nodeRes = await query(
        `INSERT INTO roadmap_nodes (roadmap_id, skill_id, title, node_type, category, status, progress, priority, estimated_hours)
         VALUES ($1, $2, 'PostgreSQL Connection Pooling', 'skill', 'Backend', 'in-progress', 40, 'high', 2)
         RETURNING id`,
        [rmRes.rows[0].id, skills[0].id]
    );
    const nodeId = nodeRes.rows[0].id;

    await query(
        `INSERT INTO remediation_tasks (student_id, source_type, title, description, priority, estimated_minutes, status, dedupe_key)
         VALUES ($1, 'mock_interview', 'Practice DB Indexing Tradeoffs', 'AI remediation from mock interview.', 'high', 60, 'pending', $2)`,
        [studentA1.id, `ai-${runTag}`]
    );

    const facultyA = await createFacultyUser({ prefix: `${runTag}-fa`, collegeUserId: collegeA.id, name: 'Dr. Mentor A' });
    const facultyA2 = await createFacultyUser({ prefix: `${runTag}-fa2`, collegeUserId: collegeA.id, name: 'Dr. Mentor A2' });
    const facultyB = await createFacultyUser({ prefix: `${runTag}-fb`, collegeUserId: collegeB.id, name: 'Dr. Mentor B' });
    extraUserIds.push(facultyA.id, facultyA2.id, facultyB.id);

    const tokFA = makeToken(facultyA.id, facultyA.email, 'faculty');
    const tokFA2 = makeToken(facultyA2.id, facultyA2.email, 'faculty');
    const tokFB = makeToken(facultyB.id, facultyB.email, 'faculty');
    const tokSA1 = makeToken(studentA1.id, studentA1.email, 'student');
    const tokSA2 = makeToken(studentA2.id, studentA2.email, 'student');
    const tokSB1 = makeToken(studentB1.id, studentB1.email, 'student');

    // 1. Auth & Foundation endpoints preserved
    const unauth = await reqJson(srv.baseUrl, '/api/faculty/dashboard');
    assert.equal(unauth.status, 401);
    const studentOnFac = await reqJson(srv.baseUrl, '/api/faculty/students', { token: tokSA1 });
    assert.equal(studentOnFac.status, 403);
    const facMe = await reqJson(srv.baseUrl, '/api/faculty/me', { token: tokFA });
    assert.equal(facMe.status, 200);
    assert.equal(facMe.data.ok, true);
    const facStatus = await reqJson(srv.baseUrl, '/api/faculty/status', { token: tokFA });
    assert.equal(facStatus.status, 200);
    assert.equal(facStatus.data.foundationReady, true);

    // 2. Dashboard KPIs & College-scoped student list
    const dash = await reqJson(srv.baseUrl, '/api/faculty/dashboard', { token: tokFA });
    assert.equal(dash.status, 200);
    assert.equal(dash.data.kpis.totalAssignedStudents, 2);

    const list = await reqJson(srv.baseUrl, '/api/faculty/students?branch=CSE&sort=cgpa_desc', { token: tokFA });
    assert.equal(list.status, 200);
    assert.equal(list.data.students.length, 2);
    assert.equal(list.data.students[0].id, studentA1.id);

    // Cross-college isolation
    const crossReview = await reqJson(srv.baseUrl, `/api/faculty/students/${studentB1.id}`, { token: tokFA });
    assert.equal(crossReview.status, 403);
    const crossRevB = await reqJson(srv.baseUrl, `/api/faculty/students/${studentA1.id}`, { token: tokFB });
    assert.equal(crossRevB.status, 403);

    // 3. Detailed Student Review includes academic fields + provenance
    const review = await reqJson(srv.baseUrl, `/api/faculty/students/${studentA1.id}`, { token: tokFA });
    assert.equal(review.status, 200);
    assert.equal(review.data.student.cgpa, 8.4);
    assert.equal(review.data.resumes[0].id, resumeId);
    assert.equal(review.data.roadmap.nodes[0].id, nodeId);

    // 4. Inline Annotation CRUD: create, edit-own, block other edit, resolve, reopen
    const pubAnn = await reqJson(srv.baseUrl, '/api/faculty/annotations', {
        method: 'POST',
        token: tokFA,
        body: {
            studentId: studentA1.id,
            targetType: 'resume',
            targetId: resumeId,
            section: 'Experience',
            comment: 'Quantify throughput improvements on PostgreSQL APIs.',
            suggestedCorrection: 'Reduced p95 latency by 38%.',
            severity: 'action_required',
            visibility: 'published'
        }
    });
    assert.equal(pubAnn.status, 201);
    const annId = pubAnn.data.annotation.id;

    const privAnn = await reqJson(srv.baseUrl, '/api/faculty/annotations', {
        method: 'POST',
        token: tokFA,
        body: {
            studentId: studentA1.id,
            targetType: 'project',
            comment: 'CONFIDENTIAL_INTERNAL_ANNOTATION_TOKEN',
            severity: 'info',
            visibility: 'private'
        }
    });
    assert.equal(privAnn.status, 201);

    const otherEdit = await reqJson(srv.baseUrl, `/api/faculty/annotations/${annId}`, {
        method: 'PATCH',
        token: tokFA2,
        body: { comment: 'Unauthorized overwrite attempt' }
    });
    assert.equal(otherEdit.status, 403);

    const ownEdit = await reqJson(srv.baseUrl, `/api/faculty/annotations/${annId}`, {
        method: 'PATCH',
        token: tokFA,
        body: { comment: 'Quantify latency and throughput gains on PostgreSQL APIs.' }
    });
    assert.equal(ownEdit.status, 200);

    const resolved = await reqJson(srv.baseUrl, `/api/faculty/annotations/${annId}/status`, {
        method: 'PATCH',
        token: tokFA,
        body: { status: 'resolved' }
    });
    assert.equal(resolved.status, 200);
    assert.equal(resolved.data.annotation.status, 'resolved');
    assert.equal(resolved.data.annotation.resolved, true);

    const reopened = await reqJson(srv.baseUrl, `/api/faculty/annotations/${annId}/status`, {
        method: 'PATCH',
        token: tokFA,
        body: { status: 'reopened' }
    });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.data.annotation.status, 'reopened');
    assert.equal(reopened.data.annotation.resolved, false);

    // 5. Private vs Published Feedback Leakage Isolation
    const fbRes = await reqJson(srv.baseUrl, `/api/faculty/students/${studentA1.id}/feedback`, {
        method: 'POST',
        token: tokFA,
        body: {
            category: 'technical',
            rating: 4,
            summary: 'Solid Node.js fundamentals; focus on connection pooling.',
            strengths: ['Clean REST routing'],
            weaknesses: ['Missing pg pool limits'],
            recommendations: ['Add pool configuration & load test'],
            priority: 'high',
            visibility: 'published',
            privateNotes: 'SECRET_FACULTY_INTERNAL_NOTE_XYZ'
        }
    });
    assert.equal(fbRes.status, 201);

    const studentFb = await reqJson(srv.baseUrl, '/api/students/me/faculty-feedback', { token: tokSA1 });
    assert.equal(studentFb.status, 200);
    const serialized = JSON.stringify(studentFb.data);
    assert.ok(serialized.includes('Solid Node.js fundamentals'), 'Published feedback visible to student');
    assert.ok(serialized.includes('Quantify latency and throughput gains'), 'Published annotation visible to student');
    assert.ok(!serialized.includes('SECRET_FACULTY_INTERNAL_NOTE_XYZ'), 'private_notes MUST NEVER leak to student');
    assert.ok(!serialized.includes('private_notes'), 'private_notes key MUST NOT be projected to student');
    assert.ok(!serialized.includes('CONFIDENTIAL_INTERNAL_ANNOTATION_TOKEN'), 'private annotation MUST NEVER leak to student');
    assert.equal(studentFb.data.mentors.length, 2);

    // 6. Remediation Task Lifecycle (assign, dedupe, combined action queue, evidence, review)
    const taskRes = await reqJson(srv.baseUrl, '/api/faculty/remediation-tasks', {
        method: 'POST',
        token: tokFA,
        body: {
            studentId: studentA1.id,
            title: 'Re-architect API to use Connection Pooling',
            description: 'Configure pg Pool max/idle timeouts and document benchmark.',
            annotationId: annId,
            targetType: 'project',
            targetId: 'api-core',
            priority: 'high',
            estimatedMinutes: 60
        }
    });
    assert.equal(taskRes.status, 201);
    const taskId = taskRes.data.task.id;

    // Duplicate task rejected (409)
    const dupTask = await reqJson(srv.baseUrl, '/api/faculty/remediation-tasks', {
        method: 'POST',
        token: tokFA,
        body: {
            studentId: studentA1.id,
            title: 'Re-architect API to use Connection Pooling',
            targetType: 'project',
            targetId: 'api-core'
        }
    });
    assert.equal(dupTask.status, 409);

    // Student combined queue includes BOTH faculty & AI mock interview + roadmap node
    const queue = await reqJson(srv.baseUrl, '/api/students/me/action-queue', { token: tokSA1 });
    assert.equal(queue.status, 200);
    assert.equal(queue.data.counts.facultyOpen, 1);
    assert.equal(queue.data.counts.aiOpen, 1);
    assert.ok(queue.data.roadmapRecommendations.length >= 1);

    // Other student cannot submit evidence
    const wrongStudentEv = await reqJson(srv.baseUrl, `/api/students/me/remediation-tasks/${taskId}/evidence`, {
        method: 'POST',
        token: tokSA2,
        body: { evidence: 'Trying to spoof another student task' }
    });
    assert.equal(wrongStudentEv.status, 403);

    // Student submits evidence -> stays in_progress, pending_review (NEVER auto-completed!)
    const evRes = await reqJson(srv.baseUrl, `/api/students/me/remediation-tasks/${taskId}/evidence`, {
        method: 'POST',
        token: tokSA1,
        body: { evidence: 'https://github.com/example/api/pull/42 — added pg.Pool config and benchmark.' }
    });
    assert.equal(evRes.status, 200);
    assert.equal(evRes.data.task.status, 'in_progress');
    assert.equal(evRes.data.task.verification_status, 'pending_review');

    // Faculty requests changes -> stays in_progress
    const reqChanges = await reqJson(srv.baseUrl, `/api/faculty/remediation-tasks/${taskId}/review`, {
        method: 'POST',
        token: tokFA,
        body: { decision: 'changes_requested', facultyFeedback: 'Add idle timeout metrics.' }
    });
    assert.equal(reqChanges.status, 200);
    assert.equal(reqChanges.data.task.status, 'in_progress');
    assert.equal(reqChanges.data.task.verification_status, 'changes_requested');

    // Faculty approves completion -> completed & approved
    const approved = await reqJson(srv.baseUrl, `/api/faculty/remediation-tasks/${taskId}/review`, {
        method: 'POST',
        token: tokFA,
        body: { decision: 'approved', facultyFeedback: 'Benchmarks look great.' }
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.data.task.status, 'completed');
    assert.equal(approved.data.task.verification_status, 'approved');

    // 7. Office Hours Scheduler + Concurrency Double-Booking Protection
    const start1 = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const end1 = new Date(Date.now() + 49 * 3600 * 1000).toISOString();
    const slot1Res = await reqJson(srv.baseUrl, '/api/office-hours/slots', {
        method: 'POST',
        token: tokFA,
        body: { title: '1-on-1 DB Review', startsAt: start1, endsAt: end1, capacity: 1, timezone: 'Asia/Kolkata' }
    });
    assert.equal(slot1Res.status, 201);
    const slot1Id = slot1Res.data.slot.id;

    // Overlapping slot creation blocked (409)
    const overlapRes = await reqJson(srv.baseUrl, '/api/office-hours/slots', {
        method: 'POST',
        token: tokFA,
        body: {
            title: 'Overlap Attempt',
            startsAt: new Date(Date.now() + 48.5 * 3600 * 1000).toISOString(),
            endsAt: new Date(Date.now() + 49.5 * 3600 * 1000).toISOString(),
            capacity: 1
        }
    });
    assert.equal(overlapRes.status, 409);

    // Cross-college student cannot book slot
    const crossBook = await reqJson(srv.baseUrl, '/api/office-hours/bookings', {
        method: 'POST',
        token: tokSB1,
        body: { slotId: slot1Id, topic: 'Cross-college attempt' }
    });
    assert.equal(crossBook.status, 403);

    // Blocked slot cannot be booked
    const startBlocked = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
    const endBlocked = new Date(Date.now() + 73 * 3600 * 1000).toISOString();
    const blockedRes = await reqJson(srv.baseUrl, '/api/office-hours/slots', {
        method: 'POST',
        token: tokFA,
        body: { title: 'Conference Travel', startsAt: startBlocked, endsAt: endBlocked, capacity: 1, isBlocked: true }
    });
    assert.equal(blockedRes.status, 201);
    const bookBlocked = await reqJson(srv.baseUrl, '/api/office-hours/bookings', {
        method: 'POST',
        token: tokSA1,
        body: { slotId: blockedRes.data.slot.id, topic: 'Should fail' }
    });
    assert.equal(bookBlocked.status, 409);

    // Concurrent race: two students attempt to book the SAME capacity=1 slot simultaneously!
    const [raceA, raceB] = await Promise.all([
        reqJson(srv.baseUrl, '/api/office-hours/bookings', {
            method: 'POST',
            token: tokSA1,
            body: { slotId: slot1Id, topic: 'Race A' }
        }),
        reqJson(srv.baseUrl, '/api/office-hours/bookings', {
            method: 'POST',
            token: tokSA2,
            body: { slotId: slot1Id, topic: 'Race B' }
        })
    ]);
    const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409], `Expected strictly [201, 409], got ${JSON.stringify(statuses)}`);

    const winner = raceA.status === 201 ? { tok: tokSA1, booking: raceA.data.booking } : { tok: tokSA2, booking: raceB.data.booking };
    assert.ok(winner.booking.calendar_event_uid, 'Calendar event UID generated');

    const slotCheck = await query('SELECT status, booked_count FROM office_hour_slots WHERE id = $1', [slot1Id]);
    assert.equal(slotCheck.rows[0].status, 'full');
    assert.equal(slotCheck.rows[0].booked_count, 1);

    // Reschedule into a second valid slot
    const start2 = new Date(Date.now() + 96 * 3600 * 1000).toISOString();
    const end2 = new Date(Date.now() + 97 * 3600 * 1000).toISOString();
    const slot2Res = await reqJson(srv.baseUrl, '/api/office-hours/slots', {
        method: 'POST',
        token: tokFA,
        body: { title: 'Reschedule Slot', startsAt: start2, endsAt: end2, capacity: 1 }
    });
    assert.equal(slot2Res.status, 201);
    const slot2Id = slot2Res.data.slot.id;

    const resch = await reqJson(srv.baseUrl, `/api/office-hours/bookings/${winner.booking.id}/reschedule`, {
        method: 'PATCH',
        token: winner.tok,
        body: { newSlotId: slot2Id, reason: 'Exam conflict' }
    });
    assert.equal(resch.status, 200);
    const movedBookingId = resch.data.booking.id;

    // Old slot automatically reopened
    const oldSlotCheck = await query('SELECT status, booked_count FROM office_hour_slots WHERE id = $1', [slot1Id]);
    assert.equal(oldSlotCheck.rows[0].status, 'open');
    assert.equal(oldSlotCheck.rows[0].booked_count, 0);

    // Faculty completes rescheduled session with notes
    const comp = await reqJson(srv.baseUrl, `/api/office-hours/bookings/${movedBookingId}/complete`, {
        method: 'PATCH',
        token: tokFA,
        body: { facultyNotes: 'Reviewed pooling strategy and indexing plan.' }
    });
    assert.equal(comp.status, 200);
    assert.equal(comp.data.booking.status, 'completed');

    // Audit log recorded mutations
    const auditRes = await query(
        `SELECT COUNT(*)::int AS cnt FROM audit_log WHERE user_id = $1 AND entity_type IN ('faculty_feedback', 'mentor_annotation', 'remediation_task', 'office_hour_slot')`,
        [facultyA.id]
    );
    assert.ok(auditRes.rows[0].cnt >= 5, `Expected >= 5 audit entries, got ${auditRes.rows[0].cnt}`);
});
