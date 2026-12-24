import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query as defaultQuery } from './db.js';
import { AppError, NotFoundError, ValidationError } from '../middleware/errorHandler.js';

export const PACKET_SECTIONS = Object.freeze([
    'skills',
    'projects',
    'coding',
    'interviews',
    'resume',
    'certificates',
    'placements'
]);

export const DEFAULT_PACKET_EXPIRY_DAYS = 7;
export const MAX_PASSCODE_FAILURES = 5;
export const PASSCODE_LOCKOUT_MINUTES = 15;
const BCRYPT_ROUNDS = 10;

export function generateShareToken() {
    return crypto.randomBytes(32).toString('base64url');
}

export function hashShareToken(rawToken) {
    return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function buildShareUrl(rawToken) {
    const base = String(process.env.PUBLIC_APP_URL || process.env.CLIENT_ORIGIN || '')
        .trim()
        .replace(/\/+$/, '');
    return base ? `${base}/evidence/${encodeURIComponent(rawToken)}` : `/evidence/${encodeURIComponent(rawToken)}`;
}

function canonicalize(value) {
    if (value instanceof Date) return value.toISOString();
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(canonicalize);
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
        if (value[key] === undefined) continue;
        sorted[key] = canonicalize(value[key]);
    }
    return sorted;
}

export function computeManifestDigest(manifest) {
    const canonicalJson = JSON.stringify(canonicalize(manifest));
    return crypto.createHash('sha256').update(canonicalJson).digest('hex');
}

function normalizeSections(raw) {
    if (!Array.isArray(raw) || raw.length === 0) {
        return ['skills', 'projects', 'coding', 'interviews', 'certificates'];
    }
    const filtered = [...new Set(raw.map((s) => String(s || '').trim().toLowerCase()).filter((s) => PACKET_SECTIONS.includes(s)))];
    return filtered.length ? filtered : ['skills', 'projects', 'coding', 'certificates'];
}

function opaqueCandidateRef(studentId) {
    return `CAND-${crypto.createHash('sha256').update(String(studentId)).digest('hex').slice(0, 10).toUpperCase()}`;
}

/**
 * Aggregates real, authorized student evidence across Skills, GitHub, Coding Arena,
 * Module 2 Mock Interviews, Resumes/ATS (opt-in only), Certificates/Badges, and Placements.
 * Never fabricates missing records or exposes hidden tests/private PII.
 */
