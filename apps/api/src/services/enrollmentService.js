import { randomBytes, createHash } from 'node:crypto';
import { query, getClient } from './db.js';
import { AppError } from '../middleware/errorHandler.js';

const fail = (message, status = 400, code = 'ENROLLMENT_ERROR') => { throw new AppError(message, status, code); };
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const hash = value => createHash('sha256').update(value).digest('hex');
async function transaction(action) {
    const client = await getClient();
    try { await client.query('BEGIN'); const result = await action(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK'); if (error.code === '23505') fail('An active enrollment already exists.', 409); throw error; }
    finally { client.release(); }
}
async function verified(client, collegeId) {
    // Lock verification during transitions so operator revocation cannot race approval.
    const result = await client.query(`SELECT v.college_id FROM college_verifications v JOIN users u ON u.id=v.college_id
        WHERE v.college_id=$1 AND v.revoked_at IS NULL AND u.role='college' FOR SHARE OF v`, [collegeId]);
    if (!result.rows.length) fail('Institution verification is required.', 403, 'COLLEGE_NOT_VERIFIED');
}
async function event(client, actor, action, enrollmentId = null, invitationId = null) {
    await client.query('INSERT INTO enrollment_events(actor_id,action,enrollment_id,invitation_id) VALUES($1,$2,$3,$4)', [actor, action, enrollmentId, invitationId]);
}

export async function inviteStudent(collegeId, body) {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Enter a valid student email.');
    const token = randomBytes(32).toString('base64url');
    return transaction(async client => {
        await verified(client, collegeId);
        // One outstanding invite per institution/email; revoke an old secret before issuing another.
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`invite:${collegeId}:${email}`]);
        await client.query('UPDATE college_enrollment_invitations SET revoked_at=NOW() WHERE college_id=$1 AND invited_email=$2 AND used_at IS NULL AND revoked_at IS NULL', [collegeId, email]);
        const invitation = (await client.query(`INSERT INTO college_enrollment_invitations(college_id,invited_email,token_hash,expires_at)
            VALUES($1,$2,$3,NOW()+INTERVAL '48 hours') RETURNING id,invited_email,expires_at`, [collegeId, email, hash(token)])).rows[0];
        await event(client, collegeId, 'INVITATION_CREATED', null, invitation.id);
        return { invitation, token }; // Shown once to the issuing representative; never sent automatically.
    });
}

export async function acceptInvitation(studentId, body) {
    if (typeof body?.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(body.token) || body.consent !== true) fail('A valid invitation and explicit sharing consent are required.');
    return transaction(async client => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`enrollment:${studentId}`]);
        const student = (await client.query("SELECT email FROM users WHERE id=$1 AND role='student'", [studentId])).rows[0];
        if (!student) fail('Student account not found.', 404);
        const invite = (await client.query('SELECT * FROM college_enrollment_invitations WHERE token_hash=$1 FOR UPDATE', [hash(body.token)])).rows[0];
        if (!invite || invite.invited_email !== student.email.toLowerCase()) fail('Invitation not found for this account.', 404);
        if (invite.revoked_at || invite.used_at) fail('Invitation has already been used or revoked.', 409);
        if (new Date(invite.expires_at) <= new Date()) fail('This invitation has expired. Request a new invitation.', 410, 'INVITATION_EXPIRED');
        await verified(client, invite.college_id);
        const enrollment = (await client.query(`INSERT INTO college_enrollments(student_id,college_id,invitation_id,status,sharing_consent)
            VALUES($1,$2,$3,'pending',TRUE) RETURNING *`, [studentId, invite.college_id, invite.id])).rows[0];
        await client.query('UPDATE college_enrollment_invitations SET used_at=NOW() WHERE id=$1', [invite.id]);
        await event(client, studentId, 'STUDENT_ACCEPTED', enrollment.id, invite.id);
        return enrollment;
    });
}

