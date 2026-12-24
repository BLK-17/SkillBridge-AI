import { randomBytes } from 'node:crypto';
import { query as defaultQuery } from './db.js';
import { buildPdfReport } from './reporting/pdfBuilder.js';
import { AppError } from '../middleware/errorHandler.js';
import { isAssessmentServerVerified, resolveEffectiveVerificationLevel } from './assessmentVerification.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_PASSING_SCORE = 60;
const ALLOWED_EVIDENCE_TYPES = new Set([
    'assessment',
    'coding_submission',
    'project_review',
    'interview_session'
]);

function httpError(message, statusCode, code = 'CERTIFICATE_ERROR') {
    const resolvedCode = code !== 'CERTIFICATE_ERROR'
        ? code
        : statusCode === 400
            ? 'VALIDATION_ERROR'
            : statusCode === 403
                ? 'CERTIFICATE_INELIGIBLE'
                : statusCode === 404
                    ? 'NOT_FOUND'
                    : statusCode === 409
                        ? 'CERTIFICATE_EXISTS'
                        : 'CERTIFICATE_ERROR';
    return new AppError(message, statusCode, resolvedCode);
}

export function generateVerificationCode() {
    return `SB-CERT-${randomBytes(4).toString('hex').toUpperCase()}`;
}

async function resolveVerifiedEvidence({ userId, evidenceType, evidenceId, dbQuery }) {
    if (!ALLOWED_EVIDENCE_TYPES.has(evidenceType)) {
        throw httpError(
            'A verified evidenceType is required: assessment, coding_submission, project_review, or interview_session.',
            400
        );
    }
    if (typeof evidenceId !== 'string' || !UUID_RE.test(evidenceId)) {
        throw httpError('A valid UUID evidenceId referencing a completed record is required.', 400);
    }

    if (evidenceType === 'assessment') {
        const res = await dbQuery(
            `SELECT a.id, a.name, a.score, a.max_score, a.metadata, a.verification_level,
                    a.verified_by_service, a.completed_at, s.name AS skill_name
             FROM assessments a
             LEFT JOIN skills s ON s.id = a.skill_id
             WHERE a.id = $1 AND a.user_id = $2
             LIMIT 1`,
            [evidenceId, userId]
        );
        const row = res.rows[0];
        if (!row) throw httpError('Assessment record not found for this account.', 404);
        if (!isAssessmentServerVerified(row)) {
            throw httpError('Self-reported assessments are not eligible for verified certificates.', 403);
        }
        const maxScore = Number(row.max_score);
        const rawScore = Number(row.score);
        if (!Number.isFinite(maxScore) || maxScore <= 0 || !Number.isFinite(rawScore)) {
            throw httpError('Assessment does not have a valid server-graded score.', 403);
        }
        const pct = Math.max(0, Math.min(100, Math.round((rawScore / maxScore) * 100)));
        if (pct < MIN_PASSING_SCORE) {
            throw httpError(`Assessment score (${pct}%) does not meet the ${MIN_PASSING_SCORE}% passing requirement.`, 403);
        }
        return {
            title: `${String(row.name || 'Verified Assessment').trim()} Credential`.slice(0, 180),
            skillName: String(row.skill_name || row.metadata?.skill || '').trim().slice(0, 100) || null,
            score: pct,
            verifiedSource: row.verified_by_service || 'server_practice_v1',
            verificationLevel: resolveEffectiveVerificationLevel(row),
            completedAt: row.completed_at
        };
    }

    if (evidenceType === 'coding_submission') {
        const res = await dbQuery(
            `SELECT cs.id, cs.status, cs.passed_count, cs.total_count, cs.language, cs.created_at,
                    cp.title AS problem_title, cp.category AS problem_category
             FROM coding_submissions cs
             INNER JOIN coding_problems cp ON cp.id = cs.problem_id
             WHERE cs.id = $1 AND cs.user_id = $2
             LIMIT 1`,
            [evidenceId, userId]
        );
        const row = res.rows[0];
        if (!row) throw httpError('Coding submission not found for this account.', 404);
        if (row.status !== 'accepted') {
            throw httpError('Only accepted coding submissions qualify for a verified certificate.', 403);
        }
        const total = Number(row.total_count);
        const passed = Number(row.passed_count);
        const pct = Number.isFinite(total) && total > 0 && Number.isFinite(passed)
            ? Math.max(0, Math.min(100, Math.round((passed / total) * 100)))
            : 100;
        return {
            title: `Coding Verification: ${String(row.problem_title || 'Challenge').trim()}`.slice(0, 180),
            skillName: String(row.language || row.problem_category || '').trim().slice(0, 100) || null,
            score: pct,
            verifiedSource: 'coding_judge_accepted',
            completedAt: row.created_at
        };
    }

    if (evidenceType === 'project_review') {
        const res = await dbQuery(
            `SELECT pr.id, pr.project_id, pr.decision, pr.reviewed_at,
                    AVG(prs.score) AS avg_skill_score,
                    MAX(s.name) AS primary_skill
             FROM project_reviews pr
             LEFT JOIN project_review_skills prs ON prs.review_id = pr.id
             LEFT JOIN skills s ON s.id = prs.skill_id
             WHERE pr.id = $1 AND pr.student_id = $2
             GROUP BY pr.id
             LIMIT 1`,
            [evidenceId, userId]
        );
        const row = res.rows[0];
        if (!row) throw httpError('Project review record not found for this account.', 404);
        if (row.decision !== 'approved') {
            throw httpError('Only faculty-approved project reviews qualify for a verified certificate.', 403);
        }
        const avg = row.avg_skill_score != null && Number.isFinite(Number(row.avg_skill_score))
            ? Math.max(0, Math.min(100, Math.round(Number(row.avg_skill_score))))
            : null;
        return {
            title: `Approved Project: ${String(row.project_id || 'Capstone Project').trim()}`.slice(0, 180),
            skillName: row.primary_skill ? String(row.primary_skill).trim().slice(0, 100) : null,
            score: avg,
            verifiedSource: 'project_review_approved',
            completedAt: row.reviewed_at
        };
    }

    const res = await dbQuery(
        `SELECT id, target_role, interview_type, status, overall_score, ended_at, created_at
         FROM interview_sessions
         WHERE id = $1 AND user_id = $2
         LIMIT 1`,
        [evidenceId, userId]
    );
    const row = res.rows[0];
    if (!row) throw httpError('Mock interview session not found for this account.', 404);
    if (row.status !== 'completed') {
        throw httpError('Only completed mock interview sessions qualify for a verified certificate.', 403);
    }
    const pct = row.overall_score != null && Number.isFinite(Number(row.overall_score))
        ? Math.max(0, Math.min(100, Math.round(Number(row.overall_score))))
        : 0;
    if (pct < MIN_PASSING_SCORE) {
        throw httpError(`Interview score (${pct}%) does not meet the ${MIN_PASSING_SCORE}% passing requirement.`, 403);
    }
    return {
        title: `Mock Interview (${String(row.interview_type || 'General').trim()}): ${String(row.target_role || 'Readiness').trim()}`.slice(0, 180),
        skillName: String(row.target_role || '').trim().slice(0, 100) || null,
        score: pct,
        verifiedSource: 'mock_interview_completed',
        completedAt: row.ended_at || row.created_at
    };
}