export async function buildCandidateEvidenceProfile({
    studentId,
    targetRole = null,
    includedSections = PACKET_SECTIONS,
    requireConsent = true,
    includePrivatePlacementFields = false,
    dbQuery = defaultQuery
}) {
    const sections = normalizeSections(includedSections);

    const userRes = await dbQuery(
        `SELECT u.id, u.name, u.role, u.is_active,
                sp.degree, sp.branch, sp.academic_year, sp.cohort_year, sp.cgpa,
                sp.active_backlogs, sp.target_role, sp.talent_visible, sp.placement_eligible, sp.tier1_placed
         FROM users u
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id = $1 AND u.role = 'student'
         LIMIT 1`,
        [studentId]
    );
    const candidate = userRes.rows?.[0];
    if (!candidate) {
        throw new NotFoundError('Candidate');
    }
    if (requireConsent && candidate.talent_visible !== true) {
        throw new AppError(
            'This candidate has not consented to industry evidence sharing.',
            403,
            'CONSENT_REQUIRED'
        );
    }

    const effectiveRole = targetRole || candidate.target_role || 'Software Engineer';
    const profile = {
        candidateRef: opaqueCandidateRef(candidate.id),
        displayName: candidate.name,
        targetRole: effectiveRole,
        education: {
            degree: candidate.degree || null,
            branch: candidate.branch || null,
            academicYear: candidate.academic_year || null,
            cohortYear: candidate.cohort_year || null
        },
        placementEligible: includePrivatePlacementFields ? Boolean(candidate.placement_eligible) : undefined,
        cgpa: includePrivatePlacementFields && candidate.cgpa != null ? Number(candidate.cgpa) : undefined,
        activeBacklogs: includePrivatePlacementFields && candidate.active_backlogs != null ? Number(candidate.active_backlogs) : undefined,
        includedSections: sections,
        collectedAt: new Date().toISOString(),
        skills: [],
        github: null,
        codingAssessments: [],
        mockInterviews: [],
        resume: null,
        certificates: [],
        badges: [],
        placementAchievements: null
    };

    const sourceRefs = [];

    // A. Verified & self-reported skills (clearly separated — never conflated!)
    if (sections.includes('skills')) {
        const skillsRes = await dbQuery(
            `SELECT s.id, s.name, us.current_level, us.source, us.updated_at
             FROM user_skills us
             INNER JOIN skills s ON s.id = us.skill_id
             WHERE us.user_id = $1
             ORDER BY us.current_level DESC, s.name ASC`,
            [studentId]
        );
        const assessRes = await dbQuery(
            `SELECT a.id, a.skill_id, s.name AS skill_name, a.name AS assessment_name,
                    a.score, a.max_score, a.verification_level, a.verified_at, a.created_at
             FROM assessments a
             LEFT JOIN skills s ON s.id = a.skill_id
             WHERE a.user_id = $1
             ORDER BY COALESCE(a.verified_at, a.created_at) DESC`,
            [studentId]
        );

        const bestVerifiedBySkill = new Map();
        for (const a of assessRes.rows || []) {
            if (!['server_verified', 'proctored_verified'].includes(a.verification_level)) continue;
            const key = String(a.skill_name || '').toLowerCase();
            if (!key) continue;
            const pct = a.max_score > 0 ? Math.round((Number(a.score) / Number(a.max_score)) * 100) : null;
            const prev = bestVerifiedBySkill.get(key);
            if (!prev || (pct ?? 0) > (prev.confidenceScore ?? 0)) {
                bestVerifiedBySkill.set(key, {
                    assessmentId: a.id,
                    assessmentName: a.assessment_name,
                    confidenceScore: pct,
                    verificationLevel: a.verification_level,
                    verifiedAt: a.verified_at || a.created_at
                });
            }
            sourceRefs.push({ type: 'assessment', id: a.id, verificationLevel: a.verification_level });
        }

        profile.skills = (skillsRes.rows || []).map((row) => {
            const verified = bestVerifiedBySkill.get(String(row.name || '').toLowerCase()) || null;
            return {
                skillName: row.name,
                verificationLevel: verified ? verified.verificationLevel : 'self_reported',
                confidenceScore: verified ? verified.confidenceScore : null,
                selfReportedLevel: verified ? null : Number(row.current_level || 0),
                verificationSource: verified ? `assessment:${verified.assessmentName}` : 'user_declared_unverified',
                verifiedAt: verified ? verified.verifiedAt : null,
                relatedAssessment: verified ? verified.assessmentName : null
            };
        });
    }

    // B. GitHub Project Evidence & Commit Integrity Telemetry
    if (sections.includes('projects')) {
        const ghRes = await dbQuery(
            `SELECT id, github_username, profile_url, followers, public_repos, portfolio_slug,
                    imported_repos, project_analysis, commit_telemetry, commits_90d, active_weeks_90d,
                    integrity_score, commit_hashes, oauth_authorized, verification_source,
                    webhook_verified_at, synced_at
             FROM github_connections
             WHERE user_id = $1
             LIMIT 1`,
            [studentId]
        );
        const gh = ghRes.rows?.[0];
        if (gh) {
            sourceRefs.push({ type: 'github_connection', id: gh.id, verificationLevel: gh.oauth_authorized ? 'oauth_authorized' : 'imported_metadata' });
            profile.github = {
                username: gh.github_username,
                profileUrl: gh.profile_url,
                publicRepos: Number(gh.public_repos || 0),
                followers: Number(gh.followers || 0),
                verificationSource: gh.verification_source || 'public_github_api',
                oauthAuthorized: Boolean(gh.oauth_authorized),
                webhookVerifiedAt: gh.webhook_verified_at || null,
                syncedAt: gh.synced_at,
                commits90d: Number(gh.commits_90d || 0),
                activeWeeks90d: Number(gh.active_weeks_90d || 0),
                commitIntegrityScore: gh.integrity_score != null ? Number(gh.integrity_score) : null,
                commitShaSampleCount: Array.isArray(gh.commit_hashes) ? gh.commit_hashes.length : 0,
                commitHashes: Array.isArray(gh.commit_hashes) ? gh.commit_hashes.slice(0, 10) : [],
                topLanguages: gh.project_analysis?.topLanguages || [],
                repositories: (Array.isArray(gh.imported_repos) ? gh.imported_repos : []).slice(0, 8).map((r) => ({
                    name: r.name,
                    htmlUrl: r.htmlUrl || r.html_url,
                    description: r.description || '',
                    language: r.language || 'Other',
                    stars: Number(r.stars || 0),
                    updatedAt: r.updatedAt || r.updated_at || null
                })),
                integrityNote: 'GitHub API metadata confirms public repository state at sync time. It does not cryptographically prove authorship or include private repository contents.'
            };
        }
    }

    // C. Coding Assessment Evidence (accepted & server-verified ONLY; zero hidden tests!)
    if (sections.includes('coding')) {
        const codingRes = await dbQuery(
            `SELECT cs.id, cp.title AS problem_title, cp.difficulty, cp.category,
                    cs.language, cs.verdict, cs.status, cs.passed_count, cs.total_count,
                    cs.runtime_ms, cs.memory_kb, cs.created_at
             FROM coding_submissions cs
             INNER JOIN coding_problems cp ON cp.id = cs.problem_id
             WHERE cs.user_id = $1 AND cs.status = 'accepted'
             ORDER BY cs.created_at DESC
             LIMIT 25`,
            [studentId]
        );
        profile.codingAssessments = (codingRes.rows || []).map((r) => {
            sourceRefs.push({ type: 'coding_submission', id: r.id, verificationLevel: 'server_verified' });
            return {
                problemTitle: r.problem_title,
                difficulty: r.difficulty,
                category: r.category,
                language: r.language,
                verdict: r.verdict || r.status,
                passedCount: r.passed_count,
                totalCount: r.total_count,
                runtimeMs: r.runtime_ms,
                memoryKb: r.memory_kb && Number(r.memory_kb) > 0 ? Number(r.memory_kb) : null,
                submittedAt: r.created_at,
                verificationLevel: 'server_verified'
            };
        });
    }

    // D. Mock Interview Evidence (Module 2 — explicitly tagged AI-Assisted, NOT Proctored!)
    if (sections.includes('interviews')) {
        const intRes = await dbQuery(
            `SELECT id, interview_type, target_role, difficulty, status, overall_score,
                    dsa_score, system_design_score, code_efficiency_score, tradeoff_score,
                    communication_score, rubric_breakdown, weak_skills, assessment_verification_level,
                    is_proctored, ended_at, created_at
             FROM interview_sessions
             WHERE user_id = $1 AND status = 'completed'
             ORDER BY ended_at DESC NULLS LAST, created_at DESC
             LIMIT 10`,
            [studentId]
        );
        profile.mockInterviews = (intRes.rows || []).map((s) => {
            sourceRefs.push({ type: 'interview_session', id: s.id, verificationLevel: s.is_proctored ? 'proctored_verified' : 'ai_assisted' });
            return {
                interviewType: s.interview_type,
                targetRole: s.target_role,
                difficulty: s.difficulty,
                status: s.status,
                overallScore: s.overall_score != null ? Number(s.overall_score) : null,
                rubricScores: Array.isArray(s.rubric_breakdown?.criteria)
                    ? s.rubric_breakdown.criteria.map((c) => ({ label: c.label, weight: c.weight, score: c.score }))
                    : [],
                strengths: Array.isArray(s.rubric_breakdown?.strengths) ? s.rubric_breakdown.strengths : [],
                improvementAreas: Array.isArray(s.weak_skills) ? s.weak_skills : [],
                verificationLevel: s.is_proctored ? 'proctored_verified' : 'ai_assisted',
                isProctored: Boolean(s.is_proctored),
                provenanceLabel: s.is_proctored ? 'Proctored Verified Assessment' : 'AI-Assisted Practice Assessment (Not Proctored)',
                completedAt: s.ended_at || s.created_at
            };
        });
    }

    // E. Resume & ATS Evidence (ONLY when candidate explicitly opted in via share_with_recruiters!)
    if (sections.includes('resume')) {
        const resRes = await dbQuery(
            `SELECT id, title, target_role, active_version, last_ats_score, last_ats_report, share_with_recruiters, updated_at
             FROM resumes
             WHERE user_id = $1 AND share_with_recruiters = TRUE
             ORDER BY updated_at DESC
             LIMIT 1`,
            [studentId]
        );
        const rm = resRes.rows?.[0];
        if (rm) {
            sourceRefs.push({ type: 'resume', id: rm.id, verificationLevel: 'candidate_authorized' });
            profile.resume = {
                title: rm.title,
                version: rm.active_version,
                targetRole: rm.target_role,
                atsScore: rm.last_ats_score != null ? Number(rm.last_ats_score) : null,
                matchingSkills: Array.isArray(rm.last_ats_report?.matchedSkills) ? rm.last_ats_report.matchedSkills.slice(0, 15) : [],
                missingSkills: Array.isArray(rm.last_ats_report?.missingSkills) ? rm.last_ats_report.missingSkills.slice(0, 10) : [],
                verificationStatus: 'candidate_authorized_self_submitted',
                updatedAt: rm.updated_at
            };
        }
    }

    // F. Digital Certificates & Verified Badges
    if (sections.includes('certificates')) {
        const certRes = await dbQuery(
            `SELECT id, verification_code, title, skill_name, issuer, score, status, verification_level, issued_at
             FROM digital_certificates
             WHERE user_id = $1 AND status = 'active'
             ORDER BY issued_at DESC
             LIMIT 20`,
            [studentId]
        );
        profile.certificates = (certRes.rows || []).map((c) => {
            sourceRefs.push({ type: 'digital_certificate', id: c.id, verificationLevel: c.verification_level });
            return {
                title: c.title,
                skillName: c.skill_name,
                issuer: c.issuer,
                score: c.score != null ? Number(c.score) : null,
                verificationCode: c.verification_code,
                verificationPath: `/verify/${encodeURIComponent(c.verification_code)}`,
                verificationLevel: c.verification_level,
                issuedAt: c.issued_at
            };
        });

        const badgeRes = await dbQuery(
            `SELECT level, xp, current_streak, badges FROM gamification_profiles WHERE user_id = $1 LIMIT 1`,
            [studentId]
        ).catch(() => ({ rows: [] }));
        const g = badgeRes.rows?.[0];
        if (g) {
            profile.badges = Array.isArray(g.badges) ? g.badges.slice(0, 12) : [];
        }
    }

    // G. Placement Achievements (sanitized — NO salary/CTC/private employer contact!)
    if (sections.includes('placements')) {
        const plRes = await dbQuery(
            `SELECT COUNT(*)::int AS accepted_offers,
                    BOOL_OR(tier IN ('tier_1','dream')) AS has_tier1_or_dream
             FROM placement_offers
             WHERE student_id = $1 AND status = 'accepted'`,
            [studentId]
        ).catch(() => ({ rows: [] }));
        const row = plRes.rows?.[0];
        if (row && Number(row.accepted_offers || 0) > 0) {
            profile.placementAchievements = {
                acceptedOffersCount: Number(row.accepted_offers),
                tier1OrDreamPlaced: Boolean(row.has_tier1_or_dream),
                disclosureNote: 'Compensation details and employer contacts are intentionally omitted.'
            };
        }
    }

    // Canonicalize the exact JSON-round-tripped redacted snapshot that gets persisted in JSONB.
    const snapshot = JSON.parse(JSON.stringify(redactForPublicViewer(profile)));
    const manifest = JSON.parse(JSON.stringify({
        manifestVersion: 'v1',
        candidateRef: profile.candidateRef,
        targetRole: effectiveRole,
        includedSections: sections,
        generatedAt: profile.collectedAt,
        sourceRecords: sourceRefs,
        payloadDigest: computeManifestDigest(snapshot),
        verificationNote: 'A SHA-256 digest detects post-creation tampering with the packet snapshot; it does not by itself verify the original authenticity of unverified external claims.'
    }));
    const integrityDigest = computeManifestDigest(manifest);

    return {
        profile: snapshot,
        manifest,
        integrityDigest,
        summary: {
            verifiedSkillsCount: profile.skills.filter((s) => s.verificationLevel !== 'self_reported').length,
            selfReportedSkillsCount: profile.skills.filter((s) => s.verificationLevel === 'self_reported').length,
            acceptedCodingCount: profile.codingAssessments.length,
            completedInterviewsCount: profile.mockInterviews.length,
            activeCertificatesCount: profile.certificates.length,
            hasGitHub: Boolean(profile.github),
            hasSharedResume: Boolean(profile.resume)
        }
    };
}

