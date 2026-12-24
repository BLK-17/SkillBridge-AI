import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query as defaultQuery } from '../../services/db.js';

export const DEFAULT_FIXTURE_PASSWORD = 'FixturePass-2026!';

function normalizeSkillName(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');
}

/**
 * Creates a scoped fixture tracker for PostgreSQL-backed API tests.
 * Every record created by this context uses isolated identifiers and is
 * removed deterministically when `cleanup()` is called.
 */
export function createTestFixtureContext(dbQuery = defaultQuery) {
    const userIds = [];
    const skillIds = [];
    const jobPostingIds = [];
    const jobRoleIds = [];
    const districtIds = [];
    const courseIds = [];
    let cachedPasswordHash = null;

    async function getPasswordHash(password = DEFAULT_FIXTURE_PASSWORD) {
        if (password === DEFAULT_FIXTURE_PASSWORD) {
            if (!cachedPasswordHash) {
                cachedPasswordHash = await bcrypt.hash(password, 4);
            }
            return cachedPasswordHash;
        }
        return bcrypt.hash(password, 4);
    }

    async function ensureDistrict(name = `Test District ${randomUUID().slice(0, 8)}`) {
        const existing = await dbQuery('SELECT id, name FROM districts ORDER BY name LIMIT 1');
        if (existing.rows[0]) {
            return existing.rows[0];
        }
        const inserted = await dbQuery(
            'INSERT INTO districts (name, state) VALUES ($1, $2) RETURNING id, name',
            [name, 'Maharashtra']
        );
        districtIds.push(inserted.rows[0].id);
        return inserted.rows[0];
    }

    async function resolveOrCreateSkills(names = ['Node.js', 'PostgreSQL', 'Git']) {
        const resolved = [];
        for (const rawName of names) {
            const name = String(rawName || '').trim();
            if (!name) continue;
            const normalized = normalizeSkillName(name);
            const found = await dbQuery(
                `SELECT s.id, s.name
                 FROM skills s
                 LEFT JOIN skill_aliases sa ON sa.skill_id = s.id
                 WHERE LOWER(s.name) = LOWER($1)
                    OR sa.normalized_alias = $2
                 ORDER BY CASE WHEN LOWER(s.name) = LOWER($1) THEN 0 ELSE 1 END
                 LIMIT 1`,
                [name, normalized]
            );
            if (found.rows[0]) {
                resolved.push(found.rows[0]);
                continue;
            }
            const inserted = await dbQuery(
                `INSERT INTO skills (name, category, description)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (name) DO NOTHING
                 RETURNING id, name`,
                [name, 'technical', 'Isolated test fixture skill']
            );
            if (inserted.rows[0]) {
                skillIds.push(inserted.rows[0].id);
                resolved.push(inserted.rows[0]);
            } else {
                const retry = await dbQuery(
                    'SELECT id, name FROM skills WHERE LOWER(name) = LOWER($1) LIMIT 1',
                    [name]
                );
                if (retry.rows[0]) resolved.push(retry.rows[0]);
            }
        }
        return resolved;
    }

    async function ensureMarketRole({
        roleName = 'Backend Developer',
        skillNames = ['Node.js', 'PostgreSQL', 'Git'],
        forceCreatePosting = false
    } = {}) {
        if (!forceCreatePosting) {
            const existing = await dbQuery(
                `SELECT jr.id, jr.name, jps.skill_id, s.name AS skill_name
                 FROM job_roles jr
                 INNER JOIN job_postings jp ON jp.job_role_id = jr.id
                 INNER JOIN job_posting_skills jps ON jps.job_posting_id = jp.id
                 INNER JOIN skills s ON s.id = jps.skill_id
                 WHERE LOWER(jr.name) = LOWER($1)
                 ORDER BY jp.posted_at DESC NULLS LAST, jps.importance DESC NULLS LAST
                 LIMIT 10`,
                [roleName]
            );
            if (existing.rows.length > 0) {
                const seen = new Set();
                const skills = [];
                for (const row of existing.rows) {
                    if (seen.has(row.skill_id)) continue;
                    seen.add(row.skill_id);
                    skills.push({ id: row.skill_id, name: row.skill_name });
                }
                return { roleId: existing.rows[0].id, roleName: existing.rows[0].name, skills, created: false };
            }
        }

        let roleRow = (await dbQuery(
            'SELECT id, name FROM job_roles WHERE LOWER(name) = LOWER($1) LIMIT 1',
            [roleName]
        )).rows[0];
        if (!roleRow) {
            const insertedRole = await dbQuery(
                `INSERT INTO job_roles (name, category, description)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (name) DO NOTHING
                 RETURNING id, name`,
                [roleName, 'Software Engineering', 'Isolated test fixture job role']
            );
            if (insertedRole.rows[0]) {
                roleRow = insertedRole.rows[0];
                jobRoleIds.push(roleRow.id);
            } else {
                roleRow = (await dbQuery(
                    'SELECT id, name FROM job_roles WHERE LOWER(name) = LOWER($1) LIMIT 1',
                    [roleName]
                )).rows[0];
            }
        }

        const skills = await resolveOrCreateSkills(skillNames);
        const district = await ensureDistrict();
        const posting = await dbQuery(
            `INSERT INTO job_postings
                (job_role_id, district_id, title, company_name, employment_type, openings, source, posted_at)
             VALUES ($1, $2, $3, $4, 'Full-time', 3, 'test_fixture', NOW())
             RETURNING id`,
            [roleRow.id, district.id, `${roleRow.name} Fixture Opening`, `Fixture Corp ${randomUUID().slice(0, 6)}`]
        );
        const postingId = posting.rows[0].id;
        jobPostingIds.push(postingId);

        for (const skill of skills) {
            await dbQuery(
                `INSERT INTO job_posting_skills (job_posting_id, skill_id, required_level, importance)
                 VALUES ($1, $2, 80, 85)
                 ON CONFLICT (job_posting_id, skill_id) DO NOTHING`,
                [postingId, skill.id]
            );
        }

        return { roleId: roleRow.id, roleName: roleRow.name, skills, postingId, created: true };
    }

    async function ensureAlternateMarketRole(excludeRoleName) {
        const existing = await dbQuery(
            `SELECT jr.id, jr.name
             FROM job_postings jp
             INNER JOIN job_roles jr ON jr.id = jp.job_role_id
             WHERE LOWER(jr.name) <> LOWER($1)
             ORDER BY jp.posted_at DESC NULLS LAST
             LIMIT 1`,
            [excludeRoleName || '']
        );
        if (existing.rows[0]) {
            return existing.rows[0].name;
        }
        const altName = `Platform Engineer Fixture ${randomUUID().slice(0, 6)}`;
        const created = await ensureMarketRole({
            roleName: altName,
            skillNames: ['Docker', 'Linux'],
            forceCreatePosting: true
        });
        return created.roleName;
    }

    async function ensureUnassignedPostingSkill(excludedSkillIds = []) {
        const existing = await dbQuery(
            `SELECT jps.skill_id
             FROM job_posting_skills jps
             INNER JOIN job_postings jp ON jp.id = jps.job_posting_id
             WHERE NOT (jps.skill_id = ANY($1::uuid[]))
             ORDER BY jp.posted_at DESC NULLS LAST
             LIMIT 1`,
            [excludedSkillIds]
        );
        if (existing.rows[0]?.skill_id) {
            return existing.rows[0].skill_id;
        }
        const extraRole = await ensureMarketRole({
            roleName: `Fixture Extra Role ${randomUUID().slice(0, 6)}`,
            skillNames: [`Fixture Skill ${randomUUID().slice(0, 6)}`],
            forceCreatePosting: true
        });
        return extraRole.skills[0].id;
    }

    async function createUser({
        role,
        label = role,
        name,
        password = DEFAULT_FIXTURE_PASSWORD
    }) {
        const id = randomUUID();
        const suffix = id.slice(0, 8);
        const email = `fixture.${role}.${label}.${suffix}@example.invalid`;
        const passwordHash = await getPasswordHash(password);
        await dbQuery(
            `INSERT INTO users (id, name, email, password_hash, role)
             VALUES ($1, $2, $3, $4, $5)`,
            [id, name || `Fixture ${role} ${suffix}`, email, passwordHash, role]
        );
        userIds.push(id);
        return { id, email, role, name: name || `Fixture ${role} ${suffix}`, password };
    }

    async function createStudentFixture({
        label = 'student',
        name,
        targetRole = 'Backend Developer',
        degree = 'B.Tech',
        branch = 'Computer Science',
        academicYear = '4th Year',
        semester = 7,
        hoursPerWeek = 12,
        includeProfile = true,
        skills = [],
        assessments = [],
        roadmapNodes = [],
        password = DEFAULT_FIXTURE_PASSWORD
    } = {}) {
        const user = await createUser({ role: 'student', label, name, password });
        if (includeProfile) {
            await dbQuery(
                `INSERT INTO student_profiles
                    (user_id, degree, branch, academic_year, semester, target_role, hours_per_week)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [user.id, degree, branch, academicYear, semester, targetRole, hoursPerWeek]
            );
        }

        const insertedSkills = [];
        for (const skill of skills) {
            await dbQuery(
                `INSERT INTO user_skills (user_id, skill_id, current_level, target_level, source, confidence)
                 VALUES ($1, $2, $3, $4, $5, $6)`,
                [
                    user.id,
                    skill.skillId,
                    skill.currentLevel ?? 45,
                    skill.targetLevel ?? 80,
                    skill.source ?? 'self_reported',
                    skill.confidence ?? null
                ]
            );
            insertedSkills.push(skill);
        }

        for (const assessment of assessments) {
            await dbQuery(
                `INSERT INTO assessments (user_id, name, score, max_score, skill_id, metadata, completed_at)
                 VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())`,
                [
                    user.id,
                    assessment.name || 'Fixture Skill Assessment',
                    assessment.score ?? 78,
                    assessment.maxScore ?? 100,
                    assessment.skillId ?? null,
                    JSON.stringify(assessment.metadata || {})
                ]
            );
        }

        let roadmapId = null;
        if (roadmapNodes.length > 0) {
            const roadmapRes = await dbQuery(
                `INSERT INTO roadmaps (user_id, version, status, source, target_role)
                 VALUES ($1, 1, 'active', 'system', $2)
                 RETURNING id`,
                [user.id, targetRole]
            );
            roadmapId = roadmapRes.rows[0].id;
            for (const node of roadmapNodes) {
                await dbQuery(
                    `INSERT INTO roadmap_nodes
                        (roadmap_id, skill_id, title, node_type, category, status, progress, priority, estimated_hours)
                     VALUES ($1, $2, $3, 'skill', $4, $5, $6, $7, $8)`,
                    [
                        roadmapId,
                        node.skillId ?? null,
                        node.title || 'Fixture Learning Module',
                        node.category || 'Core',
                        node.status || 'in-progress',
                        node.progress ?? 40,
                        node.priority || 'high',
                        node.estimatedHours ?? 8
                    ]
                );
            }
        }

        return { ...user, targetRole, skills: insertedSkills, roadmapId };
    }

    async function createCollegeFixture({
        label = 'college',
        name,
        institutionName = 'Fixture Institute of Technology',
        courses = [],
        password = DEFAULT_FIXTURE_PASSWORD
    } = {}) {
        const user = await createUser({ role: 'college', label, name, password });
        await dbQuery(
            `INSERT INTO college_profiles (user_id, institution_name, department, designation)
             VALUES ($1, $2, 'Computer Engineering', 'TPO')`,
            [user.id, institutionName]
        );
        const createdCourses = [];
        for (const course of courses) {
            const courseRes = await dbQuery(
                `INSERT INTO college_courses (college_user_id, name, description)
                 VALUES ($1, $2, $3)
                 RETURNING id, name`,
                [user.id, course.name, course.description || 'Isolated test fixture course']
            );
            const courseId = courseRes.rows[0].id;
            courseIds.push(courseId);
            for (const mapping of course.skills || []) {
                await dbQuery(
                    `INSERT INTO course_skill_mappings (course_id, skill_id, coverage_weight, source)
                     VALUES ($1, $2, $3, 'manual')
                     ON CONFLICT (course_id, skill_id) DO NOTHING`,
                    [courseId, mapping.skillId, mapping.coverageWeight ?? 1.0]
                );
            }
            createdCourses.push({ id: courseId, name: courseRes.rows[0].name });
        }
        return { ...user, courses: createdCourses };
    }

    async function createIndustryFixture({
        label = 'industry',
        name,
        companyName = 'Fixture Tech Pvt Ltd',
        password = DEFAULT_FIXTURE_PASSWORD
    } = {}) {
        const user = await createUser({ role: 'industry', label, name, password });
        await dbQuery(
            `INSERT INTO industry_profiles (user_id, company_name, industry, designation)
             VALUES ($1, $2, 'Software', 'Hiring Manager')`,
            [user.id, companyName]
        );
        return user;
    }

    async function cleanup() {
        const errors = [];
        const steps = [
            ['job_postings', jobPostingIds],
            ['job_roles', jobRoleIds],
            ['districts', districtIds],
            ['college_courses', courseIds],
            ['users', userIds],
            ['skills', skillIds]
        ];
        for (const [table, ids] of steps) {
            if (ids.length === 0) continue;
            const snapshot = [...ids];
            ids.length = 0;
            try {
                await dbQuery(`DELETE FROM ${table} WHERE id = ANY($1::uuid[])`, [snapshot]);
            } catch (error) {
                errors.push(new Error(`Cleanup failed for ${table}: ${error.message}`));
            }
        }
        if (errors.length > 0) {
            throw new AggregateError(errors, 'Test fixture cleanup encountered errors');
        }
    }

    return {
        ensureDistrict,
        resolveOrCreateSkills,
        ensureMarketRole,
        ensureAlternateMarketRole,
        ensureUnassignedPostingSkill,
        createUser,
        createStudentFixture,
        createCollegeFixture,
        createIndustryFixture,
        cleanup
    };
}