export async function changeEnrollment(actorId, actorRole, enrollmentId, body) {
    if (!uuid(enrollmentId)) fail('Invalid enrollment identifier.');
    const action = body?.action;
    if (actorRole === 'student' ? action !== 'revoke' : !['approve', 'reject', 'revoke'].includes(action)) fail('Choose an allowed enrollment action.');
    return transaction(async client => {
        const enrollment = (await client.query('SELECT * FROM college_enrollments WHERE id=$1 FOR UPDATE', [enrollmentId])).rows[0];
        if (!enrollment || (actorRole === 'student' ? enrollment.student_id !== actorId : enrollment.college_id !== actorId)) fail('Enrollment not found.', 404);
        if (actorRole === 'college' && action !== 'revoke') await verified(client, actorId);
        if (action !== 'revoke' && enrollment.status !== 'pending') fail('Only pending enrollment can be approved or rejected.', 409);
        if (!enrollment.sharing_consent && action === 'approve') fail('The student has withdrawn consent.', 409);
        if (enrollment.status === 'revoked') return enrollment;
        const status = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'revoked';
        const updated = (await client.query(`UPDATE college_enrollments SET status=$2,
            sharing_consent=CASE WHEN $2 IN ('revoked','rejected') THEN FALSE ELSE sharing_consent END,updated_at=NOW() WHERE id=$1 RETURNING *`, [enrollmentId, status])).rows[0];
        await event(client, actorId, `ENROLLMENT_${status.toUpperCase()}`, enrollmentId, enrollment.invitation_id);
        return updated;
    });
}

export async function listEnrollment(userId, role) {
    const account = (await query('SELECT role FROM users WHERE id=$1', [userId])).rows[0];
    if (!account) fail('Account not found.', 404, 'ACCOUNT_NOT_FOUND');
    if (account.role !== role) fail('Your account permissions have changed. Sign in again to continue.', 403, 'ROLE_CHANGED');
    if (role === 'student') return { enrollments: (await query(`SELECT e.*,COALESCE(cp.institution_name,u.name) AS college_name,
        (v.revoked_at IS NULL) AS institution_verified FROM college_enrollments e JOIN users u ON u.id=e.college_id
        LEFT JOIN college_profiles cp ON cp.user_id=e.college_id JOIN college_verifications v ON v.college_id=e.college_id
        WHERE e.student_id=$1 ORDER BY e.created_at DESC LIMIT 100`, [userId])).rows };
    const [verification, enrollments, invitations] = await Promise.all([
        query('SELECT verified_at,revoked_at,verification_reference FROM college_verifications WHERE college_id=$1', [userId]),
        query(`SELECT e.id,e.status,e.sharing_consent,e.created_at,e.updated_at,
            CASE WHEN e.sharing_consent AND e.status IN ('pending','approved') AND v.revoked_at IS NULL THEN u.name END AS student_name,
            CASE WHEN e.sharing_consent AND e.status IN ('pending','approved') AND v.revoked_at IS NULL THEN u.email END AS student_email
            FROM college_enrollments e JOIN users u ON u.id=e.student_id JOIN college_verifications v ON v.college_id=e.college_id
            WHERE e.college_id=$1 ORDER BY e.created_at DESC LIMIT 100`, [userId]),
        query(`SELECT id,invited_email,expires_at,used_at,revoked_at FROM college_enrollment_invitations WHERE college_id=$1 ORDER BY created_at DESC LIMIT 100`, [userId])
    ]);
    const attestation = verification.rows[0] || null;
    const verificationStatus = !attestation ? 'unverified' : attestation.revoked_at ? 'revoked' : attestation.verified_at ? 'verified' : 'unverified';
    return { role: account.role, verificationStatus, permissions: { canInvite: account.role === 'college' && verificationStatus === 'verified' },
        verification: attestation, enrollments: enrollments.rows, invitations: invitations.rows };
}

export async function enrolledStudent(collegeId, enrollmentId) {
    if (!uuid(enrollmentId)) fail('Invalid enrollment identifier.');
    // One SQL snapshot gates every returned student field on current approval, consent and verification.
    const result = await query(`SELECT u.id,u.name,u.email,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('name',s.name,'currentLevel',us.current_level,'targetLevel',us.target_level))
            FROM user_skills us JOIN skills s ON s.id=us.skill_id WHERE us.user_id=u.id),'[]') AS skills,
        COALESCE((SELECT jsonb_agg(a) FROM (SELECT name,score,max_score,completed_at FROM assessments
            WHERE user_id=u.id ORDER BY completed_at DESC LIMIT 20) a),'[]') AS assessments
        FROM college_enrollments e JOIN users u ON u.id=e.student_id JOIN college_verifications v ON v.college_id=e.college_id
        WHERE e.id=$1 AND e.college_id=$2 AND e.status='approved' AND e.sharing_consent=TRUE AND v.revoked_at IS NULL`, [enrollmentId, collegeId]);
    if (!result.rows.length) fail('Approved, consented enrollment not found.', 404);
    return result.rows[0];
}