/**
 * Strips any accidental sensitive/private fields before returning packet data on public viewer.
 */
export function redactForPublicViewer(snapshot = {}) {
    const clean = { ...snapshot };
    delete clean.email;
    delete clean.phone;
    delete clean.password_hash;
    delete clean.cgpa;
    delete clean.activeBacklogs;
    delete clean.placementEligible;
    return clean;
}

export async function recordPacketAccessLog({
    packetId,
    viewerUserId = null,
    viewerEmail = null,
    ipAddress = null,
    userAgent = null,
    attemptType = 'view',
    status = 'granted',
    passcodeStatus = null,
    isExpired = false,
    isRevoked = false,
    integrityValid = null,
    metadata = {},
    dbQuery = defaultQuery
}) {
    if (!packetId) return null;
    try {
        const res = await dbQuery(
            `INSERT INTO evidence_packet_access_logs
                (packet_id, viewer_user_id, viewer_email, ip_address, user_agent, status,
                 attempt_type, passcode_status, is_expired, is_revoked, integrity_valid, metadata)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)
             RETURNING *`,
            [
                packetId,
                viewerUserId || null,
                viewerEmail ? String(viewerEmail).slice(0, 160) : null,
                ipAddress ? String(ipAddress).slice(0, 64) : null,
                userAgent ? String(userAgent).slice(0, 300) : null,
                status,
                attemptType,
                passcodeStatus,
                Boolean(isExpired),
                Boolean(isRevoked),
                integrityValid === null ? null : Boolean(integrityValid),
                JSON.stringify(metadata || {})
            ]
        );
        return res.rows[0] || null;
    } catch {
        return null;
    }
}

