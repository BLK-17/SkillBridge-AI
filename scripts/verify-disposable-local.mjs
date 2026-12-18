// Run regression against a new, loopback-only cluster; never opens native project PGDATA.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('../', import.meta.url));
const bin = path.join(root, '.local-runtime/node_modules/@embedded-postgres/windows-x64/native/bin');
if (process.platform !== 'win32' || !fs.existsSync(path.join(bin, 'initdb.exe'))) {
  throw new Error('This verification helper requires the bundled Windows PostgreSQL runtime. Use Docker verification otherwise.');
}
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'skillbridge-disposable-check-'));
const data = path.join(temporary, 'data');
const reserve = createServer();
await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
const port = reserve.address().port;
await new Promise(resolve => reserve.close(resolve));
let server;
const receipt = { startedAtUtc: new Date().toISOString(), newCluster: data,
  originalNativeDataOpened: false, externalProvidersEnabled: false, steps: [] };
async function run(command, args, env = process.env) {
  const child = spawn(command, args, { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const exit = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  if (exit) throw new Error(`${path.basename(command)} failed with exit ${exit}`);
  return output;
}
try {
  await run(path.join(bin, 'initdb.exe'), ['-D', data, '-U', 'skillbridge', '--auth=trust', '--encoding=UTF8', '--locale=C']);
  const log = fs.openSync(path.join(temporary, 'postgres.log'), 'a');
  try { server = spawn(path.join(bin, 'postgres.exe'), ['-D', data, '-h', '127.0.0.1', '-p', String(port),
    '-c', 'shared_buffers=16MB', '-c', 'max_connections=30'], { cwd: root, windowsHide: true, stdio: ['ignore', log, log] }); }
  finally { fs.closeSync(log); }
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error('Disposable PostgreSQL exited during startup.');
    const client = new pg.Client({ host: '127.0.0.1', port, user: 'skillbridge', database: 'postgres', connectionTimeoutMillis: 1000 });
    try { await client.connect(); await client.query('CREATE DATABASE skillbridge'); ready = true; }
    catch { /* Await only this newly created cluster. */ }
    finally { await client.end().catch(() => {}); }
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  if (!ready) throw new Error('Disposable PostgreSQL did not become ready.');
  const env = { ...process.env, DOCKER_POSTGRES_PORT: String(port), POSTGRES_PASSWORD: 'disposable-test-only',
    DB_HOST: '127.0.0.1', DB_PORT: String(port), DB_USER: 'skillbridge', DB_NAME: 'skillbridge',
    DB_PASSWORD: 'disposable-test-only', DATABASE_URL: '', READINESS_EVIDENCE_PREFIX: 'stabilization' };
  for (const provider of ['GROQ', 'NVIDIA', 'OPENROUTER', 'GEMINI']) env[`${provider}_API_KEY`] = 'replace_me_offline_verification';
  console.log('New disposable local database ready; running isolated regression and quality gates.');
  console.log(await run(process.execPath, ['scripts/stabilization-checks.mjs', '--quality-only'], env));
  receipt.steps.push({ command: 'node scripts/stabilization-checks.mjs --quality-only', exit: 0 });
  console.log(await run(process.execPath, ['scripts/verify-live-interview.mjs', '--offline'], env));
  receipt.steps.push({ command: 'node scripts/verify-live-interview.mjs --offline', exit: 0 });
  const client = new pg.Client({ host: '127.0.0.1', port, user: 'skillbridge', database: 'postgres' });
  try { await client.connect(); const result = await client.query("SELECT count(*) FROM pg_database WHERE datname ~ '^skillbridge_(stabilize|interview)_'");
    receipt.remainingFixtureDatabases = Number(result.rows[0].count);
    if (receipt.remainingFixtureDatabases) throw new Error('Fixture cleanup incomplete.');
  } finally { await client.end(); }
  receipt.status = 'passed';
} catch (error) {
  receipt.status = 'failed'; receipt.error = error.message; process.exitCode = 1;
} finally {
  if (server && server.exitCode === null) {
    try { await run(path.join(bin, 'pg_ctl.exe'), ['-D', data, '-m', 'fast', '-w', 'stop']); receipt.clusterStopped = true; }
    catch { receipt.clusterStopped = false; process.exitCode = 1; }
  }
  receipt.finishedAtUtc = new Date().toISOString();
  fs.writeFileSync(path.join(root, 'docs/current-disposable-verification.json'), JSON.stringify(receipt, null, 2) + '\n');
  console.log(JSON.stringify(receipt));
}
