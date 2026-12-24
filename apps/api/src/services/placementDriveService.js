import { query as defaultQuery, getClient as defaultGetClient } from './db.js';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import { logAudit } from './audit.js';
import {
    DEFAULT_PLACEMENT_POLICY,
    checkDriveEligibility,
    evaluateStudentEligibility,
    loadStudentEligibilityContext
} from './placementEligibilityService.js';
import {
    dispatchPlacementNotification,
    notifyEligibleCohortAsync
} from './placementNotificationHelper.js';
import { emitWebhookEventSafe } from './webhooks/webhookService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DRIVE_STATUSES = Object.freeze(['draft', 'planned', 'open', 'closed', 'completed', 'cancelled']);
export const DRIVE_TIERS = Object.freeze(['standard', 'tier_2', 'tier_1', 'dream', 'ppo']);
export const EMPLOYMENT_TYPES = Object.freeze(['full_time', 'internship', 'ppo', 'contract']);

export const PLACEMENT_STAGES = Object.freeze([
    'applied',
    'shortlisted',
    'oa',
    'technical',
    'hr',
    'offer_extended',
    'ppo_accepted',
    'selected',
    'rejected',
    'withdrawn'
]);

const STAGE_ORDER = Object.freeze({
    registered: 0,
    applied: 0,
    shortlisted: 1,
    oa: 2,
    technical: 3,
    hr: 4,
    offer_extended: 5,
    selected: 6,
    ppo_accepted: 6
});

export const ALLOWED_STAGE_TRANSITIONS = Object.freeze({
    registered: ['shortlisted', 'oa', 'rejected', 'withdrawn'],
    applied: ['shortlisted', 'oa', 'rejected', 'withdrawn'],
    shortlisted: ['oa', 'technical', 'rejected', 'withdrawn'],
    oa: ['technical', 'hr', 'rejected', 'withdrawn'],
    technical: ['hr', 'offer_extended', 'rejected', 'withdrawn'],
    hr: ['offer_extended', 'rejected', 'withdrawn'],
    offer_extended: ['ppo_accepted', 'selected', 'rejected', 'withdrawn'],
    selected: ['withdrawn'],
    ppo_accepted: ['withdrawn'],
    rejected: [],
    withdrawn: ['applied']
});

function parseDateOnly(value) {
    if (!value) return null;
    const raw = String(value).trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

function parseTimestamp(value) {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

function parseBoundedNumber(value, { min = 0, max = 100, fallback = null } = {}) {
    if (value === undefined || value === null || value === '') return fallback;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
}

function normalizeStringArray(raw, limit = 20) {
    if (Array.isArray(raw)) {
        return [...new Set(raw.map((s) => String(s || '').trim()).filter(Boolean))].slice(0, limit);
    }
    if (typeof raw === 'string' && raw.trim()) {
        return [...new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))].slice(0, limit);
    }
    return [];
}

function assertUuid(value, label = 'identifier') {
    if (typeof value !== 'string' || !UUID_RE.test(value)) {
        throw new ValidationError(`Invalid ${label}.`);
    }
    return value;
}

function stageDisplay(stage) {
    const map = {
        registered: 'Applied',
        applied: 'Applied',
        shortlisted: 'Shortlisted',
        oa: 'Online Assessment (OA)',
        technical: 'Technical Interview',
        hr: 'HR Round',
        offer_extended: 'Offer Extended',
        ppo_accepted: 'PPO Accepted',
        selected: 'Offer Accepted',
        rejected: 'Rejected',
        withdrawn: 'Withdrawn'
    };
    return map[stage] || stage;
}

export function isStageTransitionAllowed(fromStage, toStage) {
    const from = String(fromStage || '').trim().toLowerCase();
    const to = String(toStage || '').trim().toLowerCase();
    if (!PLACEMENT_STAGES.includes(to)) return false;
    const allowed = ALLOWED_STAGE_TRANSITIONS[from];
    return Array.isArray(allowed) && allowed.includes(to);
}

// =========================================================
// Existing compatible company & drive helpers
// =========================================================

export async function listCollegeCompanies(collegeId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT * FROM college_companies
         WHERE college_user_id = $1
         ORDER BY updated_at DESC, company_name ASC`,
        [collegeId]
    );
    return res.rows;
}

export async function upsertCollegeCompany({ collegeId, payload = {}, dbQuery = defaultQuery }) {
    const companyName = String(payload.companyName || payload.company_name || '').trim().slice(0, 160);
    if (!companyName) {
        throw new AppError('Company name is required.', 400, 'VALIDATION_ERROR');
    }
    const status = ['active', 'pending', 'archived'].includes(payload.partnershipStatus)
        ? payload.partnershipStatus
        : 'active';

    const saved = await dbQuery(
        `INSERT INTO college_companies
         (college_user_id, company_name, industry_sector, contact_email, location, partnership_status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (college_user_id, company_name) DO UPDATE SET
           industry_sector = EXCLUDED.industry_sector,
           contact_email = EXCLUDED.contact_email,
           location = EXCLUDED.location,
           partnership_status = EXCLUDED.partnership_status,
           notes = EXCLUDED.notes,
           updated_at = NOW()
         RETURNING *`,
        [
            collegeId,
            companyName,
            String(payload.industrySector || '').trim().slice(0, 120) || null,
            String(payload.contactEmail || '').trim().slice(0, 160) || null,
            String(payload.location || '').trim().slice(0, 120) || null,
            status,
            String(payload.notes || '').trim().slice(0, 1000) || null
        ]
    );
    return saved.rows[0];
}

export async function listPlacementDrives(collegeId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT pd.*,
                COUNT(DISTINCT pdr.id) FILTER (WHERE pdr.status <> 'withdrawn')::int AS registered_count,
                COUNT(DISTINCT pdr.id) FILTER (WHERE pdr.status IN ('shortlisted','oa','technical','hr','offer_extended','ppo_accepted','selected'))::int AS shortlisted_count,
                COUNT(DISTINCT po.id)::int AS offers_count,
                COUNT(DISTINCT po.id) FILTER (WHERE po.status = 'accepted')::int AS accepted_offers_count
         FROM placement_drives pd
         LEFT JOIN placement_drive_registrations pdr ON pdr.drive_id = pd.id
         LEFT JOIN placement_offers po ON po.drive_id = pd.id
         WHERE pd.college_user_id = $1
         GROUP BY pd.id
         ORDER BY pd.drive_date ASC NULLS LAST, pd.created_at DESC`,
        [collegeId]
    );
    return res.rows;
}