export async function verifyPacketIntegrity(packet, dbQuery = defaultQuery) {
    const manifest = packet?.integrity_manifest || {};
    const storedDigest = packet?.integrity_digest || null;
    const recomputedManifestDigest = computeManifestDigest(manifest);
    const recomputedPayloadDigest = computeManifestDigest(packet?.snapshot_payload || {});

    const manifestDigestValid = Boolean(storedDigest && recomputedManifestDigest === storedDigest);
    const payloadDigestValid = Boolean(manifest?.payloadDigest && recomputedPayloadDigest === manifest.payloadDigest);
    const digestValid = manifestDigestValid && payloadDigestValid;

    // Cross-check live status of referenced source records (detect revoked certs / deleted records)
    const missingOrChangedRecords = [];
    const sourceRecords = Array.isArray(manifest.sourceRecords) ? manifest.sourceRecords : [];
    for (const ref of sourceRecords.slice(0, 40)) {
        if (!ref?.id) continue;
        if (ref.type === 'digital_certificate') {
            const cRes = await dbQuery('SELECT status FROM digital_certificates WHERE id = $1 LIMIT 1', [ref.id]).catch(() => ({ rows: [] }));
            if (!cRes.rows.length) missingOrChangedRecords.push({ type: ref.type, id: ref.id, issue: 'deleted' });
            else if (cRes.rows[0].status !== 'active') missingOrChangedRecords.push({ type: ref.type, id: ref.id, issue: 'revoked' });
        } else if (ref.type === 'coding_submission') {
            const sRes = await dbQuery('SELECT status FROM coding_submissions WHERE id = $1 LIMIT 1', [ref.id]).catch(() => ({ rows: [] }));
            if (!sRes.rows.length) missingOrChangedRecords.push({ type: ref.type, id: ref.id, issue: 'deleted' });
        } else if (ref.type === 'interview_session') {
            const iRes = await dbQuery('SELECT status FROM interview_sessions WHERE id = $1 LIMIT 1', [ref.id]).catch(() => ({ rows: [] }));
            if (!iRes.rows.length) missingOrChangedRecords.push({ type: ref.type, id: ref.id, issue: 'deleted' });
        }
    }

    const integrityStatus = !digestValid
        ? 'tampered'
        : missingOrChangedRecords.length > 0
            ? 'source_changed'
            : 'verified';

    return {
        integrityStatus,
        digestValid,
        manifestDigestValid,
        payloadDigestValid,
        manifestVersion: packet?.manifest_version || manifest?.manifestVersion || 'v1',
        digestSha256: storedDigest,
        sourceRecordsChecked: sourceRecords.length,
        missingOrChangedRecords,
        integrityNote: manifest?.verificationNote || 'SHA-256 detects snapshot alteration; it does not prove external authorship.'
    };
}

