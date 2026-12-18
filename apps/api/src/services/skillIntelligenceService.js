import { query } from './db.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertIdentifier(value, label) {
    const identifier = String(value || '').trim();
    if (!UUID_PATTERN.test(identifier)) {
        const error = new Error(`Invalid ${label}`);
        error.statusCode = 400;
        throw error;
    }
    return identifier;
}

function notFound(message) {
    const error = new Error(message);
    error.statusCode = 404;
    return error;
}

function number(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function level(value) {
    return Math.max(0, Math.min(100, number(value)));
}

function mapSkill(row) {
    const currentLevel = level(row.current_level);
    const targetLevel = level(row.target_level);
    return {
        skillId: row.skill_id || row.id,
        skillName: row.skill_name || row.name,
        category: row.category || null,
        description: row.description || null,
        currentLevel,
        targetLevel,
        gap: Math.max(0, targetLevel - currentLevel),
        confidence: row.confidence === null || row.confidence === undefined ? null : level(row.confidence),
        source: row.source || null
    };
}

async function getStudentProfile(studentId) {
    const result = await query(`
        SELECT
            u.id,
            u.name,
            u.email,
            u.role,
            sp.degree,
            sp.branch,
            sp.academic_year,
            sp.semester,
            sp.target_role,
            sp.hours_per_week,
            sp.target_timeline_weeks,
            sp.deadline
        FROM users u
        LEFT JOIN student_profiles sp ON sp.user_id = u.id
        WHERE u.id = $1
          AND u.role = 'student'
        LIMIT 1
    `, [studentId]);

    if (result.rows.length === 0) {
        throw notFound('Student not found');
    }

    return result.rows[0];
}

async function findRole(targetRole) {
    if (!targetRole) return null;

    const result = await query(`
        SELECT id, name, category, description
        FROM job_roles
        WHERE LOWER(name) = LOWER($1)
        LIMIT 1
    `, [targetRole]);

    return result.rows[0] || null;
}

export async function resolveCanonicalSkill(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (!normalized) return null;

    const result = await query(`
        SELECT s.id, s.name, s.category, s.description
        FROM skills s
        WHERE LOWER(s.name) = $1
        UNION
        SELECT s.id, s.name, s.category, s.description
        FROM skill_aliases sa
        INNER JOIN skills s ON s.id = sa.skill_id
        WHERE sa.normalized_alias = $1
        LIMIT 1
    `, [normalized]);

    return result.rows[0] || null;
}

export async function resolveCanonicalSkills(values) {
    const normalizedValues = [...new Set(
        (Array.isArray(values) ? values : [])
            .map(value => String(value || '').trim().toLowerCase())
            .filter(Boolean)
    )];
    const compactValues = [...new Set(
        normalizedValues.map(value => value.replace(/[^a-z0-9]+/g, ''))
    )];

    if (normalizedValues.length === 0) return new Map();

    const result = await query(`
        SELECT DISTINCT ON (lookup_value)
            lookup_value,
            id,
            name,
            category,
            description
        FROM (
                SELECT LOWER(s.name) AS lookup_value, s.id, s.name, s.category, s.description
            FROM skills s
                WHERE LOWER(s.name) = ANY($1::text[])
                    OR regexp_replace(LOWER(s.name), '[^a-z0-9]+', '', 'g') = ANY($2::text[])
            UNION ALL
            SELECT sa.normalized_alias AS lookup_value, s.id, s.name, s.category, s.description
            FROM skill_aliases sa
            INNER JOIN skills s ON s.id = sa.skill_id
                WHERE sa.normalized_alias = ANY($1::text[])
                    OR regexp_replace(sa.normalized_alias, '[^a-z0-9]+', '', 'g') = ANY($2::text[])
        ) resolved
        ORDER BY lookup_value, name
    `, [normalizedValues, compactValues]);

    const resolved = new Map(result.rows.map(row => [row.lookup_value, {
        id: row.id,
        name: row.name,
        category: row.category,
        description: row.description
    }]));

    result.rows.forEach(row => {
        resolved.set(row.lookup_value.replace(/[^a-z0-9]+/g, ''), resolved.get(row.lookup_value));
    });
    return resolved;
}

export async function getSkillDependencies(skillId) {
    const id = assertIdentifier(skillId, 'skill id');
    const result = await query(`
        SELECT
            sr.id,
            sr.relationship_type,
            sr.strength,
            source.id AS source_skill_id,
            source.name AS source_skill_name,
            target.id AS target_skill_id,
            target.name AS target_skill_name
        FROM skill_relationships sr
        INNER JOIN skills source ON source.id = sr.source_skill_id
        INNER JOIN skills target ON target.id = sr.target_skill_id
        WHERE sr.source_skill_id = $1
           OR sr.target_skill_id = $1
        ORDER BY sr.relationship_type, source.name, target.name
    `, [id]);

    return result.rows.map(row => ({
        id: row.id,
        relationshipType: row.relationship_type,
        strength: number(row.strength),
        sourceSkillId: row.source_skill_id,
        sourceSkillName: row.source_skill_name,
        targetSkillId: row.target_skill_id,
        targetSkillName: row.target_skill_name,
        direction: row.source_skill_id === id ? 'outgoing' : 'incoming'
    }));
}

export async function getRoleSkillRequirements(roleId) {
    const id = assertIdentifier(roleId, 'role id');
    const roleResult = await query(`
        SELECT id, name, category, description
        FROM job_roles
        WHERE id = $1
        LIMIT 1
    `, [id]);

    if (roleResult.rows.length === 0) throw notFound('Role not found');

    const result = await query(`
        SELECT
            s.id AS skill_id,
            s.name AS skill_name,
            s.category,
            COUNT(DISTINCT jp.id)::int AS posting_count,
            COALESCE(SUM(jp.openings), 0)::int AS total_openings,
            ROUND(AVG(COALESCE(jps.required_level, 0))::numeric, 2) AS required_level,
            ROUND(AVG(COALESCE(jps.importance, 0))::numeric, 2) AS average_importance,
            COALESCE(AVG(sds.demand_score), 0) AS demand_score
        FROM job_postings jp
        INNER JOIN job_posting_skills jps ON jps.job_posting_id = jp.id
        INNER JOIN skills s ON s.id = jps.skill_id
        LEFT JOIN (SELECT skill_id,job_role_id,AVG(demand_score) AS demand_score
            FROM skill_demand_scores GROUP BY skill_id,job_role_id) sds
            ON sds.skill_id = s.id
           AND sds.job_role_id = jp.job_role_id
        WHERE jp.job_role_id = $1
        GROUP BY s.id, s.name, s.category
        ORDER BY posting_count DESC, total_openings DESC, s.name ASC
    `, [id]);

    return {
        role: roleResult.rows[0],
        skills: result.rows.map(row => ({
            skillId: row.skill_id,
            skillName: row.skill_name,
            category: row.category,
            postingCount: number(row.posting_count),
            totalOpenings: number(row.total_openings),
            requiredLevel: number(row.required_level),
            averageImportance: number(row.average_importance),
            demandScore: number(row.demand_score)
        }))
    };
}

async function getStudentSkills(studentId) {
    const result = await query(`
        SELECT
            s.id AS skill_id,
            s.name AS skill_name,
            s.category,
            s.description,
            us.current_level,
            us.target_level,
            us.confidence,
            us.source
        FROM user_skills us
        INNER JOIN skills s ON s.id = us.skill_id
        WHERE us.user_id = $1
        ORDER BY s.name ASC
    `, [studentId]);

    return result.rows.map(mapSkill);
}

export async function getStudentSkillGaps(studentId) {
    const id = assertIdentifier(studentId, 'student id');
    const student = await getStudentProfile(id);
    const role = await findRole(student.target_role);
    const currentSkills = await getStudentSkills(id);

    const currentBySkill = new Map(currentSkills.map(skill => [skill.skillId, skill]));
    const requirements = role ? await getRoleSkillRequirements(role.id) : { role: null, skills: [] };

    const gaps = requirements.skills.map(requirement => {
        const current = currentBySkill.get(requirement.skillId);
        const currentLevel = current?.currentLevel || 0;
        const targetLevel = Math.max(current?.targetLevel || 0, requirement.requiredLevel);
        return {
            skillId: requirement.skillId,
            skillName: requirement.skillName,
            category: requirement.category,
            currentLevel,
            targetLevel,
            gap: Math.max(0, targetLevel - currentLevel),
            postingCount: requirement.postingCount,
            totalOpenings: requirement.totalOpenings,
            demandScore: requirement.demandScore,
            requiredByTargetRole: true,
            evidence: ['job_roles', 'job_postings', 'job_posting_skills']
        };
    });

    return {
        studentId: id,
        targetRole: role,
        gaps: gaps
            .filter(gap => gap.gap > 0)
            .sort((left, right) => right.gap - left.gap || right.postingCount - left.postingCount),
        unprofiledRequiredSkills: gaps.filter(gap => !currentBySkill.has(gap.skillId)).map(gap => gap.skillId)
    };
}

export async function getIndustrySkillSignal(skillId) {
    const id = assertIdentifier(skillId, 'skill id');
    const skillResult = await query(`
        SELECT id, name, category, description
        FROM skills
        WHERE id = $1
        LIMIT 1
    `, [id]);
    if (skillResult.rows.length === 0) throw notFound('Skill not found');

    const result = await query(`
        SELECT
            COALESCE(MAX(sds.demand_score), 0) AS demand_score,
            COALESCE(MAX(sds.growth_score), 0) AS growth_score,
            COALESCE(MAX(sds.shortage_score), 0) AS shortage_score,
            COUNT(DISTINCT jp.id)::int AS posting_count,
            COALESCE(SUM(jp.openings), 0)::int AS total_openings,
            COALESCE(jsonb_agg(DISTINCT jsonb_build_object(
                'id', jr.id,
                'name', jr.name,
                'postingCount', role_postings.posting_count
            )) FILTER (WHERE jr.id IS NOT NULL), '[]'::jsonb) AS roles
        FROM skills s
        LEFT JOIN (SELECT skill_id,AVG(demand_score) AS demand_score,AVG(growth_score) AS growth_score,
            AVG(shortage_score) AS shortage_score FROM skill_demand_scores GROUP BY skill_id) sds ON sds.skill_id = s.id
        LEFT JOIN job_posting_skills jps ON jps.skill_id = s.id
        LEFT JOIN job_postings jp ON jp.id = jps.job_posting_id
        LEFT JOIN job_roles jr ON jr.id = jp.job_role_id
        LEFT JOIN LATERAL (
            SELECT COUNT(DISTINCT jp2.id)::int AS posting_count
            FROM job_posting_skills jps2
            INNER JOIN job_postings jp2 ON jp2.id = jps2.job_posting_id
            WHERE jps2.skill_id = s.id AND jp2.job_role_id = jr.id
        ) role_postings ON TRUE
        WHERE s.id = $1
        GROUP BY s.id
    `, [id]);

    const row = result.rows[0] || {};
    return {
        skill: skillResult.rows[0],
        demandScore: number(row.demand_score),
        growthScore: number(row.growth_score),
        shortageScore: number(row.shortage_score),
        postingCount: number(row.posting_count),
        totalOpenings: number(row.total_openings),
        roles: Array.isArray(row.roles) ? row.roles : []
    };
}

export async function getCurriculumSkillCoverage(skillId, collegeContext = {}) {
    const id = assertIdentifier(skillId, 'skill id');
    const collegeUserId = assertIdentifier(
        collegeContext.collegeUserId || collegeContext.userId,
        'college user id'
    );

    const result = await query(`
        SELECT
            cc.id AS course_id,
            cc.name AS course_name,
            cc.description,
            csm.coverage_weight,
            csm.source
        FROM college_courses cc
        INNER JOIN course_skill_mappings csm ON csm.course_id = cc.id
        INNER JOIN skills s ON s.id = csm.skill_id
        WHERE csm.skill_id = $1
          AND cc.college_user_id = $2
        ORDER BY cc.name ASC
    `, [id, collegeUserId]);

    return {
        skillId: id,
        collegeUserId,
        courses: result.rows.map(row => ({
            courseId: row.course_id,
            courseName: row.course_name,
            description: row.description,
            coverageWeight: number(row.coverage_weight),
            source: row.source
        }))
    };
}

export async function getJobSkillMatch(studentId, jobId, options = {}) {
    const student = assertIdentifier(studentId, 'student id');
    const job = assertIdentifier(jobId, 'job id');

    const [{ getStudentSkillEvidence }, jobResult, skillResult, roadmapResult, currentSkillResult] = await Promise.all([
        import('./skillEvidenceService.js'),
        query(`
            SELECT
                jp.id,
                jp.title,
                jp.company_name,
                jp.openings,
                jr.id AS role_id,
                jr.name AS role_name
            FROM job_postings jp
            LEFT JOIN job_roles jr ON jr.id = jp.job_role_id
            WHERE jp.id = $1
            LIMIT 1
        `, [job]),
        query(`
            SELECT
                jps.skill_id,
                s.name AS skill_name,
                s.category,
                COALESCE(jps.required_level, 0) AS required_level,
                COALESCE(jps.importance, 0) AS importance
            FROM job_posting_skills jps
            INNER JOIN skills s ON s.id = jps.skill_id
            WHERE jps.job_posting_id = $1
            ORDER BY jps.importance DESC, s.name ASC
        `, [job]),
        query(`
            SELECT
                rn.skill_id,
                rn.id AS roadmap_node_id,
                rn.title,
                rn.status AS node_status,
                rn.progress,
                r.target_role,
                r.id AS roadmap_id
            FROM roadmap_nodes rn
            INNER JOIN roadmaps r ON r.id = rn.roadmap_id
            WHERE r.user_id = $1
              AND rn.skill_id IS NOT NULL
            ORDER BY r.updated_at DESC, rn.created_at ASC
        `, [student]),
        query(`
            SELECT
                us.skill_id,
                us.current_level,
                us.target_level,
                us.confidence,
                us.source,
                us.updated_at
            FROM user_skills us
            WHERE us.user_id = $1
        `, [student])
    ]);

    if (jobResult.rows.length === 0) throw notFound('Job not found');

    const evidenceSummary = await getStudentSkillEvidence(student);
    const skillOverrides = new Map(
        Object.entries(options.skillOverrides || {}).map(([skillId, override]) => [skillId, {
            currentLevel: level(override?.currentLevel),
            confidence: level(override?.confidence),
            evidenceSources: Array.isArray(override?.evidenceSources) ? override.evidenceSources : ['simulation']
        }])
    );
    const evidenceBySkill = new Map((evidenceSummary.skills || []).map(skill => [skill.skillId, skill]));
    const userSkillBySkill = new Map(currentSkillResult.rows.map(row => [row.skill_id, {
        skillId: row.skill_id,
        currentLevel: level(row.current_level),
        targetLevel: level(row.target_level),
        confidence: level(row.confidence),
        source: row.source || null,
        updatedAt: row.updated_at
    }]));
    const roadmapBySkill = new Map();
    roadmapResult.rows.forEach(row => {
        const links = roadmapBySkill.get(row.skill_id) || [];
        links.push({
            roadmapId: row.roadmap_id,
            roadmapNodeId: row.roadmap_node_id,
            title: row.title,
            status: row.node_status,
            progress: level(row.progress),
            targetRole: row.target_role
        });
        roadmapBySkill.set(row.skill_id, links);
    });

    const skills = skillResult.rows.map(row => {
        const requiredLevel = level(row.required_level);
        const importance = level(row.importance);
        const userSkill = userSkillBySkill.get(row.skill_id) || null;
        const evidence = evidenceBySkill.get(row.skill_id) || {
            skillId: row.skill_id,
            name: row.skill_name,
            category: row.category,
            proficiency: null,
            confidence: 0,
            evidenceStrength: 0,
            evidenceSources: [],
            evidenceCount: 0,
            status: 'unverified'
        };

        const override = skillOverrides.get(row.skill_id);
        const currentLevel = override ? override.currentLevel : userSkill ? level(userSkill.currentLevel) : 0;
        const targetLevel = userSkill ? level(userSkill.targetLevel) : 0;
        const proficiency = evidence.proficiency !== null && evidence.proficiency !== undefined
            ? level(evidence.proficiency)
            : currentLevel;
        const confidence = override ? override.confidence / 100 : number(evidence.confidence, 0);
        const evidenceStrength = override ? Math.max(number(evidence.evidenceStrength, 0), confidence) : number(evidence.evidenceStrength, 0);
        const evidenceSources = override ? override.evidenceSources : Array.isArray(evidence.evidenceSources) ? evidence.evidenceSources : [];
        const hasEvidence = evidenceSources.length > 0 || evidence.evidenceCount > 0 || currentLevel > 0;

        let status = 'missing';
        if (hasEvidence && confidence < 0.6) {
            status = 'unverified';
        } else if (hasEvidence && currentLevel >= requiredLevel) {
            status = 'matched';
        } else if (hasEvidence) {
            status = 'weak';
        }

        if (currentLevel === 0 && evidenceSources.length > 0 && evidence.status !== 'verified') {
            status = 'unverified';
        }

        const difference = currentLevel - requiredLevel;
        let reason;
        if (status === 'matched') {
            reason = `${row.skill_name} is at or above the required skill level (${currentLevel} / ${requiredLevel}).`;
        } else if (status === 'weak') {
            reason = `${row.skill_name} is below the required proficiency (${currentLevel} / ${requiredLevel}).`;
        } else if (status === 'unverified') {
            reason = `${row.skill_name} shows partial or low-confidence evidence, so it needs verification before being counted as a strong match.`;
        } else {
            reason = `${row.skill_name} is missing from the student profile and is a blocker for this job.`;
        }

        return {
            skillId: row.skill_id,
            skillName: row.skill_name,
            category: row.category,
            requiredLevel,
            currentLevel,
            targetLevel,
            importance,
            confidence,
            evidenceStrength,
            evidenceSources,
            status,
            evidence: hasEvidence ? (evidenceSources.length > 0 ? evidenceSources.join(',') : 'user_skills') : 'job_posting_skills',
            difference,
            proficiency,
            reason,
            roadmapLinks: roadmapBySkill.get(row.skill_id) || []
        };
    });

    const matchedSkills = skills.filter(skill => skill.status === 'matched');
    const weakSkills = skills.filter(skill => skill.status === 'weak');
    const missingSkills = skills.filter(skill => skill.status === 'missing');
    const unverifiedSkills = skills.filter(skill => skill.status === 'unverified');
    const roadmapLinks = [...new Map(
        skills.flatMap(skill => (skill.roadmapLinks || []).map(link => [link.roadmapNodeId, {
            ...link,
            skillId: skill.skillId,
            skillName: skill.skillName
        }]))
    ).values()];

    const totalWeight = skills.reduce((sum, skill) => sum + Math.max(skill.importance, 1), 0);
    const matchScore = totalWeight === 0
        ? 0
        : Math.round(skills.reduce((sum, skill) => {
            const weight = Math.max(skill.importance, 1);
            if (skill.status === 'matched') return sum + (weight * 1);
            if (skill.status === 'weak') return sum + (weight * 0.55);
            if (skill.status === 'unverified') return sum + (weight * 0.2);
            return sum;
        }, 0) / totalWeight * 100);

    const blockers = [
        ...missingSkills.map(skill => `${skill.skillName} is missing from the student profile.`),
        ...weakSkills.map(skill => `${skill.skillName} is below the required proficiency (${skill.currentLevel} / ${skill.requiredLevel}).`),
        ...unverifiedSkills.map(skill => `${skill.skillName} lacks enough verified evidence to count confidently.`)
    ].slice(0, 10);

    const reasons = [
        `${matchedSkills.length} of ${skills.length} required skills are already matched.`,
        `${weakSkills.length} skill(s) are close but below target.`,
        `${missingSkills.length} skill(s) are still missing.`,
        ...(unverifiedSkills.length > 0 ? [`${unverifiedSkills.length} skill(s) need stronger verification.`] : [])
    ];

    return {
        job: jobResult.rows[0],
        matchScore,
        matchedSkills,
        weakSkills,
        missingSkills,
        unverifiedSkills,
        blockers,
        reasons,
        roadmapLinks,
        skills
    };
}

export async function getStudentSkillGraph(studentId) {
    const id = assertIdentifier(studentId, 'student id');
    const student = await getStudentProfile(id);
    const role = await findRole(student.target_role);
    const skills = await getStudentSkills(id);
    const requirements = role ? await getRoleSkillRequirements(role.id) : { role: null, skills: [] };
    const requiredIds = requirements.skills.map(skill => skill.skillId);
    const skillIds = [...new Set([...skills.map(skill => skill.skillId), ...requiredIds])];

    const [dependenciesResult, jobsResult, demandResult, roadmapResult, assessmentResult, interviewResult] = await Promise.all([
        skillIds.length
            ? query(`
                SELECT
                    sr.id,
                    sr.source_skill_id,
                    source.name AS source_skill_name,
                    sr.target_skill_id,
                    target.name AS target_skill_name,
                    sr.relationship_type,
                    sr.strength
                FROM skill_relationships sr
                INNER JOIN skills source ON source.id = sr.source_skill_id
                INNER JOIN skills target ON target.id = sr.target_skill_id
                WHERE sr.source_skill_id = ANY($1::uuid[])
                   OR sr.target_skill_id = ANY($1::uuid[])
                ORDER BY source.name, target.name
            `, [skillIds])
            : Promise.resolve({ rows: [] }),
        role
            ? query(`
                SELECT
                    jp.id,
                    jp.title,
                    jp.company_name,
                    jp.openings,
                    jp.posted_at,
                    jr.id AS role_id,
                    jr.name AS role_name,
                    d.name AS district
                FROM job_postings jp
                LEFT JOIN job_roles jr ON jr.id = jp.job_role_id
                LEFT JOIN districts d ON d.id = jp.district_id
                WHERE jp.job_role_id = $1
                ORDER BY jp.posted_at DESC NULLS LAST, jp.created_at DESC
                LIMIT 50
            `, [role.id])
            : Promise.resolve({ rows: [] }),
        skillIds.length
            ? query(`
                SELECT
                    s.id AS skill_id,
                    s.name AS skill_name,
                    COALESCE(MAX(sds.demand_score), 0) AS demand_score,
                    COALESCE(MAX(sds.growth_score), 0) AS growth_score,
                    COUNT(DISTINCT jp.id)::int AS posting_count,
                    (SELECT COALESCE(SUM(posting.openings), 0)::int
                     FROM job_postings posting
                     WHERE EXISTS (SELECT 1 FROM job_posting_skills mapping WHERE mapping.job_posting_id=posting.id AND mapping.skill_id=s.id)) AS total_openings
                FROM skills s
                LEFT JOIN skill_demand_scores sds ON sds.skill_id = s.id
                LEFT JOIN job_posting_skills jps ON jps.skill_id = s.id
                LEFT JOIN job_postings jp ON jp.id = jps.job_posting_id
                WHERE s.id = ANY($1::uuid[])
                GROUP BY s.id, s.name
                ORDER BY posting_count DESC, s.name ASC
            `, [skillIds])
            : Promise.resolve({ rows: [] }),
        query(`
            SELECT
                r.id AS roadmap_id,
                r.target_role,
                r.status,
                rn.id AS node_id,
                rn.skill_id,
                rn.title,
                rn.node_type,
                rn.status AS node_status,
                rn.progress,
                rn.priority
            FROM roadmaps r
            INNER JOIN roadmap_nodes rn ON rn.roadmap_id = r.id
            WHERE r.user_id = $1
              AND r.status <> 'archived'
            ORDER BY r.updated_at DESC, rn.created_at ASC
        `, [id]),
        query(`
            SELECT id, skill_id, name, score, max_score, metadata, completed_at
            FROM assessments
            WHERE user_id = $1
            ORDER BY completed_at DESC NULLS LAST, created_at DESC
        `, [id]),
        query(`
            SELECT
                interview_session.id AS session_id,
                interview_session.target_role,
                interview_session.interview_type,
                interview_session.status,
                interview_session.overall_score,
                interview_session.feedback_summary,
                interview_session.weak_skills,
                interview_session.created_at,
                COUNT(ir.id)::int AS response_count
            FROM interview_sessions interview_session
            LEFT JOIN interview_responses ir ON ir.session_id = interview_session.id
            WHERE interview_session.user_id = $1
            GROUP BY interview_session.id
            ORDER BY interview_session.created_at DESC
        `, [id])
    ]);

    const gaps = requirements.skills.map(requirement => {
        const current = skills.find(skill => skill.skillId === requirement.skillId);
        return {
            skillId: requirement.skillId,
            skillName: requirement.skillName,
            currentLevel: current?.currentLevel || 0,
            targetLevel: Math.max(current?.targetLevel || 0, requirement.requiredLevel),
            gap: Math.max(0, Math.max(current?.targetLevel || 0, requirement.requiredLevel) - (current?.currentLevel || 0)),
            postingCount: requirement.postingCount,
            totalOpenings: requirement.totalOpenings,
            demandScore: requirement.demandScore,
            evidence: ['job_roles', 'job_postings', 'job_posting_skills']
        };
    }).filter(gap => gap.gap > 0);

    return {
        student: {
            id: student.id,
            name: student.name,
            email: student.email,
            degree: student.degree,
            branch: student.branch,
            targetRole: student.target_role || null
        },
        targetRole: requirements.role,
        skills,
        gaps,
        dependencies: dependenciesResult.rows.map(row => ({
            id: row.id,
            sourceSkillId: row.source_skill_id,
            sourceSkillName: row.source_skill_name,
            targetSkillId: row.target_skill_id,
            targetSkillName: row.target_skill_name,
            relationshipType: row.relationship_type,
            strength: number(row.strength)
        })),
        jobs: jobsResult.rows,
        demandSignals: demandResult.rows.map(row => ({
            skillId: row.skill_id,
            skillName: row.skill_name,
            demandScore: number(row.demand_score),
            growthScore: number(row.growth_score),
            postingCount: number(row.posting_count),
            totalOpenings: number(row.total_openings)
        })),
        roadmapLinks: roadmapResult.rows,
        assessmentEvidence: assessmentResult.rows,
        interviewEvidence: interviewResult.rows,
        generatedFrom: {
            source: 'PostgreSQL',
            tables: [
                'users',
                'student_profiles',
                'skills',
                'user_skills',
                'skill_relationships',
                'job_roles',
                'job_postings',
                'job_posting_skills',
                'skill_demand_scores',
                'roadmaps',
                'roadmap_nodes',
                'assessments',
                'interview_sessions',
                'interview_responses'
            ]
        }
    };
}

export async function getSkillRecommendationEvidence(studentId) {
    const graph = await getStudentSkillGraph(studentId);
    return {
        studentId: graph.student.id,
        targetRole: graph.targetRole,
        gaps: graph.gaps,
        dependencies: graph.dependencies,
        demandSignals: graph.demandSignals,
        roadmapLinks: graph.roadmapLinks,
        assessmentEvidence: graph.assessmentEvidence,
        interviewEvidence: graph.interviewEvidence
    };
}
