import { query as defaultQuery } from '../db.js';
import { buildPdfReport } from './pdfBuilder.js';
import { buildCsvBuffer } from './exportBuilders.js';

function formatInrLpa(val) {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return 'N/A';
    return `${Number(val).toFixed(2)} LPA`;
}

function buildDateWhere(column, fromDate, toDate, params) {
    const clauses = [];
    if (fromDate && /^\d{4}-\d{2}-\d{2}/.test(String(fromDate))) {
        params.push(String(fromDate).slice(0, 10));
        clauses.push(`${column} >= $${params.length}::date`);
    }
    if (toDate && /^\d{4}-\d{2}-\d{2}/.test(String(toDate))) {
        params.push(String(toDate).slice(0, 10));
        clauses.push(`${column} <= $${params.length}::date + INTERVAL '1 day'`);
    }
    return clauses;
}

/**
 * Generates real PostgreSQL-backed College Placement Summary Report.
 * Strictly isolated to `collegeId` and omits private student emails/phones/notes.
 */
export async function buildCollegePlacementReportData({
    collegeId,
    academicYear = null,
    branch = null,
    fromDate = null,
    toDate = null,
    dbQuery = defaultQuery
}) {
    const generatedAt = new Date().toISOString();
    const collegeRes = await dbQuery(
        'SELECT institution_name FROM college_profiles WHERE user_id = $1 LIMIT 1',
        [collegeId]
    );
    const institutionName = collegeRes.rows[0]?.institution_name || 'Authorized Institution';

    const driveParams = [collegeId];
    const driveWhere = ['pd.college_user_id = $1', ...buildDateWhere('COALESCE(pd.drive_date, pd.created_at::date)', fromDate, toDate, driveParams)];
    const drivesRes = await dbQuery(
        `SELECT pd.id, pd.company_name, pd.role_title, pd.drive_date, pd.package_lpa::float AS package_lpa,
                pd.drive_tier, pd.status,
                COUNT(DISTINCT pdr.id)::int AS applications,
                COUNT(DISTINCT pdr.id) FILTER (WHERE pdr.current_stage = 'shortlisted' OR pdr.status = 'shortlisted')::int AS shortlisted,
                COUNT(DISTINCT pdr.id) FILTER (WHERE pdr.current_stage IN ('oa','technical','hr'))::int AS in_interviews,
                COUNT(DISTINCT po.id)::int AS offers_extended,
                COUNT(DISTINCT po.id) FILTER (WHERE po.status = 'accepted')::int AS offers_accepted,
                COUNT(DISTINCT po.id) FILTER (WHERE po.is_ppo = TRUE AND po.status = 'accepted')::int AS ppos_accepted
         FROM placement_drives pd
         LEFT JOIN placement_drive_registrations pdr ON pdr.drive_id = pd.id
         LEFT JOIN placement_offers po ON po.drive_id = pd.id
         WHERE ${driveWhere.join(' AND ')}
         GROUP BY pd.id
         ORDER BY pd.drive_date DESC NULLS LAST, pd.created_at DESC`,
        driveParams
    );

    const deptParams = [collegeId];
    const deptWhere = ["ce.college_id = $1", "ce.status = 'approved'"];
    if (branch) {
        deptParams.push(branch);
        deptWhere.push(`LOWER(COALESCE(sp.branch, 'Unassigned')) = LOWER($${deptParams.length})`);
    }
    if (academicYear) {
        deptParams.push(Number.parseInt(academicYear, 10));
        deptWhere.push(`sp.cohort_year = $${deptParams.length}`);
    }
    const deptRes = await dbQuery(
        `SELECT COALESCE(NULLIF(TRIM(sp.branch), ''), 'Unassigned') AS branch,
                COUNT(DISTINCT ce.student_id)::int AS total_students,
                COUNT(DISTINCT ce.student_id) FILTER (WHERE COALESCE(sp.placement_eligible, TRUE) = TRUE)::int AS eligible_students,
                COUNT(DISTINCT po.student_id) FILTER (WHERE po.status = 'accepted')::int AS placed_students,
                ROUND(AVG(po.ctc_lpa) FILTER (WHERE po.status = 'accepted')::numeric, 2)::float AS avg_ctc_lpa,
                MAX(po.ctc_lpa) FILTER (WHERE po.status = 'accepted')::float AS max_ctc_lpa
         FROM college_enrollments ce
         LEFT JOIN student_profiles sp ON sp.user_id = ce.student_id
         LEFT JOIN placement_offers po ON po.student_id = ce.student_id AND po.college_user_id = $1
         WHERE ${deptWhere.join(' AND ')}
         GROUP BY COALESCE(NULLIF(TRIM(sp.branch), ''), 'Unassigned')
         ORDER BY placed_students DESC, total_students DESC`,
        deptParams
    );

    const drives = drivesRes.rows;
    const departments = deptRes.rows;
    const acceptedCtcValues = drives.filter((d) => d.offers_accepted > 0 && d.package_lpa != null).map((d) => Number(d.package_lpa));

    const totals = {
        totalDrives: drives.length,
        participatingCompanies: new Set(drives.map((d) => d.company_name)).size,
        totalApplications: drives.reduce((s, d) => s + Number(d.applications || 0), 0),
        totalShortlisted: drives.reduce((s, d) => s + Number(d.shortlisted || 0), 0),
        totalInInterviews: drives.reduce((s, d) => s + Number(d.in_interviews || 0), 0),
        offersExtended: drives.reduce((s, d) => s + Number(d.offers_extended || 0), 0),
        offersAccepted: drives.reduce((s, d) => s + Number(d.offers_accepted || 0), 0),
        pposAccepted: drives.reduce((s, d) => s + Number(d.ppos_accepted || 0), 0),
        eligibleStudents: departments.reduce((s, d) => s + Number(d.eligible_students || 0), 0),
        placedStudents: departments.reduce((s, d) => s + Number(d.placed_students || 0), 0),
        avgAcceptedPackageLpa: acceptedCtcValues.length
            ? Math.round((acceptedCtcValues.reduce((a, b) => a + b, 0) / acceptedCtcValues.length) * 100) / 100
            : null,
        maxAcceptedPackageLpa: acceptedCtcValues.length ? Math.max(...acceptedCtcValues) : null
    };

    return {
        reportType: 'college_placements',
        title: `${institutionName} — Placement Outcomes Report`,
        subtitle: `Generated from verified PostgreSQL placement records (student PII excluded).`,
        generatedAt,
        filters: { academicYear: academicYear || 'All', branch: branch || 'All', fromDate: fromDate || null, toDate: toDate || null },
        sourcePeriod: fromDate || toDate ? `${fromDate || 'start'} to ${toDate || 'present'}` : 'All recorded drives & offers',
        totals,
        drives,
        departments,
        columns: [
            { key: 'company_name', label: 'Company' },
            { key: 'role_title', label: 'Role' },
            { key: 'drive_tier', label: 'Tier' },
            { key: 'drive_date', label: 'Drive Date' },
            { key: 'package_lpa', label: 'Package (LPA)' },
            { key: 'applications', label: 'Applications' },
            { key: 'shortlisted', label: 'Shortlisted' },
            { key: 'in_interviews', label: 'Interview Stage' },
            { key: 'offers_extended', label: 'Offers Extended' },
            { key: 'offers_accepted', label: 'Offers Accepted' },
            { key: 'ppos_accepted', label: 'PPOs Accepted' },
            { key: 'status', label: 'Status' }
        ],
        rows: drives
    };
}