export async function createEvidencePacket({
    studentId,
    createdByUserId,
    creatorRole,
    title = 'Verified Candidate Evidence Packet',
    targetRole = null,
    includedSections = PACKET_SECTIONS,
    expiryDays = DEFAULT_PACKET_EXPIRY_DAYS,
    passcode = null,
    dbQuery = defaultQuery
}) {
    const safeDays = Math.max(1, Math.min(90, Number.parseInt(expiryDays, 10) || DEFAULT_PACKET_EXPIRY_DAYS));
    const requireConsent = creatorRole !== 'student' && creatorRole !== 'admin';

    const evidence = await buildCandidateEvidenceProfile({
        studentId,
        targetRole,
        includedSections,
        requireConsent,
        includePrivatePlacementFields: false,
        dbQuery
    });

    const rawToken = generateShareToken();
    const tokenHash = hashShareToken(rawToken);
    const tokenPrefix = rawToken.slice(0, 8);
    const cleanPasscode = passcode && String(passcode).trim() ? String(passcode).trim() : null;
    if (cleanPasscode && cleanPasscode.length < 4) {
        throw new ValidationError('Passcode must be at least 4 characters long.');
    }
    const passcodeHash = cleanPasscode ? await bcrypt.hash(cleanPasscode, BCRYPT_ROUNDS) : null;
    const expiresAt = new Date(Date.now() + safeDays * 86400 * 1000).toISOString();

    const accessPolicy = {
        readOnly: true,
        passcodeRequired: Boolean(passcodeHash),
        maxPasscodeAttempts: MAX_PASSCODE_FAILURES,
        lockoutMinutes: PASSCODE_LOCKOUT_MINUTES,
        expiryDays: safeDays,
        piiRedacted: true
    };

    const insertedRes = await dbQuery(
        `INSERT INTO evidence_packets
            (student_id, created_by, recruiter_org_id, title, target_role,
             verification_token, token_hash, token_prefix, passcode_hash,
             evidence_summary, included_sections, manifest_version, integrity_manifest,
             integrity_digest, snapshot_payload, access_policy, consent_verified_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, 'v1', $12::jsonb, $13, $14::jsonb, $15::jsonb, NOW(), $16)
         RETURNING id, student_id, created_by, title, target_role, token_prefix, included_sections,
                   evidence_summary, manifest_version, integrity_digest, access_policy, expires_at,
                   revoked_at, view_count, created_at`,
        [
            studentId,
            createdByUserId,
            creatorRole === 'industry' ? createdByUserId : null,
            String(title || 'Verified Candidate Evidence Packet').trim().slice(0, 180),
            evidence.profile.targetRole,
            `sha256:${tokenHash}`,
            tokenHash,
            tokenPrefix,
            passcodeHash,
            JSON.stringify(evidence.summary),
            JSON.stringify(evidence.profile.includedSections),
            JSON.stringify(evidence.manifest),
            evidence.integrityDigest,
            JSON.stringify(redactForPublicViewer(evidence.profile)),
            JSON.stringify(accessPolicy),
            expiresAt
        ]
    );
    const packet = insertedRes.rows[0];

    await recordPacketAccessLog({
        packetId: packet.id,
        viewerUserId: createdByUserId,
        attemptType: 'create',
        status: 'granted',
        passcodeStatus: passcodeHash ? 'not_required' : null,
        metadata: { sections: evidence.profile.includedSections, expiryDays: safeDays },
        dbQuery
    });

    return {
        packet,
        // Raw share token returned strictly ONCE at creation time — only SHA-256 hash is stored!
        shareToken: rawToken,
        shareUrl: buildShareUrl(rawToken),
        passcodeProtected: Boolean(passcodeHash)
    };
}

