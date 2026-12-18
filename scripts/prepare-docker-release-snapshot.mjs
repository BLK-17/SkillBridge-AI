// Snapshot the current Docker database, leaving the separate native DB untouched.
// Rebuild only a disposable release copy without role password verifiers.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

process.loadEnvFile('.env');
const compose = ['compose', '--project-name', 'skillbridge-ai'];
const suffix = randomUUID().replaceAll('-', '');
const volume = `skillbridge_release_${suffix}`, clone = `skillbridge-release-${suffix}`;
const cleanVolume = `${volume}_clean`, cleanClone = `${clone}-clean`;
const report = { startedAtUtc: new Date().toISOString(), source: 'skillbridge-ai Docker PostgreSQL',
  nativeDatabaseModified: false, sourceDataModified: false, originalRestored: false };
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'skillbridge-docker-offline-'));
const snapshot = path.join(temporary, 'postgres-data');
let restoreNeeded = false, volumeCreated = false, cloneCreated = false, cleanCreated = false, cleanVolumeCreated = false;
async function docker(args, input) {
  const inFd = input ? fs.openSync(input, 'r') : undefined;
  const child = spawn('docker', args, { windowsHide: true, stdio: [inFd ?? 'ignore', 'pipe', 'pipe'] });
  if (inFd !== undefined) fs.closeSync(inFd);
  let output = '', errors = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { errors += chunk; });
  const exit = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  if (exit) throw new Error(`Docker snapshot step failed (${args[0]}, exit ${exit}); ${errors.slice(-400)}`);
  return output.trim();
}
try {
  const id = await docker([...compose, 'ps', '-q', 'postgres']);
  if (!/^[a-f0-9]{12,64}$/.test(id)) throw new Error('The project Docker PostgreSQL must be running.');
  const users = await docker([...compose, 'exec', '-T', 'postgres', 'psql', '-U', 'skillbridge', '-d', 'skillbridge', '-Atc', 'SELECT count(*) FROM users']);
  if (users !== '0') throw new Error('Credential-free snapshot refused: Docker has user accounts. Preserve those privately and review a sanitized export separately.');
  await docker(['volume', 'create', volume]); volumeCreated = true;
  try {
    restoreNeeded = true;
    await docker([...compose, 'stop', '--timeout', '30', 'postgres']);
    const control = await docker(['run', '--rm', '--volumes-from', `${id}:ro`, '--entrypoint', 'pg_controldata', 'postgres:18.6-alpine', '/var/lib/postgresql/18/docker']);
    if (!/^Database cluster state:\s+shut down\s*$/m.test(control)) throw new Error('Source Docker database was not cleanly stopped.');
    await docker(['run', '--rm', '--volumes-from', `${id}:ro`, '--mount', `type=volume,source=${volume},target=/stage`,
      '--entrypoint', 'sh', 'postgres:18.6-alpine', '-c', 'cp -a /var/lib/postgresql/18/docker /stage/data']);
    report.cleanSourceCopyAtUtc = new Date().toISOString();
  } finally {
    if (restoreNeeded) {
      await docker([...compose, 'start', 'postgres']);
      report.originalRestored = true; restoreNeeded = false;
    }
  }
  await docker(['run', '-d', '--name', clone, '--network', 'none', '--mount', `type=volume,source=${volume},target=/var/lib/postgresql`,
    '-e', 'PGDATA=/var/lib/postgresql/data', 'postgres:18.6-alpine']); cloneCreated = true;
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try { await docker(['exec', clone, 'pg_isready', '-U', 'skillbridge', '-d', 'skillbridge']); ready = true; break; }
    catch { await new Promise(resolve => setTimeout(resolve, 500)); }
  }
  if (!ready) throw new Error('Disposable snapshot copy failed readiness.');
  // Rebuild only the release copy logically into a new isolated cluster.
  // This avoids retaining old role verifiers in dead catalog pages or WAL.
  const sqlFile = path.join(temporary, 'project.sql');
  fs.writeFileSync(sqlFile, await docker(['exec', clone, 'pg_dump', '--no-owner', '--no-acl', '-U', 'skillbridge', '-d', 'skillbridge']));
  await docker(['volume', 'create', cleanVolume]); cleanVolumeCreated = true;
  await docker(['run', '-d', '--name', cleanClone, '--network', 'none',
    '--mount', `type=volume,source=${cleanVolume},target=/var/lib/postgresql`,
    '-e', 'POSTGRES_USER=skillbridge', '-e', 'POSTGRES_DB=skillbridge', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:18.6-alpine']); cleanCreated = true;
  ready = false;
  for (let i = 0; i < 60; i++) {
    try { await docker(['exec', cleanClone, 'pg_isready', '-U', 'skillbridge', '-d', 'skillbridge']);
      // The entrypoint's temporary initialization server must have stopped.
      const command = await docker(['exec', cleanClone, 'cat', '/proc/1/comm']);
      if (command === 'postgres') { ready = true; break; }
    } catch { /* Await initialization in our isolated disposable container. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error('Credential-free release cluster failed readiness.');
  await docker(['exec', '-i', cleanClone, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'skillbridge', '-d', 'skillbridge'], sqlFile);
  const tables = (await docker(['exec', clone, 'psql', '-U', 'skillbridge', '-d', 'skillbridge', '-Atc', "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename"])).split('\n');
  for (const table of tables) {
    if (!/^[a-z_]+$/.test(table)) throw new Error('Unsafe table name in release validation.');
    const sql = `SELECT md5(COALESCE(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),'')) FROM "${table}" t`;
    const sourceHash = await docker(['exec', clone, 'psql', '-U', 'skillbridge', '-d', 'skillbridge', '-Atc', sql]);
    const releaseHash = await docker(['exec', cleanClone, 'psql', '-U', 'skillbridge', '-d', 'skillbridge', '-Atc', sql]);
    if (sourceHash !== releaseHash) throw new Error(`Release table differs from clean source: ${table}`);
  }
  report.comparedPublicTables = tables.length;
  const verifiers = await docker(['exec', cleanClone, 'psql', '-U', 'skillbridge', '-d', 'skillbridge', '-Atc', 'SELECT count(*) FROM pg_authid WHERE rolpassword IS NOT NULL']);
  if (verifiers !== '0') throw new Error('Release-copy role passwords were not removed.');
  await docker(['exec', cleanClone, 'psql', '-U', 'skillbridge', '-d', 'skillbridge', '-c', 'CHECKPOINT']);
  await docker(['stop', '--time', '30', cleanClone]);
  const control = await docker(['run', '--rm', '--mount', `type=volume,source=${cleanVolume},target=/stage,readonly`,
    '--entrypoint', 'pg_controldata', 'postgres:18.6-alpine', '/stage/18/docker']);
  if (!/^Database cluster state:\s+shut down\s*$/m.test(control)) throw new Error('Release copy was not cleanly stopped.');
  await docker(['cp', `${cleanClone}:/var/lib/postgresql/18/docker`, snapshot]);
  if (fs.existsSync(path.join(snapshot, 'postmaster.pid'))) throw new Error('Snapshot contains a running marker.');
  Object.assign(report, { status: 'passed', snapshot, clusterState: 'shut down',
    releaseCopyHasUsers: false, releaseCopyRolePasswordCount: 0, snapshotKind: 'Linux Docker PostgreSQL 18',
    nativeAccountsIncluded: false, finishedAtUtc: new Date().toISOString() });
} catch (error) {
  report.status = 'failed'; report.error = error.message; process.exitCode = 1;
} finally {
  if (restoreNeeded) { try { await docker([...compose, 'start', 'postgres']); report.originalRestored = true; } catch { report.originalRestored = false; process.exitCode = 1; } }
  if (cloneCreated) await docker(['rm', '-f', clone]);
  if (cleanCreated) await docker(['rm', '-f', cleanClone]);
  if (volumeCreated) await docker(['volume', 'rm', volume]);
  if (cleanVolumeCreated) await docker(['volume', 'rm', cleanVolume]);
  fs.writeFileSync('docs/stabilization-docker-snapshot.json', JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
