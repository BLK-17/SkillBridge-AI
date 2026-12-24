import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, closeDatabase } from './services/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SQL_FILES = [
    'schema.sql',
    '002_lmi_foundation.sql',
    '003_lmi_seed_data.sql',
    '004_lmi_demand_data.sql',
    '005_college_curriculum.sql',
    '006_demo_users.sql',
    '008_governance.sql',
    '009_mock_interviews.sql',
    '010_project_progress.sql',
    '011_project_reviews.sql',
    '012_talent_visibility.sql',
    '013_roadmap_completion.sql',
    '014_roadmap_activity.sql',
    '015_interview_report.sql',
    '016_security_coordination.sql',
    '017_college_enrollment.sql',
    '018_college_verification_events.sql',
    '019_interview_voice_evaluation.sql',
    '020_ai_engine_telemetry.sql',
    '021_performance_indexes.sql',
    '022_student_goals_recommendations.sql',
    '023_resume_platform.sql',
    '024_coding_platform.sql',
    '025_jobs_github_portfolio.sql',
    '026_college_drives_industry_analytics.sql',
    '027_certificates_gamification.sql',
    '028_admin_notifications_support.sql',
    '029_coding_judge_and_test_suites.sql',
    '030_coding_v4_async_suites.sql',
    '031_coding_v5_hub_bookmarks_drafts.sql',
    '032_coding_v6_durable_queue_private_eval.sql',
    '033_roles_and_academic_profiles.sql',
    '034_audit_and_background_jobs_foundation.sql',
    '035_remediation_tasks.sql',
    '036_placement_drives_stages_and_offers.sql',
    '037_mock_interview_rubric_extensions.sql',
    '038_evidence_packets_and_github_telemetry.sql',
    '039_faculty_annotations_and_office_hours.sql',
    '040_cohort_drift_and_webhooks.sql',
    '041_placement_drive_offer_tracker.sql',
    '042_mock_interview_rubric_and_remediation.sql',
    '043_evidence_packets_shortlists_and_consent.sql',
    '044_faculty_reviews_annotations_and_office_hours.sql',
    '045_cohort_readiness_and_drift_intelligence.sql',
    '046_webhooks_exports_and_ical_connectors.sql',
    '047_audit_compliance_and_retention.sql',
    '048_async_jobs_dlq_and_worker_ops.sql'
];

export async function initDatabase(database = pool, environment = process.env.NODE_ENV) {
    console.log('🔄 Checking database connection and initializing schema...');
    const sqlDir = path.join(__dirname, 'sql');

    const client = await database.connect();
    try {
    await client.query('SELECT pg_advisory_lock(834725109)');
    await client.query('CREATE TABLE IF NOT EXISTS skillbridge_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    for (const file of SQL_FILES) {
        const filePath = path.join(sqlDir, file);
        if (!fs.existsSync(filePath)) throw new Error(`Required SQL file is missing: ${file}`);
        if (['004_lmi_demand_data.sql', '006_demo_users.sql'].includes(file) && environment === 'production') continue;
        if ((await client.query('SELECT name FROM skillbridge_migrations WHERE name=$1', [file])).rows.length) continue;

        console.log(`📄 Executing ${file}...`);
        const sql = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
        try {
            await client.query('BEGIN');
            // Older deployments seeded market examples without a migration ledger.
            // Baseline those samples rather than duplicating their job postings.
            const seeded = file === '004_lmi_demand_data.sql'
                ? await client.query("SELECT 1 FROM job_postings WHERE source='industry_demo' LIMIT 1") : { rows: [] };
            if (!seeded.rows.length) await client.query(sql);
            await client.query('INSERT INTO skillbridge_migrations(name) VALUES($1)', [file]);
            await client.query('COMMIT');
            console.log(`✅ Successfully executed ${file}`);
        } catch (error) {
            await client.query('ROLLBACK');
            console.error(`❌ Error executing ${file}:`, error.message);
            throw error;
        }
    }
    } finally {
        try { await client.query('SELECT pg_advisory_unlock(834725109)'); }
        finally { client.release(); }
    }

    if (database === pool) {
        try {
            const { ensureCodingSeeded } = await import('./services/coding/codingService.js');
            await ensureCodingSeeded((text, params) => database.query(text, params));
        } catch (seedErr) {
            console.warn('Warning: canonical coding bank seed deferred:', seedErr.message);
        }
    }

    console.log('🎉 Database initialization complete!');
}

// If run directly (e.g. `npm run db:init` or `node src/initDb.js`)
if (process.argv[1] && process.argv[1].endsWith('initDb.js')) {
    initDatabase()
        .then(async () => {
            await closeDatabase();
            process.exit(0);
        })
        .catch(async (err) => {
            console.error('Fatal database initialization failure:', err);
            await closeDatabase();
            process.exit(1);
        });
}
