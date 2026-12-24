import crypto from 'node:crypto';
import { query as defaultQuery } from './db.js';
import {
    AppError,
    AuthorizationError,
    ConflictError,
    NotFoundError,
    ValidationError
} from '../middleware/errorHandler.js';
import { dispatchPlacementNotification } from './placementNotificationHelper.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const DEFAULT_COHORT_CONFIG = Object.freeze({
    masteryThreshold: Math.max(40, Math.min(95, Number(process.env.COHORT_MASTERY_THRESHOLD) || 70)),
    criticalMissingPct: 40, // Strictly > 40% deficient inside the 6-week window triggers critical
    moderateMissingPct: 25, // >= 25% deficient triggers moderate monitoring drift
    emergingDeficitPct: 15, // >= 15% deficient on emerging skills triggers moderate drift
    sixWeekWindowDays: 42,
    emergingDemandThreshold: 65,
    freshnessFreshDays: 30,
    freshnessAgingDays: 90
});

const FALLBACK_ALIAS_MAP = Object.freeze({
    js: 'javascript',
    reactjs: 'react',
    'react.js': 'react',
    nodejs: 'node.js',
    node: 'node.js',
    postgres: 'postgresql',
    psql: 'postgresql',
    ts: 'typescript',
    ml: 'machine learning',
    nlp: 'natural language processing',
    powerbi: 'power bi',
    genai: 'generative ai',
    k8s: 'kubernetes',
    py: 'python',
    'c sharp': 'c#'
});

