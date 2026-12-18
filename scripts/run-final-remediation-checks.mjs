import { spawn } from 'node:child_process';
import { openSync, closeSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { npmInvocation, verificationStepEnvironment } from './verification-tools.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const evidencePrefix = process.env.READINESS_EVIDENCE_PREFIX || 'remediation';
if (!/^[a-z0-9-]{1,40}$/.test(evidencePrefix)) throw new Error('Invalid evidence prefix.');
mkdirSync(path.join(root, 'docs'), { recursive: true });
const steps = [
    ['regression', ['run', 'test:regression']],
    ['lint', ['run', 'lint']], ['typecheck-contracts', ['run', 'typecheck:contracts']],
    ['build', ['run', 'build']],
    ['production-audit', ['audit', '--omit=dev', '--json']],
    ['full-audit', ['audit', '--json']], ['dependencies', ['ls', '--all']]
];
const results = [];
for (const [name, args] of steps) {
    const invocation = npmInvocation(args);
    const command = `npm ${args.join(' ')}`;
    const log = `docs/${evidencePrefix}-final-${name}.txt`;
    const output = openSync(path.join(root, log), 'w');
    const started = Date.now();
    const child = spawn(invocation.executable, invocation.args, { cwd: root, windowsHide: true,
        env: { ...verificationStepEnvironment(name), NODE_OPTIONS: process.env.NODE_OPTIONS || '--max-old-space-size=256 --max-semi-space-size=1 --v8-pool-size=1',
            UV_THREADPOOL_SIZE: process.env.UV_THREADPOOL_SIZE || '1',
            RAYON_NUM_THREADS: process.env.RAYON_NUM_THREADS || '1' },
        stdio: ['ignore', output, output] });
    closeSync(output);
    let failure;
    const code = await new Promise(resolve => {
        child.once('error', error => { failure = error.message; resolve(1); });
        child.once('close', value => resolve(value ?? 1));
    });
    results.push({ name, command, exit: code, ...(failure ? { error: failure } : {}), seconds: Math.round((Date.now() - started) / 100) / 10, log });
    writeFileSync(path.join(root, `docs/${evidencePrefix}-final-command-results.json`), JSON.stringify(results, null, 2) + '\n');
    console.log(`${name}: exit ${code}`);
}
process.exitCode = results.some(result => result.exit !== 0) ? 1 : 0;