export async function listPlacementDrivesFiltered(collegeId, queryParams = {}, dbQuery = defaultQuery) {
    const search = String(queryParams.q || queryParams.search || '').trim();
    const status = String(queryParams.status || '').trim().toLowerCase();
    const tier = String(queryParams.tier || '').trim().toLowerCase();
    const branch = String(queryParams.branch || '').trim();
    const sortByRaw = String(queryParams.sortBy || 'drive_date').trim().toLowerCase();
    const sortDir = String(queryParams.sortDir || 'asc').trim().toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    const page = Math.max(1, Number.parseInt(queryParams.page || '1', 10) || 1);
    const limit = Math.max(1, Math.min(100, Number.parseInt(queryParams.limit || '20', 10) || 20));
    const offset = (page - 1) * limit;

    const params = [collegeId];
    const where = ['pd.college_user_id = $1'];

    if (search) {
        params.push(`%${search}%`);
        where.push(`(pd.company_name ILIKE $${params.length} OR pd.role_title ILIKE $${params.length} OR COALESCE(pd.location,'') ILIKE $${params.length})`);
    }
    if (status && DRIVE_STATUSES.includes(status)) {
        params.push(status);
        where.push(`pd.status = $${params.length}`);
    }
    if (tier && DRIVE_TIERS.includes(tier)) {
        params.push(tier);
        where.push(`pd.drive_tier = $${params.length}`);
    }
    if (branch) {
        params.push(JSON.stringify([branch]));
        where.push(`(jsonb_array_length(pd.eligible_branches) = 0 OR pd.eligible_branches @> $${params.length}::jsonb)`);
    }

    const sortMap = {
        drive_date: `pd.drive_date ${sortDir} NULLS LAST, pd.created_at DESC`,
        package_lpa: `pd.package_lpa ${sortDir} NULLS LAST`,
        created_at: `pd.created_at ${sortDir}`,
        registered_count: `registered_count ${sortDir}`,
        company_name: `pd.company_name ${sortDir}`
    };
    const orderClause = sortMap[sortByRaw] || sortMap.drive_date;
    const whereSql = where.join(' AND ');

    const countRes = await dbQuery(
        `SELECT COUNT(*)::int AS total FROM placement_drives pd WHERE ${whereSql}`,
        params
    );
    const total = Number(countRes.rows[0]?.total || 0);

    const dataParams = [...params, limit, offset];
    const res = await dbQuery(
        `SELECT pd.*,
                COUNT(DISTINCT pdr.id) FILTER (WHERE pdr.status <> 'withdrawn')::int AS registered_count,
                COUNT(DISTINCT pdr.id) FILTER (WHERE pdr.status IN ('shortlisted','oa','technical','hr','offer_extended','ppo_accepted','selected'))::int AS shortlisted_count,
                COUNT(DISTINCT po.id)::int AS offers_count,
                COUNT(DISTINCT po.id) FILTER (WHERE po.status = 'accepted')::int AS accepted_offers_count
         FROM placement_drives pd
         LEFT JOIN placement_drive_registrations pdr ON pdr.drive_id = pd.id
         LEFT JOIN placement_offers po ON po.drive_id = pd.id
         WHERE ${whereSql}
         GROUP BY pd.id
         ORDER BY ${orderClause}
         LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
        dataParams
    );

    return {
        drives: res.rows,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit))
        }
    };
}

export async function getCollegeDriveSummary(collegeId, dbQuery = defaultQuery) {
    const [drivesRes, regsRes, offersRes, studentsRes] = await Promise.all([
        dbQuery(
            `SELECT
                COUNT(*)::int AS total_drives,
                COUNT(*) FILTER (WHERE status IN ('draft','planned') OR (status = 'open' AND drive_date >= CURRENT_DATE))::int AS upcoming_drives,
                COUNT(*) FILTER (WHERE status = 'open')::int AS active_drives,
                COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_drives
             FROM placement_drives
             WHERE college_user_id = $1`,
            [collegeId]
        ),
        dbQuery(
            `SELECT
                COUNT(*) FILTER (WHERE pdr.status <> 'withdrawn')::int AS total_registered,
                COUNT(*) FILTER (WHERE pdr.status IN ('shortlisted','oa','technical','hr','offer_extended','ppo_accepted','selected'))::int AS shortlisted_count
             FROM placement_drive_registrations pdr
             INNER JOIN placement_drives pd ON pd.id = pdr.drive_id
             WHERE pd.college_user_id = $1`,
            [collegeId]
        ),
        dbQuery(
            `SELECT
                COUNT(*)::int AS total_offers,
                COUNT(*) FILTER (WHERE status = 'accepted')::int AS accepted_offers,
                COUNT(DISTINCT student_id) FILTER (WHERE status = 'accepted')::int AS students_placed,
                COUNT(*) FILTER (WHERE is_ppo = TRUE OR offer_type = 'ppo')::int AS ppo_count,
                COUNT(*) FILTER (WHERE status = 'accepted' AND tier IN ('tier_1','dream'))::int AS tier1_dream_accepted
             FROM placement_offers
             WHERE college_user_id = $1`,
            [collegeId]
        ),
        dbQuery(
            `SELECT COUNT(*)::int AS enrolled_students
             FROM college_enrollments
             WHERE college_id = $1 AND status = 'approved'`,
            [collegeId]
        )
    ]);

    const d = drivesRes.rows[0] || {};
    const r = regsRes.rows[0] || {};
    const o = offersRes.rows[0] || {};
    const enrolled = Number(studentsRes.rows[0]?.enrolled_students || 0);
    const totalRegistered = Number(r.total_registered || 0);
    const studentsPlaced = Number(o.students_placed || 0);
    const conversionRatePct = totalRegistered > 0
        ? Math.round((studentsPlaced / totalRegistered) * 1000) / 10
        : 0;

    return {
        totalDrives: Number(d.total_drives || 0),
        upcomingDrives: Number(d.upcoming_drives || 0),
        activeDrives: Number(d.active_drives || 0),
        completedDrives: Number(d.completed_drives || 0),
        enrolledStudents: enrolled,
        totalRegistered,
        shortlistedStudents: Number(r.shortlisted_count || 0),
        studentsPlaced,
        totalOffers: Number(o.total_offers || 0),
        acceptedOffers: Number(o.accepted_offers || 0),
        ppoCount: Number(o.ppo_count || 0),
        tier1DreamAccepted: Number(o.tier1_dream_accepted || 0),
        conversionRatePct
    };
}

export async function createPlacementDrive({ collegeId, payload = {}, dbQuery = defaultQuery, notify = true }) {
    const companyName = String(payload.companyName || '').trim().slice(0, 160);
    const roleTitle = String(payload.roleTitle || '').trim().slice(0, 160);
    if (!companyName || !roleTitle) {
        throw new AppError('companyName and roleTitle are required.', 400, 'VALIDATION_ERROR');
    }
    const driveDate = parseDateOnly(payload.driveDate);
    const packageLpa = parseBoundedNumber(payload.packageLpa, { min: 0, max: 500, fallback: null });
    const rawMin = payload.minReadiness === undefined || payload.minReadiness === null || payload.minReadiness === ''
        ? 50
        : Number(payload.minReadiness);
    const minReadiness = Number.isFinite(rawMin) ? Math.max(0, Math.min(100, rawMin)) : 50;
    const skills = normalizeStringArray(payload.requiredSkills, 25);
    const status = DRIVE_STATUSES.includes(payload.status) ? payload.status : 'open';

    const minCgpa = parseBoundedNumber(payload.minCgpa, { min: 0, max: 10, fallback: null });
    const maxActiveBacklogs = payload.maxActiveBacklogs === undefined || payload.maxActiveBacklogs === null || payload.maxActiveBacklogs === ''
        ? null
        : Math.max(0, Math.floor(Number(payload.maxActiveBacklogs)));
    if (maxActiveBacklogs !== null && !Number.isFinite(maxActiveBacklogs)) {
        throw new ValidationError('Invalid maxActiveBacklogs value.');
    }
    const eligibleBranches = normalizeStringArray(payload.eligibleBranches, 20);
    const driveTier = DRIVE_TIERS.includes(payload.driveTier) ? payload.driveTier : 'standard';
    const isPpoEligible = Boolean(payload.isPpoEligible);
    const minSkillConfidence = parseBoundedNumber(payload.minSkillConfidence, { min: 0, max: 100, fallback: 0 });
    const applicationDeadline = parseTimestamp(payload.applicationDeadline);
    const jobDescription = payload.jobDescription ? String(payload.jobDescription).trim().slice(0, 5000) : null;
    const location = payload.location ? String(payload.location).trim().slice(0, 160) : null;
    const employmentType = EMPLOYMENT_TYPES.includes(payload.employmentType) ? payload.employmentType : 'full_time';
    const vacancies = payload.vacancies === undefined || payload.vacancies === null || payload.vacancies === ''
        ? null
        : Math.max(1, Math.floor(Number(payload.vacancies)));
    const selectionProcess = normalizeStringArray(payload.selectionProcess, 10);
    const effectiveSelectionProcess = selectionProcess.length > 0
        ? selectionProcess
        : ['applied', 'shortlisted', 'oa', 'technical', 'hr', 'offer_extended'];
    const publishedAt = status === 'open' ? new Date().toISOString() : null;

    let companyId = null;
    if (payload.companyId) {
        const companyCheck = await dbQuery(
            `SELECT id FROM college_companies WHERE id = $1 AND college_user_id = $2 LIMIT 1`,
            [payload.companyId, collegeId]
        );
        if (!companyCheck.rows.length) {
            throw new AppError('Selected company partner does not belong to this institution.', 400, 'INVALID_COMPANY');
        }
        companyId = companyCheck.rows[0].id;
    }

    // Preserve first 9 positional parameters for compatibility with existing mocked unit tests.
    const saved = await dbQuery(
        `INSERT INTO placement_drives
         (college_user_id, company_id, company_name, role_title, drive_date, package_lpa, min_readiness, required_skills, status,
          min_cgpa, max_active_backlogs, eligible_branches, drive_tier, is_ppo_eligible, min_skill_confidence, application_deadline,
          job_description, location, employment_type, vacancies, selection_process, published_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9,
                 $10, $11, $12::jsonb, $13, $14, $15, $16,
                 $17, $18, $19, $20, $21::jsonb, $22)
         RETURNING *`,
        [
            collegeId,
            companyId,
            companyName,
            roleTitle,
            driveDate,
            packageLpa,
            minReadiness,
            JSON.stringify(skills),
            status,
            minCgpa,
            maxActiveBacklogs,
            JSON.stringify(eligibleBranches),
            driveTier,
            isPpoEligible,
            minSkillConfidence,
            applicationDeadline,
            jobDescription,
            location,
            employmentType,
            vacancies,
            JSON.stringify(effectiveSelectionProcess),
            publishedAt
        ]
    );
    const drive = saved.rows[0];
    if (notify && drive && dbQuery === defaultQuery) {
        logAudit({
            userId: collegeId,
            userRole: 'college',
            action: 'CREATE',
            entityType: 'placement_drive',
            entityId: drive.id,
            details: { companyName, roleTitle, driveTier, status }
        });
        if (drive.status === 'open') {
            notifyEligibleCohortAsync({ drive, dbQuery });
        }
        emitWebhookEventSafe({
            ownerUserId: collegeId,
            eventType: 'drive.created',
            resourceRef: { type: 'placement_drive', id: drive.id },
            data: {
                driveId: drive.id,
                companyName,
                roleTitle,
                driveTier,
                status: drive.status,
                driveDate: drive.drive_date || null,
                packageLpa: drive.package_lpa != null ? Number(drive.package_lpa) : null
            },
            dbQuery
        });
    }
    return drive;
}

export async function updatePlacementDrive({ driveId, collegeId, payload = {}, dbQuery = defaultQuery }) {
    assertUuid(driveId, 'drive identifier');
    const existingRes = await dbQuery(
        'SELECT * FROM placement_drives WHERE id = $1 AND college_user_id = $2 LIMIT 1',
        [driveId, collegeId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Placement drive');

    const companyName = payload.companyName !== undefined
        ? String(payload.companyName).trim().slice(0, 160)
        : existing.company_name;
    const roleTitle = payload.roleTitle !== undefined
        ? String(payload.roleTitle).trim().slice(0, 160)
        : existing.role_title;
    if (!companyName || !roleTitle) {
        throw new ValidationError('companyName and roleTitle cannot be empty.');
    }

    const status = payload.status !== undefined && DRIVE_STATUSES.includes(payload.status)
        ? payload.status
        : existing.status;
    const publishedAt = existing.published_at || (status === 'open' ? new Date().toISOString() : null);

    const updated = await dbQuery(
        `UPDATE placement_drives
         SET company_name = $3,
             role_title = $4,
             job_description = $5,
             location = $6,
             employment_type = $7,
             drive_date = $8,
             package_lpa = $9,
             min_readiness = $10,
             required_skills = $11::jsonb,
             min_cgpa = $12,
             max_active_backlogs = $13,
             eligible_branches = $14::jsonb,
             drive_tier = $15,
             is_ppo_eligible = $16,
             min_skill_confidence = $17,
             application_deadline = $18,
             vacancies = $19,
             selection_process = $20::jsonb,
             status = $21,
             published_at = $22,
             updated_at = NOW()
         WHERE id = $1 AND college_user_id = $2
         RETURNING *`,
        [
            driveId,
            collegeId,
            companyName,
            roleTitle,
            payload.jobDescription !== undefined ? (String(payload.jobDescription).trim().slice(0, 5000) || null) : existing.job_description,
            payload.location !== undefined ? (String(payload.location).trim().slice(0, 160) || null) : existing.location,
            payload.employmentType && EMPLOYMENT_TYPES.includes(payload.employmentType) ? payload.employmentType : existing.employment_type,
            payload.driveDate !== undefined ? parseDateOnly(payload.driveDate) : existing.drive_date,
            payload.packageLpa !== undefined ? parseBoundedNumber(payload.packageLpa, { min: 0, max: 500, fallback: null }) : existing.package_lpa,
            payload.minReadiness !== undefined ? parseBoundedNumber(payload.minReadiness, { min: 0, max: 100, fallback: existing.min_readiness }) : existing.min_readiness,
            JSON.stringify(payload.requiredSkills !== undefined ? normalizeStringArray(payload.requiredSkills, 25) : (existing.required_skills || [])),
            payload.minCgpa !== undefined ? parseBoundedNumber(payload.minCgpa, { min: 0, max: 10, fallback: null }) : existing.min_cgpa,
            payload.maxActiveBacklogs !== undefined
                ? (payload.maxActiveBacklogs === null || payload.maxActiveBacklogs === '' ? null : Math.max(0, Math.floor(Number(payload.maxActiveBacklogs))))
                : existing.max_active_backlogs,
            JSON.stringify(payload.eligibleBranches !== undefined ? normalizeStringArray(payload.eligibleBranches, 20) : (existing.eligible_branches || [])),
            payload.driveTier && DRIVE_TIERS.includes(payload.driveTier) ? payload.driveTier : existing.drive_tier,
            payload.isPpoEligible !== undefined ? Boolean(payload.isPpoEligible) : existing.is_ppo_eligible,
            payload.minSkillConfidence !== undefined ? parseBoundedNumber(payload.minSkillConfidence, { min: 0, max: 100, fallback: existing.min_skill_confidence }) : existing.min_skill_confidence,
            payload.applicationDeadline !== undefined ? parseTimestamp(payload.applicationDeadline) : existing.application_deadline,
            payload.vacancies !== undefined
                ? (payload.vacancies === null || payload.vacancies === '' ? null : Math.max(1, Math.floor(Number(payload.vacancies))))
                : existing.vacancies,
            JSON.stringify(payload.selectionProcess !== undefined ? normalizeStringArray(payload.selectionProcess, 10) : (existing.selection_process || [])),
            status,
            publishedAt
        ]
    );
    const drive = updated.rows[0];
    if (dbQuery === defaultQuery) {
        logAudit({
            userId: collegeId,
            userRole: 'college',
            action: 'UPDATE',
            entityType: 'placement_drive',
            entityId: drive.id,
            details: { status: drive.status, previousStatus: existing.status }
        });
        if (existing.status !== 'open' && drive.status === 'open') {
            notifyEligibleCohortAsync({ drive, dbQuery });
        }
    }
    return drive;
}

// =========================================================
// Configurable Placement Policy
// =========================================================

export async function getCollegePlacementPolicy(collegeId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        'SELECT * FROM college_placement_policies WHERE college_user_id = $1 LIMIT 1',
        [collegeId]
    );
    return res.rows[0] || { college_user_id: collegeId, ...DEFAULT_PLACEMENT_POLICY };
}

export async function upsertCollegePlacementPolicy({ collegeId, payload = {}, dbQuery = defaultQuery }) {
    const current = await getCollegePlacementPolicy(collegeId, dbQuery);
    const cutoffStages = ['applied', 'shortlisted', 'oa', 'technical', 'hr', 'offer_extended'];
    const withdrawalCutoff = cutoffStages.includes(payload.withdrawalCutoffStage || payload.withdrawal_cutoff_stage)
        ? (payload.withdrawalCutoffStage || payload.withdrawal_cutoff_stage)
        : current.withdrawal_cutoff_stage;

    const minCtcUpgrade = payload.minCtcUpgradeLpa !== undefined
        ? parseBoundedNumber(payload.minCtcUpgradeLpa, { min: 0, max: 500, fallback: null })
        : current.min_ctc_upgrade_lpa;

    const res = await dbQuery(
        `INSERT INTO college_placement_policies
            (college_user_id, block_on_tier1_accept, block_on_dream_accept, allow_dream_upgrade_after_tier1,
             allow_ppo_block, withdrawal_cutoff_stage, min_ctc_upgrade_lpa, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
         ON CONFLICT (college_user_id) DO UPDATE SET
            block_on_tier1_accept = EXCLUDED.block_on_tier1_accept,
            block_on_dream_accept = EXCLUDED.block_on_dream_accept,
            allow_dream_upgrade_after_tier1 = EXCLUDED.allow_dream_upgrade_after_tier1,
            allow_ppo_block = EXCLUDED.allow_ppo_block,
            withdrawal_cutoff_stage = EXCLUDED.withdrawal_cutoff_stage,
            min_ctc_upgrade_lpa = EXCLUDED.min_ctc_upgrade_lpa,
            updated_at = NOW()
         RETURNING *`,
        [
            collegeId,
            payload.blockOnTier1Accept !== undefined ? Boolean(payload.blockOnTier1Accept) : Boolean(current.block_on_tier1_accept),
            payload.blockOnDreamAccept !== undefined ? Boolean(payload.blockOnDreamAccept) : Boolean(current.block_on_dream_accept),
            payload.allowDreamUpgradeAfterTier1 !== undefined ? Boolean(payload.allowDreamUpgradeAfterTier1) : Boolean(current.allow_dream_upgrade_after_tier1),
            payload.allowPpoBlock !== undefined ? Boolean(payload.allowPpoBlock) : Boolean(current.allow_ppo_block),
            withdrawalCutoff,
            minCtcUpgrade
        ]
    );
    return res.rows[0];
}

// =========================================================
// Student Drives, Applications & Withdrawals
// =========================================================

export async function listStudentDrives({ studentId, queryParams = {}, dbQuery = defaultQuery }) {
    const search = String(queryParams.q || queryParams.search || '').trim().toLowerCase();
    const minPackage = queryParams.minPackage ? Number(queryParams.minPackage) : null;
    const branchFilter = String(queryParams.branch || '').trim().toLowerCase();
    const eligibilityFilter = String(queryParams.eligibility || 'all').trim().toLowerCase();
    const deadlineBefore = parseDateOnly(queryParams.deadlineBefore);

    const drivesRes = await dbQuery(
        `SELECT pd.*, cp.institution_name,
                pdr.id AS registration_id,
                pdr.status AS application_status,
                pdr.current_stage AS application_stage,
                pdr.created_at AS applied_at
         FROM placement_drives pd
         INNER JOIN college_enrollments ce ON ce.college_id = pd.college_user_id
         LEFT JOIN college_profiles cp ON cp.user_id = pd.college_user_id
         LEFT JOIN placement_drive_registrations pdr ON pdr.drive_id = pd.id AND pdr.student_id = $1
         WHERE ce.student_id = $1
           AND ce.status = 'approved'
           AND (pd.status = 'open' OR pdr.id IS NOT NULL)
         ORDER BY pd.drive_date ASC NULLS LAST, pd.created_at DESC`,
        [studentId]
    );

    const ctxByCollege = new Map();
    const items = [];
    for (const drive of drivesRes.rows) {
        if (search) {
            const hay = `${drive.company_name} ${drive.role_title} ${drive.location || ''}`.toLowerCase();
            if (!hay.includes(search)) continue;
        }
        if (Number.isFinite(minPackage) && minPackage > 0) {
            if (drive.package_lpa == null || Number(drive.package_lpa) < minPackage) continue;
        }
        if (branchFilter) {
            const branches = Array.isArray(drive.eligible_branches) ? drive.eligible_branches : [];
            if (branches.length > 0 && !branches.some((b) => String(b).toLowerCase() === branchFilter)) continue;
        }
        if (deadlineBefore && drive.application_deadline) {
            const dl = new Date(drive.application_deadline).toISOString().slice(0, 10);
            if (dl > deadlineBefore) continue;
        }

        if (!ctxByCollege.has(drive.college_user_id)) {
            ctxByCollege.set(drive.college_user_id, await loadStudentEligibilityContext(studentId, drive.college_user_id, dbQuery));
        }
        const eligibility = evaluateStudentEligibility({ drive, ...ctxByCollege.get(drive.college_user_id) });
        if (eligibilityFilter === 'eligible' && !eligibility.eligible) continue;
        if (eligibilityFilter === 'ineligible' && eligibility.eligible) continue;

        items.push({
            ...drive,
            registered: Boolean(drive.registration_id && drive.application_status !== 'withdrawn'),
            eligibility
        });
    }

    return items;
}

export async function getStudentDriveDetail({ driveId, studentId, dbQuery = defaultQuery }) {
    assertUuid(driveId, 'drive identifier');
    const { drive, eligibility } = await checkDriveEligibility({ driveId, studentId, dbQuery });
    const regRes = await dbQuery(
        `SELECT * FROM placement_drive_registrations WHERE drive_id = $1 AND student_id = $2 LIMIT 1`,
        [driveId, studentId]
    );
    const application = regRes.rows[0] || null;
    // Prevent students from reading private draft/planned/cancelled drives or another college's drives.
    if (!application && (drive.status !== 'open' || !eligibility.conditions.enrollment.passed)) {
        throw new NotFoundError('Placement drive');
    }
    const [eventsRes, offerRes, collegeRes] = await Promise.all([
        dbQuery(
            `SELECT e.*, u.name AS actor_name, u.role AS actor_role
             FROM placement_drive_stage_events e
             LEFT JOIN users u ON u.id = e.actor_id
             WHERE e.drive_id = $1 AND e.student_id = $2
             ORDER BY e.created_at ASC`,
            [driveId, studentId]
        ),
        dbQuery(
            `SELECT * FROM placement_offers WHERE drive_id = $1 AND student_id = $2 LIMIT 1`,
            [driveId, studentId]
        ),
        dbQuery(
            `SELECT institution_name FROM college_profiles WHERE user_id = $1 LIMIT 1`,
            [drive.college_user_id]
        )
    ]);
    return {
        drive: { ...drive, institution_name: collegeRes.rows[0]?.institution_name || null },
        eligibility,
        application,
        timeline: eventsRes.rows || [],
        offer: offerRes.rows[0] || null
    };
}

export async function applyToDrive({
    driveId,
    studentId,
    clientFactory = defaultGetClient,
    dbQuery = defaultQuery
}) {
    assertUuid(driveId, 'drive identifier');
    const client = await clientFactory();
    const txQuery = (text, params) => client.query(text, params);
    let drive;
    let registration;
    let eligibility;

    try {
        await client.query('BEGIN');
        // Serialize concurrent applications / offer acceptances per student
        await client.query("SELECT pg_advisory_xact_lock(hashtext('placement_student:' || $1))", [studentId]);

        const driveRes = await client.query('SELECT * FROM placement_drives WHERE id = $1 FOR SHARE', [driveId]);
        drive = driveRes.rows[0];
        if (!drive) {
            throw new NotFoundError('Placement drive');
        }
        if (drive.status !== 'open') {
            throw new ConflictError('This placement drive is not currently open for applications.');
        }

        const existingRes = await client.query(
            `SELECT * FROM placement_drive_registrations
             WHERE drive_id = $1 AND student_id = $2
             FOR UPDATE`,
            [driveId, studentId]
        );
        const existing = existingRes.rows[0];
        if (existing && existing.status !== 'withdrawn') {
            throw new AppError(
                `Already applied to this drive (status: ${existing.status}).`,
                409,
                'ALREADY_REGISTERED'
            );
        }

        const ctx = await loadStudentEligibilityContext(studentId, drive.college_user_id, txQuery);
        eligibility = evaluateStudentEligibility({ drive, ...ctx });
        if (!eligibility.eligible) {
            const code = !eligibility.conditions.offerPolicy.passed
                ? 'OFFER_CONFLICT'
                : !eligibility.conditions.enrollment.passed
                    ? 'ENROLLMENT_REQUIRED'
                    : 'DRIVE_INELIGIBLE';
            const statusCode = code === 'OFFER_CONFLICT' ? 409 : 403;
            const err = new AppError(eligibility.reasons[0] || 'You are not eligible for this placement drive.', statusCode, code);
            err.details = { eligibility };
            throw err;
        }

        const savedRes = await client.query(
            `INSERT INTO placement_drive_registrations
                (drive_id, student_id, status, current_stage, eligibility_snapshot)
             VALUES ($1, $2, 'applied', 'applied', $3::jsonb)
             ON CONFLICT (drive_id, student_id)
             DO UPDATE SET
                status = 'applied',
                current_stage = 'applied',
                eligibility_snapshot = EXCLUDED.eligibility_snapshot,
                updated_at = NOW()
             WHERE placement_drive_registrations.status = 'withdrawn'
             RETURNING *`,
            [driveId, studentId, JSON.stringify(eligibility)]
        );
        registration = savedRes.rows[0];
        if (!registration) {
            throw new AppError('Application already exists.', 409, 'ALREADY_REGISTERED');
        }

        await client.query(
            `INSERT INTO placement_drive_stage_events
                (registration_id, drive_id, student_id, from_stage, to_stage, actor_id, notes, metadata)
             VALUES ($1, $2, $3, $4, 'applied', $5, $6, $7::jsonb)`,
            [
                registration.id,
                driveId,
                studentId,
                existing?.current_stage || null,
                studentId,
                existing ? 'Re-applied after withdrawal' : 'Application submitted by student',
                JSON.stringify({ eligibilityStatus: eligibility.statusLabel })
            ]
        );

        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }

    if (dbQuery === defaultQuery) {
        logAudit({
            userId: studentId,
            userRole: 'student',
            action: 'CREATE',
            entityType: 'placement_application',
            entityId: registration.id,
            details: { driveId, companyName: drive.company_name, eligibilityLabel: eligibility.statusLabel }
        });
        dispatchPlacementNotification({
            userId: studentId,
            title: `Application Submitted: ${drive.company_name}`,
            message: `Your application for ${drive.role_title} has been recorded with verified eligibility snapshot.`,
            link: '/student/drives',
            eventType: 'application_submitted',
            metadata: { driveId }
        });
    }

    return { registration, eligibility };
}

export async function withdrawApplication({
    driveId,
    studentId,
    reason = null,
    clientFactory = defaultGetClient
}) {
    assertUuid(driveId, 'drive identifier');
    const client = await clientFactory();
    let updated;
    let drive;
    try {
        await client.query('BEGIN');
        const regRes = await client.query(
            `SELECT pdr.*, pd.company_name, pd.role_title, pd.college_user_id, pd.allow_withdrawal_until_stage
             FROM placement_drive_registrations pdr
             INNER JOIN placement_drives pd ON pd.id = pdr.drive_id
             WHERE pdr.drive_id = $1 AND pdr.student_id = $2
             FOR UPDATE`,
            [driveId, studentId]
        );
        const reg = regRes.rows[0];
        if (!reg) throw new NotFoundError('Placement application');
        drive = reg;
        if (['withdrawn', 'rejected'].includes(reg.status)) {
            throw new ConflictError(`Application is already ${reg.status}.`);
        }

        const policyRes = await client.query(
            'SELECT withdrawal_cutoff_stage FROM college_placement_policies WHERE college_user_id = $1 LIMIT 1',
            [reg.college_user_id]
        );
        const cutoffStage = policyRes.rows[0]?.withdrawal_cutoff_stage || reg.allow_withdrawal_until_stage || 'oa';
        const currentOrder = STAGE_ORDER[reg.current_stage || reg.status] ?? 0;
        const cutoffOrder = STAGE_ORDER[cutoffStage] ?? 2;
        if (currentOrder > cutoffOrder) {
            throw new AppError(
                `Withdrawal is no longer permitted after stage "${stageDisplay(cutoffStage)}".`,
                409,
                'WITHDRAWAL_LOCKED'
            );
        }

        const saved = await client.query(
            `UPDATE placement_drive_registrations
             SET status = 'withdrawn', current_stage = 'withdrawn', updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [reg.id]
        );
        updated = saved.rows[0];

        await client.query(
            `INSERT INTO placement_drive_stage_events
                (registration_id, drive_id, student_id, from_stage, to_stage, actor_id, notes)
             VALUES ($1, $2, $3, $4, 'withdrawn', $5, $6)`,
            [reg.id, driveId, studentId, reg.current_stage || reg.status, studentId, String(reason || 'Withdrawn by student').slice(0, 400)]
        );
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }

    logAudit({
        userId: studentId,
        userRole: 'student',
        action: 'UPDATE',
        entityType: 'placement_application',
        entityId: updated.id,
        details: { driveId, action: 'withdrawn', reason: reason ? String(reason).slice(0, 200) : null }
    });
    return { registration: updated, companyName: drive.company_name };
}

