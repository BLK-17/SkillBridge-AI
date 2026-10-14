import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, query, closeDatabase } from './services/db.js';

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
    '011_project_reviews.sql'
];

export async function initDatabase() {
    console.log('🔄 Checking database connection and initializing schema...');
    const sqlDir = path.join(__dirname, 'sql');

    for (const file of SQL_FILES) {
        const filePath = path.join(sqlDir, file);
        if (!fs.existsSync(filePath)) {
            console.warn(`⚠️ Warning: SQL file not found: ${filePath}`);
            continue;
        }

        console.log(`📄 Executing ${file}...`);
        const sql = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
        try {
            await pool.query(sql);
            console.log(`✅ Successfully executed ${file}`);
        } catch (error) {
            console.error(`❌ Error executing ${file}:`, error.message);
            // Continue executing other non-conflicting scripts if possible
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