export async function listEligibleCertificateSources(userId, dbQuery = defaultQuery) {
    const [assessmentsRes, codingRes, reviewsRes, interviewsRes, existingRes] = await Promise.all([
        dbQuery(
            `SELECT a.id, a.name, a.score, a.max_score, a.verification_level, a.completed_at, s.name AS skill_name
             FROM assessments a
             LEFT JOIN skills s ON s.id = a.skill_id
             WHERE a.user_id = $1
               AND a.verification_level IN ('server_verified', 'proctored_verified')
               AND a.max_score > 0
               AND (a.score / a.max_score) * 100 >= $2
             ORDER BY a.completed_at DESC
             LIMIT 25`,
            [userId, MIN_PASSING_SCORE]
        ),
        dbQuery(
            `SELECT cs.id, cp.title, cs.language, cs.passed_count, cs.total_count, cs.created_at
             FROM coding_submissions cs
             INNER JOIN coding_problems cp ON cp.id = cs.problem_id
             WHERE cs.user_id = $1 AND cs.status = 'accepted'
             ORDER BY cs.created_at DESC
             LIMIT 25`,
            [userId]
        ),
        dbQuery(
            `SELECT pr.id, pr.project_id, pr.reviewed_at, AVG(prs.score) AS avg_skill_score, MAX(s.name) AS primary_skill
             FROM project_reviews pr
             LEFT JOIN project_review_skills prs ON prs.review_id = pr.id
             LEFT JOIN skills s ON s.id = prs.skill_id
             WHERE pr.student_id = $1 AND pr.decision = 'approved'
             GROUP BY pr.id
             ORDER BY pr.reviewed_at DESC
             LIMIT 25`,
            [userId]
        ),
        dbQuery(
            `SELECT id, target_role, interview_type, overall_score, ended_at, created_at
             FROM interview_sessions
             WHERE user_id = $1 AND status = 'completed' AND overall_score >= $2
             ORDER BY COALESCE(ended_at, created_at) DESC
             LIMIT 25`,
            [userId, MIN_PASSING_SCORE]
        ),
        dbQuery(
            `SELECT metadata->>'evidenceType' AS evidence_type, metadata->>'evidenceId' AS evidence_id
             FROM digital_certificates
             WHERE user_id = $1 AND status = 'active'`,
            [userId]
        )
    ]);

    const issuedKeys = new Set(
        (existingRes.rows || [])
            .filter((r) => r.evidence_type && r.evidence_id)
            .map((r) => `${r.evidence_type}:${r.evidence_id}`)
    );

    const items = [
        ...(assessmentsRes.rows || []).map((r) => ({
            evidenceType: 'assessment',
            evidenceId: r.id,
            title: `${r.name} Credential`,
            skillName: r.skill_name || null,
            score: Math.round((Number(r.score) / Number(r.max_score)) * 100),
            completedAt: r.completed_at,
            alreadyIssued: issuedKeys.has(`assessment:${r.id}`)
        })),
        ...(codingRes.rows || []).map((r) => ({
            evidenceType: 'coding_submission',
            evidenceId: r.id,
            title: `Coding Verification: ${r.title}`,
            skillName: r.language || null,
            score: Number(r.total_count) > 0 ? Math.round((Number(r.passed_count) / Number(r.total_count)) * 100) : 100,
            completedAt: r.created_at,
            alreadyIssued: issuedKeys.has(`coding_submission:${r.id}`)
        })),
        ...(reviewsRes.rows || []).map((r) => ({
            evidenceType: 'project_review',
            evidenceId: r.id,
            title: `Approved Project: ${r.project_id}`,
            skillName: r.primary_skill || null,
            score: r.avg_skill_score != null ? Math.round(Number(r.avg_skill_score)) : null,
            completedAt: r.reviewed_at,
            alreadyIssued: issuedKeys.has(`project_review:${r.id}`)
        })),
        ...(interviewsRes.rows || []).map((r) => ({
            evidenceType: 'interview_session',
            evidenceId: r.id,
            title: `Mock Interview (${r.interview_type}): ${r.target_role}`,
            skillName: r.target_role || null,
            score: Math.round(Number(r.overall_score)),
            completedAt: r.ended_at || r.created_at,
            alreadyIssued: issuedKeys.has(`interview_session:${r.id}`)
        }))
    ];

    return items.filter((item) => !item.alreadyIssued);
}