export async function listStudentApplications(studentId, dbQuery = defaultQuery) {
    const [appsRes, eventsRes] = await Promise.all([
        dbQuery(
            `SELECT pdr.*,
                    pd.company_name, pd.role_title, pd.location, pd.package_lpa, pd.drive_tier,
                    pd.drive_date, pd.application_deadline, pd.status AS drive_status,
                    cp.institution_name,
                    po.id AS offer_id, po.status AS offer_status, po.ctc_lpa AS offer_ctc_lpa, po.is_ppo
             FROM placement_drive_registrations pdr
             INNER JOIN placement_drives pd ON pd.id = pdr.drive_id
             LEFT JOIN college_profiles cp ON cp.user_id = pd.college_user_id
             LEFT JOIN placement_offers po ON po.drive_id = pdr.drive_id AND po.student_id = pdr.student_id
             WHERE pdr.student_id = $1
             ORDER BY pdr.updated_at DESC, pdr.created_at DESC`,
            [studentId]
        ),
        dbQuery(
            `SELECT e.*, u.name AS actor_name, u.role AS actor_role
             FROM placement_drive_stage_events e
             LEFT JOIN users u ON u.id = e.actor_id
             WHERE e.student_id = $1
             ORDER BY e.created_at ASC`,
            [studentId]
        )
    ]);

    const eventsByReg = new Map();
    for (const ev of eventsRes.rows) {
        const list = eventsByReg.get(ev.registration_id) || [];
        list.push(ev);
        eventsByReg.set(ev.registration_id, list);
    }

    return appsRes.rows.map((app) => ({
        ...app,
        timeline: eventsByReg.get(app.id) || []
    }));
}

