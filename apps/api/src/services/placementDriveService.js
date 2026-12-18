import { query as defaultQuery } from './db.js';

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
        const err = new Error('Company name is required.');
        err.statusCode = 400;
        throw err;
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
                COUNT(pdr.id)::int AS registered_count
         FROM placement_drives pd
         LEFT JOIN placement_drive_registrations pdr ON pdr.drive_id = pd.id
         WHERE pd.college_user_id = $1
         GROUP BY pd.id
         ORDER BY pd.drive_date ASC NULLS LAST, pd.created_at DESC`,
        [collegeId]
    );
    return res.rows;
}

export async function createPlacementDrive({ collegeId, payload = {}, dbQuery = defaultQuery }) {
    const companyName = String(payload.companyName || '').trim().slice(0, 160);
    const roleTitle = String(payload.roleTitle || '').trim().slice(0, 160);
    if (!companyName || !roleTitle) {
        const err = new Error('companyName and roleTitle are required.');
        err.statusCode = 400;
        throw err;
    }
    const driveDate = payload.driveDate && /^\d{4}-\d{2}-\d{2}$/.test(String(payload.driveDate))
        ? String(payload.driveDate)
        : null;
    const packageLpa = Number.isFinite(Number(payload.packageLpa)) && Number(payload.packageLpa) >= 0
        ? Number(payload.packageLpa)
        : null;
    const minReadiness = Math.max(0, Math.min(100, Number(payload.minReadiness ?? 50) || 50));
    const skills = Array.isArray(payload.requiredSkills)
        ? payload.requiredSkills.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
        : [];
    const status = ['planned', 'open', 'completed', 'cancelled'].includes(payload.status)
        ? payload.status
        : 'open';

    const saved = await dbQuery(
        `INSERT INTO placement_drives
         (college_user_id, company_id, company_name, role_title, drive_date, package_lpa, min_readiness, required_skills, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         RETURNING *`,
        [
            collegeId,
            payload.companyId || null,
            companyName,
            roleTitle,
            driveDate,
            packageLpa,
            minReadiness,
            JSON.stringify(skills),
            status
        ]
    );
    return saved.rows[0];
}