export async function issueDigitalCertificate({ userId, evidenceType, evidenceId, title = null, dbQuery = defaultQuery }) {
    const normalizedType = String(evidenceType || '').trim().toLowerCase();
    const normalizedId = String(evidenceId || '').trim();

    const verified = await resolveVerifiedEvidence({
        userId,
        evidenceType: normalizedType,
        evidenceId: normalizedId,
        dbQuery
    });

    const dup = await dbQuery(
        `SELECT id, verification_code
         FROM digital_certificates
         WHERE user_id = $1
           AND status = 'active'
           AND metadata->>'evidenceType' = $2
           AND metadata->>'evidenceId' = $3
         LIMIT 1`,
        [userId, normalizedType, normalizedId]
    );
    if (dup.rows.length) {
        throw httpError(`A certificate (${dup.rows[0].verification_code}) has already been issued for this completion.`, 409);
    }

    const code = generateVerificationCode();
    const finalTitle = verified.title || String(title || '').trim().slice(0, 180);
    const verificationLevel = verified.verificationLevel || 'server_verified';
    const serverMetadata = {
        evidenceType: normalizedType,
        evidenceId: normalizedId,
        verifiedSource: verified.verifiedSource,
        verificationLevel,
        completedAt: verified.completedAt || null,
        serverVerified: true
    };

    const saved = await dbQuery(
        `INSERT INTO digital_certificates
            (user_id, verification_code, title, skill_name, score, metadata,
             evidence_source, source_record_id, verification_level)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
         RETURNING *`,
        [
            userId,
            code,
            finalTitle,
            verified.skillName,
            verified.score,
            JSON.stringify(serverMetadata),
            verified.verifiedSource,
            normalizedId,
            verificationLevel
        ]
    );
    return saved.rows[0];
}

