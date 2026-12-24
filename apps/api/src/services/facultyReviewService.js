import crypto from 'node:crypto';
import { query as defaultQuery } from './db.js';
import {
    AppError,
    AuthorizationError,
    ConflictError,
    NotFoundError,
    ValidationError
} from '../middleware/errorHandler.js';
import { buildCandidateEvidenceProfile } from './evidencePacketService.js';
import { dispatchPlacementNotification } from './placementNotificationHelper.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_ANNOTATION_TARGETS = new Set(['resume', 'project', 'roadmap_node', 'assessment', 'general']);
const VALID_ANNOTATION_SEVERITIES = new Set(['info', 'suggestion', 'action_required']);
const VALID_ANNOTATION_STATUSES = new Set(['open', 'resolved', 'reopened']);
const VALID_VISIBILITIES = new Set(['private', 'published']);
const VALID_FEEDBACK_CATEGORIES = new Set([
    'technical',
    'resume',
    'project',
    'communication',
    'interview',
    'roadmap',
    'placement'
]);
const VALID_PRIORITIES = new Set(['low', 'medium', 'high', 'critical']);
const VALID_FEEDBACK_STATUSES = new Set(['draft', 'published', 'archived']);
const VALID_REMEDIATION_STATUSES = new Set(['pending', 'in_progress', 'completed', 'dismissed', 'cancelled']);

function isUuid(val) {
    return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

function normalizeStringList(val, maxItems = 12, maxLen = 240) {
    if (!Array.isArray(val)) return [];
    return val
        .map((item) => String(item ?? '').trim())
        .filter(Boolean)
        .slice(0, maxItems)
        .map((item) => item.slice(0, maxLen));
}

function normalizeResourcesList(val, maxItems = 10) {
    if (!Array.isArray(val)) return [];
    return val
        .slice(0, maxItems)
        .map((item) => {
            if (typeof item === 'string') {
                const s = item.trim();
                return s ? { title: s.slice(0, 160), url: null } : null;
            }
            if (item && typeof item === 'object') {
                const title = String(item.title || item.label || item.url || '').trim().slice(0, 160);
                const rawUrl = item.url ? String(item.url).trim() : null;
                let safeUrl = null;
                if (rawUrl) {
                    try {
                        const parsed = new URL(rawUrl);
                        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                            safeUrl = parsed.href;
                        }
                    } catch {
                        safeUrl = null;
                    }
                }
                return title ? { title, url: safeUrl } : null;
            }
            return null;
        })
        .filter(Boolean);
}

function buildDedupeKey(studentId, title, targetType, targetId) {
    const raw = `${studentId}|${String(title || '').trim().toLowerCase()}|${targetType || ''}|${targetId || ''}`;
    return `faculty:${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24)}`;
}

