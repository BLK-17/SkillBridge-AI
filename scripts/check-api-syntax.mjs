import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(entry => entry.isDirectory()
    ? filesIn(join(directory, entry.name))
    : /\.m?js$/.test(entry.name) ? [join(directory, entry.name)] : []));
  return files.flat();
}

const files = await filesIn(fileURLToPath(new URL('../apps/api/src/', import.meta.url)));
let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) {
    failed += 1;
    process.stderr.write(result.stderr || String(result.error || `Failed: ${file}`));
  }
}
console.log(`API syntax: ${files.length - failed}/${files.length} files passed.`);
process.exitCode = failed ? 1 : 0;