/**
 * Generates real PostgreSQL-backed NAAC/NBA Placement Outcome & Supporting Evidence Summary.
 * Explicitly disclaims that automated exports do not constitute official accreditation approval.
 */
export async function buildCollegeNaacNbaReportData({
    collegeId,
    academicYear = null,
    dbQuery = defaultQuery
}) {
    const base = await buildCollegePlacementReportData({ collegeId, academicYear, dbQuery });
    const yearStatsRes = await dbQuery(
        `SELECT COALESCE(sp.cohort_year::text, 'Unspecified') AS cohort_year,
                COUNT(DISTINCT ce.student_id)::int AS enrolled,
                COUNT(DISTINCT ce.student_id) FILTER (WHERE COALESCE(sp.placement_eligible, TRUE) = TRUE)::int AS eligible,
                COUNT(DISTINCT po.student_id) FILTER (WHERE po.status = 'accepted')::int AS placed,
                COUNT(DISTINCT po.id) FILTER (WHERE po.status = 'accepted')::int AS accepted_offers,
                ROUND(AVG(po.ctc_lpa) FILTER (WHERE po.status = 'accepted')::numeric, 2)::float AS avg_ctc_lpa
         FROM college_enrollments ce
         LEFT JOIN student_profiles sp ON sp.user_id = ce.student_id
         LEFT JOIN placement_offers po ON po.student_id = ce.student_id AND po.college_user_id = $1
         WHERE ce.college_id = $1 AND ce.status = 'approved'
         GROUP BY COALESCE(sp.cohort_year::text, 'Unspecified')
         ORDER BY cohort_year DESC`,
        [collegeId]
    );

    const placementRatePct = base.totals.eligibleStudents > 0
        ? Math.round((base.totals.placedStudents / base.totals.eligibleStudents) * 1000) / 10
        : null;

    return {
        reportType: 'naac_nba_summary',
        title: `${base.title.replace('Placement Outcomes Report', 'NAAC / NBA Placement Evidence Summary')}`,
        subtitle: 'Structured institutional summary derived strictly from verified SkillBridge AI PostgreSQL records.',
        generatedAt: base.generatedAt,
        sourcePeriod: academicYear ? `Cohort Year ${academicYear}` : 'All recorded cohort years',
        methodology: [
            'Eligible students include approved college enrollments where student_profiles.placement_eligible is TRUE.',
            'Placed students count distinct students holding at least one accepted placement offer in placement_offers.',
            'Placement rate (%) = (Placed Students / Eligible Students) * 100.',
            'Average and maximum CTC reflect accepted offers only; missing CTC entries are excluded rather than zero-filled.'
        ],
        disclaimer: 'This automatically generated export is a supporting data summary only. It is NOT officially approved by NAAC or NBA and requires institutional template verification before submission.',
        placementRatePct,
        totals: base.totals,
        departments: base.departments,
        yearComparisons: yearStatsRes.rows,
        supportingEvidenceRefs: {
            drivesAnalyzed: base.totals.totalDrives,
            companiesCount: base.totals.participatingCompanies,
            offersAcceptedCount: base.totals.offersAccepted
        },
        columns: [
            { key: 'branch', label: 'Department / Branch' },
            { key: 'total_students', label: 'Total Enrolled' },
            { key: 'eligible_students', label: 'Eligible Students' },
            { key: 'placed_students', label: 'Placed Students' },
            { key: 'avg_ctc_lpa', label: 'Avg CTC (LPA)' },
            { key: 'max_ctc_lpa', label: 'Max CTC (LPA)' }
        ],
        rows: base.departments
    };
}