// =========================================================
// TPO Applicant Pipeline & Stage Transitions
// =========================================================

export async function listDriveApplicants({ driveId, collegeId, stage = '', dbQuery = defaultQuery }) {
    assertUuid(driveId, 'drive identifier');
    const driveRes = await dbQuery(
        'SELECT * FROM placement_drives WHERE id = $1 AND college_user_id = $2 LIMIT 1',
        [driveId, collegeId]
    );
    const drive = driveRes.rows[0];
    if (!drive) throw new NotFoundError('Placement drive');

    const params = [driveId];
    let stageClause = '';
    if (stage && PLACEMENT_STAGES.includes(stage)) {
        params.push(stage);
        stageClause = `AND pdr.status = $${params.length}`;
    }

    const [appsRes, eventsRes] = await Promise.all([
        dbQuery(
            `SELECT pdr.*,
                    u.name AS student_name, u.email AS student_email,
                    sp.branch, sp.cgpa, sp.active_backlogs, sp.cohort_year, sp.enrollment_number, sp.tier1_placed,
                    po.id AS offer_id, po.status AS offer_status, po.ctc_lpa AS offer_ctc_lpa,
                    po.tier AS offer_tier, po.offer_type, po.is_ppo, po.issue_date, po.expiry_date, po.joining_date
             FROM placement_drive_registrations pdr
             INNER JOIN users u ON u.id = pdr.student_id
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             LEFT JOIN placement_offers po ON po.drive_id = pdr.drive_id AND po.student_id = pdr.student_id
             WHERE pdr.drive_id = $1 ${stageClause}
             ORDER BY pdr.updated_at DESC, pdr.created_at ASC`,
            params
        ),
        dbQuery(
            `SELECT e.*, u.name AS actor_name, u.role AS actor_role
             FROM placement_drive_stage_events e
             LEFT JOIN users u ON u.id = e.actor_id
             WHERE e.drive_id = $1
             ORDER BY e.created_at ASC`,
            [driveId]
        )
    ]);

    const eventsByReg = new Map();
    for (const ev of eventsRes.rows) {
        const list = eventsByReg.get(ev.registration_id) || [];
        list.push(ev);
        eventsByReg.set(ev.registration_id, list);
    }

    return {
        drive,
        applicants: appsRes.rows.map((row) => ({
            ...row,
            allowedNextStages: ALLOWED_STAGE_TRANSITIONS[row.current_stage || row.status] || [],
            timeline: eventsByReg.get(row.id) || []
        }))
    };
}

