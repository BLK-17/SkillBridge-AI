import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
for (const arg of args) if (!['--import-local-data', '--restore-docker-backup', '--no-build'].includes(arg)) throw new Error(`Unknown option: ${arg}`);
if (args.has('--import-local-data') && args.has('--restore-docker-backup')) throw new Error('Choose one import source.');
if (fs.existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));
const dockerEnv = path.join(root, '.env.docker');
if (!fs.existsSync(dockerEnv)) {
  fs.writeFileSync(dockerEnv, `DOCKER_JWT_SECRET=${randomBytes(32).toString('hex')}\n`, { flag: 'wx', mode: 0o600 });
  console.log('Created private .env.docker for the Docker authentication secret.');
}
process.loadEnvFile(dockerEnv);
if (String(process.env.DOCKER_JWT_SECRET || '').length < 32) throw new Error('Set a unique 32+ character DOCKER_JWT_SECRET in .env.docker.');
const compose = ['compose', '--project-name', 'skillbridge-ai'];
const env = { ...process.env, COMPOSE_PARALLEL_LIMIT: process.env.COMPOSE_PARALLEL_LIMIT || '2' };

async function run(executable, command, { capture = false, input, extraEnv = {} } = {}) {
  const inputFile = input ? fs.openSync(input, 'r') : undefined;
  const child = spawn(executable, command, { cwd: root, windowsHide: true,
    env: { ...env, ...extraEnv }, stdio: [inputFile ?? 'ignore', capture ? 'pipe' : 'inherit', 'inherit'] });
  if (inputFile !== undefined) fs.closeSync(inputFile);
  let output = '';
  if (capture) child.stdout.on('data', chunk => { output += chunk; });
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  if (code !== 0) throw new Error(`Preparation command failed (exit ${code}); existing data has not been reset.`);
  return output.trim();
}
const docker = (command, options) => run('docker', command, options);

async function requireEmptyTarget() {
  await docker([...compose, 'up', '-d', '--wait', '--wait-timeout', '120', 'postgres']);
  const count = await docker([...compose, 'exec', '-T', 'postgres', 'psql', '-U', 'skillbridge', '-d', 'skillbridge',
    '-Atc', "SELECT count(*) FROM pg_tables WHERE schemaname='public'"], { capture: true });
  if (count !== '0') throw new Error('Docker database is not empty. Import refused; no existing Docker data was overwritten. Start normally without --import-local-data.');
}

async function importLocalData() {
  // Use a logical export; Windows PGDATA cannot be mounted into Linux PostgreSQL.
  await requireEmptyTarget();
  let host = process.env.DB_HOST || '127.0.0.1', port = process.env.DB_PORT || '5433';
  let user = process.env.DB_USER || 'skillbridge', database = process.env.DB_NAME || 'skillbridge';
  let password = process.env.DB_PASSWORD || '';
  if (process.env.DATABASE_URL) {
    const url = new URL(process.env.DATABASE_URL);
    host = url.hostname; port = url.port || '5432'; user = decodeURIComponent(url.username);
    database = decodeURIComponent(url.pathname.slice(1)); password = decodeURIComponent(url.password);
  }
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) throw new Error('Only an existing local database may be imported by this helper.');
  const backup = path.join(root, '.local-runtime', 'docker');
  fs.mkdirSync(backup, { recursive: true });
  const dump = path.join(backup, 'skillbridge-local.dump');
  console.log('Taking a read-only logical export of the local database; original data stays in place.');
  const nativeDump = path.join(root, '.local-runtime/postgres-tools/pg_dump.exe');
  let exportMethod = 'Docker PostgreSQL 18 pg_dump';
  if (process.platform === 'win32' && fs.existsSync(nativeDump)) {
    const dumpEnv = { PGPASSWORD: password, PGCONNECT_TIMEOUT: '10',
      PATH: path.join(root, '.local-runtime/node_modules/@embedded-postgres/windows-x64/native/bin') + path.delimiter + process.env.PATH };
    const version = await run(nativeDump, ['--version'], { capture: true, extraEnv: dumpEnv });
    if (!/PostgreSQL\) 18\./.test(version)) throw new Error('The native dump utility must match PostgreSQL major 18.');
    await run(nativeDump, ['--format=custom', '--no-owner', '--no-acl', '--no-password', `--file=${dump}`,
      `--host=${host}`, `--port=${port}`, `--username=${user}`, `--dbname=${database}`], { extraEnv: dumpEnv });
    exportMethod = version;
  } else {
    await docker(['run', '--rm', '--mount', `type=bind,source=${backup},target=/backup`, '-e', 'PGPASSWORD', '-e', 'PGCONNECT_TIMEOUT=10',
      'postgres:18.6-alpine', 'pg_dump', '--format=custom', '--no-owner', '--no-acl', '--no-password',
      '--file=/backup/skillbridge-local.dump', '--host=host.docker.internal', `--port=${port}`, `--username=${user}`, `--dbname=${database}`],
    { extraEnv: { PGPASSWORD: password } });
  }
  if (fs.statSync(dump).size < 5) throw new Error('Database export was empty; import cancelled.');
  console.log('Restoring into the new Docker database in one transaction.');
  await docker([...compose, 'exec', '-T', 'postgres', 'pg_restore', '--exit-on-error', '--single-transaction',
    '--no-owner', '--no-acl', '--username=skillbridge', '--dbname=skillbridge'], { input: dump });
  fs.writeFileSync(path.join(backup, 'import-receipt.json'), JSON.stringify({ importedAtUtc: new Date().toISOString(),
    source: 'Existing local PostgreSQL; read-only pg_dump', target: 'skillbridge-ai Docker PostgreSQL 18',
    originalDataPreserved: true, emptyTargetRequired: true, transactionalRestore: true,
    exportMethod,
    dumpBytes: fs.statSync(dump).size }, null, 2) + '\n');
}

try {
  await docker(['info', '--format', '{{.ServerVersion}}']);
  if (!args.has('--no-build')) {
    console.log('Building current API, web and AI images.');
    await docker([...compose, 'build', '--pull', 'api', 'web', 'ai']);
  }
  if (args.has('--import-local-data')) await importLocalData();
  if (args.has('--restore-docker-backup')) {
    await requireEmptyTarget();
    const backup = path.join(root, '.local-runtime/docker/skillbridge-docker.dump');
    const receipt = JSON.parse(fs.readFileSync(path.join(root, 'docs/docker-release-data-backup.json'), 'utf8'));
    const bytes = fs.readFileSync(backup);
    if (bytes.subarray(0, 5).toString() !== 'PGDMP' || receipt.status !== 'passed'
      || createHash('sha256').update(bytes).digest('hex') !== receipt.sha256) throw new Error('Docker backup verification failed.');
    await docker([...compose, 'exec', '-T', 'postgres', 'pg_restore', '--exit-on-error', '--single-transaction',
      '--no-owner', '--no-acl', '--username=skillbridge', '--dbname=skillbridge'], { input: backup });
  }
  console.log('Starting database, migrations, API, AI and web; waiting for health checks.');
  await docker([...compose, 'up', '-d', '--wait', '--wait-timeout', '180']);
  console.log(`SUCCESS: SkillBridge Docker is ready at http://localhost:${process.env.DOCKER_WEB_PORT || '8080'}`);
  console.log('Normal restart: double-click Start-Docker.cmd. Existing Docker data is retained.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
