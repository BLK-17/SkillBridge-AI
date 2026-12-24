import { query as defaultQuery } from './db.js';
import { AppError } from '../middleware/errorHandler.js';

export const DEFAULT_PLACEMENT_POLICY = Object.freeze({
    block_on_tier1_accept: true,
    block_on_dream_accept: true,
    allow_dream_upgrade_after_tier1: false,
    allow_ppo_block: true,
    withdrawal_cutoff_stage: 'oa',
    min_ctc_upgrade_lpa: null
});

function normalizeText(value) {
    return String(value || '').trim().toLowerCase();
}

function normalizeBranchList(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.map((b) => String(b || '').trim()).filter(Boolean);
}

function normalizeRequiredSkills(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
        .map((item) => {
            if (typeof item === 'string') return item.trim();
            if (item && typeof item === 'object') return String(item.skill || item.name || '').trim();
            return '';
        })
        .filter(Boolean);
}

function computeVerifiedSkillMap(evidence) {
    const bucket = new Map(); // normalizedSkillName -> [{ source, score, weight, verifiedLevel }]

    const addSample = (rawSkill, source, score, weight, verifiedLevel) => {
        const key = normalizeText(rawSkill);
        const numericScore = Number(score);
        if (!key || !Number.isFinite(numericScore)) return;
        const clamped = Math.max(0, Math.min(100, numericScore));
        const list = bucket.get(key) || [];
        list.push({ source, score: clamped, weight, verifiedLevel });
        bucket.set(key, list);
    };

    // 1. Server-verified & proctored-verified assessments ONLY (never self_reported!)
    for (const a of evidence?.verifiedAssessments || []) {
        const level = normalizeText(a.verification_level);
        if (level !== 'server_verified' && level !== 'proctored_verified') continue;
        const maxScore = Number(a.max_score);
        const rawScore = Number(a.score);
        if (!Number.isFinite(maxScore) || maxScore <= 0 || !Number.isFinite(rawScore)) continue;
        const pct = (rawScore / maxScore) * 100;
        const weight = level === 'proctored_verified' ? 1.0 : 0.85;
        const skillLabel = a.skill_name || a.metadata?.skill;
        if (skillLabel) {
            addSample(skillLabel, level === 'proctored_verified' ? 'proctored_assessment' : 'server_assessment', pct, weight, level);
        }
    }

    // 2. Faculty-approved project reviews ONLY
    for (const pr of evidence?.approvedProjectSkills || []) {
        addSample(pr.skill_name, 'project_review', pr.score, 0.9, 'server_verified');
    }

    // 3. Accepted coding submissions (matched by language/category)
    for (const cs of evidence?.acceptedCoding || []) {
        const total = Number(cs.total_count);
        const passed = Number(cs.passed_count);
        const pct = Number.isFinite(total) && total > 0 && Number.isFinite(passed)
            ? (passed / total) * 100
            : 100;
        if (cs.language) addSample(cs.language, 'coding_judge', pct, 0.85, 'server_verified');
        if (cs.category) addSample(cs.category, 'coding_judge', pct, 0.75, 'server_verified');
    }

    const result = new Map();
    for (const [key, samples] of bucket.entries()) {
        // Weighted average blended with best verified score so strong verified evidence is honest and bounded.
        const totalWeight = samples.reduce((sum, s) => sum + s.weight, 0);
        const weightedAvg = totalWeight > 0
            ? samples.reduce((sum, s) => sum + s.score * s.weight, 0) / totalWeight
            : 0;
        const bestScore = Math.max(...samples.map((s) => s.score));
        const confidence = Math.round(Math.max(0, Math.min(100, weightedAvg * 0.7 + bestScore * 0.3)));
        result.set(key, {
            confidence,
            sources: [...new Set(samples.map((s) => s.source))],
            highestVerificationLevel: samples.some((s) => s.verifiedLevel === 'proctored_verified')
                ? 'proctored_verified'
                : 'server_verified'
        });
    }
    return result;
}

/**
 * Pure, deterministic rule-based eligibility evaluator.
 * Never counts self-reported skills or self-reported assessments toward
 * verified skill confidence.
 */