export async function transitionApplicantStage({
    driveId,
    studentId,
    collegeId,
    toStage,
    notes = null,
    clientFactory = defaultGetClient
}) {
    assertUuid(driveId, 'drive identifier');
    assertUuid(studentId, 'student identifier');
    const normalizedTo = String(toStage || '').trim().toLowerCase();
    if (!PLACEMENT_STAGES.includes(normalizedTo)) {
        throw new ValidationError(`Invalid target stage "${normalizedTo}".`);
    }

    const client = await clientFactory();
    let updated;
    let fromStage;
    let drive;

    try {
        await client.query('BEGIN');
        const driveRes = await client.query(
            'SELECT * FROM placement_drives WHERE id = $1 AND college_user_id = $2 FOR SHARE',
            [driveId, collegeId]
        );
        drive = driveRes.rows[0];
        if (!drive) throw new NotFoundError('Placement drive');

        const regRes = await client.query(
            `SELECT * FROM placement_drive_registrations
             WHERE drive_id = $1 AND student_id = $2
             FOR UPDATE`,
            [driveId, studentId]
        );
        const reg = regRes.rows[0];
        if (!reg) throw new NotFoundError('Applicant registration');

        fromStage = reg.current_stage || reg.status;
        if (fromStage === normalizedTo) {
            throw new ConflictError(`Candidate is already at stage "${stageDisplay(normalizedTo)}".`);
        }
        if (!isStageTransitionAllowed(fromStage, normalizedTo)) {
            throw new AppError(
                `Stage transition from "${stageDisplay(fromStage)}" to "${stageDisplay(normalizedTo)}" is not allowed.`,
                409,
                'INVALID_STAGE_TRANSITION'
            );
        }

        const saved = await client.query(
            `UPDATE placement_drive_registrations
             SET status = $2, current_stage = $2, updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [reg.id, normalizedTo]
        );
        updated = saved.rows[0];

        await client.query(
            `INSERT INTO placement_drive_stage_events
                (registration_id, drive_id, student_id, from_stage, to_stage, actor_id, notes)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
                reg.id,
                driveId,
                studentId,
                fromStage,
                normalizedTo,
                collegeId,
                notes ? String(notes).trim().slice(0, 600) : null
            ]
        );

        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }

    logAudit({
        userId: collegeId,
        userRole: 'college',
        action: 'UPDATE',
        entityType: 'placement_stage',
        entityId: updated.id,
        details: { driveId, studentId, fromStage, toStage: normalizedTo }
    });
    dispatchPlacementNotification({
        userId: studentId,
        title: `Application Update: ${drive.company_name}`,
        message: `Your stage for ${drive.role_title} moved from ${stageDisplay(fromStage)} to ${stageDisplay(normalizedTo)}.${notes ? ` Note: ${String(notes).slice(0, 200)}` : ''}`,
        link: '/student/drives',
        eventType: normalizedTo === 'shortlisted' ? 'candidate_shortlisted' : 'stage_updated',
        metadata: { driveId, toStage: normalizedTo }
    });
    if (normalizedTo === 'shortlisted') {
        emitWebhookEventSafe({
            ownerUserId: collegeId,
            eventType: 'candidate.shortlisted',
            resourceRef: { type: 'placement_registration', id: updated.id },
            data: {
                driveId,
                companyName: drive.company_name,
                roleTitle: drive.role_title,
                registrationId: updated.id,
                fromStage,
                toStage: 'shortlisted'
            }
        });
    }
    return updated;
}

