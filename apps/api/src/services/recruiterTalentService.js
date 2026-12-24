import { query as defaultQuery } from './db.js';
import { AppError, NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import { formatPaginated, parsePagination } from './pagination.js';
import { buildCandidateEvidenceProfile } from './evidencePacketService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_REVIEW_STATUSES = new Set(['new', 'reviewing', 'shortlisted', 'interviewing', 'offered', 'rejected', 'on_hold']);

/**
 * Advanced candidate discovery strictly over opted-in (`talent_visible = TRUE`) students.
 * Never fabricates profiles or exposes private contact details.
 */
export async function discoverTalentAdvanced(queryParams = {}, dbQuery = defaultQuery) {
    const { page, limit, offset } = parsePagination(queryParams, { defaultLimit: 12, maxLimit: 40 });
    const search = String(queryParams.q || queryParams.search || '').trim();
    const skill = String(queryParams.skill || '').trim();
    const role = String(queryParams.role || '').trim();
    const language = String(queryParams.language || '').trim().toLowerCase();
    const branch = String(queryParams.branch || '').trim();
    const minCgpa = queryParams.minCgpa !== undefined && queryParams.minCgpa !== '' ? Number(queryParams.minCgpa) : null;
    const minConfidence = queryParams.minConfidence !== undefined && queryParams.minConfidence !== '' ? Number(queryParams.minConfidence) : null;
    const minCodingSolved = queryParams.minCodingSolved !== undefined && queryParams.minCodingSolved !== '' ? Number(queryParams.minCodingSolved) : null;
    const minInterviewScore = queryParams.minInterviewScore !== undefined && queryParams.minInterviewScore !== '' ? Number(queryParams.minInterviewScore) : null;
    const hasCertificates = queryParams.hasCertificates === 'true';
    const hasGithub = queryParams.hasGithub === 'true';
    const placementEligible = queryParams.placementEligible === 'true';
    const driveId = queryParams.driveId && UUID_RE.test(String(queryParams.driveId)) ? String(queryParams.driveId) : null;
    const sortBy = String(queryParams.sortBy || 'confidence').trim().toLowerCase();

    const params = [];
    const clauses = [
        "u.role = 'student'",
        'COALESCE(u.is_active, TRUE) = TRUE',
        'COALESCE(sp.talent_visible, FALSE) = TRUE'
    ];

    if (search) {
        params.push(`%${search}%`);
        clauses.push(`(u.name ILIKE $${params.length} OR COALESCE(sp.target_role,'') ILIKE $${params.length} OR COALESCE(sp.branch,'') ILIKE $${params.length})`);
    }
    if (role) {
        params.push(`%${role}%`);
        clauses.push(`COALESCE(sp.target_role, '') ILIKE $${params.length}`);
    }
    if (branch) {
        params.push(`%${branch}%`);
        clauses.push(`COALESCE(sp.branch, '') ILIKE $${params.length}`);
    }
    if (skill) {
        params.push(`%${skill}%`);
        clauses.push(
            `EXISTS(SELECT 1 FROM user_skills usf INNER JOIN skills sf ON sf.id = usf.skill_id WHERE usf.user_id = u.id AND sf.name ILIKE $${params.length})`
        );
    }
    if (language) {
        params.push(language);
        clauses.push(
            `(EXISTS(SELECT 1 FROM coding_submissions csf WHERE csf.user_id = u.id AND csf.status = 'accepted' AND LOWER(csf.language) = $${params.length})
              OR EXISTS(SELECT 1 FROM github_connections ghf WHERE ghf.user_id = u.id AND LOWER(ghf.imported_repos::text) LIKE '%' || $${params.length} || '%'))`
        );
    }
    if (Number.isFinite(minCgpa) && minCgpa > 0) {
        params.push(minCgpa);
        clauses.push(`sp.cgpa IS NOT NULL AND sp.cgpa >= $${params.length}`);
    }
    if (hasCertificates) {
        clauses.push(`EXISTS(SELECT 1 FROM digital_certificates dcf WHERE dcf.user_id = u.id AND dcf.status = 'active')`);
    }
    if (hasGithub) {
        clauses.push(`EXISTS(SELECT 1 FROM github_connections ghf2 WHERE ghf2.user_id = u.id)`);
    }
    if (placementEligible) {
        clauses.push(`COALESCE(sp.placement_eligible, TRUE) = TRUE`);
    }
    if (driveId) {
        params.push(driveId);
        clauses.push(`EXISTS(SELECT 1 FROM placement_drive_registrations pdrf WHERE pdrf.drive_id = $${params.length} AND pdrf.student_id = u.id AND pdrf.status <> 'withdrawn')`);
    }
    if (Number.isFinite(minCodingSolved) && minCodingSolved > 0) {
        params.push(Math.floor(minCodingSolved));
        clauses.push(`(SELECT COUNT(DISTINCT csc.problem_id) FROM coding_submissions csc WHERE csc.user_id = u.id AND csc.status = 'accepted') >= $${params.length}`);
    }
    if (Number.isFinite(minInterviewScore) && minInterviewScore > 0) {
        params.push(minInterviewScore);
        clauses.push(`(SELECT AVG(isess.overall_score) FROM interview_sessions isess WHERE isess.user_id = u.id AND isess.status = 'completed') >= $${params.length}`);
    }
    if (Number.isFinite(minConfidence) && minConfidence > 0) {
        params.push(minConfidence);
        clauses.push(`COALESCE((SELECT AVG((a.score::numeric / NULLIF(a.max_score, 0)) * 100) FROM assessments a WHERE a.user_id = u.id AND a.verification_level IN ('server_verified','proctored_verified')), 0) >= $${params.length}`);
    }

    const whereSql = `WHERE ${clauses.join(' AND ')}`;
    const countRes = await dbQuery(
        `SELECT COUNT(DISTINCT u.id)::int AS total
         FROM users u
         INNER JOIN student_profiles sp ON sp.user_id = u.id
         ${whereSql}`,
        params
    );
    const total = Number(countRes.rows?.[0]?.total || 0);

    const orderMap = {
        confidence: 'verified_confidence DESC NULLS LAST, accepted_coding_count DESC, u.name ASC',
        coding: 'accepted_coding_count DESC, verified_confidence DESC NULLS LAST',
        interview: 'avg_interview_score DESC NULLS LAST, u.name ASC',
        name: 'u.name ASC',
        cgpa: 'sp.cgpa DESC NULLS LAST, u.name ASC'
    };
    const orderClause = orderMap[sortBy] || orderMap.confidence;

    const dataParams = [...params, limit, offset];
    const rowsRes = await dbQuery(
        `SELECT u.id, u.name, sp.target_role, sp.degree, sp.branch, sp.academic_year, sp.cohort_year,
                sp.placement_eligible,
                ROUND(COALESCE((
                    SELECT AVG((a.score::numeric / NULLIF(a.max_score, 0)) * 100)
                    FROM assessments a
                    WHERE a.user_id = u.id AND a.verification_level IN ('server_verified', 'proctored_verified')
                ), 0)::numeric, 1) AS verified_confidence,
                (SELECT COUNT(*)::int FROM digital_certificates dc WHERE dc.user_id = u.id AND dc.status = 'active') AS certificates_count,
                (SELECT COUNT(DISTINCT cs.problem_id)::int FROM coding_submissions cs WHERE cs.user_id = u.id AND cs.status = 'accepted') AS accepted_coding_count,
                (SELECT ROUND(AVG(si.overall_score)::numeric, 1) FROM interview_sessions si WHERE si.user_id = u.id AND si.status = 'completed') AS avg_interview_score,
                (SELECT gh.github_username FROM github_connections gh WHERE gh.user_id = u.id LIMIT 1) AS github_username,
                (SELECT COUNT(*)::int FROM evidence_packets ep WHERE ep.student_id = u.id AND ep.revoked_at IS NULL AND ep.expires_at > NOW()) AS active_packets_count,
                COALESCE(
                    (SELECT json_agg(sub.skill_obj)
                     FROM (
                        SELECT jsonb_build_object('name', sk.name, 'level', usk.current_level, 'source', usk.source) AS skill_obj
                        FROM user_skills usk INNER JOIN skills sk ON sk.id = usk.skill_id
                        WHERE usk.user_id = u.id
                        ORDER BY usk.current_level DESC LIMIT 8
                     ) sub),
                    '[]'::json
                ) AS skills
         FROM users u
         INNER JOIN student_profiles sp ON sp.user_id = u.id
         ${whereSql}
         ORDER BY ${orderClause}
         LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
        dataParams
    );

    return formatPaginated(rowsRes.rows, total, { page, limit });
}

export async function getTalentCandidateDetail(studentId, viewerRole, dbQuery = defaultQuery) {
    if (!UUID_RE.test(String(studentId || ''))) {
        throw new ValidationError('Invalid candidate identifier.');
    }
    const evidence = await buildCandidateEvidenceProfile({
        studentId,
        requireConsent: viewerRole === 'industry',
        includePrivatePlacementFields: false,
        dbQuery
    });
    return evidence;
}

// =========================================================
// Organization-Scoped Recruiter Shortlists
// =========================================================

export async function listShortlists(recruiterUserId, dbQuery = defaultQuery) {
    const listsRes = await dbQuery(
        `SELECT rs.*,
                (SELECT COUNT(*)::int FROM recruiter_shortlist_candidates rsc WHERE rsc.shortlist_id = rs.id) AS candidate_count
         FROM recruiter_shortlists rs
         WHERE rs.recruiter_user_id = $1
         ORDER BY rs.updated_at DESC, rs.created_at DESC`,
        [recruiterUserId]
    );
    const shortlists = listsRes.rows || [];
    if (!shortlists.length) return [];

    const candRes = await dbQuery(
        `SELECT rsc.*, u.name AS student_name, sp.target_role, sp.branch, sp.cohort_year,
                ep.token_prefix AS packet_token_prefix, ep.expires_at AS packet_expires_at,
                ep.revoked_at AS packet_revoked_at, ep.view_count AS packet_view_count,
                ep.last_viewed_at AS packet_last_viewed_at,
                (SELECT COUNT(DISTINCT cs.problem_id)::int FROM coding_submissions cs WHERE cs.user_id = u.id AND cs.status = 'accepted') AS accepted_coding_count,
                (SELECT ROUND(AVG(si.overall_score)::numeric, 1) FROM interview_sessions si WHERE si.user_id = u.id AND si.status = 'completed') AS avg_interview_score,
                (SELECT COUNT(*)::int FROM digital_certificates dc WHERE dc.user_id = u.id AND dc.status = 'active') AS certificates_count
         FROM recruiter_shortlist_candidates rsc
         INNER JOIN recruiter_shortlists rs ON rs.id = rsc.shortlist_id
         INNER JOIN users u ON u.id = rsc.student_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN evidence_packets ep ON ep.id = rsc.evidence_packet_id
         WHERE rs.recruiter_user_id = $1
         ORDER BY rsc.updated_at DESC`,
        [recruiterUserId]
    );

    const byList = new Map();
    for (const c of candRes.rows || []) {
        const arr = byList.get(c.shortlist_id) || [];
        arr.push(c);
        byList.set(c.shortlist_id, arr);
    }

    return shortlists.map((sl) => ({
        ...sl,
        candidates: byList.get(sl.id) || []
    }));
}

export async function createShortlist(recruiterUserId, payload = {}, dbQuery = defaultQuery) {
    const name = String(payload.name || '').trim().slice(0, 140);
    if (!name) throw new ValidationError('Shortlist name is required.');
    const targetRole = payload.targetRole ? String(payload.targetRole).trim().slice(0, 140) : null;
    const description = payload.description ? String(payload.description).trim().slice(0, 800) : null;
    const driveId = payload.driveId && UUID_RE.test(String(payload.driveId)) ? String(payload.driveId) : null;

    const res = await dbQuery(
        `INSERT INTO recruiter_shortlists (recruiter_user_id, name, target_role, description, drive_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [recruiterUserId, name, targetRole, description, driveId]
    );
    return { ...res.rows[0], candidate_count: 0, candidates: [] };
}

export async function addCandidateToShortlist(recruiterUserId, shortlistId, payload = {}, dbQuery = defaultQuery) {
    if (!UUID_RE.test(String(shortlistId || ''))) throw new ValidationError('Invalid shortlist identifier.');
    const studentId = String(payload.studentId || '').trim();
    if (!UUID_RE.test(studentId)) throw new ValidationError('Invalid student identifier.');

    const ownerCheck = await dbQuery(
        'SELECT id, target_role FROM recruiter_shortlists WHERE id = $1 AND recruiter_user_id = $2 LIMIT 1',
        [shortlistId, recruiterUserId]
    );
    if (!ownerCheck.rows.length) throw new NotFoundError('Shortlist');

    const consentCheck = await dbQuery(
        `SELECT u.id, sp.talent_visible FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id = $1 AND u.role = 'student' LIMIT 1`,
        [studentId]
    );
    if (!consentCheck.rows.length) throw new NotFoundError('Candidate');
    if (consentCheck.rows[0].talent_visible !== true) {
        throw new AppError('Candidate has not consented to industry discovery.', 403, 'CONSENT_REQUIRED');
    }

    const status = VALID_REVIEW_STATUSES.has(String(payload.reviewStatus || '').toLowerCase())
        ? String(payload.reviewStatus).toLowerCase()
        : 'shortlisted';
    const assignedRole = payload.assignedRole ? String(payload.assignedRole).trim().slice(0, 140) : ownerCheck.rows[0].target_role;
    const notes = payload.internalNotes ? String(payload.internalNotes).trim().slice(0, 2000) : null;
    const packetId = payload.evidencePacketId && UUID_RE.test(String(payload.evidencePacketId)) ? String(payload.evidencePacketId) : null;

    const res = await dbQuery(
        `INSERT INTO recruiter_shortlist_candidates
            (shortlist_id, student_id, assigned_role, review_status, internal_notes, evidence_packet_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (shortlist_id, student_id) DO UPDATE SET
            assigned_role = COALESCE(EXCLUDED.assigned_role, recruiter_shortlist_candidates.assigned_role),
            review_status = EXCLUDED.review_status,
            internal_notes = COALESCE(EXCLUDED.internal_notes, recruiter_shortlist_candidates.internal_notes),
            evidence_packet_id = COALESCE(EXCLUDED.evidence_packet_id, recruiter_shortlist_candidates.evidence_packet_id),
            updated_at = NOW()
         RETURNING *`,
        [shortlistId, studentId, assignedRole, status, notes, packetId]
    );
    return res.rows[0];
}

export async function removeCandidateFromShortlist(recruiterUserId, shortlistId, studentId, dbQuery = defaultQuery) {
    if (!UUID_RE.test(String(shortlistId || '')) || !UUID_RE.test(String(studentId || ''))) {
        throw new ValidationError('Invalid shortlist or student identifier.');
    }
    const ownerCheck = await dbQuery(
        'SELECT id FROM recruiter_shortlists WHERE id = $1 AND recruiter_user_id = $2 LIMIT 1',
        [shortlistId, recruiterUserId]
    );
    if (!ownerCheck.rows.length) throw new NotFoundError('Shortlist');

    const del = await dbQuery(
        'DELETE FROM recruiter_shortlist_candidates WHERE shortlist_id = $1 AND student_id = $2 RETURNING id',
        [shortlistId, studentId]
    );
    if (!del.rows.length) throw new NotFoundError('Shortlist candidate');
    return { removed: true, id: del.rows[0].id };
}
