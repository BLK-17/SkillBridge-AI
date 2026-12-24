import { AppError } from '../middleware/errorHandler.js';

export const ASSESSMENT_VERIFICATION_LEVELS = Object.freeze({
    SELF_REPORTED: 'self_reported',
    SERVER_VERIFIED: 'server_verified',
    PROCTORED_VERIFIED: 'proctored_verified'
});

export const ALLOWED_VERIFICATION_LEVELS = new Set(
    Object.values(ASSESSMENT_VERIFICATION_LEVELS)
);

export const CERTIFICATE_ELIGIBLE_VERIFICATION_LEVELS = new Set([
    ASSESSMENT_VERIFICATION_LEVELS.SERVER_VERIFIED,
    ASSESSMENT_VERIFICATION_LEVELS.PROCTORED_VERIFIED
]);

export const TRUSTED_VERIFICATION_SERVICES = new Set([
    'practice_assessments_router',
    'coding_judge_service',
    'proctored_assessment_engine',
    'faculty_review_service'
]);

export const CLIENT_FORBIDDEN_VERIFICATION_KEYS = new Set([
    'verificationLevel',
    'verification_level',
    'verificationTier',
    'verification_tier',
    'verifiedByService',
    'verified_by_service',
    'verifiedAt',
    'verified_at',
    'verifiedBy',
    'verified_by',
    'verified',
    'serverVerified',
    'server_verified',
    'serverGraded',
    'server_graded',
    'proctored',
    'grader',
    'issuer',
    'verificationCode',
    'certificateEligible',
    'evidenceType',
    'evidenceId',
    'submissionId',
    'source',
    'result'
]);

/**
 * Removes any client-supplied trust/verification keys from arbitrary metadata.
 */
export function stripClientVerificationMetadata(rawMetadata) {
    const input = rawMetadata && typeof rawMetadata === 'object' && !Array.isArray(rawMetadata)
        ? rawMetadata
        : {};
    const sanitized = {};
    for (const [key, value] of Object.entries(input)) {
        if (!CLIENT_FORBIDDEN_VERIFICATION_KEYS.has(key)) {
            sanitized[key] = value;
        }
    }
    return sanitized;
}

/**
 * Guards server-side elevation of assessment verification levels so only
 * allowlisted backend services may assign `server_verified` or `proctored_verified`.
 */
export function assertTrustedVerificationElevation({ targetLevel, serviceName }) {
    const level = String(targetLevel || '').trim().toLowerCase();
    if (!ALLOWED_VERIFICATION_LEVELS.has(level)) {
        throw new AppError(`Invalid verification level: ${level || '(empty)'}`, 400, 'VALIDATION_ERROR');
    }
    if (level === ASSESSMENT_VERIFICATION_LEVELS.SELF_REPORTED) {
        return { verificationLevel: level, verifiedByService: null };
    }
    const cleanService = String(serviceName || '').trim();
    if (!TRUSTED_VERIFICATION_SERVICES.has(cleanService)) {
        throw new AppError(
            'Only trusted backend verification services may assign elevated assessment verification levels.',
            403,
            'VERIFICATION_ELEVATION_FORBIDDEN'
        );
    }
    return { verificationLevel: level, verifiedByService: cleanService };
}

/**
 * Evaluates whether a stored assessment row qualifies as server/proctored verified.
 * Always rejects `self_reported` even if JSONB metadata were unexpectedly altered.
 */
export function isAssessmentServerVerified(row) {
    if (!row) return false;
    const storedLevel = row.verification_level ? String(row.verification_level).trim().toLowerCase() : null;
    if (storedLevel === ASSESSMENT_VERIFICATION_LEVELS.SELF_REPORTED) {
        return false;
    }
    if (storedLevel && CERTIFICATE_ELIGIBLE_VERIFICATION_LEVELS.has(storedLevel)) {
        return storedLevel === ASSESSMENT_VERIFICATION_LEVELS.PROCTORED_VERIFIED
            || row.metadata?.source === 'server_practice_v1'
            || Boolean(row.verified_by_service);
    }
    // Backwards compatibility for pre-033 mocked test rows lacking verification_level column
    return !storedLevel && row.metadata?.source === 'server_practice_v1';
}

export function resolveEffectiveVerificationLevel(row) {
    const storedLevel = row?.verification_level ? String(row.verification_level).trim().toLowerCase() : null;
    if (storedLevel && ALLOWED_VERIFICATION_LEVELS.has(storedLevel)) {
        return storedLevel;
    }
    return row?.metadata?.source === 'server_practice_v1'
        ? ASSESSMENT_VERIFICATION_LEVELS.SERVER_VERIFIED
        : ASSESSMENT_VERIFICATION_LEVELS.SELF_REPORTED;
}