export async function getFacultyProfileContext(facultyUserId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT u.id, u.name, u.email, u.role, COALESCE(u.is_active, TRUE) AS is_active,
                fp.college_user_id, fp.department, fp.designation, fp.employee_code,
                fp.specialization, fp.office_location,
                cp.institution_name
         FROM users u
         LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
         LEFT JOIN college_profiles cp ON cp.user_id = fp.college_user_id
         WHERE u.id = $1 AND u.role = 'faculty'
         LIMIT 1`,
        [facultyUserId]
    );
    return res.rows?.[0] || null;
}

/**
 * Verifies the faculty member is authorized to access the given student:
 * either via an active `faculty_student_assignments` row (same college)
 * or an approved `college_enrollments` row for the faculty's `college_user_id`.
 */
export async function assertFacultyAccessToStudent(facultyUserId, studentId, dbQuery = defaultQuery) {
    if (!isUuid(studentId)) {
        throw new ValidationError('Invalid student ID.');
    }
    const faculty = await getFacultyProfileContext(facultyUserId, dbQuery);
    if (!faculty || !faculty.college_user_id) {
        throw new AuthorizationError('Faculty profile is not linked to an authorized college.');
    }

    const studentRes = await dbQuery(
        `SELECT u.id, u.name, u.email, u.role, COALESCE(u.is_active, TRUE) AS is_active
         FROM users u
         WHERE u.id = $1 AND u.role = 'student'
         LIMIT 1`,
        [studentId]
    );
    const student = studentRes.rows?.[0];
    if (!student) {
        throw new NotFoundError('Student');
    }

    const assignRes = await dbQuery(
        `SELECT 'assignment' AS source
         FROM faculty_student_assignments
         WHERE faculty_id = $1 AND student_id = $2 AND college_user_id = $3 AND is_active = TRUE
         UNION ALL
         SELECT 'enrollment' AS source
         FROM college_enrollments
         WHERE college_id = $3 AND student_id = $2 AND status = 'approved'
         LIMIT 1`,
        [facultyUserId, studentId, faculty.college_user_id]
    );

    if (!assignRes.rows?.length) {
        throw new AuthorizationError('You are not authorized to access this student record.');
    }

    return {
        faculty,
        student,
        collegeUserId: faculty.college_user_id,
        accessSource: assignRes.rows[0].source
    };
}

/**
 * Shared SQL CTE yielding the distinct set of student IDs authorized for a faculty user.
 */
const AUTHORIZED_STUDENTS_CTE = `
WITH authorized_students AS (
    SELECT DISTINCT ce.student_id
    FROM college_enrollments ce
    WHERE ce.college_id = $2 AND ce.status = 'approved'
    UNION
    SELECT DISTINCT fsa.student_id
    FROM faculty_student_assignments fsa
    WHERE fsa.faculty_id = $1 AND fsa.college_user_id = $2 AND fsa.is_active = TRUE
)`;

export async function getFacultyDashboardSummary(facultyUserId, dbQuery = defaultQuery) {
    const faculty = await getFacultyProfileContext(facultyUserId, dbQuery);
    if (!faculty || !faculty.college_user_id) {
        return {
            collegeLinked: false,
            institutionName: null,
            kpis: {
                totalAssignedStudents: 0,
                studentsNeedingAttention: 0,
                pendingReviews: 0,
                completedReviews: 0,
                openRemediationTasks: 0,
                overdueRemediationTasks: 0,
                pendingEvidenceReviews: 0,
                upcomingMentoringSessions: 0,
                completedOfficeHourSessions: 0
            },
            skillImprovementTrends: []
        };
    }

    const collegeId = faculty.college_user_id;

    const studentCountsRes = await dbQuery(
        `${AUTHORIZED_STUDENTS_CTE},
        student_stats AS (
            SELECT a.student_id,
                   (SELECT ROUND(AVG(us.current_level))::numeric FROM user_skills us WHERE us.user_id = a.student_id) AS avg_skill,
                   EXISTS (
                       SELECT 1 FROM faculty_feedback ff
                       WHERE ff.student_id = a.student_id AND ff.faculty_id = $1 AND ff.status = 'published'
                   ) AS has_review,
                   EXISTS (
                       SELECT 1 FROM mentor_annotations ma
                       WHERE ma.student_id = a.student_id AND ma.college_user_id = $2
                         AND ma.severity = 'action_required' AND ma.resolved = FALSE
                   ) AS has_action_annotation,
                   EXISTS (
                       SELECT 1 FROM remediation_tasks rt
                       WHERE rt.student_id = a.student_id AND rt.status IN ('pending', 'in_progress')
                         AND (rt.due_at IS NOT NULL AND rt.due_at < NOW())
                   ) AS has_overdue_task,
                   EXISTS (
                       SELECT 1 FROM faculty_feedback ff
                       WHERE ff.student_id = a.student_id AND ff.college_user_id = $2
                         AND ff.priority IN ('high', 'critical') AND ff.status = 'published'
                   ) AS has_high_priority_feedback
            FROM authorized_students a
            INNER JOIN users u ON u.id = a.student_id
            WHERE u.role = 'student' AND COALESCE(u.is_active, TRUE) = TRUE
        )
        SELECT
            COUNT(*)::int AS total_assigned_students,
            COUNT(*) FILTER (
                WHERE has_action_annotation OR has_overdue_task OR has_high_priority_feedback
                      OR (avg_skill IS NOT NULL AND avg_skill < 60)
            )::int AS students_needing_attention,
            COUNT(*) FILTER (WHERE NOT has_review)::int AS pending_reviews
        FROM student_stats`,
        [facultyUserId, collegeId]
    );

    const feedbackCountRes = await dbQuery(
        `SELECT COUNT(*)::int AS completed_reviews
         FROM faculty_feedback
         WHERE faculty_id = $1 AND college_user_id = $2 AND status = 'published'`,
        [facultyUserId, collegeId]
    );

    const remediationCountRes = await dbQuery(
        `${AUTHORIZED_STUDENTS_CTE}
        SELECT
            COUNT(*) FILTER (WHERE rt.status IN ('pending', 'in_progress'))::int AS open_tasks,
            COUNT(*) FILTER (WHERE rt.status IN ('pending', 'in_progress') AND rt.due_at IS NOT NULL AND rt.due_at < NOW())::int AS overdue_tasks,
            COUNT(*) FILTER (WHERE rt.verification_status = 'pending_review')::int AS pending_evidence_reviews
        FROM remediation_tasks rt
        INNER JOIN authorized_students a ON a.student_id = rt.student_id
        WHERE rt.source_type = 'faculty_review' OR rt.college_user_id = $2 OR rt.created_by_id = $1`,
        [facultyUserId, collegeId]
    );

    const officeHoursRes = await dbQuery(
        `SELECT
            COUNT(*) FILTER (WHERE b.status = 'booked' AND COALESCE(b.starts_at, s.starts_at) >= NOW())::int AS upcoming_sessions,
            COUNT(*) FILTER (WHERE b.status = 'completed')::int AS completed_sessions
         FROM office_hour_bookings b
         INNER JOIN office_hour_slots s ON s.id = b.slot_id
         WHERE s.faculty_id = $1`,
        [facultyUserId]
    );

    // Real trend data derived solely from completed mock interviews of authorized students
    const trendsRes = await dbQuery(
        `${AUTHORIZED_STUDENTS_CTE}
        SELECT
            TO_CHAR(DATE_TRUNC('month', COALESCE(i.ended_at, i.created_at)), 'YYYY-MM') AS period,
            COUNT(*)::int AS sessions,
            ROUND(AVG(i.overall_score)::numeric, 1)::float AS avg_score
        FROM interview_sessions i
        INNER JOIN authorized_students a ON a.student_id = i.user_id
        WHERE i.status = 'completed' AND i.overall_score IS NOT NULL
        GROUP BY DATE_TRUNC('month', COALESCE(i.ended_at, i.created_at))
        ORDER BY DATE_TRUNC('month', COALESCE(i.ended_at, i.created_at)) DESC
        LIMIT 6`,
        [facultyUserId, collegeId]
    );

    const sc = studentCountsRes.rows[0] || {};
    const rc = remediationCountRes.rows[0] || {};
    const oh = officeHoursRes.rows[0] || {};

    return {
        collegeLinked: true,
        collegeUserId: collegeId,
        institutionName: faculty.institution_name || null,
        faculty: {
            id: faculty.id,
            name: faculty.name,
            department: faculty.department,
            designation: faculty.designation,
            specialization: faculty.specialization,
            officeLocation: faculty.office_location
        },
        kpis: {
            totalAssignedStudents: Number(sc.total_assigned_students || 0),
            studentsNeedingAttention: Number(sc.students_needing_attention || 0),
            pendingReviews: Number(sc.pending_reviews || 0),
            completedReviews: Number(feedbackCountRes.rows[0]?.completed_reviews || 0),
            openRemediationTasks: Number(rc.open_tasks || 0),
            overdueRemediationTasks: Number(rc.overdue_tasks || 0),
            pendingEvidenceReviews: Number(rc.pending_evidence_reviews || 0),
            upcomingMentoringSessions: Number(oh.upcoming_sessions || 0),
            completedOfficeHourSessions: Number(oh.completed_sessions || 0)
        },
        skillImprovementTrends: [...(trendsRes.rows || [])].reverse()
    };
}

export async function listAssignedStudents(facultyUserId, queryParams = {}, dbQuery = defaultQuery) {
    const faculty = await getFacultyProfileContext(facultyUserId, dbQuery);
    if (!faculty || !faculty.college_user_id) {
        return { students: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } };
    }

    const collegeId = faculty.college_user_id;
    const page = Math.max(1, Number.parseInt(queryParams.page, 10) || 1);
    const limit = Math.max(1, Math.min(50, Number.parseInt(queryParams.limit, 10) || 20));
    const offset = (page - 1) * limit;

    const search = String(queryParams.search || '').trim();
    const skill = String(queryParams.skill || '').trim();
    const branch = String(queryParams.branch || '').trim();
    const cohort = queryParams.cohort ? Number.parseInt(queryParams.cohort, 10) : null;
    const readiness = String(queryParams.readiness || '').trim().toLowerCase();
    const reviewStatus = String(queryParams.reviewStatus || '').trim().toLowerCase();
    const sort = String(queryParams.sort || 'name').trim().toLowerCase();

    const params = [facultyUserId, collegeId];
    const outerWhere = ['1=1'];

    if (search) {
        params.push(`%${search}%`);
        const p = `$${params.length}`;
        outerWhere.push(`(s.name ILIKE ${p} OR s.email ILIKE ${p} OR COALESCE(s.target_role, '') ILIKE ${p} OR COALESCE(s.enrollment_number, '') ILIKE ${p})`);
    }
    if (branch) {
        params.push(branch);
        outerWhere.push(`LOWER(COALESCE(s.branch, '')) = LOWER($${params.length})`);
    }
    if (Number.isInteger(cohort) && cohort >= 2000 && cohort <= 2100) {
        params.push(cohort);
        outerWhere.push(`s.cohort_year = $${params.length}`);
    }
    if (skill) {
        params.push(`%${skill}%`);
        const p = `$${params.length}`;
        outerWhere.push(`EXISTS (
            SELECT 1 FROM user_skills us2
            INNER JOIN skills sk ON sk.id = us2.skill_id
            WHERE us2.user_id = s.id AND sk.name ILIKE ${p}
        )`);
    }
    if (readiness === 'needs_attention') {
        outerWhere.push(`(s.avg_skill_score IS NULL OR s.avg_skill_score < 60 OR s.overdue_tasks > 0 OR s.open_action_annotations > 0)`);
    } else if (readiness === 'moderate') {
        outerWhere.push(`(s.avg_skill_score >= 60 AND s.avg_skill_score < 80)`);
    } else if (readiness === 'ready') {
        outerWhere.push(`(s.avg_skill_score >= 80 AND s.overdue_tasks = 0)`);
    }

    if (reviewStatus === 'reviewed') {
        outerWhere.push(`s.reviews_count > 0`);
    } else if (reviewStatus === 'unreviewed') {
        outerWhere.push(`s.reviews_count = 0`);
    } else if (reviewStatus === 'pending_remediation') {
        outerWhere.push(`s.open_tasks > 0`);
    } else if (reviewStatus === 'pending_evidence') {
        outerWhere.push(`s.pending_evidence_count > 0`);
    }

    const orderMap = {
        name: 's.name ASC',
        readiness_asc: 's.avg_skill_score ASC NULLS FIRST, s.name ASC',
        readiness_desc: 's.avg_skill_score DESC NULLS LAST, s.name ASC',
        cgpa_desc: 's.cgpa DESC NULLS LAST, s.name ASC',
        recent_activity: 's.last_review_at DESC NULLS LAST, s.name ASC'
    };
    const orderBy = orderMap[sort] || orderMap.name;

    const baseCte = `
        ${AUTHORIZED_STUDENTS_CTE},
        enriched AS (
            SELECT
                u.id, u.name, u.email,
                sp.degree, sp.branch, sp.academic_year, sp.semester, sp.cohort_year,
                sp.cgpa::float AS cgpa, sp.active_backlogs, sp.target_role,
                sp.enrollment_number, sp.placement_eligible, sp.tier1_placed,
                (SELECT ROUND(AVG(us.current_level)::numeric, 1)::float FROM user_skills us WHERE us.user_id = u.id) AS avg_skill_score,
                (SELECT COUNT(*)::int FROM user_skills us WHERE us.user_id = u.id) AS skills_count,
                (SELECT COUNT(*)::int FROM mentor_annotations ma WHERE ma.student_id = u.id AND ma.college_user_id = $2 AND ma.resolved = FALSE) AS open_annotations,
                (SELECT COUNT(*)::int FROM mentor_annotations ma WHERE ma.student_id = u.id AND ma.college_user_id = $2 AND ma.severity = 'action_required' AND ma.resolved = FALSE) AS open_action_annotations,
                (SELECT COUNT(*)::int FROM faculty_feedback ff WHERE ff.student_id = u.id AND ff.college_user_id = $2 AND ff.status = 'published') AS reviews_count,
                (SELECT MAX(ff.created_at) FROM faculty_feedback ff WHERE ff.student_id = u.id AND ff.college_user_id = $2 AND ff.status = 'published') AS last_review_at,
                (SELECT COUNT(*)::int FROM remediation_tasks rt WHERE rt.student_id = u.id AND rt.status IN ('pending', 'in_progress')) AS open_tasks,
                (SELECT COUNT(*)::int FROM remediation_tasks rt WHERE rt.student_id = u.id AND rt.status IN ('pending', 'in_progress') AND rt.due_at IS NOT NULL AND rt.due_at < NOW()) AS overdue_tasks,
                (SELECT COUNT(*)::int FROM remediation_tasks rt WHERE rt.student_id = u.id AND rt.verification_status = 'pending_review') AS pending_evidence_count,
                (SELECT MAX(i.overall_score)::float FROM interview_sessions i WHERE i.user_id = u.id AND i.status = 'completed') AS best_interview_score,
                (SELECT ARRAY(
                    SELECT sk.name FROM user_skills us3
                    INNER JOIN skills sk ON sk.id = us3.skill_id
                    WHERE us3.user_id = u.id
                    ORDER BY us3.current_level DESC NULLS LAST
                    LIMIT 4
                )) AS top_skills,
                EXISTS (
                    SELECT 1 FROM faculty_student_assignments fsa
                    WHERE fsa.faculty_id = $1 AND fsa.student_id = u.id AND fsa.is_active = TRUE
                ) AS directly_assigned
            FROM authorized_students a
            INNER JOIN users u ON u.id = a.student_id
            LEFT JOIN student_profiles sp ON sp.user_id = u.id
            WHERE u.role = 'student' AND COALESCE(u.is_active, TRUE) = TRUE
        )
    `;

    const whereSql = outerWhere.join(' AND ');
    const countRes = await dbQuery(
        `${baseCte} SELECT COUNT(*)::int AS total FROM enriched s WHERE ${whereSql}`,
        params
    );
    const total = Number(countRes.rows[0]?.total || 0);

    const listParams = [...params, limit, offset];
    const rowsRes = await dbQuery(
        `${baseCte}
         SELECT * FROM enriched s
         WHERE ${whereSql}
         ORDER BY ${orderBy}
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
    );

    const filterMetaRes = await dbQuery(
        `${AUTHORIZED_STUDENTS_CTE}
         SELECT
             ARRAY(SELECT DISTINCT sp.branch FROM authorized_students a INNER JOIN student_profiles sp ON sp.user_id = a.student_id WHERE sp.branch IS NOT NULL AND sp.branch <> '' ORDER BY sp.branch) AS branches,
             ARRAY(SELECT DISTINCT sp.cohort_year FROM authorized_students a INNER JOIN student_profiles sp ON sp.user_id = a.student_id WHERE sp.cohort_year IS NOT NULL ORDER BY sp.cohort_year DESC) AS cohorts`,
        [facultyUserId, collegeId]
    );

    return {
        students: rowsRes.rows,
        facets: {
            branches: filterMetaRes.rows[0]?.branches || [],
            cohorts: filterMetaRes.rows[0]?.cohorts || []
        },
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
        }
    };
}

