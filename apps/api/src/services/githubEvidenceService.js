import crypto from 'node:crypto';
import { query as defaultQuery } from './db.js';

/**
 * Verifies a GitHub webhook X-Hub-Signature-256 header using HMAC-SHA256
 * with constant-time comparison. Never claims verification without a secret.
 */
export function verifyGitHubWebhookSignature(rawBody, signatureHeader, secret) {
    if (!secret || typeof secret !== 'string' || !signatureHeader || typeof signatureHeader !== 'string') {
        return false;
    }
    const prefix = 'sha256=';
    if (!signatureHeader.startsWith(prefix)) return false;
    const expectedHex = crypto
        .createHmac('sha256', secret)
        .update(typeof rawBody === 'string' || Buffer.isBuffer(rawBody) ? rawBody : JSON.stringify(rawBody || {}))
        .digest('hex');
    const providedHex = signatureHeader.slice(prefix.length).trim();
    if (providedHex.length !== expectedHex.length) return false;
    try {
        return crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(providedHex, 'hex'));
    } catch {
        return false;
    }
}

/**
 * Builds honest commit integrity telemetry from actual GitHub commit records.
 * Never fabricates commit history when API credentials or commit arrays are absent.
 */
export function computeCommitIntegrityTelemetry(commits = [], { repoFullName = null, source = 'public_github_api' } = {}) {
    const validCommits = (Array.isArray(commits) ? commits : []).filter(
        (c) => c && typeof c.sha === 'string' && /^[0-9a-f]{7,40}$/i.test(c.sha.trim())
    );
    if (!validCommits.length) {
        return {
            commits90d: 0,
            activeWeeks90d: 0,
            integrityScore: null,
            commitHashes: [],
            telemetry: {
                repoFullName,
                verificationSource: source,
                verifiedAt: new Date().toISOString(),
                sampleCount: 0,
                authorshipNote: 'No commit records returned. SkillBridge does not fabricate commit history or claim authorship without external verification.'
            }
        };
    }

    const nowMs = Date.now();
    const ninetyDaysMs = 90 * 86400 * 1000;
    const activeWeekBuckets = new Set();
    let commits90d = 0;
    const uniqueHashes = [];
    const seen = new Set();

    for (const c of validCommits) {
        const sha = c.sha.trim().toLowerCase();
        if (!seen.has(sha)) {
            seen.add(sha);
            uniqueHashes.push({
                sha: sha.slice(0, 40),
                repo: c.repo || repoFullName || null,
                committedAt: c.date || c.committedAt || c.commit?.author?.date || null,
                verifiedSource: source
            });
        }
        const rawDate = c.date || c.committedAt || c.commit?.author?.date;
        const ts = rawDate ? new Date(rawDate).getTime() : NaN;
        if (Number.isFinite(ts) && nowMs - ts <= ninetyDaysMs && ts <= nowMs + 86400000) {
            commits90d += 1;
            const weekKey = Math.floor(ts / (7 * 86400 * 1000));
            activeWeekBuckets.add(weekKey);
        }
    }

    const activeWeeks90d = activeWeekBuckets.size;
    // Consistency signal (0..100) based solely on observed 90-day cadence; NOT a proof of authorship.
    const integrityScore = Math.min(100, Math.round(Math.min(50, activeWeeks90d * 6) + Math.min(50, commits90d * 2.5)));

    return {
        commits90d,
        activeWeeks90d,
        integrityScore,
        commitHashes: uniqueHashes.slice(0, 50),
        telemetry: {
            repoFullName,
            verificationSource: source,
            verifiedAt: new Date().toISOString(),
            sampleCount: uniqueHashes.length,
            commits90d,
            activeWeeks90d,
            authorshipNote: 'GitHub API metadata confirms repository and commit SHA visibility at sync time; it does not independently prove cryptographic authorship or prevent third-party commits.'
        }
    };
}

export async function recordGitHubCommitTelemetry({ userId, commits = [], repoFullName = null, source = 'public_github_api', webhookVerified = false, dbQuery = defaultQuery }) {
    const computed = computeCommitIntegrityTelemetry(commits, { repoFullName, source });
    const res = await dbQuery(
        `UPDATE github_connections
         SET commits_90d = $2,
             active_weeks_90d = $3,
             integrity_score = $4,
             commit_hashes = $5::jsonb,
             commit_telemetry = $6::jsonb,
             verification_source = $7,
             webhook_verified_at = CASE WHEN $8 THEN NOW() ELSE webhook_verified_at END,
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING id, github_username, commits_90d, active_weeks_90d, integrity_score, verification_source, webhook_verified_at`,
        [
            userId,
            computed.commits90d,
            computed.activeWeeks90d,
            computed.integrityScore,
            JSON.stringify(computed.commitHashes),
            JSON.stringify(computed.telemetry),
            source,
            Boolean(webhookVerified)
        ]
    );
    return res.rows[0] || null;
}
