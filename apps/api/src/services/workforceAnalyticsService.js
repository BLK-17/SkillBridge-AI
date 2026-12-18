import { query as defaultQuery } from './db.js';
import { formatPaginated, parsePagination } from './pagination.js';

export async function getWorkforceAnalytics(dbQuery = defaultQuery) {
    const [demandRes, regionalRes, roleRes] = await Promise.all([
        dbQuery(
            `SELECT s.name AS skill_name, s.category,
                    ROUND(AVG(sds.demand_score)::numeric, 1) AS demand_score,
                    ROUND(AVG(sds.growth_score)::numeric, 1) AS growth_score,
                    ROUND(AVG(sds.shortage_score)::numeric, 1) AS shortage_score,
                    COALESCE(SUM(sds.demand_count), 0)::int AS signal_count
             FROM skill_demand_scores sds
             INNER JOIN skills s ON s.id = sds.skill_id
             GROUP BY s.id, s.name, s.category
             ORDER BY demand_score DESC NULLS LAST
             LIMIT 15`
        ).catch(() => ({ rows: [] })),
        dbQuery(
            `SELECT d.name AS district, d.state,
                    COUNT(DISTINCT jp.id)::int AS active_postings,
                    COALESCE(SUM(COALESCE(jp.openings, 0)), 0)::int AS total_openings,
                    COALESCE(ROUND(AVG(sds.shortage_score)::numeric, 1), 50) AS avg_shortage
             FROM districts d
             LEFT JOIN job_postings jp ON jp.district_id = d.id
             LEFT JOIN skill_demand_scores sds ON sds.district_id = d.id
             GROUP BY d.id, d.name, d.state
             ORDER BY total_openings DESC, d.name ASC`
        ).catch(() => ({ rows: [] })),
        dbQuery(
            `SELECT jr.name AS role_name,
                    COUNT(DISTINCT jp.id)::int AS postings,
                    COALESCE(SUM(COALESCE(jp.openings, 0)), 0)::int AS openings
             FROM job_roles jr
             LEFT JOIN job_postings jp ON jp.job_role_id = jr.id
             GROUP BY jr.id, jr.name
             ORDER BY openings DESC, postings DESC
             LIMIT 12`
        ).catch(() => ({ rows: [] }))
    ]);

    return {
        topSkills: demandRes.rows,
        regionalHeatmap: regionalRes.rows,
        roleDemand: roleRes.rows
    };
}

export async function discoverVisibleTalent(queryParams = {}, dbQuery = defaultQuery) {
    const { page, limit, offset } = parsePagination(queryParams, { defaultLimit: 12, maxLimit: 40 });
    const skillFilter = String(queryParams.skill || '').trim();
    const roleFilter = String(queryParams.role || '').trim();

    const params = [];
    const clauses = ["u.role = 'student'", 'COALESCE(sp.talent_visible, FALSE) = TRUE'];
    if (roleFilter) {
        params.push(`%${roleFilter}%`);
        clauses.push(`COALESCE(sp.target_role, '') ILIKE $${params.length}`);
    }
    if (skillFilter) {
        params.push(`%${skillFilter}%`);
        clauses.push(
            `EXISTS(SELECT 1 FROM user_skills us2 INNER JOIN skills s2 ON s2.id = us2.skill_id WHERE us2.user_id = u.id AND s2.name ILIKE $${params.length})`
        );
    }

    const whereClause = `WHERE ${clauses.join(' AND ')}`;
    const countRes = await dbQuery(
        `SELECT COUNT(DISTINCT u.id)::int AS total
         FROM users u
         INNER JOIN student_profiles sp ON sp.user_id = u.id
         ${whereClause}`,
        params
    );
    const total = Number(countRes.rows[0]?.total || 0);

    const dataParams = [...params, limit, offset];
    const rowsRes = await dbQuery(
        `SELECT u.id, u.name, sp.target_role, sp.degree, sp.branch, sp.academic_year,
                ROUND(COALESCE(AVG(us.current_level), 0)::numeric, 1) AS avg_skill_level,
                COALESCE(
                    json_agg(DISTINCT jsonb_build_object('name', s.name, 'level', us.current_level))
                    FILTER (WHERE s.id IS NOT NULL),
                    '[]'
                ) AS skills
         FROM users u
         INNER JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN user_skills us ON us.user_id = u.id
         LEFT JOIN skills s ON s.id = us.skill_id
         ${whereClause}
         GROUP BY u.id, u.name, sp.target_role, sp.degree, sp.branch, sp.academic_year
         ORDER BY avg_skill_level DESC, u.name ASC
         LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
        dataParams
    );

    return formatPaginated(rowsRes.rows, total, { page, limit });
}
