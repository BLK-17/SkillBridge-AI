// Run manually through Prepare-Release-Snapshot.cmd before final packaging.
// Never reset data, remove PID files, kill processes, or change firewall rules.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = path.join(root, '.local-runtime/postgres-data');
const bin = path.join(root, '.local-runtime/node_modules/@embedded-postgres/windows-x64/native/bin');
const control = path.join(root, '.local-runtime/postgres-tools/pg_controldata.exe');
const evidence = path.join(root, 'docs/release-db-snapshot.json');
const receipt = { startedAtUtc: new Date().toISOString(), manualInvocation: true,
  source: data, snapshot: null, copyComplete: false, originalReadyAfterCopy: false,
  firewallChanged: false, dataReset: false };

function run(executable, args, timeout = 60000) {
  const result = spawnSync(executable, args, { cwd: root, encoding: 'utf8',
    windowsHide: true, timeout, env: { ...process.env, LC_ALL: 'C',
      PATH: bin + path.delimiter + process.env.PATH } });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error || result.status !== 0) {
    throw new Error(`${path.basename(executable)} failed (${result.status ?? result.error?.code}). See the output above.`);
  }
  return result.stdout;
}

function requireClean(directory) {
  if (fs.existsSync(path.join(directory, 'postmaster.pid'))) {
    throw new Error('Database still has a running marker. No copy will be accepted.');
  }
  const output = run(control, [directory], 30000);
  if (!/^Database cluster state:\s+shut down\s*$/m.test(output)) {
    throw new Error('Database control data does not confirm a clean shutdown.');
  }
}

let restoreNeeded = false;
try {
  if (process.platform !== 'win32') throw new Error('This helper is for this Windows checkout.');
  for (const required of [path.join(data, 'PG_VERSION'), control, path.join(bin, 'pg_ctl.exe')]) {
    if (!fs.existsSync(required)) throw new Error('Required existing database/runtime file is missing; nothing will be initialized.');
  }
  console.log('Starting the original local database and waiting for authenticated readiness...');
  // Recovery, if required, is performed by PostgreSQL itself using existing WAL.
  run(process.execPath, ['scripts/local-postgres.mjs', 'start'], 90000);
  restoreNeeded = true;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'skillbridge-final-offline-'));
  receipt.snapshot = path.join(temp, 'postgres-data');
  console.log('Taking a clean offline copy. The original database will restart immediately afterward.');
  run(path.join(bin, 'pg_ctl.exe'), ['-D', data, '-m', 'fast', '-w', '-t', '30', 'stop'], 40000);
  requireClean(data);
  fs.cpSync(data, receipt.snapshot, { recursive: true, errorOnExist: true, force: false });
  requireClean(receipt.snapshot);
  receipt.copyComplete = true;
} catch (error) {
  receipt.error = error.message;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (restoreNeeded) {
    try {
      run(process.execPath, ['scripts/local-postgres.mjs', 'start'], 90000);
      receipt.originalReadyAfterCopy = true;
    } catch (error) {
      receipt.restoreError = error.message;
      process.exitCode = 1;
    }
  }
  receipt.finishedAtUtc = new Date().toISOString();
  fs.writeFileSync(evidence, JSON.stringify(receipt, null, 2) + '\n');
}
if (receipt.copyComplete && receipt.originalReadyAfterCopy) {
  console.log('SUCCESS: clean database copy prepared and original database ready.');
  console.log('Return to the chat and send: snapshot done');
} else {
  console.error('Snapshot preparation incomplete. Send the error above to the chat.');
}
