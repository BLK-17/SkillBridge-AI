import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { jwtSecret } from '../config/env.js';
import { query, closeDatabase } from '../services/db.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createCollegeDrivesRouter } from '../routes/collegeDrives.js';
import { createStudentDrivesRouter } from '../routes/studentDrives.js';
import { evaluateStudentEligibility } from '../services/placementEligibilityService.js';
import { isStageTransitionAllowed } from '../services/placementDriveService.js';
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

function signToken(userId, role) {
    return jwt.sign({ userId, role, email: `${role}@example.invalid`, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('Unit: Eligibility engine enforces CGPA boundaries, branch, backlogs, verified skills (never self-reported), and configurable policy', () => {
    const baseDrive = {
        status: 'open',
        drive_tier: 'tier_1',
        package_lpa: 12,
        min_cgpa: 7.5,
        eligible_branches: ['Computer Science', 'Information Technology'],
        max_active_backlogs: 0,
        required_skills: ['Node.js', 'PostgreSQL'],
        min_skill_confidence: 70,
        application_deadline: new Date(Date.now() + 86400000).toISOString()
    };

    // 1. CGPA boundary: 7.49 fails, 7.50 passes
    const failCgpa = evaluateStudentEligibility({
        drive: baseDrive,
        enrollmentStatus: 'approved',
        profile: { cgpa: 7.49, branch: 'Computer Science', active_backlogs: 0, placement_eligible: true },
        verifiedEvidence: {
            verifiedAssessments: [
                { skill_name: 'Node.js', score: 80, max_score: 100, verification_level: 'server_verified' },
                { skill_name: 'PostgreSQL', score: 85, max_score: 100, verification_level: 'proctored_verified' }
            ]
        }
    });
    assert.equal(failCgpa.eligible, false);
    assert.equal(failCgpa.statusLabel, 'BLOCKED (CGPA)');

    const passCgpa = evaluateStudentEligibility({
        drive: baseDrive,
        enrollmentStatus: 'approved',
        profile: { cgpa: 7.5, branch: 'computer science', active_backlogs: 0, placement_eligible: true },
        verifiedEvidence: {
            verifiedAssessments: [
                { skill_name: 'Node.js', score: 80, max_score: 100, verification_level: 'server_verified' },
                { skill_name: 'PostgreSQL', score: 85, max_score: 100, verification_level: 'proctored_verified' }
            ]
        }
    });
    assert.equal(passCgpa.eligible, true);
    assert.equal(passCgpa.statusLabel, 'ELIGIBLE');

    // 2. Missing academic info
    const missingAcademic = evaluateStudentEligibility({
        drive: baseDrive,
        enrollmentStatus: 'approved',
        profile: { cgpa: null, branch: null, active_backlogs: 0, placement_eligible: true }
    });
    assert.equal(missingAcademic.eligible, false);
    assert.ok(missingAcademic.missingAcademicFields.includes('cgpa'));
    assert.ok(missingAcademic.missingAcademicFields.includes('branch'));

    // 3. Branch restriction
    const badBranch = evaluateStudentEligibility({
        drive: baseDrive,
        enrollmentStatus: 'approved',
        profile: { cgpa: 8.5, branch: 'Mechanical', active_backlogs: 0, placement_eligible: true },
        verifiedEvidence: {
            verifiedAssessments: [
                { skill_name: 'Node.js', score: 90, max_score: 100, verification_level: 'server_verified' },
                { skill_name: 'PostgreSQL', score: 90, max_score: 100, verification_level: 'server_verified' }
            ]
        }
    });
    assert.equal(badBranch.eligible, false);
    assert.equal(badBranch.statusLabel, 'BLOCKED (Branch)');

    // 4. Backlog restriction
    const badBacklogs = evaluateStudentEligibility({
        drive: baseDrive,
        enrollmentStatus: 'approved',
        profile: { cgpa: 8.5, branch: 'Computer Science', active_backlogs: 1, placement_eligible: true },
        verifiedEvidence: {
            verifiedAssessments: [
                { skill_name: 'Node.js', score: 90, max_score: 100, verification_level: 'server_verified' },
                { skill_name: 'PostgreSQL', score: 90, max_score: 100, verification_level: 'server_verified' }
            ]
        }
    });
    assert.equal(badBacklogs.eligible, false);
    assert.equal(badBacklogs.statusLabel, 'BLOCKED (Backlogs)');

    // 5. Self-reported skills and self_reported assessments NEVER satisfy verified confidence
    const selfOnly = evaluateStudentEligibility({
        drive: baseDrive,
        enrollmentStatus: 'approved',
        profile: { cgpa: 9.0, branch: 'Computer Science', active_backlogs: 0, placement_eligible: true },
        selfReportedSkills: [
            { skill_name: 'Node.js', current_level: 100 },
            { skill_name: 'PostgreSQL', current_level: 100 }
        ],
        verifiedEvidence: {
            verifiedAssessments: [
                { skill_name: 'Node.js', score: 99, max_score: 100, verification_level: 'self_reported' },
                { skill_name: 'PostgreSQL', score: 99, max_score: 100, verification_level: 'self_reported' }
            ]
        }
    });
    assert.equal(selfOnly.eligible, false);
    assert.equal(selfOnly.statusLabel, 'BLOCKED (Skill)');
    assert.equal(selfOnly.conditions.skills.actualAvgConfidence, 0);

    // 6. Configurable Dream upgrade policy after Tier-1 acceptance
    const acceptedTier1 = [{ id: 'o1', tier: 'tier_1', status: 'accepted', is_ppo: false, company_name: 'AlphaCorp' }];
    const dreamDrive = { ...baseDrive, drive_tier: 'dream', package_lpa: 22 };
    const blockedDefault = evaluateStudentEligibility({
        drive: dreamDrive,
        enrollmentStatus: 'approved',
        profile: { cgpa: 9.0, branch: 'Computer Science', active_backlogs: 0, placement_eligible: true },
        verifiedEvidence: {
            verifiedAssessments: [
                { skill_name: 'Node.js', score: 90, max_score: 100, verification_level: 'server_verified' },
                { skill_name: 'PostgreSQL', score: 90, max_score: 100, verification_level: 'server_verified' }
            ]
        },
        acceptedOffers: acceptedTier1,
        policy: { block_on_tier1_accept: true, allow_dream_upgrade_after_tier1: false }
    });
    assert.equal(blockedDefault.eligible, false);
    assert.equal(blockedDefault.statusLabel, 'BLOCKED (Offer Policy)');

    const allowedUpgrade = evaluateStudentEligibility({
        drive: dreamDrive,
        enrollmentStatus: 'approved',
        profile: { cgpa: 9.0, branch: 'Computer Science', active_backlogs: 0, placement_eligible: true },
        verifiedEvidence: {
            verifiedAssessments: [
                { skill_name: 'Node.js', score: 90, max_score: 100, verification_level: 'server_verified' },
                { skill_name: 'PostgreSQL', score: 90, max_score: 100, verification_level: 'server_verified' }
            ]
        },
        acceptedOffers: acceptedTier1,
        policy: { block_on_tier1_accept: true, allow_dream_upgrade_after_tier1: true, min_ctc_upgrade_lpa: 18 }
    });
    assert.equal(allowedUpgrade.eligible, true);

    // 7. Stage transition matrix
    assert.equal(isStageTransitionAllowed('applied', 'shortlisted'), true);
    assert.equal(isStageTransitionAllowed('applied', 'ppo_accepted'), false);
    assert.equal(isStageTransitionAllowed('offer_extended', 'ppo_accepted'), true);
    assert.equal(isStageTransitionAllowed('rejected', 'shortlisted'), false);
});

test('Integration: Full Module 1 placement lifecycle, RBAC, cross-college isolation, offer conflicts, concurrency, and LMI sync', async (t) => {
    const fixtures = createTestFixtureContext();
    const collegeA = await fixtures.createCollegeFixture({ label: 'm1-col-a' });
    const collegeB = await fixtures.createCollegeFixture({ label: 'm1-col-b' });
    const student = await fixtures.createStudentFixture({ label: 'm1-student', branch: 'Computer Science' });
    const otherStudent = await fixtures.createStudentFixture({ label: 'm1-other', branch: 'Computer Science' });
    const industry = await fixtures.createIndustryFixture({ label: 'm1-ind' });

    const createdDriveIds = [];
    const skillRows = await fixtures.resolveOrCreateSkills(['Node.js', 'PostgreSQL']);
    const skillNode = skillRows[0];
    const skillPg = skillRows[1] || skillRows[0];

    await query('UPDATE student_profiles SET cgpa = 8.4, active_backlogs = 0, cohort_year = 2026 WHERE user_id = $1', [student.id]);
    await query('UPDATE student_profiles SET cgpa = 8.1, active_backlogs = 0, cohort_year = 2026 WHERE user_id = $1', [otherStudent.id]);

    // Verify College A and enroll both students
    await query(
        `INSERT INTO college_verifications (college_id, verified_by, verification_reference)
         VALUES ($1, 'test-op', 'ref-a') ON CONFLICT (college_id) DO NOTHING`,
        [collegeA.id]
    );
    await query(
        `INSERT INTO college_verifications (college_id, verified_by, verification_reference)
         VALUES ($1, 'test-op', 'ref-b') ON CONFLICT (college_id) DO NOTHING`,
        [collegeB.id]
    );

    const enrollStudent = async (sid) => {
        const inv = (await query(
            `INSERT INTO college_enrollment_invitations (college_id, invited_email, token_hash, expires_at)
             VALUES ($1, $2, $3, NOW() + INTERVAL '1 day') RETURNING id`,
            [collegeA.id, `${sid}@example.invalid`, randomUUID().replaceAll('-', '').padEnd(64, 'a')]
        )).rows[0];
        await query(
            `INSERT INTO college_enrollments (student_id, college_id, invitation_id, status, sharing_consent)
             VALUES ($1, $2, $3, 'approved', TRUE)`,
            [sid, collegeA.id, inv.id]
        );
    };
    await enrollStudent(student.id);
    await enrollStudent(otherStudent.id);

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) {
            req.user = jwt.verify(auth.slice(7), jwtSecret);
        }
        next();
    });
    app.use('/api/college/drives', createCollegeDrivesRouter());
    app.use('/api/student', createStudentDrivesRouter());
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    t.after(async () => {
        await new Promise((resolve) => server.close(resolve));
        if (createdDriveIds.length) {
            await query('DELETE FROM placement_outcomes WHERE metadata->>\'driveId\' = ANY($1::text[])', [createdDriveIds]).catch(() => {});
        }
        await query('DELETE FROM notifications WHERE user_id = ANY($1::uuid[])', [[student.id, otherStudent.id, collegeA.id]]).catch(() => {});
        await query('DELETE FROM college_verifications WHERE college_id = ANY($1::uuid[])', [[collegeA.id, collegeB.id]]).catch(() => {});
        await fixtures.cleanup();
        await closeDatabase();
    });

    const tokColA = signToken(collegeA.id, 'college');
    const tokColB = signToken(collegeB.id, 'college');
    const tokStu = signToken(student.id, 'student');
    const tokOther = signToken(otherStudent.id, 'student');
    const tokInd = signToken(industry.id, 'industry');

    // 1. College A creates Tier-1 drive and Dream drive
    const createDrive = async (body) => {
        const r = await fetch(`${base}/api/college/drives`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokColA}` },
            body: JSON.stringify(body)
        });
        assert.equal(r.status, 201);
        const json = await r.json();
        createdDriveIds.push(json.drive.id);
        return json.drive;
    };
    const tier1Drive = await createDrive({
        companyName: 'Acme Tier1 Corp',
        roleTitle: 'Backend Developer',
        jobDescription: 'Build resilient APIs',
        location: 'Pune',
        employmentType: 'full_time',
        packageLpa: 14,
        minCgpa: 7.5,
        eligibleBranches: ['Computer Science'],
        maxActiveBacklogs: 0,
        minSkillConfidence: 70,
        requiredSkills: [skillNode.name, skillPg.name],
        driveTier: 'tier_1',
        vacancies: 4,
        status: 'open',
        applicationDeadline: new Date(Date.now() + 7 * 86400000).toISOString()
    });
    const dreamDrive = await createDrive({
        companyName: 'Nova Dream Labs',
        roleTitle: 'Platform Engineer',
        packageLpa: 24,
        minCgpa: 7.5,
        eligibleBranches: ['Computer Science'],
        maxActiveBacklogs: 0,
        minSkillConfidence: 70,
        requiredSkills: [skillNode.name],
        driveTier: 'dream',
        status: 'open',
        applicationDeadline: new Date(Date.now() + 7 * 86400000).toISOString()
    });

    // 2. RBAC & Cross-college isolation
    assert.equal((await fetch(`${base}/api/college/drives/${tier1Drive.id}/applicants`, { headers: { Authorization: `Bearer ${tokColB}` } })).status, 404);
    assert.equal((await fetch(`${base}/api/college/drives/${tier1Drive.id}/eligible-students`, { headers: { Authorization: `Bearer ${tokColB}` } })).status, 404);
    assert.equal((await fetch(`${base}/api/college/drives/${tier1Drive.id}`, { headers: { Authorization: `Bearer ${tokStu}` } })).status, 403);
    assert.equal((await fetch(`${base}/api/college/drives/${tier1Drive.id}`, { headers: { Authorization: `Bearer ${tokInd}` } })).status, 403);
    assert.equal((await fetch(`${base}/api/student/drives`, { headers: { Authorization: `Bearer ${tokInd}` } })).status, 403);

    // 3. Student with self_reported skills only is BLOCKED
    await query('INSERT INTO user_skills (user_id, skill_id, current_level, source) VALUES ($1, $2, 95, \'self_reported\') ON CONFLICT DO NOTHING', [student.id, skillNode.id]);
    const blockedRes = await fetch(`${base}/api/student/drives/${tier1Drive.id}/apply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokStu}` }
    });
    assert.equal(blockedRes.status, 403);
    assert.equal((await blockedRes.json()).error.code, 'DRIVE_INELIGIBLE');

    // 4. Add trusted server_verified assessments -> now ELIGIBLE & apply succeeds
    for (const sk of [skillNode, skillPg]) {
        await query(
            `INSERT INTO assessments (user_id, skill_id, name, score, max_score, verification_level, verified_by_service, verified_at, metadata)
             VALUES ($1, $2, $3, 88, 100, 'server_verified', 'practice_assessments_router', NOW(), '{"source":"server_practice_v1"}'::jsonb)`,
            [student.id, sk.id, `${sk.name} Verified Check`]
        );
    }

    const apply1 = await fetch(`${base}/api/student/drives/${tier1Drive.id}/apply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokStu}` }
    });
    assert.equal(apply1.status, 201);
    const apply1Json = await apply1.json();
    assert.equal(apply1Json.registration.status, 'applied');
    assert.equal(apply1Json.eligibility.eligible, true);

    // Duplicate application blocked (409)
    const dupApply = await fetch(`${base}/api/student/drives/${tier1Drive.id}/apply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokStu}` }
    });
    assert.equal(dupApply.status, 409);

    // Apply to Dream drive too (before accepting Tier-1 offer)
    assert.equal((await fetch(`${base}/api/student/drives/${dreamDrive.id}/apply`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokStu}` }
    })).status, 201);

    // 5. Student cannot transition own stage
    assert.equal((await fetch(`${base}/api/college/drives/${tier1Drive.id}/applicants/${student.id}/stage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
        body: JSON.stringify({ stage: 'shortlisted' })
    })).status, 403);

    // 6. TPO transitions stages & invalid transition is rejected
    const badJump = await fetch(`${base}/api/college/drives/${tier1Drive.id}/applicants/${student.id}/stage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokColA}` },
        body: JSON.stringify({ stage: 'ppo_accepted' })
    });
    assert.equal(badJump.status, 409);

    for (const nextStage of ['shortlisted', 'oa', 'technical', 'hr']) {
        const stRes = await fetch(`${base}/api/college/drives/${tier1Drive.id}/applicants/${student.id}/stage`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokColA}` },
            body: JSON.stringify({ stage: nextStage, notes: `Cleared to ${nextStage}` })
        });
        assert.equal(stRes.status, 200);
    }

    // Withdrawal locked past cutoff stage ('oa')
    const withdrawLocked = await fetch(`${base}/api/student/drives/${tier1Drive.id}/withdraw`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokStu}` }
    });
    assert.equal(withdrawLocked.status, 409);

    // 7. Extend both Tier-1 and Dream offers to the same student
    const offer1Res = await fetch(`${base}/api/college/drives/${tier1Drive.id}/offers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokColA}` },
        body: JSON.stringify({ studentId: student.id, tier: 'tier_1', offerType: 'full_time', ctcLpa: 14 })
    });
    assert.equal(offer1Res.status, 201);
    const offer1 = (await offer1Res.json()).offer;

    const offer2Res = await fetch(`${base}/api/college/drives/${dreamDrive.id}/offers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokColA}` },
        body: JSON.stringify({ studentId: student.id, tier: 'dream', offerType: 'full_time', ctcLpa: 24 })
    });
    assert.equal(offer2Res.status, 201);
    const offer2 = (await offer2Res.json()).offer;

    // Other student cannot accept someone else's offer
    const hijackOffer = await fetch(`${base}/api/student/offers/${offer1.id}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokOther}` },
        body: JSON.stringify({ action: 'accept' })
    });
    assert.equal(hijackOffer.status, 404);

    // 8. Concurrent acceptance race test: ONLY ONE Tier-1/Dream offer may be accepted!
    const [raceA, raceB] = await Promise.all([
        fetch(`${base}/api/student/offers/${offer1.id}/respond`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
            body: JSON.stringify({ action: 'accept' })
        }),
        fetch(`${base}/api/student/offers/${offer2.id}/respond`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokStu}` },
            body: JSON.stringify({ action: 'accept' })
        })
    ]);
    const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);

    // 9. Verify DB invariants: tier1_placed = TRUE, exactly 1 accepted offer, LMI placement_outcomes row synced
    const profileAfter = (await query('SELECT tier1_placed FROM student_profiles WHERE user_id = $1', [student.id])).rows[0];
    assert.equal(profileAfter.tier1_placed, true);

    const acceptedCount = (await query(
        "SELECT count(*)::int AS cnt FROM placement_offers WHERE student_id = $1 AND status = 'accepted'",
        [student.id]
    )).rows[0].cnt;
    assert.equal(acceptedCount, 1);

    const lmiRows = (await query(
        "SELECT count(*)::int AS cnt FROM placement_outcomes WHERE student_user_id = $1 AND metadata->>'source' = 'placement_offer'",
        [student.id]
    )).rows[0].cnt;
    assert.equal(lmiRows, 1);

    // 10. Summary KPI endpoint returns live DB counts
    const summaryRes = await fetch(`${base}/api/college/drives/summary`, {
        headers: { Authorization: `Bearer ${tokColA}` }
    });
    assert.equal(summaryRes.status, 200);
    const summary = (await summaryRes.json()).summary;
    assert.equal(summary.totalDrives, 2);
    assert.equal(summary.studentsPlaced, 1);
    assert.equal(summary.totalOffers, 2);
    assert.equal(summary.acceptedOffers, 1);
});