function isUuid(val) {
    return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

export function normalizeSkillToken(raw) {
    return String(raw || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
}

function slugify(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'general';
}

export function buildCohortId(branch, cohortYear, targetRole = '') {
    return [slugify(branch || 'all'), cohortYear ? String(cohortYear) : 'all', slugify(targetRole || 'all-roles')].join('-');
}

export function getSnapshotWeekIso(date = new Date()) {
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = d.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day; // Monday UTC
    d.setUTCDate(d.getUTCDate() + diff);
    return d.toISOString().slice(0, 10);
}

/**
 * Loads canonical skills and skill aliases from PostgreSQL for deduplication.
 */
export async function loadSkillResolver(dbQuery = defaultQuery) {
    const skillsRes = await dbQuery('SELECT id, name, category FROM skills ORDER BY name ASC');
    const aliasesRes = await dbQuery('SELECT skill_id, alias, normalized_alias FROM skill_aliases').catch(() => ({ rows: [] }));

    const byId = new Map();
    const byNormalizedName = new Map();

    for (const s of skillsRes.rows || []) {
        byId.set(s.id, s);
        byNormalizedName.set(normalizeSkillToken(s.name), s);
    }

    for (const a of aliasesRes.rows || []) {
        const canonical = byId.get(a.skill_id);
        if (!canonical) continue;
        byNormalizedName.set(normalizeSkillToken(a.alias), canonical);
        byNormalizedName.set(normalizeSkillToken(a.normalized_alias), canonical);
    }

    function resolve(rawNameOrId) {
        if (!rawNameOrId) return null;
        const str = String(rawNameOrId).trim();
        if (byId.has(str)) return byId.get(str);
        const norm = normalizeSkillToken(str);
        if (byNormalizedName.has(norm)) return byNormalizedName.get(norm);
        const mapped = FALLBACK_ALIAS_MAP[norm];
        if (mapped && byNormalizedName.has(mapped)) return byNormalizedName.get(mapped);
        return null;
    }

    function resolveName(rawName) {
        const canonical = resolve(rawName);
        return canonical ? canonical.name : String(rawName || '').trim();
    }

    return { skills: skillsRes.rows || [], byId, resolve, resolveName };
}

/**
 * Pure deterministic severity classifier aligned strictly with SkillBridge-AI.pdf Module 5:
 *  - insufficient_data: no students, no market requirement, or zero verified evidence
 *  - critical: core skill AND >40% batch lacks verified mastery AND drive is within 6 weeks (0..42 days)
 *  - moderate: >40% missing outside 6-week window, OR >=25% missing, OR emerging skill >=15% missing
 *  - low: otherwise
 */
export function classifyDriftSeverity({
    totalStudents,
    evidenceStudentsCount,
    missingCohortPct,
    isCoreSkill = true,
    isEmergingSkill = false,
    hasMarketRequirement = true,
    driveDate = null,
    now = new Date(),
    config = DEFAULT_COHORT_CONFIG
}) {
    if (!hasMarketRequirement) {
        return {
            severity: 'insufficient_data',
            alertWindowType: 'insufficient_data',
            weeksToDrive: null,
            inSixWeekWindow: false,
            reason: 'No verified industry or placement-drive skill requirement found for this role.'
        };
    }

    if (!Number.isFinite(totalStudents) || totalStudents <= 0) {
        return {
            severity: 'insufficient_data',
            alertWindowType: 'insufficient_data',
            weeksToDrive: null,
            inSixWeekWindow: false,
            reason: 'No enrolled students found in this cohort.'
        };
    }

    let weeksToDrive = null;
    let daysToDrive = null;
    let inSixWeekWindow = false;
    if (driveDate) {
        const dMs = new Date(driveDate).getTime();
        if (Number.isFinite(dMs)) {
            daysToDrive = Math.ceil((dMs - now.getTime()) / (24 * 3600 * 1000));
            if (daysToDrive >= 0) {
                weeksToDrive = Math.max(0, Math.ceil(daysToDrive / 7));
                inSixWeekWindow = daysToDrive <= config.sixWeekWindowDays;
            }
        }
    }

    if (!Number.isFinite(evidenceStudentsCount) || evidenceStudentsCount <= 0) {
        return {
            severity: 'insufficient_data',
            alertWindowType: 'insufficient_data',
            weeksToDrive,
            inSixWeekWindow,
            reason: `Insufficient verified evidence: 0 of ${totalStudents} cohort student(s) have server-verified or proctored assessment evidence for this skill (self-reported skills are excluded).`
        };
    }

    const missing = Number(missingCohortPct);
    if (!Number.isFinite(missing)) {
        return {
            severity: 'insufficient_data',
            alertWindowType: 'insufficient_data',
            weeksToDrive,
            inSixWeekWindow,
            reason: 'Unable to calculate deficiency percentage from available evidence.'
        };
    }

    if (isCoreSkill && inSixWeekWindow && missing > config.criticalMissingPct) {
        return {
            severity: 'critical',
            alertWindowType: 'six_week_drive_window',
            weeksToDrive,
            inSixWeekWindow: true,
            reason: `${missing}% of the cohort lacks verified mastery (> ${config.criticalMissingPct}% threshold) in a core requirement within ${weeksToDrive} week(s) of the placement drive.`
        };
    }

    if (missing > config.criticalMissingPct) {
        return {
            severity: 'moderate',
            alertWindowType: 'monitoring',
            weeksToDrive,
            inSixWeekWindow,
            reason: weeksToDrive !== null && !inSixWeekWindow
                ? `${missing}% lacks verified mastery (> ${config.criticalMissingPct}%), but the drive is ${weeksToDrive} week(s) away (outside the 6-week critical window). Flagged for early monitoring.`
                : `${missing}% lacks verified mastery (> ${config.criticalMissingPct}%), with no active placement drive inside the 6-week critical window. Flagged for monitoring.`
        };
    }

    if (missing >= config.moderateMissingPct) {
        return {
            severity: 'moderate',
            alertWindowType: isEmergingSkill ? 'emerging_skill' : 'monitoring',
            weeksToDrive,
            inSixWeekWindow,
            reason: `${missing}% of the cohort is below the verified mastery threshold (${config.moderateMissingPct}%+ moderate drift range).`
        };
    }

    if (isEmergingSkill && missing >= config.emergingDeficitPct) {
        return {
            severity: 'moderate',
            alertWindowType: 'emerging_skill',
            weeksToDrive,
            inSixWeekWindow,
            reason: `Emerging industry skill deficit: ${missing}% lacks verified mastery (>= ${config.emergingDeficitPct}% emerging threshold).`
        };
    }

    return {
        severity: 'low',
        alertWindowType: 'monitoring',
        weeksToDrive,
        inSixWeekWindow,
        reason: `Strong batch alignment: ${Number((100 - missing).toFixed(1))}% verified mastery coverage.`
    };
}

function buildRecommendedActionsForGap({ skillName, targetRole, severity, expectedDemandPct }) {
    const cleanSkill = String(skillName || 'Core Skill');
    const roleLabel = targetRole || 'target placement roles';
    const lower = cleanSkill.toLowerCase();

    if (lower.includes('docker') || lower.includes('container')) {
        return [
            { actionKey: 'docker_lab', title: `${cleanSkill} Practical Deployment Workshop`, description: `Hands-on multi-stage Dockerfile, Compose networking, and container debugging lab tailored for ${roleLabel}.`, expectedHours: 6, priority: severity === 'critical' ? 'critical' : 'high' },
            { actionKey: 'docker_capstone', title: `Containerized API Assessment`, description: `Require students to deploy a tested service container with health checks and verified build logs.`, expectedHours: 4, priority: 'medium' }
        ];
    }
    if (lower.includes('aws') || lower.includes('azure') || lower.includes('cloud')) {
        return [
            { actionKey: 'cloud_weekend_workshop', title: `Weekend ${cleanSkill} Cloud Architecture Workshop`, description: `Guided lab covering IAM least privilege, compute scaling, networking, and cost controls for ${roleLabel}.`, expectedHours: 8, priority: severity === 'critical' ? 'critical' : 'high' }
        ];
    }
    if (lower.includes('react') || lower.includes('frontend')) {
        return [
            { actionKey: 'react_perf_clinic', title: `${cleanSkill} Performance Optimization Training`, description: `Profiling, memoization, accessible state management, and bundle optimization clinic.`, expectedHours: 6, priority: severity === 'critical' ? 'critical' : 'high' }
        ];
    }
    if (lower.includes('system design') || lower.includes('architect')) {
        return [
            { actionKey: 'sys_design_bootcamp', title: 'System Design Practice Programme', description: 'Tradeoff reviews covering caching, partitioning, queues, and fault tolerance with rubric feedback.', expectedHours: 8, priority: severity === 'critical' ? 'critical' : 'high' }
        ];
    }
    if (lower.includes('security') || lower.includes('cyber')) {
        return [
            { actionKey: 'api_security_lab', title: 'Backend API Security Workshop', description: 'OWASP mitigation, parameterized SQL, RBAC enforcement, and token lifecycle audit exercises.', expectedHours: 6, priority: severity === 'critical' ? 'critical' : 'high' }
        ];
    }
    return [
        {
            actionKey: `${slugify(cleanSkill)}_bootcamp`,
            title: `Targeted ${cleanSkill} Skill Readiness Workshop`,
            description: `Focused lab and server-verified assessment to close the ${cleanSkill} gap for ${roleLabel}${expectedDemandPct != null ? ` (observed demand score: ${expectedDemandPct}%)` : ''}.`,
            expectedHours: severity === 'critical' ? 8 : 6,
            priority: severity === 'critical' ? 'critical' : severity === 'moderate' ? 'high' : 'low'
        }
    ];
}

function classifyFreshness(lastTimestamp, hasOnlyDemo = false) {
    if (!lastTimestamp) {
        return { status: 'unavailable', ageDays: null, note: 'No dated job postings available in database.' };
    }
    const ageDays = Math.max(0, Math.floor((Date.now() - new Date(lastTimestamp).getTime()) / (24 * 3600 * 1000)));
    if (hasOnlyDemo) {
        return {
            status: 'limited_demo',
            ageDays,
            note: 'Derived from seeded local database job postings (industry_demo); external live job feeds are not configured.'
        };
    }
    if (ageDays <= DEFAULT_COHORT_CONFIG.freshnessFreshDays) {
        return { status: 'fresh', ageDays, note: `Updated ${ageDays} day(s) ago from verified database job records.` };
    }
    if (ageDays <= DEFAULT_COHORT_CONFIG.freshnessAgingDays) {
        return { status: 'aging', ageDays, note: `Latest market record is ${ageDays} day(s) old.` };
    }
    return { status: 'stale', ageDays, note: `Latest market record is ${ageDays} day(s) old; refresh recommended.` };
}

/**
 * Extracts normalized, deduplicated industry & drive skill requirements strictly from PostgreSQL.
 */
export async function getMarketSkillRequirements({
    targetRole = null,
    driveId = null,
    collegeUserId = null,
    resolver = null,
    dbQuery = defaultQuery
}) {
    const skillResolver = resolver || (await loadSkillResolver(dbQuery));
    const reqMap = new Map(); // canonicalSkillId -> requirement object
    const sources = new Set();
    const sourceUrls = [];
    let latestTs = null;
    let totalPostingsMatched = 0;

    const bumpTimestamp = (ts) => {
        if (!ts) return;
        const ms = new Date(ts).getTime();
        if (!Number.isFinite(ms)) return;
        if (!latestTs || ms > new Date(latestTs).getTime()) {
            latestTs = new Date(ms).toISOString();
        }
    };

    const upsertReq = (skill, { tier = 'core', demandScore = null, growthScore = null, shortageScore = null, postingsCount = 0, source = 'db_job_posting' }) => {
        if (!skill?.id) return;
        const prev = reqMap.get(skill.id);
        if (!prev) {
            reqMap.set(skill.id, {
                skillId: skill.id,
                skillName: skill.name,
                category: skill.category,
                tier,
                demandScore: demandScore != null ? Number(demandScore) : null,
                growthScore: growthScore != null ? Number(growthScore) : null,
                shortageScore: shortageScore != null ? Number(shortageScore) : null,
                postingsCount: Number(postingsCount || 0),
                sources: [source]
            });
            return;
        }
        // Core overrides emerging/preferred; emerging overrides preferred
        const rank = { core: 3, emerging: 2, preferred: 1 };
        if ((rank[tier] || 0) > (rank[prev.tier] || 0)) prev.tier = tier;
        if (demandScore != null && (prev.demandScore == null || Number(demandScore) > prev.demandScore)) prev.demandScore = Number(demandScore);
        if (growthScore != null && (prev.growthScore == null || Number(growthScore) > prev.growthScore)) prev.growthScore = Number(growthScore);
        if (shortageScore != null && (prev.shortageScore == null || Number(shortageScore) > prev.shortageScore)) prev.shortageScore = Number(shortageScore);
        prev.postingsCount += Number(postingsCount || 0);
        if (!prev.sources.includes(source)) prev.sources.push(source);
    };

    // 1. Placement drive explicit requirements (strictly college-owned when driveId passed)
    let driveInfo = null;
    if (driveId && isUuid(driveId) && collegeUserId) {
        const dRes = await dbQuery(
            `SELECT id, company_name, role_title, drive_date, application_deadline, required_skills, status
             FROM placement_drives
             WHERE id = $1 AND college_user_id = $2
             LIMIT 1`,
            [driveId, collegeUserId]
        );
        driveInfo = dRes.rows[0] || null;
        if (driveInfo) {
            sources.add('placement_drive');
            const rawSkills = Array.isArray(driveInfo.required_skills) ? driveInfo.required_skills : [];
            for (const entry of rawSkills) {
                const rawName = typeof entry === 'string' ? entry : (entry?.skill || entry?.name);
                const canonical = skillResolver.resolve(rawName);
                if (canonical) {
                    upsertReq(canonical, { tier: 'core', demandScore: 85, source: 'placement_drive' });
                }
            }
            if (!targetRole && driveInfo.role_title) targetRole = driveInfo.role_title;
        }
    }

    // 2. Real job_postings + job_posting_skills
    const roleFilter = targetRole ? String(targetRole).trim() : '';
    const jpParams = [];
    let jpWhere = '1=1';
    if (roleFilter) {
        jpParams.push(`%${roleFilter}%`);
        jpWhere = `(jr.name ILIKE $1 OR jp.title ILIKE $1)`;
    }
    const jpRes = await dbQuery(
        `SELECT jp.id AS posting_id, jp.source, jp.source_url, jp.posted_at, jp.observed_at,
                jr.name AS role_name, d.name AS district_name,
                jps.skill_id, jps.required_level, jps.importance
         FROM job_postings jp
         LEFT JOIN job_roles jr ON jr.id = jp.job_role_id
         LEFT JOIN districts d ON d.id = jp.district_id
         INNER JOIN job_posting_skills jps ON jps.job_posting_id = jp.id
         WHERE ${jpWhere}
         ORDER BY COALESCE(jp.observed_at, jp.posted_at, jp.created_at) DESC
         LIMIT 500`,
        jpParams
    );

    const seenPostings = new Set();
    for (const row of jpRes.rows || []) {
        seenPostings.add(row.posting_id);
        if (row.source) sources.add(row.source);
        if (row.source_url && sourceUrls.length < 10 && !sourceUrls.includes(row.source_url)) {
            sourceUrls.push(row.source_url);
        }
        bumpTimestamp(row.observed_at || row.posted_at || null);
        const canonical = skillResolver.resolve(row.skill_id);
        if (!canonical) continue;
        const importance = Number(row.importance ?? row.required_level ?? 70);
        const tier = importance >= 70 ? 'core' : importance >= 45 ? 'emerging' : 'preferred';
        upsertReq(canonical, { tier, demandScore: Math.min(100, Math.round(importance)), postingsCount: 1, source: row.source || 'job_posting' });
    }
    totalPostingsMatched = seenPostings.size;

    // 3. Skill demand scores (LMI table)
    const sdParams = [];
    let sdWhere = '1=1';
    if (roleFilter) {
        sdParams.push(`%${roleFilter}%`);
        sdWhere = `jr.name ILIKE $1`;
    }
    const sdRes = await dbQuery(
        `SELECT sds.skill_id, sds.demand_score, sds.growth_score, sds.shortage_score, sds.calculated_at
         FROM skill_demand_scores sds
         LEFT JOIN job_roles jr ON jr.id = sds.job_role_id
         WHERE ${sdWhere}
         ORDER BY sds.calculated_at DESC
         LIMIT 300`,
        sdParams
    );
    for (const row of sdRes.rows || []) {
        sources.add('skill_demand_scores');
        bumpTimestamp(row.calculated_at);
        const canonical = skillResolver.resolve(row.skill_id);
        if (!canonical) continue;
        const demand = row.demand_score != null ? Number(row.demand_score) : null;
        const growth = row.growth_score != null ? Number(row.growth_score) : null;
        const shortage = row.shortage_score != null ? Number(row.shortage_score) : null;
        const isEmerging = (growth != null && growth >= 60) || (demand != null && demand >= DEFAULT_COHORT_CONFIG.emergingDemandThreshold);
        const tier = (demand != null && demand >= 75) ? 'core' : isEmerging ? 'emerging' : 'preferred';
        upsertReq(canonical, { tier, demandScore: demand, growthScore: growth, shortageScore: shortage, source: 'skill_demand_scores' });
    }

    const sourceList = [...sources];
    const hasOnlyDemo = sourceList.length > 0 && sourceList.every((s) => s === 'industry_demo' || s === 'skill_demand_scores');

    return {
        targetRole: targetRole || null,
        driveInfo,
        requirements: [...reqMap.values()].sort((a, b) => (b.demandScore ?? 0) - (a.demandScore ?? 0)),
        dataSources: sourceList,
        sourceUrls,
        postingsMatched: totalPostingsMatched,
        lastRefreshAt: latestTs,
        freshness: classifyFreshness(latestTs, hasOnlyDemo && totalPostingsMatched > 0 && !sourceList.includes('placement_drive'))
    };
}

/**
 * Aggregates ONLY trusted server-verified / proctored evidence per student & canonical skill ID.
 * Self-reported skills (`user_skills.source IN ('manual','self_reported')` and
 * `assessments.verification_level = 'self_reported'`) are STRICTLY EXCLUDED.
 *
 * Returns Map<studentId, Map<canonicalSkillId, { score, sampleCount, sources, highestLevel }>>
 */
export async function computeVerifiedSkillEvidenceMap(studentIds = [], resolver = null, dbQuery = defaultQuery) {
    const result = new Map();
    if (!studentIds.length) return result;
    const skillResolver = resolver || (await loadSkillResolver(dbQuery));

    const addSample = (studentId, canonicalSkill, score, weight, source, level) => {
        if (!canonicalSkill?.id) return;
        const num = Number(score);
        if (!Number.isFinite(num)) return;
        const clamped = Math.max(0, Math.min(100, num));
        let studentMap = result.get(studentId);
        if (!studentMap) {
            studentMap = new Map();
            result.set(studentId, studentMap);
        }
        let bucket = studentMap.get(canonicalSkill.id);
        if (!bucket) {
            bucket = { weightedSum: 0, weightTotal: 0, sampleCount: 0, sources: new Set(), highestLevel: level };
            studentMap.set(canonicalSkill.id, bucket);
        }
        bucket.weightedSum += clamped * weight;
        bucket.weightTotal += weight;
        bucket.sampleCount += 1;
        bucket.sources.add(source);
        if (level === 'proctored_verified' || (level === 'server_verified' && bucket.highestLevel !== 'proctored_verified')) {
            bucket.highestLevel = level;
        }
    };

    // 1. Verified Assessments ONLY (never self_reported!)
    const assRes = await dbQuery(
        `SELECT a.user_id, a.skill_id, a.score, a.max_score, a.verification_level, a.metadata
         FROM assessments a
         WHERE a.user_id = ANY($1::uuid[])
           AND a.verification_level IN ('server_verified', 'proctored_verified')
           AND a.max_score > 0`,
        [studentIds]
    );
    for (const row of assRes.rows || []) {
        const canonical = skillResolver.resolve(row.skill_id || row.metadata?.skill);
        if (!canonical) continue;
        const pct = (Number(row.score) / Number(row.max_score)) * 100;
        const weight = row.verification_level === 'proctored_verified' ? 1.0 : 0.85;
        addSample(row.user_id, canonical, pct, weight, row.verification_level, row.verification_level);
    }

    // 2. Accepted Coding Arena submissions mapped via problem topic_tags
    const codingRes = await dbQuery(
        `SELECT cs.user_id, cs.weighted_score, cs.passed_count, cs.total_count, cs.language, cp.topic_tags
         FROM coding_submissions cs
         INNER JOIN coding_problems cp ON cp.id = cs.problem_id
         WHERE cs.user_id = ANY($1::uuid[])
           AND (cs.status = 'accepted' OR LOWER(COALESCE(cs.verdict, '')) = 'accepted')`,
        [studentIds]
    );
    for (const row of codingRes.rows || []) {
        const scorePct = row.weighted_score != null
            ? Number(row.weighted_score)
            : row.total_count > 0
                ? (Number(row.passed_count) / Number(row.total_count)) * 100
                : 100;
        const tags = Array.isArray(row.topic_tags) ? row.topic_tags : [];
        const langCanonical = skillResolver.resolve(row.language);
        if (langCanonical) {
            addSample(row.user_id, langCanonical, scorePct, 0.9, 'coding_arena', 'server_verified');
        }
        for (const tag of tags) {
            const tagCanonical = skillResolver.resolve(tag);
            if (tagCanonical) {
                addSample(row.user_id, tagCanonical, scorePct, 0.9, 'coding_arena', 'server_verified');
            }
        }
    }

    // 3. Completed Mock Interviews (AI-assisted evidence — lower weight 0.7)
    const intRes = await dbQuery(
        `SELECT i.user_id, i.overall_score, i.dsa_score, i.system_design_score, i.rubric_breakdown
         FROM interview_sessions i
         WHERE i.user_id = ANY($1::uuid[])
           AND i.status = 'completed'
           AND i.overall_score IS NOT NULL`,
        [studentIds]
    );
    for (const row of intRes.rows || []) {
        const dsaSkill = skillResolver.resolve('Data Structures') || skillResolver.resolve('Algorithms') || skillResolver.resolve('DSA');
        if (dsaSkill && row.dsa_score != null) {
            addSample(row.user_id, dsaSkill, row.dsa_score, 0.7, 'mock_interview_ai', 'server_verified');
        }
        const sysSkill = skillResolver.resolve('System Design');
        if (sysSkill && row.system_design_score != null) {
            addSample(row.user_id, sysSkill, row.system_design_score, 0.7, 'mock_interview_ai', 'server_verified');
        }
    }

    // Finalize weighted averages
    const finalized = new Map();
    for (const [sid, sMap] of result.entries()) {
        const out = new Map();
        for (const [skillId, b] of sMap.entries()) {
            out.set(skillId, {
                score: Math.round((b.weightedSum / b.weightTotal) * 10) / 10,
                sampleCount: b.sampleCount,
                sources: [...b.sources],
                highestLevel: b.highestLevel
            });
        }
        finalized.set(sid, out);
    }
    return finalized;
}

/**
 * Evaluates a single college-scoped cohort against canonical industry/drive requirements.
 */
export async function evaluateCohortReadiness({
    collegeUserId,
    branch = null,
    cohortYear = null,
    department = null,
    targetRole = null,
    driveId = null,
    masteryThreshold = DEFAULT_COHORT_CONFIG.masteryThreshold,
    resolver = null,
    dbQuery = defaultQuery
}) {
    const skillResolver = resolver || (await loadSkillResolver(dbQuery));
    const config = { ...DEFAULT_COHORT_CONFIG, masteryThreshold: Math.max(40, Math.min(95, Number(masteryThreshold) || DEFAULT_COHORT_CONFIG.masteryThreshold)) };

    const params = [collegeUserId];
    const where = ["ce.college_id = $1", "ce.status = 'approved'", "u.role = 'student'", "COALESCE(u.is_active, TRUE) = TRUE"];
    if (branch) {
        params.push(branch);
        where.push(`LOWER(COALESCE(sp.branch, 'Unassigned')) = LOWER($${params.length})`);
    }
    if (cohortYear != null && Number.isInteger(Number(cohortYear))) {
        params.push(Number(cohortYear));
        where.push(`sp.cohort_year = $${params.length}`);
    }
    if (targetRole) {
        params.push(targetRole);
        where.push(`LOWER(COALESCE(sp.target_role, '')) = LOWER($${params.length})`);
    }

    const studentsRes = await dbQuery(
        `SELECT u.id, u.name, sp.branch, sp.cohort_year, sp.target_role, sp.academic_year, sp.cgpa::float AS cgpa
         FROM college_enrollments ce
         INNER JOIN users u ON u.id = ce.student_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE ${where.join(' AND ')}
         ORDER BY u.name ASC`,
        params
    );
    const students = studentsRes.rows || [];
    const studentIds = students.map((s) => s.id);

    // Resolve nearest upcoming open placement drive for this college if driveId not explicitly passed
    let effectiveDriveId = driveId;
    let effectiveDriveDate = null;
    if (!effectiveDriveId) {
        const dParams = [collegeUserId];
        let dWhere = "college_user_id = $1 AND status IN ('open', 'draft') AND drive_date IS NOT NULL AND drive_date >= CURRENT_DATE";
        if (targetRole) {
            dParams.push(`%${targetRole}%`);
            dWhere += ` AND role_title ILIKE $${dParams.length}`;
        }
        const upcomingRes = await dbQuery(
            `SELECT id, role_title, company_name, drive_date FROM placement_drives WHERE ${dWhere} ORDER BY drive_date ASC LIMIT 1`,
            dParams
        );
        if (upcomingRes.rows[0]) {
            effectiveDriveId = upcomingRes.rows[0].id;
            effectiveDriveDate = upcomingRes.rows[0].drive_date;
        }
    }

    const market = await getMarketSkillRequirements({
        targetRole,
        driveId: effectiveDriveId,
        collegeUserId,
        resolver: skillResolver,
        dbQuery
    });
    if (market.driveInfo?.drive_date) {
        effectiveDriveDate = market.driveInfo.drive_date;
    }

    const evidenceMap = await computeVerifiedSkillEvidenceMap(studentIds, skillResolver, dbQuery);
    const totalStudents = students.length;

    const skillsBreakdown = [];
    for (const req of market.requirements) {
        let verifiedMasteryCount = 0;
        let belowThresholdCount = 0;
        let insufficientEvidenceCount = 0;
        let confSum = 0;
        let confCount = 0;
        const gapStudentIds = [];

        for (const student of students) {
            const ev = evidenceMap.get(student.id)?.get(req.skillId);
            if (!ev) {
                insufficientEvidenceCount += 1;
                gapStudentIds.push(student.id);
                continue;
            }
            confSum += ev.score;
            confCount += 1;
            if (ev.score >= config.masteryThreshold) {
                verifiedMasteryCount += 1;
            } else {
                belowThresholdCount += 1;
                gapStudentIds.push(student.id);
            }
        }

        const coveragePct = totalStudents > 0 ? Math.round((verifiedMasteryCount / totalStudents) * 1000) / 10 : null;
        const missingCohortPct = totalStudents > 0 ? Math.round(((totalStudents - verifiedMasteryCount) / totalStudents) * 1000) / 10 : null;
        const avgVerifiedConfidence = confCount > 0 ? Math.round((confSum / confCount) * 10) / 10 : null;

        const classification = classifyDriftSeverity({
            totalStudents,
            evidenceStudentsCount: confCount,
            missingCohortPct,
            isCoreSkill: req.tier === 'core',
            isEmergingSkill: req.tier === 'emerging',
            hasMarketRequirement: true,
            driveDate: effectiveDriveDate,
            config
        });

        skillsBreakdown.push({
            skillId: req.skillId,
            skillName: req.skillName,
            category: req.category,
            tier: req.tier,
            demandScore: req.demandScore,
            growthScore: req.growthScore,
            shortageScore: req.shortageScore,
            sources: req.sources,
            totalStudents,
            verifiedMasteryCount,
            belowThresholdCount,
            insufficientEvidenceCount,
            coveragePct,
            missingCohortPct,
            avgVerifiedConfidence,
            severity: classification.severity,
            alertWindowType: classification.alertWindowType,
            weeksToDrive: classification.weeksToDrive,
            inSixWeekWindow: classification.inSixWeekWindow,
            reason: classification.reason,
            gapStudentIds,
            recommendedActions: buildRecommendedActionsForGap({
                skillName: req.skillName,
                targetRole: targetRole || market.targetRole,
                severity: classification.severity,
                expectedDemandPct: req.demandScore
            })
        });
    }

    // Determine overall cohort severity conservatively
    const severities = skillsBreakdown.map((s) => s.severity);
    let overallSeverity = 'insufficient_data';
    if (severities.includes('critical')) overallSeverity = 'critical';
    else if (severities.includes('moderate')) overallSeverity = 'moderate';
    else if (severities.includes('low')) overallSeverity = 'low';

    const scoredSkills = skillsBreakdown.filter((s) => s.coveragePct !== null && s.severity !== 'insufficient_data');
    const overallCoveragePct = scoredSkills.length
        ? Math.round((scoredSkills.reduce((acc, s) => acc + s.coveragePct, 0) / scoredSkills.length) * 10) / 10
        : null;

    const cohortBranchLabel = branch || 'All Branches';
    return {
        cohortId: buildCohortId(cohortBranchLabel, cohortYear, targetRole || market.targetRole || 'all-roles'),
        collegeUserId,
        branch: cohortBranchLabel,
        department: department || cohortBranchLabel,
        cohortYear: cohortYear != null ? Number(cohortYear) : null,
        targetRole: targetRole || market.targetRole || null,
        targetDriveId: effectiveDriveId || null,
        driveDate: effectiveDriveDate || null,
        masteryThreshold: config.masteryThreshold,
        totalStudents,
        overallCoveragePct,
        overallSeverity,
        skills: skillsBreakdown,
        marketFreshness: market.freshness,
        dataSources: market.dataSources,
        lastRefreshAt: market.lastRefreshAt,
        postingsMatched: market.postingsMatched,
        students
    };
}

/**
 * Discovers distinct cohorts within a single college (strict college isolation).
 */
export async function listCollegeCohorts(collegeUserId, filters = {}, dbQuery = defaultQuery) {
    const params = [collegeUserId];
    const where = ["ce.college_id = $1", "ce.status = 'approved'", "u.role = 'student'", "COALESCE(u.is_active, TRUE) = TRUE"];
    if (filters.branch) {
        params.push(filters.branch);
        where.push(`LOWER(COALESCE(sp.branch, 'Unassigned')) = LOWER($${params.length})`);
    }
    if (filters.cohortYear != null && filters.cohortYear !== '') {
        params.push(Number.parseInt(filters.cohortYear, 10));
        where.push(`sp.cohort_year = $${params.length}`);
    }
    if (filters.targetRole) {
        params.push(filters.targetRole);
        where.push(`LOWER(COALESCE(sp.target_role, '')) = LOWER($${params.length})`);
    }

    const res = await dbQuery(
        `SELECT
             COALESCE(NULLIF(TRIM(sp.branch), ''), 'Unassigned') AS branch,
             sp.cohort_year,
             NULLIF(TRIM(sp.target_role), '') AS target_role,
             COUNT(DISTINCT u.id)::int AS student_count
         FROM college_enrollments ce
         INNER JOIN users u ON u.id = ce.student_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE ${where.join(' AND ')}
         GROUP BY COALESCE(NULLIF(TRIM(sp.branch), ''), 'Unassigned'), sp.cohort_year, NULLIF(TRIM(sp.target_role), '')
         ORDER BY student_count DESC, branch ASC`,
        params
    );

    return res.rows.map((r) => ({
        cohortId: buildCohortId(r.branch, r.cohort_year, r.target_role || 'all-roles'),
        branch: r.branch,
        cohortYear: r.cohort_year,
        targetRole: r.target_role,
        studentCount: r.student_count
    }));
}

export async function getCohortReadinessOverview(collegeUserId, filters = {}, dbQuery = defaultQuery) {
    const resolver = await loadSkillResolver(dbQuery);
    const cohortDefs = await listCollegeCohorts(collegeUserId, filters, dbQuery);
    const masteryThreshold = filters.masteryThreshold ? Number(filters.masteryThreshold) : DEFAULT_COHORT_CONFIG.masteryThreshold;

    const cohorts = [];
    let totalStudentsAnalyzed = 0;
    const skillAggMap = new Map();
    const roleAggMap = new Map();

    for (const def of cohortDefs.slice(0, 20)) {
        const evalRes = await evaluateCohortReadiness({
            collegeUserId,
            branch: def.branch,
            cohortYear: def.cohortYear,
            targetRole: filters.targetRole || def.targetRole,
            driveId: filters.driveId || null,
            masteryThreshold,
            resolver,
            dbQuery
        });
        if (filters.severity && evalRes.overallSeverity !== filters.severity) continue;

        totalStudentsAnalyzed += evalRes.totalStudents;
        cohorts.push({
            cohortId: evalRes.cohortId,
            branch: evalRes.branch,
            cohortYear: evalRes.cohortYear,
            targetRole: evalRes.targetRole,
            targetDriveId: evalRes.targetDriveId,
            driveDate: evalRes.driveDate,
            totalStudents: evalRes.totalStudents,
            overallCoveragePct: evalRes.overallCoveragePct,
            overallSeverity: evalRes.overallSeverity,
            criticalSkillsCount: evalRes.skills.filter((s) => s.severity === 'critical').length,
            moderateSkillsCount: evalRes.skills.filter((s) => s.severity === 'moderate').length,
            insufficientSkillsCount: evalRes.skills.filter((s) => s.severity === 'insufficient_data').length,
            lowestSkills: evalRes.skills
                .filter((s) => s.coveragePct !== null && s.severity !== 'insufficient_data')
                .sort((a, b) => a.coveragePct - b.coveragePct)
                .slice(0, 3)
                .map((s) => ({ skillName: s.skillName, coveragePct: s.coveragePct, severity: s.severity })),
            marketFreshness: evalRes.marketFreshness
        });

        for (const s of evalRes.skills) {
            const agg = skillAggMap.get(s.skillId) || {
                skillId: s.skillId, skillName: s.skillName, category: s.category, tier: s.tier,
                demandScore: s.demandScore, totalStudents: 0, verifiedMasteryCount: 0,
                belowThresholdCount: 0, insufficientEvidenceCount: 0
            };
            agg.totalStudents += s.totalStudents;
            agg.verifiedMasteryCount += s.verifiedMasteryCount;
            agg.belowThresholdCount += s.belowThresholdCount;
            agg.insufficientEvidenceCount += s.insufficientEvidenceCount;
            if (s.demandScore != null && (agg.demandScore == null || s.demandScore > agg.demandScore)) agg.demandScore = s.demandScore;
            skillAggMap.set(s.skillId, agg);
        }

        const roleKey = evalRes.targetRole || 'General Placement';
        const rAgg = roleAggMap.get(roleKey) || { role: roleKey, cohorts: 0, students: 0, coverageSum: 0, coverageCount: 0 };
        rAgg.cohorts += 1;
        rAgg.students += evalRes.totalStudents;
        if (evalRes.overallCoveragePct !== null) {
            rAgg.coverageSum += evalRes.overallCoveragePct;
            rAgg.coverageCount += 1;
        }
        roleAggMap.set(roleKey, rAgg);
    }

    const skillCoverage = [...skillAggMap.values()].map((s) => ({
        ...s,
        coveragePct: s.totalStudents > 0 ? Math.round((s.verifiedMasteryCount / s.totalStudents) * 1000) / 10 : null,
        missingCohortPct: s.totalStudents > 0 ? Math.round(((s.totalStudents - s.verifiedMasteryCount) / s.totalStudents) * 1000) / 10 : null
    }));

    const roleReadiness = [...roleAggMap.values()].map((r) => ({
        role: r.role,
        cohorts: r.cohorts,
        students: r.students,
        avgCoveragePct: r.coverageCount > 0 ? Math.round((r.coverageSum / r.coverageCount) * 10) / 10 : null
    }));

    const drivesRes = await dbQuery(
        `SELECT id, company_name, role_title, drive_date, status
         FROM placement_drives
         WHERE college_user_id = $1 AND status IN ('open', 'draft')
         ORDER BY drive_date ASC NULLS LAST
         LIMIT 10`,
        [collegeUserId]
    );

    const alertsRes = await dbQuery(
        `SELECT a.*, s.name AS skill_name
         FROM cohort_drift_alerts a
         INNER JOIN skills s ON s.id = a.skill_id
         WHERE a.college_user_id = $1
         ORDER BY a.created_at DESC
         LIMIT 10`,
        [collegeUserId]
    );

    const scoredCohorts = cohorts.filter((c) => c.overallCoveragePct !== null);
    const overallReadinessPct = scoredCohorts.length
        ? Math.round((scoredCohorts.reduce((acc, c) => acc + c.overallCoveragePct, 0) / scoredCohorts.length) * 10) / 10
        : null;

    const marketMeta = await getMarketSkillRequirements({ targetRole: filters.targetRole || null, collegeUserId, resolver, dbQuery });

    return {
        summary: {
            totalStudentsAnalyzed,
            totalCohortsAnalyzed: cohorts.length,
            overallReadinessPct,
            lowDriftCohorts: cohorts.filter((c) => c.overallSeverity === 'low').length,
            moderateDriftCohorts: cohorts.filter((c) => c.overallSeverity === 'moderate').length,
            criticalDriftCohorts: cohorts.filter((c) => c.overallSeverity === 'critical').length,
            insufficientDataCohorts: cohorts.filter((c) => c.overallSeverity === 'insufficient_data').length,
            masteryThreshold
        },
        cohorts,
        skillCoverage: skillCoverage.sort((a, b) => (a.coveragePct ?? 101) - (b.coveragePct ?? 101)),
        highestDemandSkills: [...skillCoverage].sort((a, b) => (b.demandScore ?? 0) - (a.demandScore ?? 0)).slice(0, 6),
        lowestCoverageCoreSkills: skillCoverage.filter((s) => s.tier === 'core' && s.coveragePct !== null).slice(0, 6),
        emergingSkills: skillCoverage.filter((s) => s.tier === 'emerging').slice(0, 6),
        roleReadiness,
        upcomingDrives: drivesRes.rows,
        recentAlerts: alertsRes.rows,
        dataFreshness: marketMeta.freshness,
        dataSources: marketMeta.dataSources
    };
}

export async function getCohortReadinessDetail(collegeUserId, cohortId, filters = {}, dbQuery = defaultQuery) {
    const cohorts = await listCollegeCohorts(collegeUserId, {}, dbQuery);
    const target = cohorts.find((c) => c.cohortId === cohortId);
    if (!target) throw new NotFoundError('Cohort');

    return evaluateCohortReadiness({
        collegeUserId,
        branch: target.branch,
        cohortYear: target.cohortYear,
        targetRole: target.targetRole,
        driveId: filters.driveId || null,
        masteryThreshold: filters.masteryThreshold,
        dbQuery
    });
}

async function appendAlertHistory(alertId, payload, dbQuery = defaultQuery) {
    await dbQuery(
        `INSERT INTO cohort_drift_alert_history
            (alert_id, actor_id, event_type, previous_severity, new_severity, previous_status, new_status, note, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
        [
            alertId,
            payload.actorId || null,
            payload.eventType,
            payload.previousSeverity || null,
            payload.newSeverity || null,
            payload.previousStatus || null,
            payload.newStatus || null,
            payload.note || null,
            JSON.stringify(payload.metadata || {})
        ]
    );
}

/**
 * Upserts a drift alert for the weekly snapshot, preventing duplicates for unchanged conditions
 * and reopening previously resolved alerts when a new moderate/critical gap is detected.
 */
export async function upsertCohortDriftAlert(alertInput, dbQuery = defaultQuery) {
    const snapshotWeek = alertInput.snapshotWeek || getSnapshotWeekIso();
    const roleKey = alertInput.targetRole || '';

    const existingRes = await dbQuery(
        `SELECT * FROM cohort_drift_alerts
         WHERE college_user_id = $1
           AND cohort_branch = $2
           AND COALESCE(cohort_year, 0) = COALESCE($3::int, 0)
           AND COALESCE(target_role, '') = $4
           AND skill_id = $5
           AND snapshot_week = $6::date
         LIMIT 1`,
        [alertInput.collegeUserId, alertInput.cohortBranch, alertInput.cohortYear ?? null, roleKey, alertInput.skillId, snapshotWeek]
    );
    const existing = existingRes.rows[0];

    if (!existing) {
        const ins = await dbQuery(
            `INSERT INTO cohort_drift_alerts
                (college_user_id, cohort_id, cohort_branch, department, cohort_year, target_role, target_drive_id,
                 skill_id, batch_proficiency_pct, market_demand_pct, missing_cohort_pct, weeks_to_drive,
                 severity, alert_window_type, classification_reason, students_analyzed,
                 verified_mastery_count, below_threshold_count, insufficient_evidence_count,
                 avg_verified_confidence, recommended_actions, data_source_summary, snapshot_week, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21::jsonb, $22::jsonb, $23::date, 'open')
             RETURNING *`,
            [
                alertInput.collegeUserId,
                alertInput.cohortId,
                alertInput.cohortBranch,
                alertInput.department || alertInput.cohortBranch,
                alertInput.cohortYear ?? null,
                alertInput.targetRole || null,
                alertInput.targetDriveId || null,
                alertInput.skillId,
                alertInput.batchProficiencyPct,
                alertInput.marketDemandPct,
                alertInput.missingCohortPct,
                alertInput.weeksToDrive,
                alertInput.severity,
                alertInput.alertWindowType,
                alertInput.reason,
                alertInput.studentsAnalyzed,
                alertInput.verifiedMasteryCount,
                alertInput.belowThresholdCount,
                alertInput.insufficientEvidenceCount,
                alertInput.avgVerifiedConfidence,
                JSON.stringify(alertInput.recommendedActions || []),
                JSON.stringify(alertInput.dataSourceSummary || {}),
                snapshotWeek
            ]
        );
        const created = ins.rows[0];
        await appendAlertHistory(created.id, {
            eventType: 'detected',
            newSeverity: created.severity,
            newStatus: 'open',
            note: alertInput.reason
        }, dbQuery);
        return { action: 'created', alert: created };
    }

    const shouldReopen = existing.status === 'resolved' && ['moderate', 'critical'].includes(alertInput.severity);
    const nextStatus = shouldReopen ? 'reopened' : existing.status;
    const unchanged =
        existing.severity === alertInput.severity &&
        Number(existing.missing_cohort_pct ?? -1) === Number(alertInput.missingCohortPct ?? -1) &&
        existing.students_analyzed === alertInput.studentsAnalyzed &&
        !shouldReopen;

    if (unchanged) {
        return { action: 'unchanged', alert: existing };
    }

    const upd = await dbQuery(
        `UPDATE cohort_drift_alerts
         SET batch_proficiency_pct = $2,
             market_demand_pct = $3,
             missing_cohort_pct = $4,
             weeks_to_drive = $5,
             severity = $6,
             alert_window_type = $7,
             classification_reason = $8,
             students_analyzed = $9,
             verified_mastery_count = $10,
             below_threshold_count = $11,
             insufficient_evidence_count = $12,
             avg_verified_confidence = $13,
             recommended_actions = $14::jsonb,
             status = $15,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
            existing.id,
            alertInput.batchProficiencyPct,
            alertInput.marketDemandPct,
            alertInput.missingCohortPct,
            alertInput.weeksToDrive,
            alertInput.severity,
            alertInput.alertWindowType,
            alertInput.reason,
            alertInput.studentsAnalyzed,
            alertInput.verifiedMasteryCount,
            alertInput.belowThresholdCount,
            alertInput.insufficientEvidenceCount,
            alertInput.avgVerifiedConfidence,
            JSON.stringify(alertInput.recommendedActions || []),
            nextStatus
        ]
    );
    const updated = upd.rows[0];
    await appendAlertHistory(updated.id, {
        eventType: shouldReopen ? 'reopened' : 'updated',
        previousSeverity: existing.severity,
        newSeverity: updated.severity,
        previousStatus: existing.status,
        newStatus: nextStatus,
        note: alertInput.reason
    }, dbQuery);
    return { action: shouldReopen ? 'reopened' : 'updated', alert: updated };
}

export async function listDriftAlerts({ collegeUserId = null, assignedTo = null, filters = {}, dbQuery = defaultQuery }) {
    const params = [];
    const where = ['1=1'];
    if (collegeUserId) {
        params.push(collegeUserId);
        where.push(`a.college_user_id = $${params.length}`);
    }
    if (assignedTo) {
        params.push(assignedTo);
        where.push(`(a.assigned_to = $${params.length} OR a.college_user_id = (SELECT college_user_id FROM faculty_profiles WHERE user_id = $${params.length} LIMIT 1))`);
    }
    if (filters.severity && ['insufficient_data', 'low', 'moderate', 'critical'].includes(filters.severity)) {
        params.push(filters.severity);
        where.push(`a.severity = $${params.length}`);
    }
    if (filters.status && ['open', 'acknowledged', 'resolved', 'reopened'].includes(filters.status)) {
        params.push(filters.status);
        where.push(`a.status = $${params.length}`);
    }
    if (filters.branch) {
        params.push(filters.branch);
        where.push(`LOWER(a.cohort_branch) = LOWER($${params.length})`);
    }
    if (filters.targetRole) {
        params.push(`%${filters.targetRole}%`);
        where.push(`COALESCE(a.target_role, '') ILIKE $${params.length}`);
    }

    const res = await dbQuery(
        `SELECT a.*, s.name AS skill_name, s.category AS skill_category,
                owner.name AS assigned_to_name, ack.name AS acknowledged_by_name,
                resv.name AS resolved_by_name, pd.company_name AS drive_company, pd.role_title AS drive_role
         FROM cohort_drift_alerts a
         INNER JOIN skills s ON s.id = a.skill_id
         LEFT JOIN users owner ON owner.id = a.assigned_to
         LEFT JOIN users ack ON ack.id = a.acknowledged_by
         LEFT JOIN users resv ON resv.id = a.resolved_by
         LEFT JOIN placement_drives pd ON pd.id = a.target_drive_id
         WHERE ${where.join(' AND ')}
         ORDER BY CASE a.severity WHEN 'critical' THEN 0 WHEN 'moderate' THEN 1 WHEN 'insufficient_data' THEN 2 ELSE 3 END,
                  a.snapshot_week DESC, a.updated_at DESC
         LIMIT 100`,
        params
    );
    return { alerts: res.rows };
}

export async function getDriftAlertDetail(collegeUserId, alertId, dbQuery = defaultQuery) {
    if (!isUuid(alertId)) throw new ValidationError('Invalid alert ID.');
    const res = await dbQuery(
        `SELECT a.*, s.name AS skill_name, s.category AS skill_category,
                owner.name AS assigned_to_name
         FROM cohort_drift_alerts a
         INNER JOIN skills s ON s.id = a.skill_id
         LEFT JOIN users owner ON owner.id = a.assigned_to
         WHERE a.id = $1 AND a.college_user_id = $2
         LIMIT 1`,
        [alertId, collegeUserId]
    );
    if (!res.rows.length) throw new NotFoundError('Drift alert');

    const historyRes = await dbQuery(
        `SELECT h.*, u.name AS actor_name
         FROM cohort_drift_alert_history h
         LEFT JOIN users u ON u.id = h.actor_id
         WHERE h.alert_id = $1
         ORDER BY h.created_at DESC`,
        [alertId]
    );
    return { alert: res.rows[0], history: historyRes.rows };
}

export async function acknowledgeDriftAlert({ collegeUserId, alertId, actorId, note = null, assignedTo = null, dbQuery = defaultQuery }) {
    if (!isUuid(alertId)) throw new ValidationError('Invalid alert ID.');
    const existingRes = await dbQuery(
        'SELECT * FROM cohort_drift_alerts WHERE id = $1 AND college_user_id = $2 LIMIT 1',
        [alertId, collegeUserId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Drift alert');

    if (assignedTo && isUuid(assignedTo)) {
        const facCheck = await dbQuery(
            'SELECT 1 FROM faculty_profiles WHERE user_id = $1 AND college_user_id = $2 LIMIT 1',
            [assignedTo, collegeUserId]
        );
        if (!facCheck.rows.length) throw new AuthorizationError('Assigned owner must be faculty in your college.');
    }

    const upd = await dbQuery(
        `UPDATE cohort_drift_alerts
         SET status = 'acknowledged',
             acknowledged_by = $2::uuid,
             acknowledged_at = NOW(),
             assigned_to = COALESCE($3::uuid, assigned_to),
             internal_notes = COALESCE($4::text, internal_notes),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [alertId, actorId, assignedTo && isUuid(assignedTo) ? assignedTo : null, note ? String(note).slice(0, 2000) : null]
    );
    await appendAlertHistory(alertId, {
        actorId,
        eventType: 'acknowledged',
        previousStatus: existing.status,
        newStatus: 'acknowledged',
        note: note || 'Alert acknowledged by college administrator.'
    }, dbQuery);
    return { alert: upd.rows[0] };
}

export async function resolveDriftAlert({ collegeUserId, alertId, actorId, note = null, dbQuery = defaultQuery }) {
    if (!isUuid(alertId)) throw new ValidationError('Invalid alert ID.');
    const existingRes = await dbQuery(
        'SELECT * FROM cohort_drift_alerts WHERE id = $1 AND college_user_id = $2 LIMIT 1',
        [alertId, collegeUserId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Drift alert');

    const upd = await dbQuery(
        `UPDATE cohort_drift_alerts
         SET status = 'resolved',
             resolved_by = $2::uuid,
             resolved_at = NOW(),
             internal_notes = COALESCE($3::text, internal_notes),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [alertId, actorId, note ? String(note).slice(0, 2000) : null]
    );
    await appendAlertHistory(alertId, {
        actorId,
        eventType: 'resolved',
        previousStatus: existing.status,
        newStatus: 'resolved',
        note: note || 'Alert marked resolved.'
    }, dbQuery);
    return { alert: upd.rows[0] };
}

export async function listInterventions({ collegeUserId = null, ownerId = null, filters = {}, dbQuery = defaultQuery }) {
    const params = [];
    const where = ['1=1'];
    if (collegeUserId) {
        params.push(collegeUserId);
        where.push(`ci.college_user_id = $${params.length}`);
    }
    if (ownerId) {
        params.push(ownerId);
        where.push(`(ci.owner_id = $${params.length} OR ci.college_user_id = (SELECT college_user_id FROM faculty_profiles WHERE user_id = $${params.length} LIMIT 1))`);
    }
    if (filters.status && ['planned', 'active', 'completed', 'dismissed'].includes(filters.status)) {
        params.push(filters.status);
        where.push(`ci.status = $${params.length}`);
    }
    if (filters.approvalStatus && ['pending', 'approved', 'rejected'].includes(filters.approvalStatus)) {
        params.push(filters.approvalStatus);
        where.push(`ci.approval_status = $${params.length}`);
    }

    const res = await dbQuery(
        `SELECT ci.*, s.name AS skill_name, u.name AS owner_name, ap.name AS approved_by_name
         FROM curriculum_interventions ci
         LEFT JOIN skills s ON s.id = ci.skill_id
         LEFT JOIN users u ON u.id = ci.owner_id
         LEFT JOIN users ap ON ap.id = ci.approved_by
         WHERE ${where.join(' AND ')}
         ORDER BY CASE ci.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                  ci.updated_at DESC
         LIMIT 100`,
        params
    );
    return { interventions: res.rows };
}

export async function createIntervention({ collegeUserId, payload = {}, dbQuery = defaultQuery }) {
    const title = String(payload.title || '').trim();
    if (!title) throw new ValidationError('Intervention title is required.');
    const actionKey = String(payload.actionKey || slugify(title)).slice(0, 120);
    const priority = ['low', 'medium', 'high', 'critical'].includes(payload.priority) ? payload.priority : 'medium';

    if (payload.driftAlertId && !isUuid(payload.driftAlertId)) throw new ValidationError('Invalid drift alert ID.');
    if (payload.skillId && !isUuid(payload.skillId)) throw new ValidationError('Invalid skill ID.');

    if (payload.driftAlertId) {
        const aRes = await dbQuery('SELECT 1 FROM cohort_drift_alerts WHERE id = $1 AND college_user_id = $2 LIMIT 1', [payload.driftAlertId, collegeUserId]);
        if (!aRes.rows.length) throw new AuthorizationError('Referenced drift alert does not belong to your college.');
    }

    const res = await dbQuery(
        `INSERT INTO curriculum_interventions
            (college_user_id, drift_alert_id, skill_id, cohort_branch, cohort_year, target_role,
             action_key, title, description, priority, expected_hours, observed_demand_pct,
             status, approval_status, target_date, scheduled_for)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'planned', 'pending', $13, $14)
         RETURNING *`,
        [
            collegeUserId,
            payload.driftAlertId || null,
            payload.skillId || null,
            payload.cohortBranch || null,
            payload.cohortYear != null ? Number.parseInt(payload.cohortYear, 10) : null,
            payload.targetRole || null,
            actionKey,
            title.slice(0, 200),
            payload.description ? String(payload.description).slice(0, 3000) : null,
            priority,
            payload.expectedHours != null ? Number(payload.expectedHours) : 6,
            payload.observedDemandPct != null ? Number(payload.observedDemandPct) : null,
            payload.targetDate || null,
            payload.scheduledFor ? new Date(payload.scheduledFor).toISOString() : null
        ]
    );
    return { intervention: res.rows[0] };
}

export async function updateIntervention({ collegeUserId = null, actorId, actorRole = 'college', interventionId, payload = {}, dbQuery = defaultQuery }) {
    if (!isUuid(interventionId)) throw new ValidationError('Invalid intervention ID.');
    const existingRes = await dbQuery('SELECT * FROM curriculum_interventions WHERE id = $1 LIMIT 1', [interventionId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Curriculum intervention');

    if (collegeUserId && existing.college_user_id !== collegeUserId) {
        throw new AuthorizationError('You cannot modify interventions outside your college.');
    }
    if (actorRole === 'faculty') {
        const facRes = await dbQuery('SELECT college_user_id FROM faculty_profiles WHERE user_id = $1 LIMIT 1', [actorId]);
        if (!facRes.rows.length || facRes.rows[0].college_user_id !== existing.college_user_id) {
            throw new AuthorizationError('You are not authorized to update this intervention.');
        }
    }

    const nextApproval = payload.approvalStatus !== undefined ? payload.approvalStatus : existing.approval_status;
    if (!['pending', 'approved', 'rejected'].includes(nextApproval)) {
        throw new ValidationError('approvalStatus must be pending, approved, or rejected.');
    }
    const nextStatus = payload.status !== undefined ? payload.status : existing.status;
    if (!['planned', 'active', 'completed', 'dismissed'].includes(nextStatus)) {
        throw new ValidationError('Invalid intervention status.');
    }
    const nextPriority = payload.priority !== undefined ? payload.priority : existing.priority;
    if (!['low', 'medium', 'high', 'critical'].includes(nextPriority)) {
        throw new ValidationError('Invalid priority.');
    }

    const markingCompleted = nextStatus === 'completed' && existing.status !== 'completed';
    const evidenceText = payload.completionEvidence !== undefined ? payload.completionEvidence : existing.completion_evidence;
    if (markingCompleted && !evidenceText) {
        throw new ValidationError('Completion evidence is required before marking an intervention completed.');
    }

    const approvingNow = nextApproval === 'approved' && existing.approval_status !== 'approved';
    const upd = await dbQuery(
        `UPDATE curriculum_interventions
         SET title = $2,
             description = $3,
             priority = $4,
             status = $5,
             approval_status = $6,
             approved_by = CASE WHEN $7::boolean THEN $8::uuid ELSE approved_by END,
             approved_at = CASE WHEN $7::boolean THEN NOW() ELSE approved_at END,
             scheduled_for = COALESCE($9::timestamptz, scheduled_for),
             target_date = COALESCE($10::date, target_date),
             completion_evidence = $11,
             completed_at = CASE WHEN $12::boolean THEN NOW() ELSE completed_at END,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
            interventionId,
            payload.title ? String(payload.title).trim().slice(0, 200) : existing.title,
            payload.description !== undefined ? (payload.description ? String(payload.description).slice(0, 3000) : null) : existing.description,
            nextPriority,
            nextStatus,
            nextApproval,
            approvingNow,
            actorId,
            payload.scheduledFor ? new Date(payload.scheduledFor).toISOString() : null,
            payload.targetDate || null,
            evidenceText ? String(evidenceText).slice(0, 3000) : null,
            markingCompleted
        ]
    );
    return { intervention: upd.rows[0] };
}

export async function assignInterventionToFaculty({
    collegeUserId,
    interventionId,
    facultyUserId,
    createRemediationTasks = false,
    actorId,
    dbQuery = defaultQuery
}) {
    if (!isUuid(interventionId) || !isUuid(facultyUserId)) {
        throw new ValidationError('Valid interventionId and facultyUserId are required.');
    }
    const existingRes = await dbQuery(
        'SELECT * FROM curriculum_interventions WHERE id = $1 AND college_user_id = $2 LIMIT 1',
        [interventionId, collegeUserId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Curriculum intervention');

    const facRes = await dbQuery(
        `SELECT u.id, u.name FROM users u
         INNER JOIN faculty_profiles fp ON fp.user_id = u.id
         WHERE u.id = $1 AND fp.college_user_id = $2 AND u.role = 'faculty'
         LIMIT 1`,
        [facultyUserId, collegeUserId]
    );
    if (!facRes.rows.length) {
        throw new AuthorizationError('Target faculty mentor must belong to your college.');
    }

    let createdTasksCount = 0;
    if (createRemediationTasks) {
        // Assign drift-alert remediation tasks to enrolled students lacking verified mastery for this skill
        const evalRes = await evaluateCohortReadiness({
            collegeUserId,
            branch: existing.cohort_branch || null,
            cohortYear: existing.cohort_year || null,
            targetRole: existing.target_role || null,
            dbQuery
        });
        const matchedSkill = evalRes.skills.find((s) => s.skillId === existing.skill_id);
        const gapStudentIds = matchedSkill?.gapStudentIds || [];
        for (const sid of gapStudentIds.slice(0, 100)) {
            const dedupeKey = `drift:${crypto.createHash('sha256').update(`${existing.id}|${sid}`).digest('hex').slice(0, 24)}`;
            try {
                await dbQuery(
                    `INSERT INTO remediation_tasks
                        (student_id, created_by_id, college_user_id, source_type, source_id,
                         title, description, skill_id, priority, estimated_minutes, status, dedupe_key)
                     VALUES ($1, $2, $3, 'drift_alert', $4, $5, $6, $7, $8, $9, 'pending', $10)
                     ON CONFLICT DO NOTHING`,
                    [
                        sid,
                        facultyUserId,
                        collegeUserId,
                        existing.id,
                        existing.title,
                        existing.description || 'Assigned curriculum intervention based on cohort skill gap audit.',
                        existing.skill_id || null,
                        existing.priority,
                        Math.max(30, Math.round(Number(existing.expected_hours || 2) * 60)),
                        dedupeKey
                    ]
                );
                createdTasksCount += 1;
                dispatchPlacementNotification({
                    userId: sid,
                    title: `New skill recommendation: ${existing.title}`,
                    message: 'Your college assigned a targeted practice activity aligned with upcoming placement demand.',
                    link: '/student/mentoring',
                    category: 'cohort_drift',
                    eventType: 'drift_student_recommendation',
                    metadata: { interventionId: existing.id },
                    dbQuery
                });
            } catch {
                // ignore duplicate active task
            }
        }
    }

    const upd = await dbQuery(
        `UPDATE curriculum_interventions
         SET owner_id = $2,
             approval_status = 'approved',
             approved_by = COALESCE(approved_by, $3::uuid),
             approved_at = COALESCE(approved_at, NOW()),
             status = CASE WHEN status = 'planned' THEN 'active' ELSE status END,
             remediation_task_count = remediation_task_count + $4::int,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [interventionId, facultyUserId, actorId || facultyUserId, createdTasksCount]
    );

    dispatchPlacementNotification({
        userId: facultyUserId,
        title: `Intervention assigned: ${existing.title}`,
        message: `${createdTasksCount > 0 ? `${createdTasksCount} student remediation task(s) created. ` : ''}Review and schedule the cohort intervention.`,
        link: '/faculty/remediation',
        category: 'cohort_drift',
        eventType: 'intervention_assigned',
        metadata: { interventionId },
        dbQuery
    });

    return { intervention: upd.rows[0], remediationTasksCreated: createdTasksCount };
}

/**
 * Student-isolated skill gap & learning recommendation endpoint.
 * NEVER exposes peer or private cohort analytics!
 */
export async function getStudentSkillGapsAndRecommendations(studentId, dbQuery = defaultQuery) {
    const resolver = await loadSkillResolver(dbQuery);
    const profRes = await dbQuery(
        `SELECT sp.target_role, sp.branch, sp.cohort_year, ce.college_id
         FROM users u
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN college_enrollments ce ON ce.student_id = u.id AND ce.status = 'approved'
         WHERE u.id = $1
         LIMIT 1`,
        [studentId]
    );
    const profile = profRes.rows[0] || {};
    const market = await getMarketSkillRequirements({
        targetRole: profile.target_role || null,
        collegeUserId: profile.college_id || null,
        resolver,
        dbQuery
    });
    const evidenceMap = await computeVerifiedSkillEvidenceMap([studentId], resolver, dbQuery);
    const studentEvidence = evidenceMap.get(studentId) || new Map();

    const selfSkillsRes = await dbQuery(
        'SELECT skill_id, current_level::float AS current_level, source FROM user_skills WHERE user_id = $1',
        [studentId]
    );
    const selfMap = new Map(selfSkillsRes.rows.map((r) => [r.skill_id, r]));

    const gaps = market.requirements.map((req) => {
        const ev = studentEvidence.get(req.skillId);
        const self = selfMap.get(req.skillId);
        const verifiedScore = ev ? ev.score : null;
        const status = verifiedScore === null
            ? 'insufficient_evidence'
            : verifiedScore >= DEFAULT_COHORT_CONFIG.masteryThreshold
                ? 'verified_mastery'
                : 'below_threshold';
        return {
            skillId: req.skillId,
            skillName: req.skillName,
            tier: req.tier,
            demandScore: req.demandScore,
            verifiedScore,
            verificationLevel: ev ? ev.highestLevel : 'none',
            selfReportedLevel: self ? self.current_level : null,
            status,
            recommendedAction: status === 'verified_mastery'
                ? null
                : buildRecommendedActionsForGap({
                    skillName: req.skillName,
                    targetRole: profile.target_role,
                    severity: req.tier === 'core' ? 'moderate' : 'low',
                    expectedDemandPct: req.demandScore
                })[0]
        };
    });

    const tasksRes = await dbQuery(
        `SELECT id, source_type, title, description, priority, estimated_minutes, due_at, status, verification_status
         FROM remediation_tasks
         WHERE student_id = $1 AND status IN ('pending', 'in_progress')
         ORDER BY CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, due_at ASC NULLS LAST
         LIMIT 20`,
        [studentId]
    );

    return {
        targetRole: profile.target_role || null,
        dataFreshness: market.freshness,
        dataSources: market.dataSources,
        masteryThreshold: DEFAULT_COHORT_CONFIG.masteryThreshold,
        gaps,
        recommendations: gaps.filter((g) => g.recommendedAction).map((g) => ({
            skillId: g.skillId,
            skillName: g.skillName,
            status: g.status,
            tier: g.tier,
            ...g.recommendedAction
        })),
        activeTasks: tasksRes.rows
    };
}
