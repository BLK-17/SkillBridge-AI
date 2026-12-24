import { query as defaultQuery, getPoolStats } from './db.js';
import { formatPaginated, parsePagination } from './pagination.js';
import { getAiUsageSummary } from './ai/telemetry.js';
import { getProviderHealthSnapshot } from './ai/provider.js';

export async function getAdminPlatformOverview(dbQuery = defaultQuery) {
    const [usersRes, jobsRes, certsRes, ticketsRes, codingRes, announcementsRes] = await Promise.all([
        dbQuery(
            `SELECT role, COUNT(*)::int AS count,
                    COUNT(*) FILTER (WHERE COALESCE(is_active, TRUE) = TRUE)::int AS active_count
             FROM users GROUP BY role`
        ).catch(() => ({ rows: [] })),
        dbQuery('SELECT COUNT(*)::int AS total FROM job_postings').catch(() => ({ rows: [{ total: 0 }] })),
        dbQuery('SELECT COUNT(*)::int AS total FROM digital_certificates').catch(() => ({ rows: [{ total: 0 }] })),
        dbQuery("SELECT COUNT(*)::int AS open_tickets FROM support_tickets WHERE status IN ('open', 'in_progress')").catch(() => ({ rows: [{ open_tickets: 0 }] })),
        dbQuery('SELECT COUNT(*)::int AS total FROM coding_submissions').catch(() => ({ rows: [{ total: 0 }] })),
        dbQuery('SELECT * FROM platform_announcements ORDER BY created_at DESC LIMIT 10').catch(() => ({ rows: [] }))
    ]);

    const roleCounts = { student: 0, college: 0, industry: 0, admin: 0, faculty: 0 };
    for (const r of usersRes.rows) {
        if (r.role in roleCounts) roleCounts[r.role] = Number(r.count || 0);
    }

    return {
        usersByRole: roleCounts,
        totalUsers: Object.values(roleCounts).reduce((a, b) => a + b, 0),
        totalJobPostings: Number(jobsRes.rows[0]?.total || 0),
        totalCertificates: Number(certsRes.rows[0]?.total || 0),
        openSupportTickets: Number(ticketsRes.rows[0]?.open_tickets || 0),
        totalCodingSubmissions: Number(codingRes.rows[0]?.total || 0),
        announcements: announcementsRes.rows,
        databasePool: getPoolStats(),
        aiProviderHealth: getProviderHealthSnapshot()
    };
}

export async function listPlatformUsers(queryParams = {}, dbQuery = defaultQuery) {
    const { page, limit, offset } = parsePagination(queryParams, { defaultLimit: 20, maxLimit: 100 });
    const roleFilter = String(queryParams.role || '').trim().toLowerCase();
    const search = String(queryParams.q || '').trim();

    const params = [];
    const clauses = [];
    if (['student', 'college', 'industry', 'admin', 'faculty'].includes(roleFilter)) {
        params.push(roleFilter);
        clauses.push(`u.role = $${params.length}`);
    }
    if (search) {
        params.push(`%${search}%`);
        clauses.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }

    const whereClause = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const countRes = await dbQuery(`SELECT COUNT(*)::int AS total FROM users u ${whereClause}`, params);
    const total = Number(countRes.rows[0]?.total || 0);

    const dataParams = [...params, limit, offset];
    const rowsRes = await dbQuery(
        `SELECT u.id, u.name, u.email, u.role, COALESCE(u.is_active, TRUE) AS is_active, u.created_at,
                EXISTS(SELECT 1 FROM college_verifications cv WHERE cv.college_id = u.id) AS college_verified
         FROM users u
         ${whereClause}
         ORDER BY u.created_at DESC
         LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
        dataParams
    );

    return formatPaginated(rowsRes.rows, total, { page, limit });
}

export async function getAdminAiUsageReport(days = 30) {
    const summary = await getAiUsageSummary({ userId: null, days });
    return {
        summary,
        providers: getProviderHealthSnapshot()
    };
}