export function evaluateStudentEligibility({
    drive,
    enrollmentStatus = null,
    profile = null,
    selfReportedSkills = [],
    verifiedEvidence = {},
    acceptedOffers = [],
    policy = DEFAULT_PLACEMENT_POLICY,
    now = new Date()
}) {
    const resolvedPolicy = { ...DEFAULT_PLACEMENT_POLICY, ...(policy || {}) };
    const reasons = [];
    const missingAcademicFields = [];

    // 0. Drive status & deadline
    const driveStatus = normalizeText(drive?.status);
    const deadlineDate = drive?.application_deadline ? new Date(drive.application_deadline) : null;
    const deadlinePassed = Boolean(deadlineDate && Number.isFinite(deadlineDate.getTime()) && deadlineDate.getTime() < now.getTime());
    const driveOpenPassed = driveStatus === 'open' && !deadlinePassed;
    if (driveStatus !== 'open') {
        reasons.push(`Placement drive is currently "${drive?.status || 'closed'}" and not accepting applications.`);
    } else if (deadlinePassed) {
        reasons.push(`Application deadline (${deadlineDate.toISOString().slice(0, 10)}) has passed.`);
    }

    // 1. Approved college enrollment
    const enrollmentPassed = normalizeText(enrollmentStatus) === 'approved';
    if (!enrollmentPassed) {
        reasons.push('An approved enrollment with the hosting college is required.');
    }

    // 2. Offer / PPO institutional policy restriction
    let offerPolicyPassed = true;
    let blockingOffer = null;
    const driveTier = normalizeText(drive?.drive_tier || 'standard');
    const drivePackage = drive?.package_lpa != null && Number.isFinite(Number(drive.package_lpa))
        ? Number(drive.package_lpa)
        : null;

    for (const offer of acceptedOffers || []) {
        if (normalizeText(offer.status) !== 'accepted') continue;
        const offerTier = normalizeText(offer.tier || 'standard');
        const isPpo = Boolean(offer.is_ppo) || normalizeText(offer.offer_type) === 'ppo';

        if (offerTier === 'dream' && resolvedPolicy.block_on_dream_accept) {
            offerPolicyPassed = false;
            blockingOffer = offer;
            reasons.push(`Restricted by policy: accepted Dream offer from ${offer.company_name || 'partner company'}.`);
            break;
        }
        if (offerTier === 'tier_1' && resolvedPolicy.block_on_tier1_accept) {
            const dreamUpgradeAllowed = Boolean(resolvedPolicy.allow_dream_upgrade_after_tier1)
                && driveTier === 'dream'
                && (resolvedPolicy.min_ctc_upgrade_lpa == null
                    || (drivePackage != null && drivePackage >= Number(resolvedPolicy.min_ctc_upgrade_lpa)));
            if (!dreamUpgradeAllowed) {
                offerPolicyPassed = false;
                blockingOffer = offer;
                reasons.push(`Restricted by policy: accepted Tier-1 offer from ${offer.company_name || 'partner company'}.`);
                break;
            }
        }
        if (isPpo && resolvedPolicy.allow_ppo_block) {
            offerPolicyPassed = false;
            blockingOffer = offer;
            reasons.push(`Restricted by policy: accepted PPO offer from ${offer.company_name || 'partner company'}.`);
            break;
        }
    }

    if (offerPolicyPassed && profile?.tier1_placed === true && resolvedPolicy.block_on_tier1_accept) {
        const dreamUpgradeAllowed = Boolean(resolvedPolicy.allow_dream_upgrade_after_tier1) && driveTier === 'dream';
        if (!dreamUpgradeAllowed) {
            offerPolicyPassed = false;
            reasons.push('Restricted by policy: profile is already marked as Tier-1 placed.');
        }
    }

    // 3. Profile placement eligibility flag
    const profileAllowed = profile?.placement_eligible !== false;
    if (!profileAllowed) {
        reasons.push('Placement participation is currently restricted on your academic profile.');
    }

    // 4. Minimum CGPA
    const minCgpa = drive?.min_cgpa != null && Number.isFinite(Number(drive.min_cgpa))
        ? Number(drive.min_cgpa)
        : null;
    const actualCgpa = profile?.cgpa != null && Number.isFinite(Number(profile.cgpa))
        ? Number(profile.cgpa)
        : null;
    let cgpaPassed = true;
    let cgpaDetail = 'No minimum CGPA cutoff';
    if (minCgpa !== null && minCgpa > 0) {
        if (actualCgpa === null) {
            cgpaPassed = false;
            missingAcademicFields.push('cgpa');
            cgpaDetail = `CGPA not recorded (minimum ${minCgpa.toFixed(2)} required)`;
            reasons.push(`Academic profile is missing CGPA (minimum ${minCgpa.toFixed(2)} required).`);
        } else if (actualCgpa < minCgpa) {
            cgpaPassed = false;
            cgpaDetail = `CGPA ${actualCgpa.toFixed(2)} is below required ${minCgpa.toFixed(2)}`;
            reasons.push(`CGPA ${actualCgpa.toFixed(2)} is below the required cutoff of ${minCgpa.toFixed(2)}.`);
        } else {
            cgpaDetail = `CGPA ${actualCgpa.toFixed(2)} meets minimum ${minCgpa.toFixed(2)}`;
        }
    } else if (actualCgpa !== null) {
        cgpaDetail = `CGPA ${actualCgpa.toFixed(2)} (no cutoff set)`;
    }

    // 5. Eligible branches
    const allowedBranches = normalizeBranchList(drive?.eligible_branches);
    const actualBranch = profile?.branch ? String(profile.branch).trim() : null;
    let branchPassed = true;
    let branchDetail = 'All branches eligible';
    if (allowedBranches.length > 0) {
        if (!actualBranch) {
            branchPassed = false;
            missingAcademicFields.push('branch');
            branchDetail = `Branch not recorded (allowed: ${allowedBranches.join(', ')})`;
            reasons.push(`Academic profile is missing branch (eligible: ${allowedBranches.join(', ')}).`);
        } else {
            const matched = allowedBranches.some((b) => normalizeText(b) === normalizeText(actualBranch));
            if (!matched) {
                branchPassed = false;
                branchDetail = `Branch "${actualBranch}" is not in eligible list (${allowedBranches.join(', ')})`;
                reasons.push(`Branch "${actualBranch}" is not eligible for this drive (${allowedBranches.join(', ')}).`);
            } else {
                branchDetail = `Branch "${actualBranch}" is eligible`;
            }
        }
    } else if (actualBranch) {
        branchDetail = `Branch "${actualBranch}" (all branches open)`;
    }

    // 6. Active arrears / backlogs
    const maxBacklogs = drive?.max_active_backlogs != null && Number.isFinite(Number(drive.max_active_backlogs))
        ? Math.max(0, Math.floor(Number(drive.max_active_backlogs)))
        : null;
    const actualBacklogs = profile?.active_backlogs != null && Number.isFinite(Number(profile.active_backlogs))
        ? Math.max(0, Math.floor(Number(profile.active_backlogs)))
        : null;
    let backlogsPassed = true;
    let backlogsDetail = 'No backlog restriction';
    if (maxBacklogs !== null) {
        if (actualBacklogs === null) {
            backlogsPassed = false;
            missingAcademicFields.push('active_backlogs');
            backlogsDetail = `Active backlog count missing (max ${maxBacklogs} allowed)`;
            reasons.push(`Academic profile is missing active backlog count (max ${maxBacklogs} allowed).`);
        } else if (actualBacklogs > maxBacklogs) {
            backlogsPassed = false;
            backlogsDetail = `${actualBacklogs} active backlog(s) exceeds maximum allowed (${maxBacklogs})`;
            reasons.push(`Active backlogs (${actualBacklogs}) exceed the maximum allowed (${maxBacklogs}).`);
        } else {
            backlogsDetail = `${actualBacklogs} active backlog(s) within limit (${maxBacklogs})`;
        }
    }

    // 7. Verified skill-confidence scores (self-reported skills NEVER count!)
    const requiredSkills = normalizeRequiredSkills(drive?.required_skills);
    const minSkillConfidence = drive?.min_skill_confidence != null && Number.isFinite(Number(drive.min_skill_confidence))
        ? Math.max(0, Math.min(100, Number(drive.min_skill_confidence)))
        : 0;

    const verifiedMap = computeVerifiedSkillMap(verifiedEvidence);
    const selfReportedMap = new Map(
        (selfReportedSkills || []).map((row) => [
            normalizeText(row.skill_name || row.name),
            Math.max(0, Math.min(100, Number(row.current_level || 0)))
        ])
    );

    const skillDetails = requiredSkills.map((skillName) => {
        const key = normalizeText(skillName);
        const verified = verifiedMap.get(key) || { confidence: 0, sources: [], highestVerificationLevel: 'none' };
        const recordedSelfReported = selfReportedMap.get(key) ?? null;
        const passed = minSkillConfidence > 0
            ? verified.confidence >= minSkillConfidence
            : verified.confidence > 0 || verified.sources.length > 0;
        return {
            skill: skillName,
            requiredConfidence: minSkillConfidence,
            actualVerifiedConfidence: verified.confidence,
            recordedSelfReportedLevel: recordedSelfReported,
            verifiedSources: verified.sources,
            highestVerificationLevel: verified.highestVerificationLevel,
            passed
        };
    });

    const missingSkills = skillDetails.filter((d) => !d.passed).map((d) => d.skill);
    const allVerifiedValues = skillDetails.length > 0
        ? skillDetails.map((d) => d.actualVerifiedConfidence)
        : [...verifiedMap.values()].map((v) => v.confidence);
    const actualAvgConfidence = allVerifiedValues.length > 0
        ? Math.round(allVerifiedValues.reduce((sum, v) => sum + v, 0) / allVerifiedValues.length)
        : 0;

    let skillsPassed = true;
    let skillsDetail = 'No verified skill requirement';
    if (requiredSkills.length > 0 && minSkillConfidence > 0) {
        skillsPassed = missingSkills.length === 0;
        skillsDetail = skillsPassed
            ? `All required skills meet ≥${minSkillConfidence}% verified confidence`
            : `Missing verified confidence (≥${minSkillConfidence}%) for: ${missingSkills.join(', ')}`;
        if (!skillsPassed) {
            reasons.push(`Verified skill confidence below ${minSkillConfidence}% for: ${missingSkills.join(', ')}. Self-reported skills are not counted as verified.`);
        }
    } else if (requiredSkills.length > 0) {
        // When min_skill_confidence is 0, verify required skill exists with server-verified proof if min_readiness > 0
        const minReadiness = drive?.min_readiness != null ? Number(drive.min_readiness) : 0;
        if (minReadiness > 0) {
            const unmetReadiness = skillDetails.filter((d) => d.actualVerifiedConfidence < minReadiness);
            skillsPassed = unmetReadiness.length === 0;
            skillsDetail = skillsPassed
                ? `Verified skill readiness meets ≥${minReadiness}%`
                : `Insufficient verified evidence (≥${minReadiness}%) for: ${unmetReadiness.map((u) => u.skill).join(', ')}`;
            if (!skillsPassed) {
                reasons.push(`Verified skill confidence below ${minReadiness}% for: ${unmetReadiness.map((u) => u.skill).join(', ')}. Self-reported skills do not count.`);
            }
        } else {
            skillsPassed = true;
            skillsDetail = `Skills listed: ${requiredSkills.join(', ')} (no verified cutoff enforced)`;
        }
    } else if (minSkillConfidence > 0) {
        skillsPassed = actualAvgConfidence >= minSkillConfidence;
        skillsDetail = skillsPassed
            ? `Average verified confidence ${actualAvgConfidence}% meets ≥${minSkillConfidence}%`
            : `Average verified confidence ${actualAvgConfidence}% is below required ${minSkillConfidence}%`;
        if (!skillsPassed) {
            reasons.push(`Overall verified skill confidence (${actualAvgConfidence}%) is below ${minSkillConfidence}%. Self-reported skills are not counted.`);
        }
    }

    const eligible = enrollmentPassed
        && offerPolicyPassed
        && profileAllowed
        && cgpaPassed
        && branchPassed
        && backlogsPassed
        && skillsPassed
        && driveOpenPassed;

    let statusLabel = 'ELIGIBLE';
    if (!eligible) {
        if (!enrollmentPassed) statusLabel = 'BLOCKED (Enrollment)';
        else if (!offerPolicyPassed) statusLabel = 'BLOCKED (Offer Policy)';
        else if (!profileAllowed) statusLabel = 'BLOCKED (Profile)';
        else if (!cgpaPassed) statusLabel = 'BLOCKED (CGPA)';
        else if (!branchPassed) statusLabel = 'BLOCKED (Branch)';
        else if (!backlogsPassed) statusLabel = 'BLOCKED (Backlogs)';
        else if (!skillsPassed) statusLabel = 'BLOCKED (Skill)';
        else statusLabel = 'BLOCKED (Closed)';
    }

    return {
        eligible,
        statusLabel,
        reasons,
        missingAcademicFields: [...new Set(missingAcademicFields)],
        conditions: {
            driveStatus: { passed: driveOpenPassed, status: drive?.status || null, deadlinePassed, detail: driveOpenPassed ? 'Open for applications' : (deadlinePassed ? 'Deadline passed' : `Status: ${drive?.status}`) },
            enrollment: { passed: enrollmentPassed, status: enrollmentStatus || 'none', detail: enrollmentPassed ? 'Approved enrollment verified' : 'Approved enrollment required' },
            offerPolicy: {
                passed: offerPolicyPassed,
                restrictedByOfferId: blockingOffer?.id || null,
                restrictedTier: blockingOffer?.tier || null,
                restrictedCompany: blockingOffer?.company_name || null,
                detail: offerPolicyPassed ? 'No conflicting accepted offer' : `Blocked by accepted ${blockingOffer?.tier || 'tier_1'} offer`
            },
            profileStatus: { passed: profileAllowed, detail: profileAllowed ? 'Placement participation active' : 'Placement participation disabled' },
            cgpa: { passed: cgpaPassed, required: minCgpa, actual: actualCgpa, detail: cgpaDetail },
            branch: { passed: branchPassed, allowed: allowedBranches, actual: actualBranch, detail: branchDetail },
            backlogs: { passed: backlogsPassed, maxAllowed: maxBacklogs, actual: actualBacklogs, detail: backlogsDetail },
            skills: {
                passed: skillsPassed,
                minSkillConfidence,
                requiredSkills,
                actualAvgConfidence,
                missingSkills,
                details: skillDetails,
                detail: skillsDetail
            }
        },
        evaluatedAt: now.toISOString()
    };
}

