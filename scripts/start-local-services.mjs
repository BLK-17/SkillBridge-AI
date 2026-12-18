import { spawn, spawnSync } from 'node:child_process';
import { openSync, closeSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const database = spawnSync(process.execPath, ['scripts/local-postgres.mjs', 'start'], { cwd: root, windowsHide: true, stdio: 'inherit' });
if (database.status !== 0) throw new Error('Local database startup failed.');
mkdirSync(path.join(root, '.local-runtime'), { recursive: true });
for (const service of [
    { name: 'api', port: 4000, entry: 'apps/api/src/server.js', directory: 'apps/api', args: [], probe: '/api/health' },
    { name: 'web', port: 5173, entry: 'node_modules/vite/bin/vite.js', directory: 'apps/web', args: ['--host', '127.0.0.1'], probe: '/' }
]) {
    const url = `http://127.0.0.1:${service.port}${service.probe}`;
    try {
        await fetch(url, { signal: AbortSignal.timeout(1000) });
        console.log(`${service.name} port ${service.port} already responds; existing process left unchanged.`);
        continue;
    } catch { /* Start the requested local service. */ }
    const stdout = openSync(path.join(root, `.local-runtime/${service.name}.stdout.log`), 'a');
    const stderr = openSync(path.join(root, `.local-runtime/${service.name}.stderr.log`), 'a');
    // Direct inherited file handles survive launcher exit; PowerShell's redirected
    // pipe pumps can close underneath a detached server's later console writes.
    const child = spawn(process.execPath, [path.join(root, service.entry), ...service.args], {
        cwd: path.join(root, service.directory), env: process.env, detached: true,
        windowsHide: true, stdio: ['ignore', stdout, stderr]
    });
    closeSync(stdout); closeSync(stderr); child.unref();
    let ready = false;
    for (let attempt = 0; attempt < 90; attempt++) {
        if (child.exitCode !== null) throw new Error(`${service.name} exited during startup; inspect .local-runtime logs.`);
        try { ready = (await fetch(url, { signal: AbortSignal.timeout(1000) })).ok; } catch { /* Await startup. */ }
        if (ready) break;
        await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (!ready) throw new Error(`${service.name} did not become ready; inspect .local-runtime logs.`);
    console.log(`${service.name} started (process ${child.pid}).`);
}
console.log('SkillBridge: http://localhost:5173');
