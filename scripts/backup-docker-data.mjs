import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import pg from 'pg';

process.loadEnvFile('.env');
const directory = path.resolve('.local-runtime/docker'); fs.mkdirSync(directory, { recursive: true });
const output = path.join(directory, 'skillbridge-docker.dump'), pending = output + '.pending';
const report = { startedAtUtc: new Date().toISOString(), nativeDatabaseModified: false };
const compose = ['compose', '--project-name', 'skillbridge-ai'];
async function docker(args, input, target) {
  const inFd = input ? fs.openSync(input, 'r') : undefined, outFd = target ? fs.openSync(target, 'wx') : undefined;
  const child = spawn('docker', [...compose, ...args], { windowsHide: true,
    stdio: [inFd ?? 'ignore', outFd ?? 'inherit', 'inherit'] });
  if (inFd !== undefined) fs.closeSync(inFd); if (outFd !== undefined) fs.closeSync(outFd);
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  assert.equal(code, 0, 'Docker database backup/restore failed');
}
const config = { host: '127.0.0.1', port: Number(process.env.DOCKER_POSTGRES_PORT || 15432), user: 'skillbridge',
  password: process.env.POSTGRES_PASSWORD, max: 1 };
const admin = new pg.Pool({ ...config, database: 'skillbridge' });
let fixture, database;
try {
  await docker(['exec', '-T', 'postgres', 'pg_dump', '--format=custom', '--no-owner', '--no-acl', '-U', 'skillbridge', '-d', 'skillbridge'], null, pending);
  const bytes = fs.readFileSync(pending); assert.equal(bytes.subarray(0, 5).toString(), 'PGDMP');
  if (process.argv.includes('--verify')) {
    database = `skillbridge_docker_restore_${randomUUID().replaceAll('-', '')}`;
    await admin.query(`CREATE DATABASE "${database}"`);
    await docker(['exec', '-T', 'postgres', 'pg_restore', '--exit-on-error', '--single-transaction',
      '--no-owner', '--no-acl', '-U', 'skillbridge', '-d', database], pending);
    fixture = new pg.Pool({ ...config, database });
    const tables = (await admin.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows;
    for (const { tablename } of tables) {
      const quoted = '"' + tablename.replaceAll('"', '""') + '"';
      const digest = async pool => createHash('sha256').update(JSON.stringify((await pool.query(`SELECT to_jsonb(t) AS row FROM ${quoted} t`)).rows.map(r => JSON.stringify(r.row)).sort())).digest('hex');
      assert.equal(await digest(fixture), await digest(admin), `Restored table differs: ${tablename}`);
    }
    report.restoredAndComparedTables = tables.length; report.transactionalRestoreVerified = true;
  }
  fs.renameSync(pending, output);
  Object.assign(report, { status: 'passed', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
    backup: '.local-runtime/docker/skillbridge-docker.dump', finishedAtUtc: new Date().toISOString() });
} catch (error) {
  report.status = 'failed'; report.error = error.message; process.exitCode = 1;
} finally {
  if (fixture) await fixture.end();
  if (database) {
    assert.match(database, /^skillbridge_docker_restore_[a-f0-9]{32}$/);
    await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
  }
  await admin.end();
  if (fs.existsSync(pending)) fs.unlinkSync(pending);
  fs.writeFileSync('docs/docker-release-data-backup.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
