// Seed and check a new disposable database on a loopback PostgreSQL service.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadOptionalLocalEnv, verificationDatabaseConfig } from './verification-tools.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
loadOptionalLocalEnv(path.join(root, '.env'));
const config = verificationDatabaseConfig();
fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
const secretValues = Object.entries(process.env)
  .filter(([key, value]) => /(?:SECRET|PASSWORD|API_KEY|TOKEN)$/.test(key) && value.length >= 8)
  .map(([, value]) => value);
const redact = value => secretValues.reduce((text, secret) => text.replaceAll(secret, '[REDACTED]'), value);
const database = `skillbridge_stabilize_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool(config);
const env = { ...process.env, DB_HOST: config.host, DB_PORT: String(config.port), DB_NAME: database,
  DB_USER: config.user, DB_PASSWORD: config.password, DATABASE_URL: '', NODE_ENV: 'test',
  READINESS_EVIDENCE_PREFIX: 'stabilization', PYTHONDONTWRITEBYTECODE: '1',
  AUTO_INIT_DB: 'false',
  NODE_OPTIONS: process.env.NODE_OPTIONS || '--max-old-space-size=256 --max-semi-space-size=1 --v8-pool-size=1',
  UV_THREADPOOL_SIZE: '1', RAYON_NUM_THREADS: '1' };
// Quality checks must remain offline even when a local .env has real keys.
if (process.argv.includes('--quality-only')) {
  for (const provider of ['GROQ', 'NVIDIA', 'OPENROUTER', 'GEMINI']) env[`${provider}_API_KEY`] = 'replace_me_offline_verification';
  env.MISTRAL_API_KEY = '';
}
const results = [];
async function run(name, executable, args, overrides = {}) {
  const startedAtUtc = new Date().toISOString();
  const child = spawn(executable, args, { cwd: root, env: { ...env, ...overrides }, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const exit = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', code => resolve(code ?? 1)); });
  fs.writeFileSync(path.join(root, `docs/stabilization-${name}.txt`), redact(output));
  results.push({ name, command: [executable, ...args].join(' '), exit, startedAtUtc, finishedAtUtc: new Date().toISOString() });
  fs.writeFileSync(path.join(root, process.argv.includes('--quality-only') ? 'docs/stabilization-quality-results.json' : 'docs/stabilization-command-results.json'), JSON.stringify(results, null, 2) + '\n');
  console.log(`${name}: exit ${exit}`);
  return exit;
}
let created = false;
const receipt = { startedAtUtc: new Date().toISOString(), database, host: config.host,
  port: config.port, originalDatabaseModified: false, offline: process.argv.includes('--quality-only'), created: false, dropped: false };
try {
  await admin.query(`CREATE DATABASE "${database}"`); created = true; receipt.created = true;
  const migrate = "import pg from 'pg'; import {initDatabase} from './apps/api/src/initDb.js'; import {ensureCodingSeeded} from './apps/api/src/services/coding/codingService.js'; const p=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD});try{await initDatabase(p,'test'); await ensureCodingSeeded((text,params)=>p.query(text,params));}finally{await p.end()}";
  if (await run('fixture-migrations', process.execPath, ['--input-type=module', '-e', migrate])) throw new Error('Disposable schema initialization failed');
  // Existing regression cases require the documented populated demo profile.
  // Seed only this newly created fixture, never the admin/application database.
  const fixture = new pg.Pool({ ...config, database });
  try {
    await fixture.query("INSERT INTO student_profiles(user_id,target_role,hours_per_week) SELECT id,'Backend Developer',10 FROM users WHERE email='studentdemo@skillbridge.com' ON CONFLICT(user_id) DO NOTHING");
    await fixture.query("INSERT INTO user_skills(user_id,skill_id,current_level) SELECT u.id,s.id,40 FROM users u CROSS JOIN skills s WHERE u.email='studentdemo@skillbridge.com' AND s.name IN ('Git','JavaScript','PostgreSQL') ON CONFLICT(user_id,skill_id) DO NOTHING");
    await fixture.query("INSERT INTO college_courses(college_user_id,name) SELECT id,'Fixture backend curriculum' FROM users WHERE email='collegedemo@skillbridge.com' ON CONFLICT(college_user_id,name) DO NOTHING");
    await fixture.query("INSERT INTO course_skill_mappings(course_id,skill_id,coverage_weight,source) SELECT cc.id,s.id,0.5,'manual' FROM college_courses cc CROSS JOIN skills s WHERE cc.name='Fixture backend curriculum' AND s.name IN ('Git','PostgreSQL') ON CONFLICT(course_id,skill_id) DO NOTHING");
    const roadmap = await fixture.query("INSERT INTO roadmaps(user_id,status,target_role) SELECT id,'active','Backend Developer' FROM users WHERE email='studentdemo@skillbridge.com' RETURNING id");
    await fixture.query("INSERT INTO roadmap_nodes(roadmap_id,skill_id,title,status,estimated_hours) SELECT $1,id,name,'available',4 FROM skills WHERE name IN ('Git','JavaScript','PostgreSQL')", [roadmap.rows[0].id]);
  } finally { await fixture.end(); }
  await run('quality', process.execPath, ['scripts/run-final-remediation-checks.mjs']);
  if (process.argv.includes('--quality-only')) {
    process.exitCode = results.some(result => result.exit !== 0) ? 1 : 0;
  } else {
  await run('live-interview', process.execPath, ['scripts/verify-live-interview.mjs']);
  await run('docker-http', process.execPath, ['scripts/verify-docker-http.mjs']);
  await run('docker-migrations', process.execPath, ['scripts/verify-docker-migrations.mjs']);
  await run('providers', process.execPath, ['apps/api/src/scripts/provider-health.js']);
  }
} catch (error) {
  receipt.error = redact(error.message); process.exitCode = 1;
  console.error(receipt.error);
} finally {
  try {
    if (created) {
      if (!/^skillbridge_stabilize_[a-f0-9]{32}$/.test(database)) throw new Error('Unsafe fixture name');
      await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`); receipt.dropped = true;
    }
  } catch (error) {
    receipt.cleanupError = redact(error.message); process.exitCode = 1;
    console.error(receipt.cleanupError);
  } finally {
    await admin.end();
    receipt.finishedAtUtc = new Date().toISOString();
    receipt.exit = process.exitCode || (results.some(result => result.exit !== 0) ? 1 : 0);
    fs.writeFileSync(path.join(root, 'docs/stabilization-database-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
  }
}
process.exitCode = process.exitCode || (results.some(result => result.exit !== 0) ? 1 : 0);