// =========================================================
// Offer & PPO Management + Conflict Resolution + LMI Sync
// =========================================================

export async function createPlacementOffer({
    driveId,
    collegeId,
    payload = {},
    actorId = collegeId,
    clientFactory = defaultGetClient
}) {
    assertUuid(driveId, 'drive identifier');
    const studentId = assertUuid(String(payload.studentId || ''), 'student identifier');
    const offerType = ['full_time', 'ppo', 'internship'].includes(payload.offerType) ? payload.offerType : 'full_time';
    const isPpo = Boolean(payload.isPpo) || offerType === 'ppo';
    const tier = ['standard', 'tier_2', 'tier_1', 'dream'].includes(payload.tier) ? payload.tier : 'standard';
    const ctcLpa = parseBoundedNumber(payload.ctcLpa, { min: 0, max: 500, fallback: null });
    const issueDate = parseDateOnly(payload.issueDate) || new Date().toISOString().slice(0, 10);
    const expiryDate = parseDateOnly(payload.expiryDate);
    const joiningDate = parseDateOnly(payload.joiningDate);
    const remarks = payload.remarks ? String(payload.remarks).trim().slice(0, 1000) : null;

    if (expiryDate && expiryDate < issueDate) {
        throw new ValidationError('Offer expiry date cannot be earlier than the issue date.');
    }

    const client = await clientFactory();
    let offer;
    let drive;

    try {
        await client.query('BEGIN');
        const driveRes = await client.query(
            'SELECT * FROM placement_drives WHERE id = $1 AND college_user_id = $2 FOR SHARE',
            [driveId, collegeId]
        );
        drive = driveRes.rows[0];
        if (!drive) throw new NotFoundError('Placement drive');

        const regRes = await client.query(
            `SELECT * FROM placement_drive_registrations
             WHERE drive_id = $1 AND student_id = $2
             FOR UPDATE`,
            [driveId, studentId]
        );
        const reg = regRes.rows[0];
        if (!reg) throw new AppError('Student must be registered in this placement drive before extending an offer.', 400, 'REGISTRATION_REQUIRED');
        if (reg.status === 'withdrawn') {
            throw new ConflictError('Cannot extend an offer to a withdrawn application.');
        }

        const dupRes = await client.query(
            'SELECT id FROM placement_offers WHERE drive_id = $1 AND student_id = $2 LIMIT 1',
            [driveId, studentId]
        );
        if (dupRes.rows.length) {
            throw new ConflictError('An offer already exists for this student in this drive.');
        }

        const inserted = await client.query(
            `INSERT INTO placement_offers
                (registration_id, drive_id, student_id, college_user_id, offer_type, ctc_lpa, tier, status,
                 is_ppo, issue_date, expiry_date, joining_date, remarks)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'extended', $8, $9, $10, $11, $12)
             RETURNING *`,
            [reg.id, driveId, studentId, collegeId, offerType, ctcLpa ?? drive.package_lpa, tier, isPpo, issueDate, expiryDate, joiningDate, remarks]
        );
        offer = inserted.rows[0];

        const prevStage = reg.current_stage || reg.status;
        if (prevStage !== 'offer_extended') {
            await client.query(
                `UPDATE placement_drive_registrations
                 SET status = 'offer_extended', current_stage = 'offer_extended', updated_at = NOW()
                 WHERE id = $1`,
                [reg.id]
            );
            await client.query(
                `INSERT INTO placement_drive_stage_events
                    (registration_id, drive_id, student_id, from_stage, to_stage, actor_id, notes, metadata)
                 VALUES ($1, $2, $3, $4, 'offer_extended', $5, $6, $7::jsonb)`,
                [reg.id, driveId, studentId, prevStage, actorId, `Offer extended (${offerType.toUpperCase()})`, JSON.stringify({ offerId: offer.id, tier, isPpo })]
            );
        }

        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        if (error?.code === '23505') {
            throw new ConflictError('A conflicting offer already exists for this student.');
        }
        throw error;
    } finally {
        client.release();
    }

    logAudit({
        userId: actorId,
        userRole: 'college',
        action: 'CREATE',
        entityType: 'placement_offer',
        entityId: offer.id,
        details: { driveId, studentId, tier, offerType, isPpo, ctcLpa: offer.ctc_lpa }
    });
    dispatchPlacementNotification({
        userId: studentId,
        title: `Offer Extended: ${drive.company_name}`,
        message: `Congratulations! You received a ${isPpo ? 'PPO ' : ''}${tier.replace('_', '-')} offer for ${drive.role_title}${offer.ctc_lpa ? ` (₹${offer.ctc_lpa} LPA)` : ''}.`,
        link: '/student/drives',
        eventType: 'offer_extended',
        metadata: { driveId, offerId: offer.id }
    });
    return offer;
}