export async function getFacultyStudentReviewDetail(facultyUserId, studentId, dbQuery = defaultQuery) {
    const { collegeUserId, accessSource } = await assertFacultyAccessToStudent(facultyUserId, studentId, dbQuery);

    const profileRes = await dbQuery(
        `SELECT u.id, u.name, u.email, COALESCE(u.is_active, TRUE) AS is_active,
                sp.degree, sp.branch, sp.academic_year, sp.semester, sp.cohort_year,
                sp.cgpa::float AS cgpa, sp.active_backlogs, sp.enrollment_number,
                sp.target_role, sp.placement_eligible, sp.tier1_placed, sp.hours_per_week
         FROM users u
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id = $1 LIMIT 1`,
        [studentId]
    );
    const studentProfile = profileRes.rows[0];

    const evidenceBundle = await buildCandidateEvidenceProfile({
        studentId,
        targetRole: studentProfile.target_role,
        includedSections: ['skills', 'projects', 'coding', 'interviews', 'certificates', 'placements'],
        requireConsent: false,
        includePrivatePlacementFields: false,
        dbQuery
    }).catch(() => ({ profile: { skills: [], github: null, codingAssessments: [], mockInterviews: [], certificates: [], placements: [] }, summary: {} }));

    const resumesRes = await dbQuery(
        `SELECT id, title, target_role, active_version, last_ats_score::float AS last_ats_score,
                last_ats_report, current_data, share_with_recruiters, updated_at
         FROM resumes
         WHERE user_id = $1
         ORDER BY updated_at DESC
         LIMIT 5`,
        [studentId]
    );

    const roadmapRes = await dbQuery(
        `SELECT r.id, r.version, r.status, r.target_role, r.updated_at
         FROM roadmaps r
         WHERE r.user_id = $1
         ORDER BY CASE WHEN r.status = 'active' THEN 0 ELSE 1 END, r.version DESC
         LIMIT 1`,
        [studentId]
    );
    const activeRoadmap = roadmapRes.rows[0] || null;
    let roadmapNodes = [];
    if (activeRoadmap) {
        const nodesRes = await dbQuery(
            `SELECT rn.id, rn.skill_id, sk.name AS skill_name, rn.title, rn.node_type, rn.category,
                    rn.status, rn.progress::float AS progress, rn.priority, rn.estimated_hours::float AS estimated_hours, rn.deadline
             FROM roadmap_nodes rn
             LEFT JOIN skills sk ON sk.id = rn.skill_id
             WHERE rn.roadmap_id = $1
             ORDER BY CASE rn.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, rn.title ASC`,
            [activeRoadmap.id]
        );
        roadmapNodes = nodesRes.rows;
    }

    const annotationsRes = await dbQuery(
        `SELECT ma.*, u.name AS author_name, sk.name AS skill_name, rb.name AS resolved_by_name
         FROM mentor_annotations ma
         INNER JOIN users u ON u.id = ma.author_id
         LEFT JOIN skills sk ON sk.id = ma.skill_id
         LEFT JOIN users rb ON rb.id = ma.resolved_by
         WHERE ma.student_id = $1
           AND (ma.college_user_id = $2 OR ma.author_id = $3)
           AND (ma.visibility = 'published' OR ma.author_id = $3)
         ORDER BY ma.created_at DESC`,
        [studentId, collegeUserId, facultyUserId]
    );

    const feedbackRes = await dbQuery(
        `SELECT ff.*, u.name AS faculty_name
         FROM faculty_feedback ff
         INNER JOIN users u ON u.id = ff.faculty_id
         WHERE ff.student_id = $1
           AND (ff.college_user_id = $2 OR ff.faculty_id = $3)
           AND (ff.visibility = 'published' OR ff.faculty_id = $3)
         ORDER BY ff.created_at DESC`,
        [studentId, collegeUserId, facultyUserId]
    );

    const tasksRes = await dbQuery(
        `SELECT rt.*, sk.name AS skill_name, cb.name AS created_by_name, vb.name AS verified_by_name
         FROM remediation_tasks rt
         LEFT JOIN skills sk ON sk.id = rt.skill_id
         LEFT JOIN users cb ON cb.id = rt.created_by_id
         LEFT JOIN users vb ON vb.id = rt.verified_by_id
         WHERE rt.student_id = $1
         ORDER BY CASE rt.status WHEN 'pending' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
                  rt.due_at ASC NULLS LAST, rt.created_at DESC`,
        [studentId]
    );

    const rawSkillsRes = await dbQuery(
        `SELECT us.skill_id, sk.name, sk.category, us.current_level::float AS current_level,
                us.target_level::float AS target_level, us.source, us.confidence::float AS confidence
         FROM user_skills us
         INNER JOIN skills sk ON sk.id = us.skill_id
         WHERE us.user_id = $1
         ORDER BY sk.name ASC`,
        [studentId]
    );

    return {
        accessSource,
        student: studentProfile,
        userSkills: rawSkillsRes.rows,
        evidence: evidenceBundle.profile,
        evidenceSummary: evidenceBundle.summary,
        resumes: resumesRes.rows,
        roadmap: activeRoadmap ? { ...activeRoadmap, nodes: roadmapNodes } : null,
        annotations: annotationsRes.rows,
        feedback: feedbackRes.rows,
        remediationTasks: tasksRes.rows
    };
}

