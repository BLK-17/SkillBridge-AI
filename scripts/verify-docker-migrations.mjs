import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

process.loadEnvFile('.env');
if (fs.existsSync('.env.docker')) process.loadEnvFile('.env.docker');
const database = `skillbridge_docker_validation_${randomUUID().replaceAll('-', '')}`;
const config = { host: '127.0.0.1', port: Number(process.env.DOCKER_POSTGRES_PORT || 15432),
  user: 'skillbridge', password: process.env.POSTGRES_PASSWORD, max: 1 };
const admin = new pg.Pool({ ...config, database: 'skillbridge' });
const report = { startedAtUtc: new Date().toISOString(), isolatedDockerDatabase: true, nativeDatabaseModified: false };
let fixture, created = false;
async function migrate() {
  const child = spawn('docker', ['compose', '--project-name', 'skillbridge-ai', 'run', '--rm', '--no-deps',
    '-e', `DB_NAME=${database}`, 'migrate'], { windowsHide: true, stdio: 'inherit' });
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  if (code !== 0) throw new Error('Disposable Docker migration failed.');
}
try {
  await admin.query(`CREATE DATABASE "${database}"`); created = true;
  await migrate();
  fixture = new pg.Pool({ ...config, database });
  const rows = (await fixture.query('SELECT name FROM skillbridge_migrations ORDER BY name')).rows;
  const names = rows.map(row => row.name);
  if (!names.includes('019_interview_voice_evaluation.sql') || !names.includes('017_college_enrollment.sql')) throw new Error('Current schema was not installed.');
  const users = Number((await fixture.query('SELECT count(*) FROM users')).rows[0].count);
  if (users !== 0) throw new Error('Production initialization unexpectedly created demo accounts.');
  await migrate();
  const repeated = (await fixture.query('SELECT name FROM skillbridge_migrations ORDER BY name')).rows;
  if (JSON.stringify(repeated) !== JSON.stringify(rows)) throw new Error('Repeated migrations changed the ledger.');
  Object.assign(report, { status: 'passed', freshProductionSchema: true, migrationLedgerRows: rows.length,
    includesLatestInterviewAndEnrollment: true, repeatWasIdempotent: true, demoAccountsCreated: users });
} catch (error) {
  report.status = 'failed'; report.error = error.code || error.message; process.exitCode = 1;
} finally {
  if (fixture) await fixture.end();
  if (created) {
    if (!/^skillbridge_docker_validation_[a-f0-9]{32}$/.test(database)) throw new Error('Unsafe fixture name');
    await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
  }
  await admin.end(); report.finishedAtUtc = new Date().toISOString();
  fs.writeFileSync('docs/docker-release-migrations.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
