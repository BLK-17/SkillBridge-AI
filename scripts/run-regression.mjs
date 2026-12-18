import '../apps/api/src/config/env.js';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdirSync, createWriteStream, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jwtSecret } from '../apps/api/src/config/env.js';
import { query, closeDatabase } from '../apps/api/src/services/db.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dbHost = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).hostname : process.env.DB_HOST || 'localhost';
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1', '[::1]'].includes(dbHost)) {
    throw new Error('Regression tests require a local non-production database. They create and clean disposable fixtures.');
}
// Fail before starting listeners/fixtures if the database is unavailable.
try { await query('SELECT 1'); }
finally { await closeDatabase(); }
const reserve = createServer();
await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
const port = reserve.address().port;
await new Promise(resolve => reserve.close(resolve));
const env = { ...process.env, NODE_ENV: 'test', DB_POOL_MAX: '3', JWT_SECRET: jwtSecret, PORT: String(port), AUTO_INIT_DB: 'false', TEST_API_URL: `http://127.0.0.1:${port}/api` };
for (const name of ['GROQ', 'GEMINI', 'OPENROUTER', 'NVIDIA']) env[`${name}_API_KEY`] = 'replace_me_offline_regression';
mkdirSync(new URL('../.local-runtime/', import.meta.url), { recursive: true });
const log = createWriteStream(new URL('../.local-runtime/regression-api.log', import.meta.url));
const api = spawn(process.execPath, ['apps/api/src/server.js'], { cwd: root, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
api.stdout.pipe(log);
api.stderr.pipe(log);
let tests;
try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
        if (api.exitCode !== null) throw new Error('Regression API exited; inspect .local-runtime/regression-api.log');
        try { ready = (await fetch(`${env.TEST_API_URL}/health`, { signal: AbortSignal.timeout(500) })).ok; } catch { /* Wait for startup. */ }
        if (ready) break;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error('Regression API did not become ready.');
    console.log(`Isolated regression API ready on port ${port}; external AI calls disabled.`);
    for (const workspace of ['api', 'web']) {
        const cwd = path.join(root, 'apps', workspace);
        const files = readdirSync(path.join(cwd, 'src/tests')).filter(name => name.endsWith('.test.js')).sort()
            .map(name => path.join('src/tests', name));
        console.log(`Running all ${workspace} test files (${files.length}).`);
        tests = spawn(process.execPath, ['--test', '--test-concurrency=1', ...files], { cwd, env, windowsHide: true, stdio: 'inherit' });
        const code = await new Promise((resolve, reject) => { tests.once('error', reject); tests.once('exit', resolve); });
        if (code) { process.exitCode = code; break; }
    }
} finally {
    if (tests && tests.exitCode === null) tests.kill();
    if (api.exitCode === null) {
        api.kill();
        await new Promise(resolve => { api.once('exit', resolve); setTimeout(resolve, 5000).unref(); });
    }
    log.end();
}