export async function listFacultyAnnotations(facultyUserId, queryParams = {}, dbQuery = defaultQuery) {
    const faculty = await getFacultyProfileContext(facultyUserId, dbQuery);
    if (!faculty || !faculty.college_user_id) {
        return { annotations: [] };
    }
    const collegeId = faculty.college_user_id;
    const params = [facultyUserId, collegeId];
    const where = [
        `(ma.college_user_id = $2 OR ma.author_id = $1)`,
        `(ma.visibility = 'published' OR ma.author_id = $1)`
    ];

    if (queryParams.studentId && isUuid(queryParams.studentId)) {
        params.push(queryParams.studentId);
        where.push(`ma.student_id = $${params.length}`);
    }
    if (queryParams.targetType && VALID_ANNOTATION_TARGETS.has(queryParams.targetType)) {
        params.push(queryParams.targetType);
        where.push(`ma.target_type = $${params.length}`);
    }
    if (queryParams.status && VALID_ANNOTATION_STATUSES.has(queryParams.status)) {
        params.push(queryParams.status);
        where.push(`ma.status = $${params.length}`);
    }
    if (queryParams.visibility && VALID_VISIBILITIES.has(queryParams.visibility)) {
        params.push(queryParams.visibility);
        where.push(`ma.visibility = $${params.length}`);
    }

    const limit = Math.max(1, Math.min(100, Number.parseInt(queryParams.limit, 10) || 50));
    const offset = Math.max(0, Number.parseInt(queryParams.offset, 10) || 0);
    params.push(limit, offset);

    const res = await dbQuery(
        `SELECT ma.*, st.name AS student_name, au.name AS author_name, sk.name AS skill_name
         FROM mentor_annotations ma
         INNER JOIN users st ON st.id = ma.student_id
         INNER JOIN users au ON au.id = ma.author_id
         LEFT JOIN skills sk ON sk.id = ma.skill_id
         WHERE ${where.join(' AND ')}
         ORDER BY ma.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
    );

    return { annotations: res.rows };
}

export async function createAnnotation({ facultyUserId, payload = {}, dbQuery = defaultQuery }) {
    const {
        studentId,
        targetType = 'general',
        targetId = null,
        section = null,
        anchorRef = {},
        comment,
        suggestedCorrection = null,
        skillId = null,
        severity = 'suggestion',
        visibility = 'published'
    } = payload;

    const { collegeUserId } = await assertFacultyAccessToStudent(facultyUserId, studentId, dbQuery);

    const cleanComment = String(comment || '').trim();
    if (!cleanComment) throw new ValidationError('Annotation comment is required.');
    if (!VALID_ANNOTATION_TARGETS.has(targetType)) throw new ValidationError('Invalid annotation target type.');
    if (!VALID_ANNOTATION_SEVERITIES.has(severity)) throw new ValidationError('Invalid annotation severity.');
    if (!VALID_VISIBILITIES.has(visibility)) throw new ValidationError('Invalid annotation visibility.');
    if (skillId && !isUuid(skillId)) throw new ValidationError('Invalid skill ID.');

    const res = await dbQuery(
        `INSERT INTO mentor_annotations
            (student_id, author_id, college_user_id, target_type, target_id, section, anchor_ref,
             comment, suggested_correction, skill_id, severity, visibility, status, resolved)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, 'open', FALSE)
         RETURNING *`,
        [
            studentId,
            facultyUserId,
            collegeUserId,
            targetType,
            targetId ? String(targetId).slice(0, 160) : null,
            section ? String(section).slice(0, 160) : null,
            JSON.stringify(anchorRef && typeof anchorRef === 'object' ? anchorRef : {}),
            cleanComment.slice(0, 4000),
            suggestedCorrection ? String(suggestedCorrection).trim().slice(0, 2000) : null,
            skillId || null,
            severity,
            visibility
        ]
    );

    const annotation = res.rows[0];
    if (visibility === 'published') {
        dispatchPlacementNotification({
            userId: studentId,
            title: `New faculty annotation on ${targetType.replace('_', ' ')}`,
            message: cleanComment.slice(0, 180),
            link: '/student/mentoring',
            category: 'mentoring',
            eventType: 'faculty_annotation_created',
            metadata: { annotationId: annotation.id, targetType },
            dbQuery
        });
    }
    return annotation;
}

export async function updateAnnotation({ facultyUserId, annotationId, payload = {}, dbQuery = defaultQuery }) {
    if (!isUuid(annotationId)) throw new ValidationError('Invalid annotation ID.');
    const existingRes = await dbQuery('SELECT * FROM mentor_annotations WHERE id = $1 LIMIT 1', [annotationId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Annotation');
    if (existing.author_id !== facultyUserId) {
        throw new AuthorizationError('Only the author faculty member can edit this annotation.');
    }

    const nextComment = payload.comment !== undefined ? String(payload.comment).trim() : existing.comment;
    if (!nextComment) throw new ValidationError('Annotation comment cannot be empty.');
    const nextSeverity = payload.severity !== undefined ? payload.severity : existing.severity;
    if (!VALID_ANNOTATION_SEVERITIES.has(nextSeverity)) throw new ValidationError('Invalid annotation severity.');
    const nextVisibility = payload.visibility !== undefined ? payload.visibility : existing.visibility;
    if (!VALID_VISIBILITIES.has(nextVisibility)) throw new ValidationError('Invalid annotation visibility.');

    const nextSection = payload.section !== undefined ? (payload.section ? String(payload.section).slice(0, 160) : null) : existing.section;
    const nextSuggested = payload.suggestedCorrection !== undefined
        ? (payload.suggestedCorrection ? String(payload.suggestedCorrection).trim().slice(0, 2000) : null)
        : existing.suggested_correction;

    const res = await dbQuery(
        `UPDATE mentor_annotations
         SET comment = $2,
             section = $3,
             suggested_correction = $4,
             severity = $5,
             visibility = $6,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [annotationId, nextComment.slice(0, 4000), nextSection, nextSuggested, nextSeverity, nextVisibility]
    );
    return res.rows[0];
}

