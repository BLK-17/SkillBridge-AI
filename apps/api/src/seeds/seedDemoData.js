import '../config/env.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool, closeDatabase } from '../services/db.js';
import {
    buildCandidateEvidenceProfile,
    computeManifestDigest,
    generateShareToken,
    hashShareToken
} from '../services/evidencePacketService.js';
import {
    encryptWebhookSecret,
    generateWebhookSecret,
    hashWebhookSecret
} from '../services/webhooks/webhookSecurity.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../../');
const CREDENTIALS_FILE = path.join(REPO_ROOT, '.local-runtime', 'demo-credentials.txt');

const APPROVED_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', 'postgres']);
const APPROVED_DB_NAMES = new Set(['skillbridge', 'skillbridge_dev', 'skillbridge_demo', 'skillbridge_test']);
const BCRYPT_ROUNDS = 12;

function demoUuid(namespaceTag) {
    const hash = crypto.createHash('sha256').update(`skillbridge-demo-v1:${namespaceTag}`).digest('hex');
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function generateDemoPassword() {
    return `${crypto.randomBytes(15).toString('base64url')}!9aA`;
}

function resolveTargetDbConfig(env = process.env) {
    if (env.DATABASE_URL) {
        try {
            const u = new URL(env.DATABASE_URL);
            return {
                host: u.hostname.toLowerCase(),
                database: u.pathname.replace(/^\//, '').toLowerCase()
            };
        } catch {
            return { host: 'invalid', database: 'invalid' };
        }
    }
    return {
        host: String(env.DB_HOST || '127.0.0.1').trim().toLowerCase(),
        database: String(env.DB_NAME || 'skillbridge').trim().toLowerCase()
    };
}

export function assertSafeDemoSeedEnvironment(env = process.env) {
    if (String(env.NODE_ENV || '').toLowerCase() === 'production') {
        throw new Error('REFUSED: Demo seeding is strictly forbidden when NODE_ENV=production.');
    }
    if (String(env.DEMO_SEED_ENABLED || '').toLowerCase() !== 'true') {
        throw new Error('REFUSED: Set DEMO_SEED_ENABLED=true explicitly to run demo seeding.');
    }
    const target = resolveTargetDbConfig(env);
    if (!APPROVED_HOSTS.has(target.host)) {
        throw new Error(`REFUSED: Host "${target.host}" is not an approved local development/demo host.`);
    }
    if (!APPROVED_DB_NAMES.has(target.database)) {
        throw new Error(`REFUSED: Database "${target.database}" is not an approved local development/demo database.`);
    }
    return target;
}

const DEMO_USERS = [
    // 10 Students
    { key: 'student01', role: 'student', name: 'Aarav Kulkarni (Demo)', email: 'student01.demo@demo.skillbridge.local', branch: 'Computer Engineering', year: 2026, semester: 8, cgpa: 9.1, backlogs: 0, reg: 'DEMO-SIT-2026-001', targetRole: 'Full Stack Developer', visible: true, consent: true, placed: false, resumeAts: 86 },
    { key: 'student02', role: 'student', name: 'Ananya Deshmukh (Demo)', email: 'student02.demo@demo.skillbridge.local', branch: 'Information Technology', year: 2026, semester: 8, cgpa: 8.7, backlogs: 0, reg: 'DEMO-SIT-2026-002', targetRole: 'Frontend Developer', visible: true, consent: true, placed: false, resumeAts: 84 },
    { key: 'student03', role: 'student', name: 'Rohan Patil (Demo)', email: 'student03.demo@demo.skillbridge.local', branch: 'Computer Engineering', year: 2026, semester: 8, cgpa: 8.3, backlogs: 0, reg: 'DEMO-SIT-2026-003', targetRole: 'Backend Developer', visible: true, consent: true, placed: false, resumeAts: 78 },
    { key: 'student04', role: 'student', name: 'Priya Nair (Demo)', email: 'student04.demo@demo.skillbridge.local', branch: 'AI & Data Science', year: 2026, semester: 8, cgpa: 8.9, backlogs: 0, reg: 'DEMO-SIT-2026-004', targetRole: 'Machine Learning Engineer', visible: true, consent: true, placed: false, resumeAts: 88 },
    { key: 'student05', role: 'student', name: 'Siddharth Joshi (Demo)', email: 'student05.demo@demo.skillbridge.local', branch: 'Computer Engineering', year: 2026, semester: 8, cgpa: 7.6, backlogs: 0, reg: 'DEMO-SIT-2026-005', targetRole: 'Full Stack Developer', visible: true, consent: true, placed: false, resumeAts: 71 },
    { key: 'student06', role: 'student', name: 'Meera Iyer (Demo)', email: 'student06.demo@demo.skillbridge.local', branch: 'Electronics & Telecom', year: 2026, semester: 8, cgpa: 7.4, backlogs: 0, reg: 'DEMO-SIT-2026-006', targetRole: 'Software Developer', visible: true, consent: true, placed: false, resumeAts: 69 },
    { key: 'student07', role: 'student', name: 'Vikram Sawant (Demo)', email: 'student07.demo@demo.skillbridge.local', branch: 'Information Technology', year: 2026, semester: 8, cgpa: 6.8, backlogs: 1, reg: 'DEMO-SIT-2026-007', targetRole: 'Frontend Developer', visible: false, consent: false, placed: false, resumeAts: 62 },
    { key: 'student08', role: 'student', name: 'Sneha More (Demo)', email: 'student08.demo@demo.skillbridge.local', branch: 'AI & Data Science', year: 2027, semester: 6, cgpa: 8.1, backlogs: 0, reg: 'DEMO-SIT-2027-008', targetRole: 'Data Scientist', visible: true, consent: true, placed: false, resumeAts: 75 },
    { key: 'student09', role: 'student', name: 'Arjun Shinde (Demo)', email: 'student09.demo@demo.skillbridge.local', branch: 'Computer Engineering', year: 2026, semester: 8, cgpa: 7.9, backlogs: 0, reg: 'DEMO-SIT-2026-009', targetRole: 'Backend Developer', visible: true, consent: true, placed: false, resumeAts: 73 },
    { key: 'student10', role: 'student', name: 'Kavya Menon (Demo)', email: 'student10.demo@demo.skillbridge.local', branch: 'Information Technology', year: 2026, semester: 8, cgpa: 9.3, backlogs: 0, reg: 'DEMO-SIT-2026-010', targetRole: 'Backend Developer', visible: true, consent: true, placed: true, resumeAts: 91 },
    // 2 Faculty
    { key: 'faculty01', role: 'faculty', name: 'Dr. Rajeshwari Gokhale (Demo)', email: 'faculty01.demo@demo.skillbridge.local', department: 'Computer Engineering', designation: 'Professor', employeeCode: 'DEMO-FAC-001', specialization: 'Distributed Systems & Backend', officeLocation: 'Block B - Room 304 (Demo)' },
    { key: 'faculty02', role: 'faculty', name: 'Prof. Nikhil Bhosale (Demo)', email: 'faculty02.demo@demo.skillbridge.local', department: 'AI & Data Science', designation: 'Assistant Professor', employeeCode: 'DEMO-FAC-002', specialization: 'Applied ML & Cloud Engineering', officeLocation: 'Block C - Room 210 (Demo)' },
    // 1 College Admin / TPO
    { key: 'tpo', role: 'college', name: 'Dr. Sunita Pawar (Demo TPO)', email: 'tpo.demo@demo.skillbridge.local', institutionName: 'Sahyadri Institute of Technology (DEMO)', institutionCode: 'DEMO-SIT-001', department: 'Training & Placement Cell', designation: 'Head of Placements' },
    // 2 Industry Recruiters
    { key: 'recruiter01', role: 'industry', name: 'Devika Rao (Demo Recruiter)', email: 'recruiter01.demo@demo.skillbridge.local', companyName: 'CloudNova Systems (DEMO)', industry: 'Cloud & SaaS Software', designation: 'Senior Talent Lead', companySize: '500-1000' },
    { key: 'recruiter02', role: 'industry', name: 'Karan Malhotra (Demo Recruiter)', email: 'recruiter02.demo@demo.skillbridge.local', companyName: 'FinPulse Labs (DEMO)', industry: 'FinTech Engineering', designation: 'Campus Hiring Lead', companySize: '200-500' },
    // 1 System Admin (provisioned directly via admin script, never public registration)
    { key: 'admin', role: 'admin', name: 'SkillBridge Demo Admin', email: 'admin.demo@demo.skillbridge.local' }
];

const STUDENT_SKILL_MATRIX = {
    student01: { JavaScript: [88, 'server_verified'], React: [86, 'server_verified'], 'Node.js': [85, 'server_verified'], Express: [82, 'server_verified'], PostgreSQL: [80, 'server_verified'], DSA: [84, 'server_verified'], Docker: [58, 'self_reported'], AWS: [45, 'self_reported'], 'System Design': [68, 'self_reported'] },
    student02: { JavaScript: [90, 'server_verified'], React: [92, 'server_verified'], HTML: [94, 'server_verified'], CSS: [90, 'server_verified'], TypeScript: [80, 'server_verified'], 'Node.js': [65, 'self_reported'], DSA: [70, 'server_verified'], Docker: [40, 'self_reported'] },
    student03: { Java: [84, 'server_verified'], 'Node.js': [78, 'server_verified'], Express: [75, 'server_verified'], PostgreSQL: [82, 'server_verified'], MongoDB: [74, 'self_reported'], DSA: [76, 'server_verified'], Docker: [62, 'server_verified'], AWS: [52, 'self_reported'] },
    student04: { Python: [92, 'server_verified'], 'Machine Learning': [86, 'server_verified'], Pandas: [88, 'server_verified'], NumPy: [86, 'server_verified'], PostgreSQL: [72, 'server_verified'], DSA: [78, 'server_verified'], Docker: [70, 'server_verified'], AWS: [64, 'self_reported'] },
    student05: { JavaScript: [72, 'server_verified'], React: [68, 'server_verified'], 'Node.js': [62, 'self_reported'], MongoDB: [65, 'self_reported'], Express: [60, 'self_reported'], DSA: [52, 'self_reported'], Docker: [35, 'self_reported'] },
    student06: { Java: [70, 'server_verified'], Python: [68, 'self_reported'], SQL: [74, 'server_verified'], JavaScript: [64, 'self_reported'], DSA: [58, 'self_reported'], Docker: [30, 'self_reported'] },
    student07: { HTML: [75, 'self_reported'], CSS: [72, 'self_reported'], JavaScript: [55, 'self_reported'], React: [48, 'self_reported'], DSA: [42, 'self_reported'] },
    student08: { Python: [82, 'server_verified'], 'Data Analysis': [80, 'server_verified'], SQL: [78, 'server_verified'], Pandas: [76, 'server_verified'], 'Machine Learning': [64, 'self_reported'], Docker: [42, 'self_reported'] },
    student09: { Java: [78, 'server_verified'], PostgreSQL: [74, 'server_verified'], 'Node.js': [70, 'self_reported'], Express: [68, 'self_reported'], 'REST API': [76, 'server_verified'], DSA: [66, 'self_reported'], Docker: [48, 'self_reported'] },
    student10: { Java: [91, 'server_verified'], Python: [86, 'server_verified'], 'Node.js': [89, 'server_verified'], PostgreSQL: [90, 'server_verified'], DSA: [92, 'server_verified'], Docker: [82, 'server_verified'], AWS: [78, 'server_verified'], 'System Design': [84, 'server_verified'] }
};

function writeCredentialsFile(entries, existingPasscode) {
    fs.mkdirSync(path.dirname(CREDENTIALS_FILE), { recursive: true });
    const lines = [
        '# SkillBridge AI — Local Demo Credentials (DO NOT COMMIT OR DEPLOY)',
        `# Generated: ${new Date().toISOString()}`,
        '# Database: local development/demo only',
        '# Format: role | email | password | display name',
        ''
    ];
    for (const e of entries) {
        lines.push(`${e.role.padEnd(10)} | ${e.email.padEnd(40)} | ${e.password} | ${e.name}`);
    }
    if (existingPasscode) {
        lines.push('');
        lines.push(`# Sample Evidence Packet Passcode (for demo share links): ${existingPasscode}`);
    }
    fs.writeFileSync(CREDENTIALS_FILE, `${lines.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 });
}

function readExistingCredentials() {
    const map = new Map();
    let passcode = null;
    if (!fs.existsSync(CREDENTIALS_FILE)) return { map, passcode };
    const lines = fs.readFileSync(CREDENTIALS_FILE, 'utf8').split(/\r?\n/);
    for (const line of lines) {
        if (line.startsWith('# Sample Evidence Packet Passcode')) {
            const idx = line.lastIndexOf(': ');
            if (idx > -1) passcode = line.slice(idx + 2).trim();
            continue;
        }
        if (!line.trim() || line.startsWith('#')) continue;
        const parts = line.split('|').map((p) => p.trim());
        if (parts.length >= 3) {
            map.set(parts[1].toLowerCase(), parts[2]);
        }
    }
    return { map, passcode };
}

export async function seedDemoData() {
    const target = assertSafeDemoSeedEnvironment(process.env);
    console.log(`[DEMO SEED] Target verified safe: host=${target.host}, database=${target.database}`);

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // 1. Ensure requested taxonomy skills exist (reuse all existing canonical skills)
        for (const extra of [
            ['Express', 'Web Development'],
            ['DSA', 'Computer Science Fundamentals'],
            ['System Design', 'Software Architecture']
        ]) {
            await client.query(
                `INSERT INTO skills (name, category) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`,
                extra
            );
        }
        const skillRows = (await client.query('SELECT id, name FROM skills')).rows;
        const skillByName = new Map(skillRows.map((s) => [s.name, s.id]));
        const roleRows = (await client.query('SELECT id, name FROM job_roles')).rows;
        const roleByName = new Map(roleRows.map((r) => [r.name, r.id]));
        const districtRow = (await client.query("SELECT id FROM districts WHERE name='Pune' LIMIT 1")).rows[0]
            || (await client.query('SELECT id FROM districts LIMIT 1')).rows[0];
        const codingProblems = (await client.query('SELECT id, slug, title FROM coding_problems ORDER BY problem_order LIMIT 5')).rows;

        // 2. Provision 16 demo users idempotently via bcryptjs (never overwriting existing passwords)
        const existingCreds = readExistingCredentials();
        const credentialEntries = [];
        const usersByKey = new Map();
        let createdUsersCount = 0;

        for (const spec of DEMO_USERS) {
            const existing = await client.query('SELECT id, email, role, name FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1', [spec.email]);
            let userId;
            let plainPassword = existingCreds.map.get(spec.email.toLowerCase()) || null;

            if (existing.rows.length) {
                userId = existing.rows[0].id;
                if (!plainPassword) plainPassword = '(preserved-existing-password)';
            } else {
                plainPassword = generateDemoPassword();
                const hash = await bcrypt.hash(plainPassword, BCRYPT_ROUNDS);
                const ins = await client.query(
                    `INSERT INTO users (id, name, email, password_hash, role, is_active)
                     VALUES ($1, $2, $3, $4, $5, TRUE)
                     RETURNING id`,
                    [demoUuid(`user:${spec.key}`), spec.name, spec.email, hash, spec.role]
                );
                userId = ins.rows[0].id;
                createdUsersCount += 1;
            }
            usersByKey.set(spec.key, { ...spec, id: userId });
            credentialEntries.push({ role: spec.role, email: spec.email, password: plainPassword, name: spec.name });
        }

        const tpo = usersByKey.get('tpo');
        const fac1 = usersByKey.get('faculty01');
        const fac2 = usersByKey.get('faculty02');
        const rec1 = usersByKey.get('recruiter01');
        const rec2 = usersByKey.get('recruiter02');
        const adminUser = usersByKey.get('admin');
        const students = DEMO_USERS.filter((u) => u.role === 'student').map((u) => usersByKey.get(u.key));

        // 3. College, TPO, Faculty & Industry profiles
        await client.query(
            `INSERT INTO college_profiles (user_id, institution_name, institution_code, department, designation)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (user_id) DO NOTHING`,
            [tpo.id, tpo.institutionName, tpo.institutionCode, tpo.department, tpo.designation]
        );
        await client.query(
            `INSERT INTO college_verifications (college_id, verified_by, verification_reference)
             VALUES ($1, 'demo-seed-admin', 'DEMO-SIT-VER-001')
             ON CONFLICT (college_id) DO NOTHING`,
            [tpo.id]
        );
        await client.query(
            `INSERT INTO college_placement_policies (college_user_id, block_on_tier1_accept, block_on_dream_accept, allow_dream_upgrade_after_tier1, allow_ppo_block)
             VALUES ($1, TRUE, TRUE, TRUE, TRUE)
             ON CONFLICT (college_user_id) DO NOTHING`,
            [tpo.id]
        );
        for (const fac of [fac1, fac2]) {
            await client.query(
                `INSERT INTO faculty_profiles (user_id, college_user_id, department, designation, employee_code, specialization, office_location)
                 VALUES ($1, $2, $3, $4, $5, $6, $7)
                 ON CONFLICT (user_id) DO NOTHING`,
                [fac.id, tpo.id, fac.department, fac.designation, fac.employeeCode, fac.specialization, fac.officeLocation]
            );
        }
        for (const rec of [rec1, rec2]) {
            await client.query(
                `INSERT INTO industry_profiles (user_id, company_name, industry, designation, company_size)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (user_id) DO NOTHING`,
                [rec.id, rec.companyName, rec.industry, rec.designation, rec.companySize]
            );
        }

        // College courses & skill mappings
        const demoCourses = [
            { key: 'c1', name: 'Full-Stack Web Engineering (DEMO)', desc: 'React, Node.js, Express, REST APIs and PostgreSQL.', skills: [['React', 0.85], ['Node.js', 0.80], ['Express', 0.75], ['PostgreSQL', 0.70]] },
            { key: 'c2', name: 'Data Structures & Algorithms Lab (DEMO)', desc: 'Core interview problem solving and complexity analysis.', skills: [['DSA', 0.85], ['Java', 0.75], ['Python', 0.65]] },
            { key: 'c3', name: 'Cloud & Containerization Elective (DEMO)', desc: 'Introductory Docker and AWS deployment practices.', skills: [['Docker', 0.45], ['AWS', 0.40]] },
            { key: 'c4', name: 'Applied Machine Learning (DEMO)', desc: 'Supervised ML, NumPy, Pandas, and deployment fundamentals.', skills: [['Python', 0.85], ['Machine Learning', 0.80], ['Pandas', 0.75]] }
        ];
        for (const c of demoCourses) {
            const cId = demoUuid(`course:${c.key}`);
            await client.query(
                `INSERT INTO college_courses (id, college_user_id, name, description)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (id) DO NOTHING`,
                [cId, tpo.id, c.name, c.desc]
            );
            for (const [sName, weight] of c.skills) {
                const sId = skillByName.get(sName);
                if (!sId) continue;
                await client.query(
                    `INSERT INTO course_skill_mappings (id, course_id, skill_id, coverage_weight, source)
                     VALUES ($1, $2, $3, $4, 'demo_curriculum')
                     ON CONFLICT (id) DO NOTHING`,
                    [demoUuid(`csm:${c.key}:${sName}`), cId, sId, weight]
                );
            }
        }

        // 4. Student profiles, enrollments, faculty assignments, skills, assessments, projects, roadmaps, resumes, certificates
        const resumeIdByKey = new Map();
        const roadmapNodeIdByKey = new Map();

        for (let i = 0; i < students.length; i++) {
            const s = students[i];
            await client.query(
                `INSERT INTO student_profiles
                    (user_id, degree, branch, academic_year, semester, graduation_date,
                     current_situation, target_role, hours_per_week, target_timeline_weeks,
                     talent_visible, cgpa, active_backlogs, cohort_year, enrollment_number,
                     tier1_placed, placement_eligible)
                 VALUES ($1, 'B.E.', $2, $3, $4, $5::date,
                         'Final Year Placement Prep (DEMO)', $6, 18, 12,
                         $7, $8, $9, $10, $11, $12, $13)
                 ON CONFLICT (user_id) DO NOTHING`,
                [
                    s.id,
                    s.branch,
                    s.year === 2027 ? 'Third Year' : 'Final Year',
                    s.semester,
                    `${s.year}-06-15`,
                    s.targetRole,
                    s.visible,
                    s.cgpa,
                    s.backlogs,
                    s.year,
                    s.reg,
                    s.placed,
                    s.backlogs === 0
                ]
            );

            // Approved enrollment
            const invId = demoUuid(`invite:${s.key}`);
            const tokHash = crypto.createHash('sha256').update(`demo-invite-token:${s.key}`).digest('hex');
            await client.query(
                `INSERT INTO college_enrollment_invitations (id, college_id, invited_email, token_hash, expires_at, used_at)
                 VALUES ($1, $2, $3, $4, NOW() + INTERVAL '365 days', NOW())
                 ON CONFLICT (id) DO NOTHING`,
                [invId, tpo.id, s.email, tokHash]
            );
            const hasEnr = await client.query('SELECT id FROM college_enrollments WHERE student_id=$1 LIMIT 1', [s.id]);
            if (!hasEnr.rows.length) {
                await client.query(
                    `INSERT INTO college_enrollments (id, student_id, college_id, invitation_id, status, sharing_consent)
                     VALUES ($1, $2, $3, $4, 'approved', $5)
                     ON CONFLICT (id) DO NOTHING`,
                    [demoUuid(`enroll:${s.key}`), s.id, tpo.id, invId, s.consent]
                );
            }

            // Faculty-student assignments (students 1–5 → fac1, 6–10 → fac2)
            const primaryFac = i < 5 ? fac1 : fac2;
            await client.query(
                `INSERT INTO faculty_student_assignments (id, faculty_id, student_id, college_user_id, is_active)
                 VALUES ($1, $2, $3, $4, TRUE)
                 ON CONFLICT (faculty_id, student_id) DO NOTHING`,
                [demoUuid(`fsa:${primaryFac.key}:${s.key}`), primaryFac.id, s.id, tpo.id]
            );

            // Skills & assessments
            const skillMap = STUDENT_SKILL_MATRIX[s.key] || {};
            for (const [sName, [level, src]] of Object.entries(skillMap)) {
                const sId = skillByName.get(sName);
                if (!sId) continue;
                await client.query(
                    `INSERT INTO user_skills (id, user_id, skill_id, current_level, target_level, source, confidence)
                     VALUES ($1, $2, $3, $4, 85, $5, $6)
                     ON CONFLICT (id) DO NOTHING`,
                    [demoUuid(`usk:${s.key}:${sName}`), s.id, sId, level, src, src === 'server_verified' ? level : Math.max(25, level - 15)]
                );
                await client.query(
                    `INSERT INTO assessments (id, user_id, name, score, max_score, skill_id, metadata, completed_at, verification_level, verified_by_service, verified_at)
                     VALUES ($1, $2, $3, $4, 100, $5, $6::jsonb, NOW() - make_interval(days => $7::int), $8::text, $9, CASE WHEN $8::text='server_verified' THEN NOW() - make_interval(days => $7::int) ELSE NULL END)
                     ON CONFLICT (id) DO NOTHING`,
                    [
                        demoUuid(`asmt:${s.key}:${sName}`),
                        s.id,
                        `${sName} Diagnostic Check (DEMO)`,
                        level,
                        sId,
                        JSON.stringify({ demo: true, syntheticSample: true, source: src }),
                        10 + i * 2,
                        src === 'server_verified' ? 'server_verified' : 'self_reported',
                        src === 'server_verified' ? 'demo_seed_assessment' : null
                    ]
                );
            }

            // Simulated project & GitHub portfolio evidence (NEVER claiming external verification!)
            await client.query(
                `INSERT INTO student_project_progress (student_id, project_id, tasks, repository_url, submitted_at, revision, pilot_consent)
                 VALUES ($1, $2, $3::jsonb, $4, NOW() - INTERVAL '14 days', 2, $5)
                 ON CONFLICT (student_id, project_id) DO NOTHING`,
                [
                    s.id,
                    'campus-placement-portal-demo',
                    JSON.stringify([{ id: 'schema', done: true }, { id: 'api', done: true }, { id: 'tests', done: i < 6 }]),
                    `https://example.invalid/demo/${s.key}/campus-portal-sample`,
                    s.consent
                ]
            );
            if (i < 6) {
                await client.query(
                    `INSERT INTO github_connections
                        (id, user_id, github_username, profile_url, bio, followers, public_repos, portfolio_slug,
                         imported_repos, project_analysis, commit_telemetry, commits_90d, active_weeks_90d,
                         integrity_score, oauth_authorized, verification_source)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb, 0, 0, NULL, FALSE, 'simulated_demo')
                     ON CONFLICT (id) DO NOTHING`,
                    [
                        demoUuid(`gh:${s.key}`),
                        s.id,
                        `demo-${s.key}`,
                        `https://example.invalid/demo-${s.key}`,
                        'DEMO synthetic portfolio placeholder — not connected to external GitHub.',
                        0,
                        2,
                        `demo-portfolio-${s.key}`,
                        JSON.stringify([
                            { name: 'campus-api-demo', description: 'Simulated Express + PostgreSQL API sample (DEMO)', language: i % 2 === 0 ? 'JavaScript' : 'Python', url: `https://example.invalid/demo-${s.key}/campus-api-demo`, demo: true },
                            { name: 'dsa-practice-demo', description: 'Simulated problem-solving notes repository (DEMO)', language: 'JavaScript', url: `https://example.invalid/demo-${s.key}/dsa-practice-demo`, demo: true }
                        ]),
                        JSON.stringify({ demo: true, note: 'Simulated project metadata; no external GitHub ownership or commit verification claimed.' }),
                        JSON.stringify({ demo: true, externallyVerified: false })
                    ]
                );
            }

            // Roadmaps & Nodes
            const rmId = demoUuid(`rm:${s.key}`);
            await client.query(
                `INSERT INTO roadmaps (id, user_id, version, status, source, target_role, ai_reasoning, optimization_summary)
                 VALUES ($1, $2, 1, 'active', 'system', $3, 'DEMO roadmap tailored to synthetic student profile.', 'Focus on Docker, System Design, and DSA.')
                 ON CONFLICT (id) DO NOTHING`,
                [rmId, s.id, s.targetRole]
            );
            const nodeDefs = [
                { nk: 'dsa', title: 'Core DSA Patterns (DEMO)', skill: 'DSA', status: i < 5 ? 'completed' : 'in-progress', prog: i < 5 ? 100 : 55, prio: 'high' },
                { nk: 'docker', title: 'Docker Containerization (DEMO)', skill: 'Docker', status: i === 9 ? 'completed' : 'available', prog: i === 9 ? 100 : 25, prio: 'high' },
                { nk: 'sysdesign', title: 'System Design Foundations (DEMO)', skill: 'System Design', status: i < 3 ? 'in-progress' : 'locked', prog: i < 3 ? 45 : 0, prio: 'medium' }
            ];
            for (let nIdx = 0; nIdx < nodeDefs.length; nIdx++) {
                const nd = nodeDefs[nIdx];
                const nodeId = demoUuid(`rmn:${s.key}:${nd.nk}`);
                if (nIdx === 1) roadmapNodeIdByKey.set(s.key, nodeId);
                await client.query(
                    `INSERT INTO roadmap_nodes (id, roadmap_id, skill_id, title, node_type, category, status, progress, priority, estimated_hours, position_x, position_y, metadata)
                     VALUES ($1, $2, $3, $4, 'skill', 'Technical', $5, $6, $7, 12, $8, 120, $9::jsonb)
                     ON CONFLICT (id) DO NOTHING`,
                    [nodeId, rmId, skillByName.get(nd.skill) || null, nd.title, nd.status, nd.prog, nd.prio, nIdx * 240, JSON.stringify({ demo: true })]
                );
            }

            // Resumes & Versions
            const resId = demoUuid(`res:${s.key}`);
            resumeIdByKey.set(s.key, resId);
            const resumeData = {
                demo: true,
                summary: `${s.name} — synthetic ${s.branch} candidate targeting ${s.targetRole} roles (DEMO DATA).`,
                skills: Object.keys(skillMap),
                projects: [{ title: 'Campus Portal Sample (DEMO)', stack: 'React, Node.js, PostgreSQL' }]
            };
            await client.query(
                `INSERT INTO resumes (id, user_id, title, template_id, target_role, active_version, current_data, last_ats_score, last_ats_report, share_with_recruiters)
                 VALUES ($1, $2, $3, 'modern-teal', $4, 1, $5::jsonb, $6, $7::jsonb, $8)
                 ON CONFLICT (id) DO NOTHING`,
                [
                    resId, s.id, `${s.targetRole} Resume (DEMO)`, s.targetRole,
                    JSON.stringify(resumeData), s.resumeAts,
                    JSON.stringify({ demo: true, score: s.resumeAts, matchedSkills: Object.keys(skillMap).slice(0, 4), missingSkills: ['Kubernetes', 'CI/CD'] }),
                    s.consent
                ]
            );
            await client.query(
                `INSERT INTO resume_versions (id, resume_id, version_number, template_id, data, ats_score, ats_report, change_summary)
                 VALUES ($1, $2, 1, 'modern-teal', $3::jsonb, $4, $5::jsonb, 'Initial DEMO seed version')
                 ON CONFLICT (resume_id, version_number) DO NOTHING`,
                [demoUuid(`resv:${s.key}:1`), resId, JSON.stringify(resumeData), s.resumeAts, JSON.stringify({ demo: true, score: s.resumeAts })]
            );

            // Sample Certificates for top 5 students
            if (i < 5 || i === 9) {
                const topSkill = Object.keys(skillMap)[0] || 'JavaScript';
                await client.query(
                    `INSERT INTO digital_certificates (id, user_id, verification_code, title, skill_name, issuer, score, status, metadata, evidence_source, source_record_id, verification_level)
                     VALUES ($1, $2, $3, $4, $5, 'SkillBridge Demo Academy', $6, 'active', $7::jsonb, 'demo_seed', $8, 'server_verified')
                     ON CONFLICT (verification_code) DO NOTHING`,
                    [
                        demoUuid(`cert:${s.key}`),
                        s.id,
                        `DEMO-CERT-${s.key.toUpperCase()}-001`,
                        `${topSkill} Readiness Badge (DEMO)`,
                        topSkill,
                        82 + (i % 10),
                        JSON.stringify({ demo: true, syntheticSample: true }),
                        `demo-asmt-${s.key}`
                    ]
                );
            }

            // Sample Coding Arena submissions linked to real coding problems
            if (codingProblems.length && i < 6) {
                const prob = codingProblems[i % codingProblems.length];
                const subId = demoUuid(`csub:${s.key}`);
                await client.query(
                    `INSERT INTO coding_submissions (id, user_id, problem_id, language, code, status, verdict, passed_count, total_count, progress_pct, points_earned)
                     VALUES ($1, $2, $3, 'javascript', '// DEMO simulated submission\nfunction solution(){ return true; }', 'accepted', 'accepted', 5, 5, 100, 100)
                     ON CONFLICT (id) DO NOTHING`,
                    [subId, s.id, prob.id]
                );
                await client.query(
                    `INSERT INTO coding_judge_jobs (id, submission_id, user_id, problem_id, language, status, attempts, max_attempts, worker_id, last_error)
                     VALUES ($1, $2, $3, $4, 'javascript', 'completed', 1, 2, 'demo-simulated-judge:0', NULL)
                     ON CONFLICT (submission_id) DO NOTHING`,
                    [demoUuid(`cjj:${s.key}`), subId, s.id, prob.id]
                );
            }
        }

        // 5. Module 1 — Companies, 7 Placement Drives, Registrations, Stage Events, Offers, Job Postings
        const companies = [
            { key: 'cloudnova', name: 'CloudNova Systems (DEMO)', sector: 'Cloud & SaaS', email: 'campus@cloudnova.demo.local', loc: 'Pune (Hybrid)' },
            { key: 'finpulse', name: 'FinPulse Labs (DEMO)', sector: 'FinTech', email: 'hiring@finpulse.demo.local', loc: 'Bengaluru (Hybrid)' },
            { key: 'dataweave', name: 'DataWeave Analytics (DEMO)', sector: 'AI & Data', email: 'talent@dataweave.demo.local', loc: 'Mumbai' },
            { key: 'aerostack', name: 'AeroStack AI (DEMO)', sector: 'Enterprise AI', email: 'jobs@aerostack.demo.local', loc: 'Hyderabad' },
            { key: 'coregrid', name: 'CoreGrid Tech (DEMO)', sector: 'Platform Engineering', email: 'campus@coregrid.demo.local', loc: 'Pune' }
        ];
        const compIdByKey = new Map();
        for (const c of companies) {
            const cId = demoUuid(`comp:${c.key}`);
            compIdByKey.set(c.key, cId);
            await client.query(
                `INSERT INTO college_companies (id, college_user_id, company_name, industry_sector, contact_email, location, partnership_status, notes)
                 VALUES ($1, $2, $3, $4, $5, $6, 'active', 'DEMO synthetic partner company')
                 ON CONFLICT (id) DO NOTHING`,
                [cId, tpo.id, c.name, c.sector, c.email, c.loc]
            );
        }

        const driveDefs = [
            { key: 'd1', comp: 'cloudnova', role: 'Frontend Developer (DEMO)', lpa: 12.5, tier: 'tier_1', minCgpa: 7.5, maxBacklogs: 0, branches: ['Computer Engineering', 'Information Technology'], skills: ['React', 'JavaScript', 'CSS'], status: 'open', daysFromNow: 21, vacancies: 6, ppo: false },
            { key: 'd2', comp: 'finpulse', role: 'Backend Developer (DEMO)', lpa: 16.0, tier: 'tier_1', minCgpa: 8.0, maxBacklogs: 0, branches: ['Computer Engineering', 'Information Technology'], skills: ['Node.js', 'PostgreSQL', 'DSA'], status: 'open', daysFromNow: 35, vacancies: 5, ppo: true },
            { key: 'd3', comp: 'coregrid', role: 'Full-Stack Developer (DEMO)', lpa: 9.5, tier: 'tier_2', minCgpa: 7.0, maxBacklogs: 0, branches: ['Computer Engineering', 'Information Technology', 'AI & Data Science'], skills: ['JavaScript', 'React', 'Node.js'], status: 'open', daysFromNow: 18, vacancies: 8, ppo: false },
            { key: 'd4', comp: 'cloudnova', role: 'MERN Stack Developer (DEMO)', lpa: 8.5, tier: 'standard', minCgpa: 6.5, maxBacklogs: 1, branches: ['Computer Engineering', 'Information Technology', 'Electronics & Telecom'], skills: ['MongoDB', 'Express', 'React', 'Node.js'], status: 'open', daysFromNow: 28, vacancies: 10, ppo: false },
            { key: 'd5', comp: 'finpulse', role: 'Java Developer (DEMO)', lpa: 10.0, tier: 'tier_2', minCgpa: 7.2, maxBacklogs: 0, branches: ['Computer Engineering', 'Information Technology', 'Electronics & Telecom'], skills: ['Java', 'SQL', 'DSA'], status: 'planned', daysFromNow: 42, vacancies: 6, ppo: false },
            { key: 'd6', comp: 'dataweave', role: 'Python Developer (DEMO)', lpa: 11.0, tier: 'tier_2', minCgpa: 7.5, maxBacklogs: 0, branches: ['AI & Data Science', 'Computer Engineering', 'Information Technology'], skills: ['Python', 'PostgreSQL', 'Docker'], status: 'open', daysFromNow: 30, vacancies: 4, ppo: false },
            { key: 'd7', comp: 'aerostack', role: 'AI/ML Engineer (DEMO)', lpa: 22.0, tier: 'dream', minCgpa: 8.2, maxBacklogs: 0, branches: ['AI & Data Science', 'Computer Engineering'], skills: ['Python', 'Machine Learning', 'Docker'], status: 'open', daysFromNow: 40, vacancies: 3, ppo: true }
        ];
        const driveIdByKey = new Map();
        for (const d of driveDefs) {
            const dId = demoUuid(`drive:${d.key}`);
            driveIdByKey.set(d.key, dId);
            await client.query(
                `INSERT INTO placement_drives
                    (id, college_user_id, company_id, company_name, role_title, drive_date, package_lpa,
                     min_readiness, required_skills, status, min_cgpa, max_active_backlogs,
                     eligible_branches, drive_tier, is_ppo_eligible, min_skill_confidence,
                     application_deadline, job_description, location, employment_type, vacancies,
                     selection_process, allow_withdrawal_until_stage, published_at)
                 VALUES ($1, $2, $3, $4, $5, (CURRENT_DATE + $6::int), $7, 50, $8::jsonb, $9,
                         $10, $11, $12::jsonb, $13, $14, 40,
                         NOW() + make_interval(days => ($6::int - 5)), $15, 'Pune / Hybrid (DEMO)', 'full_time', $16,
                         '["Online Assessment","Technical Interview","HR Round"]'::jsonb, 'shortlisted', NOW() - INTERVAL '10 days')
                 ON CONFLICT (id) DO NOTHING`,
                [
                    dId, tpo.id, compIdByKey.get(d.comp),
                    companies.find((c) => c.key === d.comp).name,
                    d.role, d.daysFromNow, d.lpa, JSON.stringify(d.skills), d.status,
                    d.minCgpa, d.maxBacklogs, JSON.stringify(d.branches), d.tier, d.ppo,
                    `DEMO DATA — Synthetic campus placement drive for ${d.role}. Not a real external job opportunity.`,
                    d.vacancies
                ]
            );
        }

        // Registrations covering every pipeline stage (respecting CGPA/backlog/branch rules!)
        const regDefs = [
            { d: 'd2', s: 'student10', stage: 'ppo_accepted', status: 'ppo_accepted', trail: ['applied', 'shortlisted', 'oa', 'technical', 'hr', 'offer_extended', 'ppo_accepted'] },
            { d: 'd1', s: 'student01', stage: 'offer_extended', status: 'offer_extended', trail: ['applied', 'shortlisted', 'oa', 'technical', 'hr', 'offer_extended'] },
            { d: 'd7', s: 'student04', stage: 'hr', status: 'hr', trail: ['applied', 'shortlisted', 'oa', 'technical', 'hr'] },
            { d: 'd6', s: 'student04', stage: 'offer_extended', status: 'offer_extended', trail: ['applied', 'shortlisted', 'oa', 'technical', 'hr', 'offer_extended'] },
            { d: 'd1', s: 'student02', stage: 'technical', status: 'technical', trail: ['applied', 'shortlisted', 'oa', 'technical'] },
            { d: 'd3', s: 'student03', stage: 'offer_extended', status: 'offer_extended', trail: ['applied', 'shortlisted', 'oa', 'technical', 'hr', 'offer_extended'] },
            { d: 'd2', s: 'student03', stage: 'oa', status: 'oa', trail: ['applied', 'shortlisted', 'oa'] },
            { d: 'd3', s: 'student05', stage: 'shortlisted', status: 'shortlisted', trail: ['applied', 'shortlisted'] },
            { d: 'd4', s: 'student06', stage: 'applied', status: 'applied', trail: ['applied'] },
            { d: 'd4', s: 'student07', stage: 'applied', status: 'applied', trail: ['applied'] }, // d4 allows 1 backlog & 6.5 CGPA
            { d: 'd5', s: 'student09', stage: 'shortlisted', status: 'shortlisted', trail: ['applied', 'shortlisted'] },
            { d: 'd3', s: 'student09', stage: 'applied', status: 'applied', trail: ['applied'] }
        ];
        const regIdByKey = new Map();
        for (const r of regDefs) {
            const st = usersByKey.get(r.s);
            const drId = driveIdByKey.get(r.d);
            const regId = demoUuid(`reg:${r.d}:${r.s}`);
            regIdByKey.set(`${r.d}:${r.s}`, regId);
            await client.query(
                `INSERT INTO placement_drive_registrations (id, drive_id, student_id, status, current_stage, eligibility_snapshot)
                 VALUES ($1, $2, $3, $4, $5, $6::jsonb)
                 ON CONFLICT (drive_id, student_id) DO NOTHING`,
                [
                    regId, drId, st.id, r.status, r.stage,
                    JSON.stringify({ demo: true, eligible: true, cgpa: st.cgpa, activeBacklogs: st.backlogs, branch: st.branch, checkedAt: new Date().toISOString() })
                ]
            );
            const actualReg = (await client.query('SELECT id FROM placement_drive_registrations WHERE drive_id=$1 AND student_id=$2 LIMIT 1', [drId, st.id])).rows[0];
            if (actualReg) {
                for (let t = 0; t < r.trail.length; t++) {
                    const prev = t === 0 ? null : r.trail[t - 1];
                    const curr = r.trail[t];
                    await client.query(
                        `INSERT INTO placement_drive_stage_events (id, registration_id, drive_id, student_id, from_stage, to_stage, actor_id, notes, metadata)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
                         ON CONFLICT (id) DO NOTHING`,
                        [
                            demoUuid(`rse:${r.d}:${r.s}:${curr}`),
                            actualReg.id, drId, st.id, prev, curr,
                            t === 0 ? st.id : tpo.id,
                            `DEMO stage transition to ${curr}`,
                            JSON.stringify({ demo: true })
                        ]
                    );
                }
            }
        }

        // Offers respecting Tier-1 conflict rules
        const offerDefs = [
            { key: 'o1', d: 'd2', s: 'student10', type: 'ppo', lpa: 16.0, tier: 'tier_1', status: 'accepted', isPpo: true },
            { key: 'o2', d: 'd1', s: 'student01', type: 'full_time', lpa: 12.5, tier: 'tier_1', status: 'extended', isPpo: false },
            { key: 'o3', d: 'd6', s: 'student04', type: 'full_time', lpa: 11.0, tier: 'tier_2', status: 'extended', isPpo: false },
            { key: 'o4', d: 'd3', s: 'student03', type: 'full_time', lpa: 9.5, tier: 'standard', status: 'declined', isPpo: false }
        ];
        for (const o of offerDefs) {
            const st = usersByKey.get(o.s);
            const drId = driveIdByKey.get(o.d);
            const regRow = (await client.query('SELECT id FROM placement_drive_registrations WHERE drive_id=$1 AND student_id=$2 LIMIT 1', [drId, st.id])).rows[0];
            if (!regRow) continue;
            await client.query(
                `INSERT INTO placement_offers
                    (id, registration_id, drive_id, student_id, college_user_id, offer_type, ctc_lpa, tier,
                     status, is_ppo, offered_at, responded_at, issue_date, expiry_date, joining_date, remarks)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::text, $10,
                         NOW() - INTERVAL '5 days', CASE WHEN $9::text IN ('accepted','declined') THEN NOW() - INTERVAL '2 days' ELSE NULL END,
                         CURRENT_DATE - 5, CURRENT_DATE + 15, CURRENT_DATE + 120, 'DEMO synthetic offer record')
                 ON CONFLICT (drive_id, student_id) DO NOTHING`,
                [demoUuid(`offer:${o.key}`), regRow.id, drId, st.id, tpo.id, o.type, o.lpa, o.tier, o.status, o.isPpo]
            );
        }

        // Placement outcomes analytics
        await client.query(
            `INSERT INTO placement_outcomes (id, student_user_id, industry_user_id, job_role_id, district_id, institution_user_id, placement_status, salary, placement_date, feedback_score, metadata)
             VALUES ($1, $2, $3, $4, $5, $6, 'placed', 1600000, CURRENT_DATE - 2, 90, $7::jsonb)
             ON CONFLICT (id) DO NOTHING`,
            [demoUuid('outcome:1'), usersByKey.get('student10').id, rec2.id, roleByName.get('Backend Developer') || null, districtRow?.id || null, tpo.id, JSON.stringify({ demo: true, offerType: 'ppo', packageLpa: 16.0, note: 'DEMO PPO outcome (Kavya Menon)' })]
        );

        // Demo Market Job Postings (clearly tagged source='demo_seed', zero external URLs)
        const postingDefs = [
            { key: 'jp1', rec: rec1, role: 'Frontend Developer', title: 'React Frontend Engineer (DEMO)', skills: ['React', 'JavaScript', 'CSS'], openings: 4 },
            { key: 'jp2', rec: rec2, role: 'Backend Developer', title: 'Node.js & PostgreSQL Engineer (DEMO)', skills: ['Node.js', 'PostgreSQL', 'DSA'], openings: 5 },
            { key: 'jp3', rec: rec1, role: 'Full Stack Developer', title: 'MERN Stack Associate (DEMO)', skills: ['MongoDB', 'Express', 'React', 'Node.js'], openings: 6 },
            { key: 'jp4', rec: rec2, role: 'Machine Learning Engineer', title: 'Applied ML Engineer (DEMO)', skills: ['Python', 'Machine Learning', 'Docker'], openings: 3 },
            { key: 'jp5', rec: rec1, role: 'DevOps Engineer', title: 'Cloud Platform Trainee (DEMO)', skills: ['Docker', 'AWS', 'Linux'], openings: 3 }
        ];
        for (const jp of postingDefs) {
            const jpId = demoUuid(`jp:${jp.key}`);
            await client.query(
                `INSERT INTO job_postings (id, industry_user_id, job_role_id, district_id, title, company_name, employment_type, experience_min, experience_max, openings, source, source_url, posted_at, metadata)
                 VALUES ($1, $2, $3, $4, $5, $6, 'full_time', 0, 2, $7, 'demo_seed', NULL, NOW() - INTERVAL '7 days', $8::jsonb)
                 ON CONFLICT (id) DO NOTHING`,
                [jpId, jp.rec.id, roleByName.get(jp.role) || null, districtRow?.id || null, jp.title, jp.rec.companyName, jp.openings, JSON.stringify({ demo: true, syntheticMarketData: true })]
            );
            for (const sName of jp.skills) {
                const sId = skillByName.get(sName);
                if (!sId) continue;
                await client.query(
                    `INSERT INTO job_posting_skills (id, job_posting_id, skill_id, required_level, importance)
                     VALUES ($1, $2, $3, 70, 0.9)
                     ON CONFLICT (id) DO NOTHING`,
                    [demoUuid(`jps:${jp.key}:${sName}`), jpId, sId]
                );
            }
        }
        await client.query(
            `INSERT INTO job_applications (id, job_posting_id, student_id, resume_id, status, cover_note, match_score)
             VALUES ($1, $2, $3, $4, 'shortlisted', 'DEMO application note', 86)
             ON CONFLICT (id) DO NOTHING`,
            [demoUuid('japp:1'), demoUuid('jp:jp1'), usersByKey.get('student02').id, resumeIdByKey.get('student02')]
        );

        // 6. Module 2 — Mock Interviews (ai_assisted, is_proctored=FALSE — NEVER fabricated proctored!)
        const interviewDefs = [
            { key: 'i1', s: 'student01', role: 'Full Stack Developer', type: 'dsa', diff: 'medium', score: 82, weak: ['Dynamic Programming'], q: 'Design an O(n) sliding window approach to find the longest substring without repeating characters.', ans: 'Use a hash map storing the last index of each character and advance left pointer monotonically.' },
            { key: 'i2', s: 'student01', role: 'Full Stack Developer', type: 'system_design', diff: 'hard', score: 74, weak: ['Docker', 'System Design'], q: 'Design a scalable campus placement drive notification pipeline.', ans: 'Use Redis/BullMQ queues with idempotent delivery workers, DLQ monitoring, and bounded retries.' },
            { key: 'i3', s: 'student02', role: 'Frontend Developer', type: 'behavioral', diff: 'easy', score: 88, weak: [], q: 'Tell me about a time you resolved a conflict over UI accessibility priorities.', ans: 'Using the STAR method, I measured keyboard navigation blockers, aligned designers with WCAG checks, and shipped fixes.' },
            { key: 'i4', s: 'student03', role: 'Backend Developer', type: 'system_design', diff: 'medium', score: 66, weak: ['PostgreSQL', 'Docker'], q: 'How would you prevent connection exhaustion in a high-traffic Node.js + PostgreSQL API?', ans: 'Use connection pooling with bounded max pool size and short transaction scopes.' },
            { key: 'i5', s: 'student04', role: 'Machine Learning Engineer', type: 'dsa', diff: 'medium', score: 85, weak: ['AWS'], q: 'Explain time/space complexity of top-k frequent elements using a min-heap.', ans: 'Count frequencies in O(n), maintain a heap of size k in O(n log k) time and O(n) space.' },
            { key: 'i6', s: 'student05', role: 'Full Stack Developer', type: 'behavioral', diff: 'easy', score: 70, weak: ['DSA', 'System Design'], q: 'Describe how you prioritize tasks when multiple project deadlines collide.', ans: 'Break deliverables into impact vs urgency and communicate blockers early.' },
            { key: 'i7', s: 'student10', role: 'Backend Developer', type: 'system_design', diff: 'hard', score: 91, weak: [], q: 'Design a multi-tenant evidence packet verification link service with expiration and lockout.', ans: 'Store SHA-256 token hashes, bcrypt passcodes, lockout counters, and immutable access logs.' }
        ];
        for (const iv of interviewDefs) {
            const st = usersByKey.get(iv.s);
            const sessId = demoUuid(`ivs:${iv.key}`);
            const qId = demoUuid(`ivq:${iv.key}`);
            await client.query(
                `INSERT INTO interview_sessions
                    (id, user_id, target_role, interview_type, difficulty, duration, status,
                     overall_score, feedback_summary, weak_skills, ended_at, evaluation_report,
                     experience_level, rubric_version, rubric_breakdown,
                     code_efficiency_score, tradeoff_score, communication_score,
                     dsa_score, system_design_score, is_proctored, preferred_language,
                     target_question_count, duration_minutes, assessment_verification_level)
                 VALUES ($1, $2, $3, $4, $5, '30 mins', 'completed',
                         $6, $7, $8::jsonb, NOW() - INTERVAL '4 days', $9::jsonb,
                         'fresher', 'rubric-v2-demo', $10::jsonb,
                         $11, $12, $13, $14, $15, FALSE, 'javascript',
                         3, 30, 'ai_assisted')
                 ON CONFLICT (id) DO NOTHING`,
                [
                    sessId, st.id, iv.role, iv.type, iv.diff, iv.score,
                    `DEMO AI-assisted sample evaluation (${iv.type}). Not proctored.`,
                    JSON.stringify(iv.weak),
                    JSON.stringify({ demo: true, syntheticSample: true, verificationLabel: 'AI-assisted sample data' }),
                    JSON.stringify({ clarity: iv.score, correctness: Math.min(100, iv.score + 2), tradeoffs: Math.max(50, iv.score - 4) }),
                    iv.type === 'dsa' ? iv.score : null,
                    iv.type === 'system_design' ? iv.score : null,
                    iv.score,
                    iv.type === 'dsa' ? iv.score : null,
                    iv.type === 'system_design' ? iv.score : null
                ]
            );
            await client.query(
                `INSERT INTO interview_questions (id, session_id, question_text, category, order_index, generation_source, question_type, topic)
                 VALUES ($1, $2, $3, $4, 1, 'demo_seed', $5, $4)
                 ON CONFLICT (id) DO NOTHING`,
                [qId, sessId, iv.q, iv.type, iv.type === 'dsa' ? 'dsa_coding' : iv.type]
            );
            await client.query(
                `INSERT INTO interview_responses (id, session_id, question_id, response_text, feedback, score, weak_skills, evaluation, generation_source, rubric_scores)
                 VALUES ($1, $2, $3, $4, 'DEMO feedback: clear structure; deepen production tradeoff examples.', $5, $6::jsonb, $7::jsonb, 'demo_seed', $8::jsonb)
                 ON CONFLICT (id) DO NOTHING`,
                [
                    demoUuid(`ivr:${iv.key}`), sessId, qId, iv.ans, iv.score,
                    JSON.stringify(iv.weak), JSON.stringify({ demo: true }),
                    JSON.stringify({ communication: iv.score, correctness: iv.score })
                ]
            );
        }

        // 7. Module 4 — Faculty Feedback, Inline Annotations, Remediation Tasks & Office Hours
        const feedbackDefs = [
            { key: 'ff1', fac: fac1, s: 'student01', cat: 'project', rating: 5, vis: 'published', status: 'published', sum: 'Strong Express API layering; add containerization before Tier-1 interviews (DEMO).', priv: 'Internal note: monitor Docker practice progress next week.' },
            { key: 'ff2', fac: fac1, s: 'student03', cat: 'technical', rating: 3, vis: 'published', status: 'published', sum: 'Re-architect DB access layer to enforce bounded connection pooling (DEMO).', priv: 'Private faculty note: needs extra walkthrough on PG pool limits.' },
            { key: 'ff3', fac: fac2, s: 'student04', cat: 'interview', rating: 5, vis: 'published', status: 'published', sum: 'Excellent Python ML fundamentals; refine AWS deployment narrative (DEMO).', priv: null },
            { key: 'ff4', fac: fac2, s: 'student07', cat: 'resume', rating: 2, vis: 'private', status: 'draft', sum: 'Private draft review: focus on clearing backlog and completing fundamentals first (DEMO).', priv: 'Private draft — not visible to student.' }
        ];
        for (const ff of feedbackDefs) {
            const st = usersByKey.get(ff.s);
            await client.query(
                `INSERT INTO faculty_feedback
                    (id, student_id, faculty_id, college_user_id, category, rating, summary,
                     strengths, weaknesses, recommendations, priority, visibility, status, private_notes)
                 VALUES ($1, $2, $3, $4, $5, $6, $7,
                         '["Clean code structure","Consistent progress"]'::jsonb,
                         '["Needs deeper cloud deployment practice"]'::jsonb,
                         '["Complete Docker Compose lab","Review PG pool tuning docs"]'::jsonb,
                         'high', $8, $9, $10)
                 ON CONFLICT (id) DO NOTHING`,
                [demoUuid(`ff:${ff.key}`), st.id, ff.fac.id, tpo.id, ff.cat, ff.rating, ff.sum, ff.vis, ff.status, ff.priv]
            );
        }

        const annoDefs = [
            { key: 'an1', fac: fac1, s: 'student01', tType: 'resume', tId: resumeIdByKey.get('student01'), sec: 'Projects', comment: 'Quantify API latency improvements with concrete benchmark notes (DEMO).', vis: 'published', status: 'open' },
            { key: 'an2', fac: fac1, s: 'student03', tType: 'project', tId: 'campus-placement-portal-demo', sec: 'Database Layer', comment: 'Replace ad-hoc connections with shared PostgreSQL pool (DEMO).', vis: 'published', status: 'open' },
            { key: 'an3', fac: fac2, s: 'student04', tType: 'roadmap_node', tId: roadmapNodeIdByKey.get('student04'), sec: 'Docker Module', comment: 'Prioritize multi-stage Dockerfile exercise before AeroStack interview (DEMO).', vis: 'published', status: 'resolved' },
            { key: 'an4', fac: fac1, s: 'student03', tType: 'resume', tId: resumeIdByKey.get('student03'), sec: 'Internal Assessment', comment: 'Faculty-only private reminder to verify DB pooling assignment (DEMO).', vis: 'private', status: 'open' }
        ];
        for (const an of annoDefs) {
            const st = usersByKey.get(an.s);
            await client.query(
                `INSERT INTO mentor_annotations
                    (id, student_id, author_id, college_user_id, target_type, target_id, section,
                     anchor_ref, comment, severity, visibility, status, resolved)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, 'suggestion', $10, $11, $12)
                 ON CONFLICT (id) DO NOTHING`,
                [
                    demoUuid(`anno:${an.key}`), st.id, an.fac.id, tpo.id, an.tType,
                    String(an.tId || ''), an.sec, JSON.stringify({ demo: true, section: an.sec }),
                    an.comment, an.vis, an.status, an.status === 'resolved'
                ]
            );
        }

        // Remediation tasks (linked to faculty annotations & mock interviews)
        const remDefs = [
            { key: 'rem1', s: 'student03', by: fac1, src: 'faculty_review', title: 'Re-architect API to use Connection Pooling (DEMO)', skill: 'PostgreSQL', status: 'in_progress', anno: demoUuid('anno:an2') },
            { key: 'rem2', s: 'student01', by: fac1, src: 'mock_interview', title: 'Containerize Express API with Docker Compose (DEMO)', skill: 'Docker', status: 'pending', anno: null },
            { key: 'rem3', s: 'student04', by: fac2, src: 'mock_interview', title: 'Complete AWS S3 & IAM deployment checklist (DEMO)', skill: 'AWS', status: 'pending', anno: null },
            { key: 'rem4', s: 'student05', by: fac1, src: 'faculty_review', title: 'Practice 10 core array & hash-map DSA problems (DEMO)', skill: 'DSA', status: 'pending', anno: null }
        ];
        for (const rem of remDefs) {
            const st = usersByKey.get(rem.s);
            await client.query(
                `INSERT INTO remediation_tasks
                    (id, student_id, created_by_id, college_user_id, source_type, source_id, title,
                     description, skill_id, roadmap_node_id, estimated_minutes, due_at, status,
                     priority, annotation_id, dedupe_key, verification_status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, 'DEMO remediation assignment for guided placement readiness.',
                         $8, $9, 90, NOW() + INTERVAL '7 days', $10, 'high', $11, $12, 'not_required')
                 ON CONFLICT (id) DO NOTHING`,
                [
                    demoUuid(`rem:${rem.key}`), st.id, rem.by.id, tpo.id, rem.src,
                    rem.key, rem.title, skillByName.get(rem.skill) || null,
                    roadmapNodeIdByKey.get(rem.s) || null, rem.status, rem.anno, `demo-rem:${rem.key}`
                ]
            );
        }

        // Office-hour slots & bookings
        const slotDefs = [
            { key: 'oh1', fac: fac1, title: 'Backend & System Design Office Hours (DEMO)', days: 2, cap: 4, booked: 1, status: 'open' },
            { key: 'oh2', fac: fac1, title: 'Resume Annotation Follow-Up (DEMO)', days: 4, cap: 3, booked: 1, status: 'open' },
            { key: 'oh3', fac: fac2, title: 'ML & Cloud Architecture Clinic (DEMO)', days: 3, cap: 4, booked: 1, status: 'open' },
            { key: 'oh4', fac: fac2, title: 'Mock Interview Debrief Slot (DEMO)', days: -3, cap: 3, booked: 1, status: 'completed' }
        ];
        for (const sl of slotDefs) {
            await client.query(
                `INSERT INTO office_hour_slots (id, faculty_id, college_user_id, title, starts_at, ends_at, meeting_url, capacity, booked_count, status)
                 VALUES ($1, $2, $3, $4, NOW() + make_interval(days => $5::int), NOW() + make_interval(days => $5::int, hours => 1),
                         'https://example.invalid/demo-meeting-room', $6, $7, $8)
                 ON CONFLICT (id) DO NOTHING`,
                [demoUuid(`oh:${sl.key}`), sl.fac.id, tpo.id, sl.title, sl.days, sl.cap, sl.booked, sl.status]
            );
        }
        const bookingDefs = [
            { key: 'bk1', slot: 'oh1', s: 'student03', topic: 'PG Connection Pooling review (DEMO)', status: 'booked' },
            { key: 'bk2', slot: 'oh2', s: 'student01', topic: 'Quantifying ATS project bullets (DEMO)', status: 'booked' },
            { key: 'bk3', slot: 'oh3', s: 'student04', topic: 'Docker deployment strategy (DEMO)', status: 'booked' },
            { key: 'bk4', slot: 'oh4', s: 'student08', topic: 'ML roadmap prioritization (DEMO)', status: 'completed' }
        ];
        for (const bk of bookingDefs) {
            const st = usersByKey.get(bk.s);
            await client.query(
                `INSERT INTO office_hour_bookings (id, slot_id, student_id, college_user_id, topic, notes, status, calendar_event_uid)
                 VALUES ($1, $2, $3, $4, $5, 'DEMO mentoring booking', $6, $7)
                 ON CONFLICT (id) DO NOTHING`,
                [demoUuid(`bk:${bk.key}`), demoUuid(`oh:${bk.slot}`), st.id, tpo.id, bk.topic, bk.status, `demo-cal-${bk.key}@demo.skillbridge.local`]
            );
        }

        // 8. Module 3 — Recruiter Shortlists & Secure Consent-Verified Evidence Packets
        const packetPasscode = existingCreds.passcode || `DemoPkt!${crypto.randomBytes(6).toString('base64url')}`;
        const passcodeHash = await bcrypt.hash(packetPasscode, 10);

        const sl1Id = demoUuid('shortlist:sl1');
        const sl2Id = demoUuid('shortlist:sl2');
        await client.query(
            `INSERT INTO recruiter_shortlists (id, recruiter_user_id, name, target_role, description, drive_id)
             VALUES ($1, $2, 'CloudNova Full-Stack Shortlist (DEMO)', 'Full Stack Developer', 'DEMO shortlist of consenting candidates.', $3),
                    ($4, $5, 'FinPulse Backend Priority (DEMO)', 'Backend Developer', 'DEMO backend engineering shortlist.', $6)
             ON CONFLICT (id) DO NOTHING`,
            [sl1Id, rec1.id, driveIdByKey.get('d1'), sl2Id, rec2.id, driveIdByKey.get('d2')]
        );

        const packetTargets = [
            { key: 'pk1', s: 'student01', by: rec1, role: 'Full Stack Developer', sl: sl1Id, revStatus: 'shortlisted' },
            { key: 'pk2', s: 'student02', by: rec1, role: 'Frontend Developer', sl: sl1Id, revStatus: 'interviewing' },
            { key: 'pk3', s: 'student04', by: rec2, role: 'Machine Learning Engineer', sl: sl2Id, revStatus: 'shortlisted' },
            { key: 'pk4', s: 'student10', by: rec2, role: 'Backend Developer', sl: sl2Id, revStatus: 'offered' }
        ];
        for (const pt of packetTargets) {
            const st = usersByKey.get(pt.s);
            const pkId = demoUuid(`packet:${pt.key}`);
            const existingPk = await client.query('SELECT id FROM evidence_packets WHERE id=$1 LIMIT 1', [pkId]);
            if (!existingPk.rows.length) {
                const profile = await buildCandidateEvidenceProfile({
                    studentId: st.id,
                    targetRole: pt.role,
                    includedSections: ['skills', 'projects', 'coding', 'interviews', 'resume', 'certificates'],
                    requireConsent: true,
                    dbQuery: (sql, params) => client.query(sql, params)
                });
                const rawToken = generateShareToken();
                const tokHash = hashShareToken(rawToken);
                const manifest = {
                    demo: true,
                    syntheticSample: true,
                    disclaimer: 'DEMO synthetic evidence packet — not externally verified.',
                    packetId: pkId,
                    candidateRef: profile.candidateRef,
                    generatedAt: new Date().toISOString(),
                    sections: ['skills', 'projects', 'coding', 'interviews', 'resume', 'certificates']
                };
                const digest = computeManifestDigest(manifest);
                await client.query(
                    `INSERT INTO evidence_packets
                        (id, student_id, created_by, recruiter_org_id, title, target_role,
                         verification_token, token_hash, token_prefix, passcode_hash,
                         evidence_summary, included_sections, expires_at,
                         manifest_version, integrity_manifest, integrity_digest, snapshot_payload,
                         access_policy, consent_verified_at, view_count)
                     VALUES ($1, $2, $3, $3, $4, $5, $6, $7, $8, $9,
                             $10::jsonb, $11::jsonb, NOW() + INTERVAL '30 days',
                             'v2-demo', $12::jsonb, $13, $14::jsonb,
                             '{"demo":true,"passcodeProtected":true}'::jsonb, NOW(), 2)
                     ON CONFLICT (id) DO NOTHING`,
                    [
                        pkId, st.id, pt.by.id,
                        `${st.name} — ${pt.role} Evidence Packet (DEMO)`, pt.role,
                        `demo-ref-${pt.key}-${tokHash.slice(0, 12)}`, tokHash, rawToken.slice(0, 8), passcodeHash,
                        JSON.stringify({ demo: true, note: 'Synthetic demo evidence summary', atsScore: st.resumeAts }),
                        JSON.stringify(['skills', 'projects', 'coding', 'interviews', 'resume', 'certificates']),
                        JSON.stringify(manifest), digest, JSON.stringify({ demo: true, profile })
                    ]
                );
                await client.query(
                    `INSERT INTO evidence_packet_access_logs (id, packet_id, viewer_user_id, viewer_email, status, attempt_type, passcode_status, integrity_valid, metadata)
                     VALUES ($1, $2, $3, $4, 'granted', 'view', 'verified', TRUE, '{"demo":true}'::jsonb)
                     ON CONFLICT (id) DO NOTHING`,
                    [demoUuid(`epal:${pt.key}`), pkId, pt.by.id, pt.by.email]
                );
            }
            await client.query(
                `INSERT INTO recruiter_shortlist_candidates (id, shortlist_id, student_id, assigned_role, review_status, internal_notes, evidence_packet_id)
                 VALUES ($1, $2, $3, $4, $5, 'DEMO candidate shortlist note', $6)
                 ON CONFLICT (shortlist_id, student_id) DO NOTHING`,
                [demoUuid(`slc:${pt.key}`), pt.sl, st.id, pt.role, pt.revStatus, pkId]
            );
        }

        // 9. Module 5 — Cohort Readiness, Drift Alerts (low, moderate, critical, insufficient_data) & Interventions
        const caRunId = demoUuid('ca:run1');
        await client.query(
            `INSERT INTO cohort_audit_runs
                (id, college_user_id, cohort_branch, cohort_year, target_role, trigger_type, status,
                 idempotency_key, students_analyzed, cohorts_analyzed, alerts_created, alerts_updated,
                 data_freshness, summary, created_by, started_at, completed_at)
             VALUES ($1, $2, 'Computer Engineering', 2026, 'Full Stack Developer', 'manual', 'completed',
                     'demo-cohort-audit-2026-w1', 10, 3, 4, 0,
                     '{"demo":true,"source":"demo_market_intelligence"}'::jsonb,
                     '{"demo":true,"note":"Synthetic cohort readiness snapshot — not live external market data."}'::jsonb,
                     $2, NOW() - INTERVAL '2 days', NOW() - INTERVAL '2 days')
             ON CONFLICT (id) DO NOTHING`,
            [caRunId, tpo.id]
        );
        const driftDefs = [
            { key: 'dr1', branch: 'Computer Engineering', role: 'Full Stack Developer', skill: 'Docker', prof: 25, demand: 78, miss: 75, weeks: 5, sev: 'critical', win: 'six_week_drive_window', reason: 'DEMO: 75% of cohort lacks verified Docker mastery <6 weeks prior to target drive.' },
            { key: 'dr2', branch: 'Computer Engineering', role: 'Backend Developer', skill: 'AWS', prof: 40, demand: 72, miss: 60, weeks: 8, sev: 'moderate', win: 'emerging_skill', reason: 'DEMO: Moderate cloud deployment gap identified across Backend targets.' },
            { key: 'dr3', branch: 'Information Technology', role: 'Frontend Developer', skill: 'React', prof: 82, demand: 80, miss: 18, weeks: 6, sev: 'low', win: 'monitoring', reason: 'DEMO: Strong verified React readiness aligned with target role demand.' },
            { key: 'dr4', branch: 'AI & Data Science', role: 'Machine Learning Engineer', skill: 'Kubernetes', prof: null, demand: 50, miss: null, weeks: 10, sev: 'insufficient_data', win: 'insufficient_data', reason: 'DEMO: Insufficient verified assessment evidence to classify mastery.' }
        ];
        for (const dr of driftDefs) {
            const drId = demoUuid(`drift:${dr.key}`);
            await client.query(
                `INSERT INTO cohort_drift_alerts
                    (id, college_user_id, cohort_branch, cohort_year, cohort_id, target_role, skill_id,
                     batch_proficiency_pct, market_demand_pct, missing_cohort_pct, weeks_to_drive,
                     severity, alert_window_type, classification_reason, recommended_actions,
                     data_source_summary, snapshot_week, students_analyzed,
                     verified_mastery_count, below_threshold_count, insufficient_evidence_count,
                     status, assigned_to)
                 VALUES ($1, $2, $3, 2026, $4, $5, $6,
                         $7, $8, $9, $10, $11, $12, $13,
                         '["Schedule faculty workshop (DEMO)","Assign remediation labs (DEMO)"]'::jsonb,
                         '{"demo":true,"demoMarketIntelligence":true}'::jsonb,
                         CURRENT_DATE, 10, 4, 4, 2, 'open', $14)
                 ON CONFLICT (id) DO NOTHING`,
                [
                    drId, tpo.id, dr.branch, `${dr.branch}-2026`, dr.role,
                    skillByName.get(dr.skill) || skillRows[0].id,
                    dr.prof, dr.demand, dr.miss, dr.weeks, dr.sev, dr.win, dr.reason, fac1.id
                ]
            );
        }
        await client.query(
            `INSERT INTO curriculum_interventions
                (id, college_user_id, drift_alert_id, skill_id, action_key, title, description,
                 status, owner_id, target_date, cohort_branch, cohort_year, target_role, priority, approval_status)
             VALUES ($1, $2, $3, $4, 'demo-docker-bootcamp', 'Docker Hands-On Weekend Bootcamp (DEMO)',
                     'Targeted intervention addressing critical Docker cohort gap.', 'active', $5, CURRENT_DATE + 14,
                     'Computer Engineering', 2026, 'Full Stack Developer', 'critical', 'approved')
             ON CONFLICT (id) DO NOTHING`,
            [demoUuid('ci:1'), tpo.id, demoUuid('drift:dr1'), skillByName.get('Docker') || null, fac1.id]
        );

        // 10. Module 6 — Webhooks (local-only URLs, encrypted random secrets) & Calendar Feed Tokens
        for (const wh of [
            { key: 'wh1', name: 'University ERP Receiver (DEMO Local)', url: 'http://127.0.0.1:4999/demo-webhook-erp', events: ['drive.created', 'offer.accepted'], status: 'success', okCnt: 2, failCnt: 0 },
            { key: 'wh2', name: 'HRMS Shortlist Connector (DEMO Local)', url: 'http://127.0.0.1:4999/demo-webhook-hrms', events: ['candidate.shortlisted', 'drift.alert_raised'], status: 'failed', okCnt: 1, failCnt: 1 }
        ]) {
            const whId = demoUuid(`wh:${wh.key}`);
            const existsWh = await client.query('SELECT id FROM webhook_endpoints WHERE id=$1 LIMIT 1', [whId]);
            if (!existsWh.rows.length) {
                const rawSecret = generateWebhookSecret();
                const encrypted = encryptWebhookSecret(rawSecret);
                await client.query(
                    `INSERT INTO webhook_endpoints
                        (id, owner_user_id, name, url, secret_hash, secret_encrypted, secret_prefix,
                         events, is_active, last_triggered_at, last_status, success_count, failure_count)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::text[], TRUE, NOW() - INTERVAL '1 day', $9, $10, $11)
                     ON CONFLICT (id) DO NOTHING`,
                    [whId, tpo.id, wh.name, wh.url, hashWebhookSecret(rawSecret), encrypted, rawSecret.slice(0, 10), wh.events, wh.status, wh.okCnt, wh.failCnt]
                );
            }
        }
        for (const del of [
            { key: 'wd1', wh: 'wh1', evt: 'drive.created', status: 'delivered', code: 200, err: null },
            { key: 'wd2', wh: 'wh1', evt: 'offer.accepted', status: 'delivered', code: 200, err: null },
            { key: 'wd3', wh: 'wh2', evt: 'drift.alert_raised', status: 'failed', code: 503, err: 'DEMO simulated downstream 503 (no external request sent)' }
        ]) {
            await client.query(
                `INSERT INTO webhook_deliveries
                    (id, endpoint_id, owner_user_id, event_type, event_id, payload,
                     attempt_count, http_status, response_excerpt, status, delivered_at, error_message, duration_ms)
                 VALUES ($1, $2, $3, $4, $5, $6::jsonb, 1, $7, $8, $9::text,
                         CASE WHEN $9::text='delivered' THEN NOW() - INTERVAL '1 day' ELSE NULL END, $10, 42)
                 ON CONFLICT (id) DO NOTHING`,
                [
                    demoUuid(`wd:${del.key}`), demoUuid(`wh:${del.wh}`), tpo.id, del.evt,
                    `demo-evt-${del.key}`, JSON.stringify({ demo: true, simulatedDelivery: true, event: del.evt }),
                    del.code, del.status === 'delivered' ? '{"demo":true,"ok":true}' : 'Simulated failure',
                    del.status, del.err
                ]
            );
        }
        for (const cf of [
            { key: 'cf1', user: tpo, scope: 'college', label: 'TPO Drives Calendar (DEMO)' },
            { key: 'cf2', user: usersByKey.get('student01'), scope: 'student', label: 'Student Schedule Feed (DEMO)' }
        ]) {
            const rawFeedTok = `sbcal_demo_${crypto.createHash('sha256').update(`demo-cal:${cf.key}`).digest('hex').slice(0, 24)}`;
            await client.query(
                `INSERT INTO calendar_feed_tokens (id, user_id, token_hash, token_prefix, scope, label, expires_at)
                 VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL '90 days')
                 ON CONFLICT (token_hash) DO NOTHING`,
                [demoUuid(`cf:${cf.key}`), cf.user.id, crypto.createHash('sha256').update(rawFeedTok).digest('hex'), rawFeedTok.slice(0, 14), cf.scope, cf.label]
            );
        }

        // 11. Module 7 — Clearly Labeled Synthetic Audit Log Events (idempotent via idempotency_key)
        const auditDefs = [
            { key: 'al1', u: adminUser, act: 'LOGIN', et: 'session', mod: 'auth', sev: 'info', st: 'success', msg: 'DEMO synthetic admin sign-in' },
            { key: 'al2', u: null, act: 'LOGIN_FAILED', et: 'session', mod: 'auth', sev: 'warning', st: 'failure', msg: 'DEMO synthetic invalid credential example (not a real incident)' },
            { key: 'al3', u: tpo, act: 'PLACEMENT_DRIVE_CREATED', et: 'placement_drive', mod: 'placement', sev: 'info', st: 'success', msg: 'DEMO Frontend Developer drive published' },
            { key: 'al4', u: tpo, act: 'CANDIDATE_SHORTLISTED', et: 'placement_registration', mod: 'placement', sev: 'info', st: 'success', msg: 'DEMO candidate moved to shortlisted stage' },
            { key: 'al5', u: usersByKey.get('student10'), act: 'OFFER_ACCEPTED', et: 'placement_offer', mod: 'placement', sev: 'info', st: 'success', msg: 'DEMO PPO offer accepted (Tier-1 placed)' },
            { key: 'al6', u: fac1, act: 'FACULTY_FEEDBACK_PUBLISHED', et: 'faculty_feedback', mod: 'faculty', sev: 'info', st: 'success', msg: 'DEMO published project review feedback' },
            { key: 'al7', u: rec1, act: 'EVIDENCE_PACKET_ACCESSED', et: 'evidence_packet', mod: 'evidence', sev: 'info', st: 'success', msg: 'DEMO authorized recruiter evidence view' },
            { key: 'al8', u: tpo, act: 'EXPORT', et: 'report', mod: 'connectors', sev: 'info', st: 'success', msg: 'DEMO NAAC placement summary CSV export' },
            { key: 'al9', u: adminUser, act: 'JOB_MANUAL_RETRY', et: 'background_job', mod: 'async_jobs', sev: 'info', st: 'success', msg: 'DEMO simulated retry audit example' }
        ];
        for (const a of auditDefs) {
            await client.query(
                `INSERT INTO audit_log
                    (user_id, user_email, user_role, action, entity_type, source_module,
                     severity, status, details, idempotency_key)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
                 ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING`,
                [
                    a.u?.id || null, a.u?.email || 'demo-synthetic@demo.skillbridge.local', a.u?.role || null,
                    a.act, a.et, a.mod, a.sev, a.st,
                    JSON.stringify({ demo: true, syntheticSample: true, note: a.msg }),
                    `demo-seed:${a.key}`
                ]
            );
        }

        // 12. Module 8 — Simulated Background Job History (clearly labeled NOT executed by real workers!)
        const bgJobDefs = [
            { key: 'bg1', u: usersByKey.get('student01'), col: tpo.id, type: 'resume_processing', q: 'ai-processing', st: 'completed', pct: 100, stage: 'DEMO: Processing completed', err: null, cat: null },
            { key: 'bg2', u: usersByKey.get('student02'), col: tpo.id, type: 'ai_skill_analysis', q: 'ai-processing', st: 'queued', pct: 0, stage: 'DEMO: Queued (simulated sample)', err: null, cat: null },
            { key: 'bg3', u: usersByKey.get('student04'), col: tpo.id, type: 'mock_interview_evaluation', q: 'ai-processing', st: 'completed', pct: 100, stage: 'DEMO: Evaluation completed', err: null, cat: null },
            { key: 'bg4', u: tpo, col: tpo.id, type: 'report_generation', q: 'maintenance', st: 'completed', pct: 100, stage: 'DEMO: Export ready', err: null, cat: null },
            { key: 'bg5', u: tpo, col: tpo.id, type: 'outbound_webhook_delivery', q: 'webhooks-outbound', st: 'dead_letter', pct: 40, stage: 'DEMO: Simulated DLQ entry', err: 'DEMO simulated downstream 503 unavailable', cat: 'dependency_unavailable' },
            { key: 'bg6', u: tpo, col: tpo.id, type: 'cohort_drift_audit', q: 'cohort-analytics', st: 'failed', pct: 55, stage: 'DEMO: Simulated timeout sample', err: 'DEMO simulated request timeout', cat: 'timeout' }
        ];
        for (const bj of bgJobDefs) {
            await client.query(
                `INSERT INTO background_jobs
                    (id, job_type, queue_name, payload, status, attempts, max_attempts,
                     error_message, failure_category, user_id, college_user_id, progress_pct,
                     current_stage, steps, worker_id, started_at, finished_at)
                 VALUES ($1, $2, $3, $4::jsonb, $5::text, CASE WHEN $5::text IN ('completed','failed','dead_letter') THEN 1 ELSE 0 END, 3,
                         $6, $7, $8, $9, $10, $11, $12::jsonb, 'demo-simulated-seed:0',
                         CASE WHEN $5::text='queued' THEN NULL ELSE NOW() - INTERVAL '3 hours' END,
                         CASE WHEN $5::text IN ('completed','failed','dead_letter') THEN NOW() - INTERVAL '179 minutes' ELSE NULL END)
                 ON CONFLICT (id) DO NOTHING`,
                [
                    demoUuid(`bj:${bj.key}`), bj.type, bj.q,
                    JSON.stringify({ demo: true, simulatedHistory: true }),
                    bj.st, bj.err, bj.cat, bj.u.id, bj.col, bj.pct, bj.stage,
                    JSON.stringify([{ name: bj.stage, status: bj.st, progressPct: bj.pct, message: 'DEMO simulated history (not processed by live worker)', at: new Date().toISOString() }])
                ]
            );
        }
        await client.query(
            `INSERT INTO worker_heartbeats (worker_id, queues, status, last_heartbeat_at, started_at, stopped_at, active_jobs_count, processed_count, failed_count, metadata)
             VALUES ('demo-simulated-worker:0', '["ai-processing","webhooks-outbound"]'::jsonb, 'offline', NOW() - INTERVAL '1 hour', NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour', 0, 0, 0, '{"demo":true,"simulated":true,"note":"Placeholder only — start real worker with npm --workspace apps/api run worker"}'::jsonb)
             ON CONFLICT (worker_id) DO NOTHING`
        );

        // Notifications, Announcements & Support Tickets
        await client.query(
            `INSERT INTO platform_announcements (id, created_by, title, body, target_role, is_published)
             VALUES ($1, $2, 'Welcome to SkillBridge AI Demo Workspace', 'All accounts and records marked DEMO are synthetic demonstration data.', 'all', TRUE),
                    ($3, $2, 'Upcoming Campus Placement Season (DEMO)', 'Explore sample drives, mock interviews, faculty reviews, and cohort drift alerts.', 'student', TRUE)
             ON CONFLICT (id) DO NOTHING`,
            [demoUuid('ann:1'), adminUser.id, demoUuid('ann:2')]
        );
        await client.query(
            `INSERT INTO notifications (id, user_id, title, message, category, link, is_read, email_status)
             VALUES ($1, $2, 'Offer Extended — Frontend Developer (DEMO)', 'CloudNova Systems (DEMO) extended a sample Tier-1 offer.', 'placement', '/student/drives', FALSE, 'skipped'),
                    ($3, $4, 'New Remediation Task Assigned (DEMO)', 'Review PostgreSQL connection pooling feedback from Dr. Gokhale.', 'mentoring', '/student/mentoring', FALSE, 'skipped'),
                    ($5, $6, 'Critical Skill Drift Detected (DEMO)', 'Docker readiness gap exceeds 40% before target drive window.', 'intelligence', '/college/early-warning', FALSE, 'skipped')
             ON CONFLICT (id) DO NOTHING`,
            [demoUuid('ntf:1'), usersByKey.get('student01').id, demoUuid('ntf:2'), usersByKey.get('student03').id, demoUuid('ntf:3'), tpo.id]
        );
        await client.query(
            `INSERT INTO support_tickets (id, user_id, subject, category, priority, status, description)
             VALUES ($1, $2, 'Sample Ticket: Verify Resume ATS Export (DEMO)', 'exports', 'medium', 'open', 'DEMO synthetic support ticket for admin triage showcase.'),
                    ($3, $4, 'Sample Ticket: Update Office Hour Capacity (DEMO)', 'account', 'low', 'resolved', 'DEMO resolved support ticket example.')
             ON CONFLICT (id) DO NOTHING`,
            [demoUuid('tk:1'), usersByKey.get('student02').id, demoUuid('tk:2'), fac1.id]
        );

        await client.query('COMMIT');
        writeCredentialsFile(credentialEntries, packetPasscode);
        console.log(`[DEMO SEED] Complete! Newly created demo users: ${createdUsersCount} (total managed: ${DEMO_USERS.length}).`);
        console.log(`[DEMO SEED] Credentials written to: ${CREDENTIALS_FILE} (never logged to stdout).`);
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
    seedDemoData()
        .then(async () => {
            await closeDatabase();
            process.exit(0);
        })
        .catch(async (err) => {
            console.error('[DEMO SEED] Failed:', err.message);
            await closeDatabase().catch(() => {});
            process.exit(1);
        });
}
