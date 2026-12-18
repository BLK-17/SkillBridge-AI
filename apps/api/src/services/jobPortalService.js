import { query as defaultQuery } from './db.js';
import { formatPaginated, parsePagination } from './pagination.js';

const APPLICATION_STATUSES = new Set(['saved', 'applied', 'shortlisted', 'interview', 'offered', 'rejected', 'withdrawn']);
const RECRUITER_STATUSES = new Set(['shortlisted', 'interview', 'offered', 'rejected']);

export function computeSkillMatchScore(studentSkillNames = [], requiredSkills = []) {
    const reqList = Array.isArray(requiredSkills) ? requiredSkills : [];
    if (!reqList.length) return 65;
    const studentSet = new Set(studentSkillNames.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean));
    let matched = 0;
    for (const req of reqList) {
        const name = String(req?.name || req || '').trim().toLowerCase();
        if (name && studentSet.has(name)) matched += 1;
    }
    return Math.round((matched / reqList.length) * 100);
}

export async function listMarketplaceJobs({ userId, role, queryParams = {}, dbQuery = defaultQuery }) {
    const { page, limit, offset } = parsePagination(queryParams, { defaultLimit: 12, maxLimit: 50 });
    const search = String(queryParams.q || '').trim();
    const typeFilter = String(queryParams.type || '').trim(); // e.g., internship, full-time

    const studentSkillsRes = role === 'student'
        ? await dbQuery(
            `SELECT s.name FROM user_skills us INNER JOIN skills s ON s.id = us.skill_id WHERE us.user_id = $1`,
            [userId]
        ).catch(() => ({ rows: [] }))
        : { rows: [] };
    const studentSkills = studentSkillsRes.rows.map((r) => r.name);

    const conditions = [];
    const params = [];
    if (search) {
        params.push(`%${search}%`);
        conditions.push(`(jp.title ILIKE $${params.length} OR jp.company_name ILIKE $${params.length})`);
    }
    if (typeFilter && typeFilter.toLowerCase() !== 'all') {
        params.push(`%${typeFilter}%`);
        conditions.push(`COALESCE(jp.employment_type, 'Full-time') ILIKE $${params.length}`);
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const countRes = await dbQuery(`SELECT COUNT(*)::int AS total FROM job_postings jp ${whereClause}`, params);
    const total = Number(countRes.rows[0]?.total || 0);

    const dataParams = [...params, limit, offset];
    const rowsRes = await dbQuery(
        `SELECT jp.id, jp.title, jp.company_name, jp.employment_type,
                jp.experience_min, jp.experience_max, jp.openings, jp.posted_at,
                jr.name AS job_role, d.name AS district,
                COALESCE(
                    json_agg(DISTINCT jsonb_build_object('id', s.id, 'name', s.name, 'requiredLevel', jps.required_level))
                    FILTER (WHERE s.id IS NOT NULL),
                    '[]'
                ) AS skills
         FROM job_postings jp
         LEFT JOIN job_roles jr ON jr.id = jp.job_role_id
         LEFT JOIN districts d ON d.id = jp.district_id
         LEFT JOIN job_posting_skills jps ON jps.job_posting_id = jp.id
         LEFT JOIN skills s ON s.id = jps.skill_id
         ${whereClause}
         GROUP BY jp.id, jr.name, d.name
         ORDER BY jp.posted_at DESC NULLS LAST, jp.id DESC
         LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
        dataParams
    );

    const appsRes = role === 'student'
        ? await dbQuery('SELECT job_posting_id, status FROM job_applications WHERE student_id = $1', [userId]).catch(() => ({ rows: [] }))
        : { rows: [] };
    const appMap = new Map(appsRes.rows.map((a) => [a.job_posting_id, a.status]));

    const enriched = rowsRes.rows.map((job) => ({
        ...job,
        matchScore: role === 'student' ? computeSkillMatchScore(studentSkills, job.skills) : null,
        applicationStatus: appMap.get(job.id) || null
    }));

    if (role === 'student' && queryParams.sort === 'match') {
        enriched.sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0));
    }

    return formatPaginated(enriched, total, { page, limit });
}

export async function applyToJob({ studentId, jobId, status = 'applied', coverNote = '', resumeId = null, dbQuery = defaultQuery }) {
    const safeStatus = APPLICATION_STATUSES.has(status) ? status : 'applied';
    const jobRes = await dbQuery(
        `SELECT jp.id,
                COALESCE(json_agg(s.name) FILTER (WHERE s.name IS NOT NULL), '[]') AS skill_names
         FROM job_postings jp
         LEFT JOIN job_posting_skills jps ON jps.job_posting_id = jp.id
         LEFT JOIN skills s ON s.id = jps.skill_id
         WHERE jp.id = $1
         GROUP BY jp.id`,
        [jobId]
    );
    if (!jobRes.rows.length) {
        const err = new Error('Job posting not found.');
        err.statusCode = 404;
        throw err;
    }

    const stuSkills = await dbQuery(
        'SELECT s.name FROM user_skills us INNER JOIN skills s ON s.id = us.skill_id WHERE us.user_id = $1',
        [studentId]
    ).catch(() => ({ rows: [] }));
    const matchScore = computeSkillMatchScore(
        stuSkills.rows.map((r) => r.name),
        jobRes.rows[0].skill_names || []
    );

    const saved = await dbQuery(
        `INSERT INTO job_applications (job_posting_id, student_id, resume_id, status, cover_note, match_score)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (job_posting_id, student_id) DO UPDATE SET
           status = EXCLUDED.status,
           cover_note = COALESCE(NULLIF(EXCLUDED.cover_note, ''), job_applications.cover_note),
           resume_id = COALESCE(EXCLUDED.resume_id, job_applications.resume_id),
           match_score = EXCLUDED.match_score,
           updated_at = NOW()
         RETURNING *`,
        [jobId, studentId, resumeId, safeStatus, String(coverNote || '').trim().slice(0, 1500), matchScore]
    );
    return saved.rows[0];
}

export async function updateRecruiterApplicationStatus({ recruiterId, applicationId, status, notes = '', dbQuery = defaultQuery }) {
    if (!RECRUITER_STATUSES.has(status)) {
        const err = new Error(`Invalid recruiter status "${status}".`);
        err.statusCode = 400;
        throw err;
    }

    const updated = await dbQuery(
        `UPDATE job_applications ja
         SET status = $3,
             recruiter_notes = $4,
             updated_at = NOW()
         FROM job_postings jp
         WHERE ja.id = $1
           AND jp.id = ja.job_posting_id
           AND jp.industry_user_id = $2
         RETURNING ja.*`,
        [applicationId, recruiterId, status, String(notes || '').trim().slice(0, 1000)]
    );
    if (!updated.rows.length) {
        const err = new Error('Application not found for your organization.');
        err.statusCode = 404;
        throw err;
    }
    return updated.rows[0];
}