export function renderPlacementCsv(reportData) {
    return buildCsvBuffer(reportData.columns, reportData.rows);
}

export function renderPlacementPdf(reportData) {
    return buildPdfReport({
        title: reportData.title,
        subtitle: reportData.subtitle,
        generatedAt: reportData.generatedAt,
        metadata: [
            { label: 'Source Period', value: reportData.sourcePeriod },
            { label: 'Total Drives', value: String(reportData.totals.totalDrives) },
            { label: 'Offers Accepted', value: String(reportData.totals.offersAccepted) },
            { label: 'PPOs Accepted', value: String(reportData.totals.pposAccepted) },
            { label: 'Avg CTC', value: formatInrLpa(reportData.totals.avgAcceptedPackageLpa) }
        ],
        sections: [
            {
                heading: 'Pipeline Totals',
                bullets: [
                    `Participating Companies: ${reportData.totals.participatingCompanies}`,
                    `Applications: ${reportData.totals.totalApplications} | Shortlisted: ${reportData.totals.totalShortlisted} | In Interviews: ${reportData.totals.totalInInterviews}`,
                    `Offers Extended: ${reportData.totals.offersExtended} | Offers Accepted: ${reportData.totals.offersAccepted} | PPOs Accepted: ${reportData.totals.pposAccepted}`,
                    `Eligible Students: ${reportData.totals.eligibleStudents} | Placed Students: ${reportData.totals.placedStudents}`
                ]
            },
            {
                heading: 'Placement Drives Summary',
                table: {
                    columns: ['Company', 'Role', 'Tier', 'Apps', 'Offers', 'Accepted', 'Package'],
                    rows: reportData.drives.slice(0, 40).map((d) => [
                        d.company_name, d.role_title, d.drive_tier || '—',
                        String(d.applications || 0), String(d.offers_extended || 0),
                        String(d.offers_accepted || 0), formatInrLpa(d.package_lpa)
                    ])
                }
            },
            {
                heading: 'Department-wise Placement Summary',
                table: {
                    columns: ['Department', 'Enrolled', 'Eligible', 'Placed', 'Avg CTC', 'Max CTC'],
                    rows: reportData.departments.map((d) => [
                        d.branch, String(d.total_students), String(d.eligible_students),
                        String(d.placed_students), formatInrLpa(d.avg_ctc_lpa), formatInrLpa(d.max_ctc_lpa)
                    ])
                }
            }
        ]
    });
}

export function renderNaacNbaPdf(reportData) {
    return buildPdfReport({
        title: reportData.title,
        subtitle: reportData.subtitle,
        generatedAt: reportData.generatedAt,
        metadata: [
            { label: 'Source Period', value: reportData.sourcePeriod },
            { label: 'Placement Rate', value: reportData.placementRatePct != null ? `${reportData.placementRatePct}%` : 'Insufficient data' },
            { label: 'Eligible Students', value: String(reportData.totals.eligibleStudents) },
            { label: 'Placed Students', value: String(reportData.totals.placedStudents) }
        ],
        sections: [
            { heading: 'Calculation Methodology', bullets: reportData.methodology },
            {
                heading: 'Department-level Placement Outcomes',
                table: {
                    columns: ['Department', 'Enrolled', 'Eligible', 'Placed', 'Avg CTC', 'Max CTC'],
                    rows: reportData.departments.map((d) => [
                        d.branch, String(d.total_students), String(d.eligible_students),
                        String(d.placed_students), formatInrLpa(d.avg_ctc_lpa), formatInrLpa(d.max_ctc_lpa)
                    ])
                }
            },
            {
                heading: 'Cohort Year Comparison',
                table: {
                    columns: ['Cohort Year', 'Enrolled', 'Eligible', 'Placed', 'Accepted Offers', 'Avg CTC'],
                    rows: reportData.yearComparisons.map((y) => [
                        y.cohort_year, String(y.enrolled), String(y.eligible),
                        String(y.placed), String(y.accepted_offers), formatInrLpa(y.avg_ctc_lpa)
                    ])
                }
            },
            { heading: 'Accreditation Notice', bullets: [reportData.disclaimer] }
        ]
    });
}