export async function loadStudentEligibilityContext(studentId, collegeId, dbQuery = defaultQuery) {
    // Execute sequentially so transaction-bound pg.Client callers never overlap queries.
    const enrollmentRes = await dbQuery(
        `SELECT status FROM college_enrollments
         WHERE college_id = $1 AND student_id = $2
         ORDER BY updated_at DESC LIMIT 1`,
        [collegeId, studentId]
    );
    const profileRes = await dbQuery(
        `SELECT branch, cgpa, active_backlogs, cohort_year, enrollment_number, tier1_placed, placement_eligible
         FROM student_profiles WHERE user_id = $1 LIMIT 1`,
        [studentId]
    );
    const selfSkillsRes = await dbQuery(
        `SELECT s.name AS skill_name, us.current_level, us.source
         FROM user_skills us INNER JOIN skills s ON s.id = us.skill_id
         WHERE us.user_id = $1`,
        [studentId]
    );
    const assessmentsRes = await dbQuery(
        `SELECT a.score, a.max_score, a.verification_level, a.metadata, s.name AS skill_name
         FROM assessments a LEFT JOIN skills s ON s.id = a.skill_id
         WHERE a.user_id = $1
           AND a.verification_level IN ('server_verified', 'proctored_verified')`,
        [studentId]
    );
    const projectSkillsRes = await dbQuery(
        `SELECT s.name AS skill_name, prs.score
         FROM project_reviews pr
         INNER JOIN project_review_skills prs ON prs.review_id = pr.id
         INNER JOIN skills s ON s.id = prs.skill_id
         WHERE pr.student_id = $1 AND pr.decision = 'approved'`,
        [studentId]
    );
    const codingRes = await dbQuery(
        `SELECT cs.language, cs.passed_count, cs.total_count, cp.category
         FROM coding_submissions cs
         INNER JOIN coding_problems cp ON cp.id = cs.problem_id
         WHERE cs.user_id = $1 AND cs.status = 'accepted'`,
        [studentId]
    );
    const offersRes = await dbQuery(
        `SELECT po.id, po.tier, po.status, po.is_ppo, po.offer_type, po.ctc_lpa, pd.company_name
         FROM placement_offers po
         INNER JOIN placement_drives pd ON pd.id = po.drive_id
         WHERE po.student_id = $1 AND po.college_user_id = $2 AND po.status = 'accepted'`,
        [studentId, collegeId]
    );
    const policyRes = await dbQuery(
        `SELECT * FROM college_placement_policies WHERE college_user_id = $1 LIMIT 1`,
        [collegeId]
    );

    return {
        enrollmentStatus: enrollmentRes.rows[0]?.status || null,
        profile: profileRes.rows[0] || null,
        selfReportedSkills: selfSkillsRes.rows || [],
        verifiedEvidence: {
            verifiedAssessments: assessmentsRes.rows || [],
            approvedProjectSkills: projectSkillsRes.rows || [],
            acceptedCoding: codingRes.rows || []
        },
        acceptedOffers: offersRes.rows || [],
        policy: policyRes.rows[0] || DEFAULT_PLACEMENT_POLICY
    };
}