export async function listUserCertificates(userId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT * FROM digital_certificates
         WHERE user_id = $1
         ORDER BY issued_at DESC`,
        [userId]
    );
    return res.rows;
}

export async function verifyCertificatePublic(code, dbQuery = defaultQuery) {
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!/^SB-CERT-[A-Z0-9]{6,16}$/.test(cleanCode)) {
        return null;
    }
    const res = await dbQuery(
        `SELECT dc.verification_code, dc.title, dc.skill_name, dc.issuer, dc.score,
                dc.status, dc.issued_at, dc.metadata, u.name AS recipient_name
         FROM digital_certificates dc
         INNER JOIN users u ON u.id = dc.user_id
         WHERE dc.verification_code = $1
         LIMIT 1`,
        [cleanCode]
    );
    if (!res.rows.length) return null;
    const row = res.rows[0];
    return {
        valid: row.status === 'active',
        verificationCode: row.verification_code,
        recipientName: row.recipient_name,
        title: row.title,
        skillName: row.skill_name,
        issuer: row.issuer,
        score: row.score != null ? Math.round(Number(row.score)) : null,
        status: row.status,
        issuedAt: row.issued_at,
        evidenceType: row.metadata?.evidenceType || null,
        verifiedSource: row.metadata?.verifiedSource || null
    };
}

export async function buildCertificatePdfBuffer(certId, userId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT dc.*, u.name AS recipient_name
         FROM digital_certificates dc
         INNER JOIN users u ON u.id = dc.user_id
         WHERE dc.id = $1 AND dc.user_id = $2
         LIMIT 1`,
        [certId, userId]
    );
    if (!res.rows.length) return null;
    const cert = res.rows[0];

    return buildPdfReport({
        title: 'Certificate of Verified Achievement',
        subtitle: cert.issuer,
        generatedAt: cert.issued_at || new Date().toISOString(),
        metadata: {
            Recipient: cert.recipient_name || 'SkillBridge Learner',
            Credential: cert.title,
            Skill: cert.skill_name || 'Core Readiness',
            Score: cert.score != null ? `${Math.round(Number(cert.score))}%` : 'Verified',
            'Verification Code': cert.verification_code,
            Status: cert.status
        },
        sections: [
            {
                heading: 'Credential Attestation',
                description: `This certificate verifies that ${cert.recipient_name || 'the holder'} satisfied the recorded SkillBridge AI milestone "${cert.title}" under verification code ${cert.verification_code}.`
            },
            {
                heading: 'Public QR Verification',
                description: `Verify authenticity online by entering ${cert.verification_code} on the SkillBridge Certificate Verification portal.`
            }
        ]
    });
}