export async function renewEvidencePacket({ packetId, actorUserId, actorRole, expiryDays = DEFAULT_PACKET_EXPIRY_DAYS, dbQuery = defaultQuery }) {
    const safeDays = Math.max(1, Math.min(90, Number.parseInt(expiryDays, 10) || DEFAULT_PACKET_EXPIRY_DAYS));
    const whereOwner = actorRole === 'admin' ? '' : 'AND (created_by = $2 OR student_id = $2)';
    const params = actorRole === 'admin' ? [packetId] : [packetId, actorUserId];

    const rawToken = generateShareToken();
    const tokenHash = hashShareToken(rawToken);
    const tokenPrefix = rawToken.slice(0, 8);
    const nextExpiry = new Date(Date.now() + safeDays * 86400 * 1000).toISOString();

    const idxHash = params.length + 1;
    const idxPref = params.length + 2;
    const idxExp = params.length + 3;
    const idxVer = params.length + 4;

    const res = await dbQuery(
        `UPDATE evidence_packets
         SET token_hash = $${idxHash},
             token_prefix = $${idxPref},
             verification_token = $${idxVer},
             expires_at = $${idxExp},
             revoked_at = NULL,
             failed_passcode_attempts = 0,
             passcode_locked_until = NULL,
             renewed_at = NOW(),
             updated_at = NOW()
         WHERE id = $1 ${whereOwner}
         RETURNING id, student_id, title, target_role, token_prefix, expires_at, revoked_at, integrity_digest, renewed_at`,
        [...params, tokenHash, tokenPrefix, nextExpiry, `sha256:${tokenHash}`]
    );
    if (!res.rows.length) throw new NotFoundError('Evidence packet');

    await recordPacketAccessLog({
        packetId,
        viewerUserId: actorUserId,
        attemptType: 'renew',
        status: 'granted',
        metadata: { expiryDays: safeDays },
        dbQuery
    });

    return {
        packet: res.rows[0],
        shareToken: rawToken,
        shareUrl: buildShareUrl(rawToken)
    };
}