export async function checkDriveEligibility({ driveId, studentId, drive: providedDrive = null, dbQuery = defaultQuery }) {
    let drive = providedDrive;
    if (!drive) {
        const res = await dbQuery('SELECT * FROM placement_drives WHERE id = $1 LIMIT 1', [driveId]);
        drive = res.rows[0];
    }
    if (!drive) {
        throw new AppError('Placement drive not found.', 404, 'NOT_FOUND');
    }
    const ctx = await loadStudentEligibilityContext(studentId, drive.college_user_id, dbQuery);
    return {
        drive,
        eligibility: evaluateStudentEligibility({ drive, ...ctx })
    };
}

export async function listEligibleStudentsForDrive({ driveId, collegeId, onlyEligible = false, dbQuery = defaultQuery }) {
    const driveRes = await dbQuery(
        'SELECT * FROM placement_drives WHERE id = $1 AND college_user_id = $2 LIMIT 1',
        [driveId, collegeId]
    );
    const drive = driveRes.rows[0];
    if (!drive) {
        throw new AppError('Placement drive not found for this institution.', 404, 'NOT_FOUND');
    }

    const studentsRes = await dbQuery(
        `SELECT u.id, u.name, u.email,
                sp.branch, sp.cgpa, sp.active_backlogs, sp.cohort_year, sp.enrollment_number, sp.tier1_placed,
                pdr.status AS registration_status, pdr.current_stage
         FROM college_enrollments ce
         INNER JOIN users u ON u.id = ce.student_id
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN placement_drive_registrations pdr ON pdr.drive_id = $1 AND pdr.student_id = u.id
         WHERE ce.college_id = $2 AND ce.status = 'approved' AND COALESCE(u.is_active, TRUE) = TRUE
         ORDER BY sp.cgpa DESC NULLS LAST, u.name ASC
         LIMIT 250`,
        [driveId, collegeId]
    );

    const results = [];
    for (const student of studentsRes.rows) {
        const ctx = await loadStudentEligibilityContext(student.id, collegeId, dbQuery);
        const eligibility = evaluateStudentEligibility({ drive, ...ctx });
        if (onlyEligible && !eligibility.eligible) continue;
        results.push({
            studentId: student.id,
            name: student.name,
            email: student.email,
            branch: student.branch,
            cgpa: student.cgpa != null ? Number(student.cgpa) : null,
            activeBacklogs: student.active_backlogs != null ? Number(student.active_backlogs) : 0,
            cohortYear: student.cohort_year,
            enrollmentNumber: student.enrollment_number,
            tier1Placed: Boolean(student.tier1_placed),
            registrationStatus: student.registration_status || null,
            currentStage: student.current_stage || null,
            eligibility
        });
    }

    return {
        drive,
        totalEvaluated: studentsRes.rows.length,
        eligibleCount: results.filter((r) => r.eligibility.eligible).length,
        students: results
    };
}