export async function listCollegeOffers(collegeId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT po.*,
                pd.company_name, pd.role_title, pd.location,
                u.name AS student_name, u.email AS student_email, sp.branch, sp.cgpa
         FROM placement_offers po
         INNER JOIN placement_drives pd ON pd.id = po.drive_id
         INNER JOIN users u ON u.id = po.student_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE po.college_user_id = $1
         ORDER BY po.offered_at DESC`,
        [collegeId]
    );
    return res.rows;
}

export async function updatePlacementOffer({
    offerId,
    collegeId,
    payload = {},
    actorId = collegeId,
    dbQuery = defaultQuery
}) {
    assertUuid(offerId, 'offer identifier');
    const existingRes = await dbQuery(
        'SELECT * FROM placement_offers WHERE id = $1 AND college_user_id = $2 LIMIT 1',
        [offerId, collegeId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Placement offer');

    const allowedStatuses = ['extended', 'accepted', 'declined', 'revoked', 'superseded'];
    const status = payload.status && allowedStatuses.includes(payload.status) ? payload.status : existing.status;
    const issueDate = payload.issueDate !== undefined ? parseDateOnly(payload.issueDate) : existing.issue_date;
    const expiryDate = payload.expiryDate !== undefined ? parseDateOnly(payload.expiryDate) : existing.expiry_date;
    const joiningDate = payload.joiningDate !== undefined ? parseDateOnly(payload.joiningDate) : existing.joining_date;
    const ctcLpa = payload.ctcLpa !== undefined ? parseBoundedNumber(payload.ctcLpa, { min: 0, max: 500, fallback: null }) : existing.ctc_lpa;
    const tier = payload.tier && ['standard', 'tier_2', 'tier_1', 'dream'].includes(payload.tier) ? payload.tier : existing.tier;
    const remarks = payload.remarks !== undefined ? (String(payload.remarks).trim().slice(0, 1000) || null) : existing.remarks;

    if (issueDate && expiryDate && expiryDate < issueDate) {
        throw new ValidationError('Offer expiry date cannot be earlier than the issue date.');
    }

    try {
        const updated = await dbQuery(
            `UPDATE placement_offers
             SET status = $3,
                 ctc_lpa = $4,
                 tier = $5,
                 issue_date = COALESCE($6, issue_date),
                 expiry_date = $7,
                 joining_date = $8,
                 remarks = $9,
                 updated_at = NOW()
             WHERE id = $1 AND college_user_id = $2
             RETURNING *`,
            [offerId, collegeId, status, ctcLpa, tier, issueDate, expiryDate, joiningDate, remarks]
        );
        logAudit({
            userId: actorId,
            userRole: 'college',
            action: 'UPDATE',
            entityType: 'placement_offer',
            entityId: offerId,
            details: { previousStatus: existing.status, status, tier }
        });
        return updated.rows[0];
    } catch (error) {
        if (error?.code === '23505') {
            throw new ConflictError('Student already holds an accepted Tier-1/Dream offer.');
        }
        throw error;
    }
}

export async function listStudentOffers(studentId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT po.*,
                pd.company_name, pd.role_title, pd.location, pd.drive_tier, pd.drive_date,
                cp.institution_name
         FROM placement_offers po
         INNER JOIN placement_drives pd ON pd.id = po.drive_id
         LEFT JOIN college_profiles cp ON cp.user_id = po.college_user_id
         WHERE po.student_id = $1
         ORDER BY po.offered_at DESC`,
        [studentId]
    );
    const hasTier1Accepted = res.rows.some((o) => o.status === 'accepted' && ['tier_1', 'dream'].includes(o.tier));
    return {
        offers: res.rows,
        hasTier1Accepted
    };
}

