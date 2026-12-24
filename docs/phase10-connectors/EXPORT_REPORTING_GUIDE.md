# Export & NAAC/NBA Reporting Guide — Module 6

## 1. Placement Outcomes Report Calculations

Source tables (strictly scoped to `college_user_id = req.user.userId`):
- `placement_drives`
- `placement_drive_registrations`
- `placement_offers`
- `college_enrollments` (`status = 'approved'`)
- `student_profiles` (`branch`, `cohort_year`, `placement_eligible`)

Metrics computed:
- `totalDrives`, `participatingCompanies` (distinct `company_name`)
- `totalApplications`, `totalShortlisted`, `totalInInterviews` (`oa`, `technical`, `hr`)
- `offersExtended`, `offersAccepted`, `pposAccepted` (`is_ppo = TRUE AND status = 'accepted'`)
- `eligibleStudents`, `placedStudents` (distinct students holding an accepted offer)
- `avgAcceptedPackageLpa` & `maxAcceptedPackageLpa` (accepted offers with non-null CTC only; missing values excluded, never zero-filled)

No student emails, phone numbers, passwords, or private notes are emitted.

## 2. NAAC/NBA Accreditation Summary Methodology

- **Placement rate (%)** = `(Placed Students / Eligible Students) * 100` (`null` when `eligibleStudents = 0`).
- Includes generation timestamp, source period, department-level outcome table, cohort-year comparison table, and supporting record counts (`drivesAnalyzed`, `companiesCount`, `offersAcceptedCount`).
- **Important disclaimer:** Automated NAAC/NBA exports are supporting summaries derived strictly from SkillBridge AI PostgreSQL records. They are **not** officially approved by NAAC or NBA and must be verified against institution-specific templates and official academic records before accreditation submission.

## 3. Export Security Controls

- Role-guarded (`requireRole('college')`) and strictly college-isolated.
- CSV exports reuse `exportBuilders.js` (`buildCsvBuffer`), adding UTF-8 BOM, RFC 4180 quoting, and spreadsheet formula-injection neutralization (prefixing leading `=`, `+`, `-`, `@`, `\t`, `\r`, or whitespace-prefixed operators with `'`).
- Responses set `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- Every CSV and PDF export writes an `EXPORT` entry to `audit_log`.