export async function resolvePublicPacketAccess({
    rawToken,
    passcode = null,
    viewerUser = null,
    ipAddress = null,
    userAgent = null,
    attemptType = 'view',
    dbQuery = defaultQuery
}) {
    if (!rawToken || typeof rawToken !== 'string' || rawToken.trim().length < 16) {
        return { ok: false, httpStatus: 404, code: 'PACKET_NOT_FOUND', message: 'Evidence link is invalid or unavailable.' };
    }
    const tokenHash = hashShareToken(rawToken.trim());
    const res = await dbQuery(
        `SELECT * FROM evidence_packets WHERE token_hash = $1 LIMIT 1`,
        [tokenHash]
    );
    const packet = res.rows?.[0];
    if (!packet) {
        return { ok: false, httpStatus: 404, code: 'PACKET_NOT_FOUND', message: 'Evidence link is invalid or unavailable.' };
    }

    const isRevoked = Boolean(packet.revoked_at);
    const isExpired = Boolean(packet.expires_at && new Date(packet.expires_at).getTime() <= Date.now());

    if (isRevoked) {
        await recordPacketAccessLog({
            packetId: packet.id, viewerUserId: viewerUser?.userId, viewerEmail: viewerUser?.email,
            ipAddress, userAgent, attemptType, status: 'revoked', isRevoked: true, isExpired, dbQuery
        });
        return { ok: false, httpStatus: 410, code: 'PACKET_REVOKED', message: 'This evidence packet has been revoked.' };
    }

    if (isExpired) {
        await recordPacketAccessLog({
            packetId: packet.id, viewerUserId: viewerUser?.userId, viewerEmail: viewerUser?.email,
            ipAddress, userAgent, attemptType, status: 'expired', isExpired: true, dbQuery
        });
        return { ok: false, httpStatus: 410, code: 'PACKET_EXPIRED', message: 'This evidence packet link has expired.' };
    }

    // Brute-force passcode lockout check
    if (packet.passcode_hash) {
        const lockedUntilMs = packet.passcode_locked_until ? new Date(packet.passcode_locked_until).getTime() : 0;
        if (lockedUntilMs > Date.now()) {
            await recordPacketAccessLog({
                packetId: packet.id, viewerUserId: viewerUser?.userId, viewerEmail: viewerUser?.email,
                ipAddress, userAgent, attemptType, status: 'locked', passcodeStatus: 'locked', dbQuery
            });
            return {
                ok: false,
                httpStatus: 429,
                code: 'PASSCODE_LOCKED',
                message: 'Too many invalid passcode attempts. Access is temporarily locked.'
            };
        }

        if (!passcode || !String(passcode).trim()) {
            await recordPacketAccessLog({
                packetId: packet.id, viewerUserId: viewerUser?.userId, viewerEmail: viewerUser?.email,
                ipAddress, userAgent, attemptType, status: 'passcode_required', passcodeStatus: 'required', dbQuery
            });
            return {
                ok: false,
                httpStatus: 401,
                code: 'PASSCODE_REQUIRED',
                passcodeRequired: true,
                meta: {
                    title: packet.title,
                    targetRole: packet.target_role,
                    expiresAt: packet.expires_at
                },
                message: 'Enter the passcode to view this evidence packet.'
            };
        }

        const matched = await bcrypt.compare(String(passcode).trim(), packet.passcode_hash);
        if (!matched) {
            const nextFailures = Number(packet.failed_passcode_attempts || 0) + 1;
            const shouldLock = nextFailures >= MAX_PASSCODE_FAILURES;
            await dbQuery(
                `UPDATE evidence_packets
                 SET failed_passcode_attempts = $2,
                     passcode_locked_until = CASE WHEN $3 THEN NOW() + make_interval(mins => $4::int) ELSE passcode_locked_until END,
                     updated_at = NOW()
                 WHERE id = $1`,
                [packet.id, nextFailures, shouldLock, PASSCODE_LOCKOUT_MINUTES]
            );
            await recordPacketAccessLog({
                packetId: packet.id, viewerUserId: viewerUser?.userId, viewerEmail: viewerUser?.email,
                ipAddress, userAgent, attemptType: 'verify_passcode',
                status: shouldLock ? 'locked' : 'invalid_passcode',
                passcodeStatus: shouldLock ? 'locked' : 'failed',
                metadata: { failedAttempts: nextFailures },
                dbQuery
            });
            return {
                ok: false,
                httpStatus: shouldLock ? 429 : 403,
                code: shouldLock ? 'PASSCODE_LOCKED' : 'INVALID_PASSCODE',
                passcodeRequired: true,
                message: shouldLock
                    ? 'Too many invalid passcode attempts. Access is temporarily locked.'
                    : 'Invalid passcode.'
            };
        }

        // Reset failure counter on valid passcode
        await dbQuery(
            `UPDATE evidence_packets
             SET failed_passcode_attempts = 0, passcode_locked_until = NULL, updated_at = NOW()
             WHERE id = $1`,
            [packet.id]
        );
    }

    const integrity = await verifyPacketIntegrity(packet, dbQuery);
    await dbQuery(
        `UPDATE evidence_packets SET view_count = view_count + 1, last_viewed_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [packet.id]
    );
    await recordPacketAccessLog({
        packetId: packet.id,
        viewerUserId: viewerUser?.userId,
        viewerEmail: viewerUser?.email,
        ipAddress,
        userAgent,
        attemptType,
        status: 'granted',
        passcodeStatus: packet.passcode_hash ? 'passed' : 'not_required',
        integrityValid: integrity.digestValid,
        metadata: { integrityStatus: integrity.integrityStatus },
        dbQuery
    });

    return {
        ok: true,
        httpStatus: 200,
        packet: {
            title: packet.title,
            targetRole: packet.target_role,
            includedSections: packet.included_sections,
            summary: packet.evidence_summary,
            createdAt: packet.created_at,
            expiresAt: packet.expires_at,
            readOnly: true,
            passcodeProtected: Boolean(packet.passcode_hash),
            integrity,
            evidence: redactForPublicViewer(packet.snapshot_payload || {})
        }
    };
}