export async function setAnnotationStatus({ facultyUserId, annotationId, status, dbQuery = defaultQuery }) {
    if (!isUuid(annotationId)) throw new ValidationError('Invalid annotation ID.');
    if (!VALID_ANNOTATION_STATUSES.has(status)) {
        throw new ValidationError('Status must be open, resolved, or reopened.');
    }
    const existingRes = await dbQuery('SELECT * FROM mentor_annotations WHERE id = $1 LIMIT 1', [annotationId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Annotation');

    await assertFacultyAccessToStudent(facultyUserId, existing.student_id, dbQuery);
    if (existing.visibility === 'private' && existing.author_id !== facultyUserId) {
        throw new AuthorizationError('Cannot modify another faculty member’s private annotation.');
    }

    const isResolved = status === 'resolved';
    const res = await dbQuery(
        `UPDATE mentor_annotations
         SET status = $2,
             resolved = $3::boolean,
             resolved_at = CASE WHEN $3::boolean THEN NOW() ELSE NULL END,
             resolved_by = CASE WHEN $3::boolean THEN $4::uuid ELSE NULL END,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [annotationId, status, isResolved, facultyUserId]
    );
    return res.rows[0];
}

export async function createFacultyFeedback({ facultyUserId, studentId, payload = {}, dbQuery = defaultQuery }) {
    const { collegeUserId } = await assertFacultyAccessToStudent(facultyUserId, studentId, dbQuery);

    const category = String(payload.category || '').trim().toLowerCase();
    if (!VALID_FEEDBACK_CATEGORIES.has(category)) {
        throw new ValidationError('Invalid feedback category.');
    }
    const summary = String(payload.summary || '').trim();
    if (!summary) throw new ValidationError('Feedback summary is required.');

    let rating = null;
    if (payload.rating !== undefined && payload.rating !== null && payload.rating !== '') {
        rating = Number(payload.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            throw new ValidationError('Rating must be an integer between 1 and 5.');
        }
    }

    const priority = String(payload.priority || 'medium').trim().toLowerCase();
    if (!VALID_PRIORITIES.has(priority)) throw new ValidationError('Invalid priority.');

    const visibility = String(payload.visibility || 'published').trim().toLowerCase();
    if (!VALID_VISIBILITIES.has(visibility)) throw new ValidationError('Invalid visibility.');

    const status = String(payload.status || (visibility === 'private' ? 'draft' : 'published')).trim().toLowerCase();
    if (!VALID_FEEDBACK_STATUSES.has(status)) throw new ValidationError('Invalid feedback status.');

    const followUpDate = payload.followUpDate && /^\d{4}-\d{2}-\d{2}$/.test(String(payload.followUpDate))
        ? String(payload.followUpDate)
        : null;

    const privateNotes = payload.privateNotes ? String(payload.privateNotes).trim().slice(0, 4000) : null;

    const res = await dbQuery(
        `INSERT INTO faculty_feedback
            (student_id, faculty_id, college_user_id, category, rating, summary,
             strengths, weaknesses, recommendations, suggested_resources,
             priority, follow_up_date, visibility, status, private_notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11, $12, $13, $14, $15)
         RETURNING *`,
        [
            studentId,
            facultyUserId,
            collegeUserId,
            category,
            rating,
            summary.slice(0, 3000),
            JSON.stringify(normalizeStringList(payload.strengths)),
            JSON.stringify(normalizeStringList(payload.weaknesses)),
            JSON.stringify(normalizeStringList(payload.recommendations)),
            JSON.stringify(normalizeResourcesList(payload.suggestedResources)),
            priority,
            followUpDate,
            visibility,
            status,
            privateNotes
        ]
    );

    const feedback = res.rows[0];
    if (visibility === 'published' && status === 'published') {
        dispatchPlacementNotification({
            userId: studentId,
            title: `New ${category} feedback from faculty`,
            message: summary.slice(0, 180),
            link: '/student/mentoring',
            category: 'mentoring',
            eventType: 'faculty_feedback_published',
            metadata: { feedbackId: feedback.id, category, priority },
            dbQuery
        });
    }
    return feedback;
}

export async function assignFacultyRemediationTask({ facultyUserId, payload = {}, dbQuery = defaultQuery }) {
    const {
        studentId,
        title,
        description = null,
        facultyFeedback = null,
        skillId = null,
        roadmapNodeId = null,
        annotationId = null,
        targetType = null,
        targetId = null,
        priority = 'medium',
        estimatedMinutes = 60,
        dueAt = null
    } = payload;

    const { collegeUserId } = await assertFacultyAccessToStudent(facultyUserId, studentId, dbQuery);

    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) throw new ValidationError('Task title is required.');
    if (!VALID_PRIORITIES.has(priority)) throw new ValidationError('Invalid task priority.');
    if (skillId && !isUuid(skillId)) throw new ValidationError('Invalid skill ID.');
    if (roadmapNodeId && !isUuid(roadmapNodeId)) throw new ValidationError('Invalid roadmap node ID.');
    if (annotationId && !isUuid(annotationId)) throw new ValidationError('Invalid annotation ID.');

    if (annotationId) {
        const annRes = await dbQuery(
            'SELECT id, student_id, college_user_id FROM mentor_annotations WHERE id = $1 LIMIT 1',
            [annotationId]
        );
        if (!annRes.rows.length || annRes.rows[0].student_id !== studentId) {
            throw new ValidationError('Referenced annotation does not belong to this student.');
        }
    }

    const mins = estimatedMinutes === null || estimatedMinutes === ''
        ? 60
        : Math.max(5, Math.min(600, Number.parseInt(estimatedMinutes, 10) || 60));

    let dueIso = null;
    if (dueAt) {
        const d = new Date(dueAt);
        if (Number.isNaN(d.getTime())) throw new ValidationError('Invalid due date.');
        dueIso = d.toISOString();
    }

    const dedupeKey = buildDedupeKey(studentId, cleanTitle, targetType, targetId);

    try {
        const res = await dbQuery(
            `INSERT INTO remediation_tasks
                (student_id, created_by_id, college_user_id, source_type, source_id,
                 annotation_id, target_type, target_id, title, description, faculty_feedback,
                 skill_id, roadmap_node_id, priority, estimated_minutes, due_at,
                 status, verification_status, dedupe_key)
             VALUES ($1, $2, $3, 'faculty_review', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'pending', 'not_required', $16)
             RETURNING *`,
            [
                studentId,
                facultyUserId,
                collegeUserId,
                annotationId || targetId || null,
                annotationId || null,
                targetType ? String(targetType).slice(0, 60) : null,
                targetId ? String(targetId).slice(0, 160) : null,
                cleanTitle.slice(0, 200),
                description ? String(description).trim().slice(0, 3000) : null,
                facultyFeedback ? String(facultyFeedback).trim().slice(0, 2000) : null,
                skillId || null,
                roadmapNodeId || null,
                priority,
                mins,
                dueIso,
                dedupeKey
            ]
        );
        const task = res.rows[0];
        dispatchPlacementNotification({
            userId: studentId,
            title: `New remediation task: ${cleanTitle.slice(0, 100)}`,
            message: description ? String(description).slice(0, 180) : `Assigned by faculty (${priority} priority, ~${mins} min).`,
            link: '/student/mentoring',
            category: 'mentoring',
            eventType: 'remediation_task_assigned',
            metadata: { taskId: task.id, priority },
            dbQuery
        });
        return task;
    } catch (err) {
        if (err?.code === '23505') {
            throw new ConflictError('An active remediation task with the same title and target already exists for this student.');
        }
        throw err;
    }
}

export async function listFacultyRemediationTasks(facultyUserId, queryParams = {}, dbQuery = defaultQuery) {
    const faculty = await getFacultyProfileContext(facultyUserId, dbQuery);
    if (!faculty || !faculty.college_user_id) {
        return { tasks: [] };
    }
    const collegeId = faculty.college_user_id;
    const params = [facultyUserId, collegeId];
    const where = ['(rt.college_user_id = $2 OR rt.created_by_id = $1)'];

    if (queryParams.studentId && isUuid(queryParams.studentId)) {
        params.push(queryParams.studentId);
        where.push(`rt.student_id = $${params.length}`);
    }
    if (queryParams.status && VALID_REMEDIATION_STATUSES.has(queryParams.status)) {
        params.push(queryParams.status);
        where.push(`rt.status = $${params.length}`);
    }
    if (queryParams.verificationStatus && ['not_required', 'pending_review', 'approved', 'changes_requested'].includes(queryParams.verificationStatus)) {
        params.push(queryParams.verificationStatus);
        where.push(`rt.verification_status = $${params.length}`);
    }
    if (queryParams.sourceType && ['mock_interview', 'faculty_review', 'drift_alert', 'manual'].includes(queryParams.sourceType)) {
        params.push(queryParams.sourceType);
        where.push(`rt.source_type = $${params.length}`);
    }
    if (String(queryParams.overdue).toLowerCase() === 'true') {
        where.push(`rt.status IN ('pending', 'in_progress') AND rt.due_at IS NOT NULL AND rt.due_at < NOW()`);
    }

    const res = await dbQuery(
        `${AUTHORIZED_STUDENTS_CTE}
         SELECT rt.*, st.name AS student_name, sk.name AS skill_name,
                cb.name AS created_by_name, vb.name AS verified_by_name
         FROM remediation_tasks rt
         INNER JOIN authorized_students a ON a.student_id = rt.student_id
         INNER JOIN users st ON st.id = rt.student_id
         LEFT JOIN skills sk ON sk.id = rt.skill_id
         LEFT JOIN users cb ON cb.id = rt.created_by_id
         LEFT JOIN users vb ON vb.id = rt.verified_by_id
         WHERE ${where.join(' AND ')}
         ORDER BY CASE rt.verification_status WHEN 'pending_review' THEN 0 ELSE 1 END,
                  CASE rt.status WHEN 'pending' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
                  rt.due_at ASC NULLS LAST, rt.created_at DESC
         LIMIT 100`,
        params
    );

    return { tasks: res.rows };
}

export async function updateFacultyRemediationTask({ facultyUserId, taskId, payload = {}, dbQuery = defaultQuery }) {
    if (!isUuid(taskId)) throw new ValidationError('Invalid task ID.');
    const existingRes = await dbQuery('SELECT * FROM remediation_tasks WHERE id = $1 LIMIT 1', [taskId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Remediation task');

    await assertFacultyAccessToStudent(facultyUserId, existing.student_id, dbQuery);

    const nextTitle = payload.title !== undefined ? String(payload.title).trim() : existing.title;
    if (!nextTitle) throw new ValidationError('Task title cannot be empty.');
    const nextPriority = payload.priority !== undefined ? payload.priority : existing.priority;
    if (!VALID_PRIORITIES.has(nextPriority)) throw new ValidationError('Invalid priority.');

    let nextStatus = payload.status !== undefined ? payload.status : existing.status;
    if (!VALID_REMEDIATION_STATUSES.has(nextStatus)) throw new ValidationError('Invalid status.');
    // Prevent arbitrary override to completed via generic PATCH; use review endpoint to approve
    if (nextStatus === 'completed' && existing.status !== 'completed') {
        throw new ValidationError('Use the task review endpoint to approve completion.');
    }

    let nextDue = existing.due_at;
    if (payload.dueAt !== undefined) {
        if (payload.dueAt === null || payload.dueAt === '') {
            nextDue = null;
        } else {
            const d = new Date(payload.dueAt);
            if (Number.isNaN(d.getTime())) throw new ValidationError('Invalid due date.');
            nextDue = d.toISOString();
        }
    }

    const nextMins = payload.estimatedMinutes !== undefined
        ? Math.max(5, Math.min(600, Number.parseInt(payload.estimatedMinutes, 10) || 60))
        : existing.estimated_minutes;

    const res = await dbQuery(
        `UPDATE remediation_tasks
         SET title = $2,
             description = $3,
             faculty_feedback = $4,
             priority = $5,
             estimated_minutes = $6,
             due_at = $7,
             status = $8,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
            taskId,
            nextTitle.slice(0, 200),
            payload.description !== undefined ? (payload.description ? String(payload.description).trim().slice(0, 3000) : null) : existing.description,
            payload.facultyFeedback !== undefined ? (payload.facultyFeedback ? String(payload.facultyFeedback).trim().slice(0, 2000) : null) : existing.faculty_feedback,
            nextPriority,
            nextMins,
            nextDue,
            nextStatus
        ]
    );
    return res.rows[0];
}

export async function reviewRemediationTaskCompletion({
    facultyUserId,
    taskId,
    decision,
    facultyFeedback = null,
    dbQuery = defaultQuery
}) {
    if (!isUuid(taskId)) throw new ValidationError('Invalid task ID.');
    if (!['approved', 'changes_requested'].includes(decision)) {
        throw new ValidationError('Decision must be approved or changes_requested.');
    }

    const existingRes = await dbQuery('SELECT * FROM remediation_tasks WHERE id = $1 LIMIT 1', [taskId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Remediation task');

    await assertFacultyAccessToStudent(facultyUserId, existing.student_id, dbQuery);

    if (existing.status === 'cancelled' || existing.status === 'dismissed') {
        throw new AppError('Cannot review a cancelled or dismissed task.', 409, 'INVALID_TASK_STATE');
    }

    const approved = decision === 'approved';
    const res = await dbQuery(
        `UPDATE remediation_tasks
         SET status = $2,
             verification_status = $3,
             verified_by_id = $4::uuid,
             verified_at = NOW(),
             completed_at = CASE WHEN $5::boolean THEN NOW() ELSE NULL END,
             faculty_feedback = COALESCE($6::text, faculty_feedback),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
            taskId,
            approved ? 'completed' : 'in_progress',
            decision,
            facultyUserId,
            approved,
            facultyFeedback ? String(facultyFeedback).trim().slice(0, 2000) : null
        ]
    );

    const updated = res.rows[0];
    dispatchPlacementNotification({
        userId: existing.student_id,
        title: approved ? `Task approved: ${existing.title}` : `Revisions requested: ${existing.title}`,
        message: facultyFeedback ? String(facultyFeedback).slice(0, 180) : approved ? 'Your faculty mentor verified your completion evidence.' : 'Please review the faculty feedback and resubmit evidence.',
        link: '/student/mentoring',
        category: 'mentoring',
        eventType: approved ? 'remediation_approved' : 'remediation_changes_requested',
        metadata: { taskId, decision },
        dbQuery
    });
    return updated;
}

/**
 * Student submits completion evidence for a remediation task.
 * NEVER auto-marks faculty-assigned tasks as completed!
 */
export async function submitStudentRemediationEvidence({
    studentId,
    taskId,
    evidence,
    dbQuery = defaultQuery
}) {
    if (!isUuid(taskId)) throw new ValidationError('Invalid task ID.');
    const cleanEvidence = String(evidence || '').trim();
    if (!cleanEvidence) {
        throw new ValidationError('Completion evidence (link, summary, or deliverable details) is required.');
    }

    const existingRes = await dbQuery('SELECT * FROM remediation_tasks WHERE id = $1 LIMIT 1', [taskId]);
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Remediation task');
    if (existing.student_id !== studentId) {
        throw new AuthorizationError('You can only submit evidence for your own remediation tasks.');
    }
    if (existing.status === 'cancelled' || existing.status === 'dismissed') {
        throw new AppError('This task is no longer active.', 409, 'INVALID_TASK_STATE');
    }
    if (existing.status === 'completed') {
        throw new AppError('This task is already completed.', 409, 'ALREADY_COMPLETED');
    }

    const requiresFacultyApproval = existing.source_type === 'faculty_review';

    const res = await dbQuery(
        `UPDATE remediation_tasks
         SET completion_evidence = $2,
             evidence_submitted_at = NOW(),
             status = 'in_progress',
             verification_status = $3,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
            taskId,
            cleanEvidence.slice(0, 4000),
            requiresFacultyApproval ? 'pending_review' : 'not_required'
        ]
    );
    const updated = res.rows[0];

    if (requiresFacultyApproval && existing.created_by_id) {
        dispatchPlacementNotification({
            userId: existing.created_by_id,
            title: `Evidence submitted: ${existing.title}`,
            message: 'A student submitted remediation completion evidence awaiting your verification.',
            link: '/faculty/remediation',
            category: 'mentoring',
            eventType: 'remediation_evidence_submitted',
            metadata: { taskId, studentId },
            dbQuery
        });
    }
    return updated;
}

/**
 * Student-facing mentoring payload.
 * SECURITY: Strictly filters `visibility = 'published'` and `status = 'published'`
 * and explicitly omits `private_notes` from SQL projection!
 */
export async function listStudentPublishedFeedback(studentId, dbQuery = defaultQuery) {
    const feedbackRes = await dbQuery(
        `SELECT ff.id, ff.student_id, ff.faculty_id, ff.category, ff.rating, ff.summary,
                ff.strengths, ff.weaknesses, ff.recommendations, ff.suggested_resources,
                ff.priority, ff.follow_up_date, ff.visibility, ff.status,
                ff.created_at, ff.updated_at,
                u.name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation
         FROM faculty_feedback ff
         INNER JOIN users u ON u.id = ff.faculty_id
         LEFT JOIN faculty_profiles fp ON fp.user_id = ff.faculty_id
         WHERE ff.student_id = $1
           AND ff.visibility = 'published'
           AND ff.status = 'published'
         ORDER BY ff.created_at DESC`,
        [studentId]
    );

    const annotationsRes = await dbQuery(
        `SELECT ma.id, ma.student_id, ma.author_id, ma.target_type, ma.target_id, ma.section,
                ma.anchor_ref, ma.comment, ma.suggested_correction, ma.skill_id,
                ma.severity, ma.status, ma.resolved, ma.resolved_at,
                ma.created_at, ma.updated_at,
                u.name AS author_name, sk.name AS skill_name
         FROM mentor_annotations ma
         INNER JOIN users u ON u.id = ma.author_id
         LEFT JOIN skills sk ON sk.id = ma.skill_id
         WHERE ma.student_id = $1
           AND ma.visibility = 'published'
         ORDER BY ma.created_at DESC`,
        [studentId]
    );

    const mentorsRes = await dbQuery(
        `SELECT DISTINCT u.id, u.name, fp.department, fp.designation, fp.specialization,
                fp.office_location, cp.institution_name
         FROM users u
         INNER JOIN faculty_profiles fp ON fp.user_id = u.id
         LEFT JOIN college_profiles cp ON cp.user_id = fp.college_user_id
         WHERE u.role = 'faculty' AND COALESCE(u.is_active, TRUE) = TRUE
           AND (
               EXISTS (
                   SELECT 1 FROM faculty_student_assignments fsa
                   WHERE fsa.faculty_id = u.id AND fsa.student_id = $1 AND fsa.is_active = TRUE
               )
               OR EXISTS (
                   SELECT 1 FROM college_enrollments ce
                   WHERE ce.college_id = fp.college_user_id AND ce.student_id = $1 AND ce.status = 'approved'
               )
           )
         ORDER BY u.name ASC`,
        [studentId]
    );

    return {
        feedback: feedbackRes.rows,
        annotations: annotationsRes.rows,
        mentors: mentorsRes.rows
    };
}

/**
 * Unified student action queue powering TodayAction.jsx:
 * combines AI mock-interview remediation, faculty assignments, drift alerts,
 * roadmap recommendations, and upcoming placement prep items.
 */
export async function listStudentActionQueue(studentId, dbQuery = defaultQuery) {
    const tasksRes = await dbQuery(
        `SELECT rt.id, rt.source_type, rt.source_id, rt.title, rt.description, rt.faculty_feedback,
                rt.skill_id, sk.name AS skill_name, rt.roadmap_node_id, rt.priority,
                rt.estimated_minutes, rt.due_at, rt.status, rt.completion_evidence,
                rt.evidence_submitted_at, rt.verification_status, rt.completed_at,
                rt.created_at, rt.updated_at,
                cb.name AS assigned_by_name
         FROM remediation_tasks rt
         LEFT JOIN skills sk ON sk.id = rt.skill_id
         LEFT JOIN users cb ON cb.id = rt.created_by_id
         WHERE rt.student_id = $1
           AND rt.status NOT IN ('dismissed', 'cancelled')
         ORDER BY
             CASE rt.status WHEN 'in_progress' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,
             CASE rt.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
             rt.due_at ASC NULLS LAST,
             rt.created_at DESC
         LIMIT 50`,
        [studentId]
    );

    const roadmapRecsRes = await dbQuery(
        `SELECT rn.id, rn.title, rn.category, rn.priority, rn.progress::float AS progress,
                rn.estimated_hours::float AS estimated_hours, rn.deadline, rn.reason,
                sk.name AS skill_name
         FROM roadmap_nodes rn
         INNER JOIN roadmaps r ON r.id = rn.roadmap_id
         LEFT JOIN skills sk ON sk.id = rn.skill_id
         WHERE r.user_id = $1 AND r.status = 'active' AND rn.status <> 'completed'
         ORDER BY CASE rn.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                  rn.progress ASC NULLS FIRST
         LIMIT 5`,
        [studentId]
    );

    const drivesRes = await dbQuery(
        `SELECT pd.id, pd.company_name, pd.role_title, pd.application_deadline, pd.drive_date
         FROM placement_drives pd
         INNER JOIN college_enrollments ce ON ce.college_id = pd.college_user_id AND ce.student_id = $1 AND ce.status = 'approved'
         WHERE pd.status = 'open'
           AND (pd.application_deadline IS NULL OR pd.application_deadline >= NOW())
         ORDER BY pd.application_deadline ASC NULLS LAST
         LIMIT 3`,
        [studentId]
    );

    const remediationTasks = tasksRes.rows.map((row) => ({
        ...row,
        sourceCategory: row.source_type === 'faculty_review'
            ? 'faculty'
            : row.source_type === 'mock_interview'
                ? 'ai_mock_interview'
                : row.source_type === 'drift_alert'
                    ? 'drift_alert'
                    : 'manual'
    }));

    const roadmapRecommendations = roadmapRecsRes.rows.map((node) => ({
        id: `roadmap-${node.id}`,
        nodeId: node.id,
        sourceType: 'roadmap',
        sourceCategory: 'roadmap',
        title: node.title,
        description: node.reason || `Advance ${node.skill_name || node.category || 'roadmap milestone'} toward completion.`,
        skillName: node.skill_name,
        priority: node.priority || 'medium',
        estimatedMinutes: Math.max(15, Math.round((Number(node.estimated_hours || 1)) * 60)),
        dueAt: node.deadline || null,
        progress: Number(node.progress || 0),
        status: Number(node.progress || 0) > 0 ? 'in_progress' : 'pending'
    }));

    const placementPrepItems = drivesRes.rows.map((drive) => ({
        id: `drive-${drive.id}`,
        driveId: drive.id,
        sourceType: 'placement_prep',
        sourceCategory: 'placement_prep',
        title: `Prepare for ${drive.company_name} — ${drive.role_title}`,
        description: 'Review eligibility, align resume keywords, and practice a targeted mock interview.',
        priority: 'medium',
        estimatedMinutes: 45,
        dueAt: drive.application_deadline || drive.drive_date || null,
        status: 'pending'
    }));

    return {
        tasks: remediationTasks,
        roadmapRecommendations,
        placementPrepItems,
        counts: {
            facultyOpen: remediationTasks.filter((t) => t.source_type === 'faculty_review' && t.status !== 'completed').length,
            aiOpen: remediationTasks.filter((t) => t.source_type === 'mock_interview' && t.status !== 'completed').length,
            pendingReview: remediationTasks.filter((t) => t.verification_status === 'pending_review').length,
            roadmapRecs: roadmapRecommendations.length,
            placementPrep: placementPrepItems.length
        }
    };
}
