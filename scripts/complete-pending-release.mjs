// Run manually by double-clicking Complete-Pending-Release.cmd.
// This is deliberately not invoked by automated release checks.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const python = path.join(root, 'services/ai/venv/Scripts/python.exe');
const optionalPython = path.join(root, '.local-runtime/optional-python/Scripts/python.exe');
const auditRoot = fs.realpathSync(path.join(root, '.local-runtime/audit-python'));
const receipt = { startedAtUtc: new Date().toISOString(), manualInvocation: true,
  tokenizersRemoved: false, staleAuditMetadataRemoved: false, pipCheckPassed: false, snapshotPrepared: false };
function run(executable, args) {
  const result = spawnSync(executable, args, { cwd: root, windowsHide: true,
    encoding: 'utf8', timeout: 180000 });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error || result.status !== 0) throw new Error(`Preparation failed (${result.status ?? result.error?.code}). Previous ZIP has not been changed.`);
  return result.stdout;
}
try {
  console.log('Removing unused legacy tokenizers (not imported or declared by this project).');
  run(python, ['-m', 'pip', 'uninstall', '-y', 'tokenizers']);
  receipt.tokenizersRemoved = true;
  // pip --target --upgrade leaves old metadata even after installing new code.
  run(optionalPython, ['-c', 'import sys; sys.path.insert(0,sys.argv[1]); import filelock; assert filelock.__version__ == "4.2.4"; print("Patched audit filelock code: 4.2.4")', auditRoot]);
  const stale = path.join(auditRoot, 'filelock-4.1.0.dist-info');
  if (fs.existsSync(stale)) {
    if (fs.realpathSync(stale) !== stale || path.dirname(stale) !== auditRoot) throw new Error('Unexpected stale metadata location; no removal performed.');
    const metadata = fs.readFileSync(path.join(stale, 'METADATA'), 'utf8');
    if (!/^Name: filelock\r?$/m.test(metadata) || !/^Version: 4\.1\.0\r?$/m.test(metadata)) throw new Error('Metadata identity mismatch; no removal performed.');
    fs.rmSync(stale, { recursive: true });
  }
  receipt.staleAuditMetadataRemoved = true;
  run(python, ['-m', 'pip', 'check']); receipt.pipCheckPassed = true;
  console.log('Preparing the final stopped database copy with the existing snapshot helper.');
  run(process.execPath, ['scripts/prepare-release-snapshot.mjs']); receipt.snapshotPrepared = true;
  receipt.finishedAtUtc = new Date().toISOString();
  console.log('SUCCESS: environment cleanup and final snapshot completed. Return to chat and send: final preparation done');
} catch (error) {
  receipt.error = error.message; console.error(error.message); process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(root, 'docs/pending-manual-preparation.json'), JSON.stringify(receipt, null, 2) + '\n');
}