export async function respondToPlacementOffer({
    offerId,
    studentId,
    action,
    remarks = null,
    clientFactory = defaultGetClient
}) {
    assertUuid(offerId, 'offer identifier');
    const normalizedAction = String(action || '').trim().toLowerCase();
    if (!['accept', 'reject', 'decline'].includes(normalizedAction)) {
        throw new ValidationError('Action must be accept or reject.');
    }
    const isAccept = normalizedAction === 'accept';

    const client = await clientFactory();
    let updatedOffer;
    let driveInfo;

    try {
        await client.query('BEGIN');
        // Serialize concurrent offer responses & applications per student
        await client.query("SELECT pg_advisory_xact_lock(hashtext('placement_student:' || $1))", [studentId]);

        const offerRes = await client.query(
            `SELECT po.*, pd.company_name, pd.role_title
             FROM placement_offers po
             INNER JOIN placement_drives pd ON pd.id = po.drive_id
             WHERE po.id = $1 AND po.student_id = $2
             FOR UPDATE OF po`,
            [offerId, studentId]
        );
        const offer = offerRes.rows[0];
        if (!offer) {
            throw new NotFoundError('Placement offer');
        }
        driveInfo = offer;

        if (offer.status !== 'extended') {
            throw new ConflictError(`This offer cannot be updated because its current status is "${offer.status}".`);
        }

        if (isAccept && offer.expiry_date) {
            const expiryEnd = new Date(`${String(offer.expiry_date).slice(0, 10)}T23:59:59.999Z`);
            if (expiryEnd.getTime() < Date.now()) {
                throw new AppError('This offer has expired and can no longer be accepted.', 409, 'OFFER_EXPIRED');
            }
        }

        if (!isAccept) {
            const declined = await client.query(
                `UPDATE placement_offers
                 SET status = 'declined',
                     remarks = COALESCE($2, remarks),
                     responded_at = NOW(),
                     updated_at = NOW()
                 WHERE id = $1
                 RETURNING *`,
                [offerId, remarks ? String(remarks).trim().slice(0, 500) : null]
            );
            updatedOffer = declined.rows[0];
            await client.query('COMMIT');
        } else {
            // Check institutional placement policy against existing accepted offers
            const policyRes = await client.query(
                'SELECT * FROM college_placement_policies WHERE college_user_id = $1 LIMIT 1',
                [offer.college_user_id]
            );
            const existingAcceptedRes = await client.query(
                `SELECT po.*, pd.company_name
                 FROM placement_offers po
                 INNER JOIN placement_drives pd ON pd.id = po.drive_id
                 WHERE po.student_id = $1 AND po.college_user_id = $2 AND po.status = 'accepted' AND po.id <> $3
                 FOR UPDATE OF po`,
                [studentId, offer.college_user_id, offerId]
            );
            const policy = { ...DEFAULT_PLACEMENT_POLICY, ...(policyRes.rows[0] || {}) };
            for (const other of existingAcceptedRes.rows) {
                if (other.tier === 'dream' && policy.block_on_dream_accept) {
                    throw new AppError(`Cannot accept: you already accepted a Dream offer from ${other.company_name}.`, 409, 'OFFER_CONFLICT');
                }
                if (other.tier === 'tier_1' && policy.block_on_tier1_accept) {
                    const upgradeAllowed = Boolean(policy.allow_dream_upgrade_after_tier1)
                        && offer.tier === 'dream'
                        && (policy.min_ctc_upgrade_lpa == null || (offer.ctc_lpa != null && Number(offer.ctc_lpa) >= Number(policy.min_ctc_upgrade_lpa)));
                    if (!upgradeAllowed) {
                        throw new AppError(`Cannot accept: you already accepted a Tier-1 offer from ${other.company_name}.`, 409, 'OFFER_CONFLICT');
                    }
                }
                if ((other.is_ppo || other.offer_type === 'ppo') && policy.allow_ppo_block) {
                    throw new AppError(`Cannot accept: you already accepted a PPO from ${other.company_name}.`, 409, 'OFFER_CONFLICT');
                }
            }

            const isTier1OrDream = ['tier_1', 'dream'].includes(offer.tier);
            const accepted = await client.query(
                `UPDATE placement_offers
                 SET status = 'accepted',
                     remarks = COALESCE($2, remarks),
                     responded_at = NOW(),
                     conflict_blocked_after = CASE WHEN $3 THEN NOW() ELSE conflict_blocked_after END,
                     lmi_synced_at = NOW(),
                     updated_at = NOW()
                 WHERE id = $1
                 RETURNING *`,
                [offerId, remarks ? String(remarks).trim().slice(0, 500) : null, isTier1OrDream]
            );
            updatedOffer = accepted.rows[0];

            if (isTier1OrDream) {
                await client.query(
                    `UPDATE student_profiles SET tier1_placed = TRUE, updated_at = NOW() WHERE user_id = $1`,
                    [studentId]
                );
            }

            const finalStage = offer.is_ppo || offer.offer_type === 'ppo' ? 'ppo_accepted' : 'selected';
            await client.query(
                `UPDATE placement_drive_registrations
                 SET status = $2, current_stage = $2, updated_at = NOW()
                 WHERE id = $1`,
                [offer.registration_id, finalStage]
            );
            await client.query(
                `INSERT INTO placement_drive_stage_events
                    (registration_id, drive_id, student_id, from_stage, to_stage, actor_id, notes, metadata)
                 VALUES ($1, $2, $3, 'offer_extended', $4, $5, $6, $7::jsonb)`,
                [offer.registration_id, offer.drive_id, studentId, finalStage, studentId, 'Student accepted offer', JSON.stringify({ offerId: offer.id, tier: offer.tier })]
            );

            // Feed confirmed outcome into Labour Market Intelligence Engine (placement_outcomes)
            const roleMatch = await client.query(
                'SELECT id FROM job_roles WHERE LOWER(name) = LOWER($1) LIMIT 1',
                [offer.role_title]
            );
            const salaryInr = offer.ctc_lpa != null && Number.isFinite(Number(offer.ctc_lpa))
                ? Math.round(Number(offer.ctc_lpa) * 100000)
                : null;
            await client.query(
                `INSERT INTO placement_outcomes
                    (student_user_id, institution_user_id, job_role_id, placement_status, salary, placement_date, metadata)
                 VALUES ($1, $2, $3, $4, $5, CURRENT_DATE, $6::jsonb)`,
                [
                    studentId,
                    offer.college_user_id,
                    roleMatch.rows[0]?.id || null,
                    offer.offer_type === 'internship' ? 'internship' : 'placed',
                    salaryInr,
                    JSON.stringify({
                        source: 'placement_offer',
                        offerId: offer.id,
                        driveId: offer.drive_id,
                        companyName: offer.company_name,
                        roleTitle: offer.role_title,
                        tier: offer.tier,
                        isPpo: Boolean(offer.is_ppo),
                        ctcLpa: offer.ctc_lpa != null ? Number(offer.ctc_lpa) : null
                    })
                ]
            );

            await client.query('COMMIT');
        }
    } catch (error) {
        await client.query('ROLLBACK');
        if (error?.code === '23505') {
            throw new AppError('You already have an accepted Tier-1/Dream offer that prevents accepting this offer.', 409, 'OFFER_CONFLICT');
        }
        throw error;
    } finally {
        client.release();
    }

    logAudit({
        userId: studentId,
        userRole: 'student',
        action: 'UPDATE',
        entityType: 'placement_offer',
        entityId: offerId,
        details: { action: normalizedAction, status: updatedOffer.status, tier: updatedOffer.tier, driveId: driveInfo.drive_id }
    });
    dispatchPlacementNotification({
        userId: driveInfo.college_user_id,
        title: `Offer ${updatedOffer.status === 'accepted' ? 'Accepted' : 'Declined'}: ${driveInfo.company_name}`,
        message: `A student has ${updatedOffer.status} the offer for ${driveInfo.role_title}.`,
        link: '/college/drives',
        eventType: updatedOffer.status === 'accepted' ? 'offer_accepted' : 'offer_declined',
        metadata: { driveId: driveInfo.drive_id, offerId }
    });
    if (updatedOffer.status === 'accepted') {
        emitWebhookEventSafe({
            ownerUserId: driveInfo.college_user_id,
            eventType: 'offer.accepted',
            resourceRef: { type: 'placement_offer', id: offerId },
            data: {
                offerId,
                driveId: driveInfo.drive_id,
                companyName: driveInfo.company_name,
                roleTitle: driveInfo.role_title,
                tier: updatedOffer.tier,
                isPpo: Boolean(updatedOffer.is_ppo),
                ctcLpa: updatedOffer.ctc_lpa != null ? Number(updatedOffer.ctc_lpa) : null,
                acceptedAt: updatedOffer.responded_at || new Date().toISOString()
            }
        });
    }

    return updatedOffer;
}
