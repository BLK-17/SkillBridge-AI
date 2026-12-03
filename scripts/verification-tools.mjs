import fs from 'node:fs';
import path from 'node:path';

// A checkout in CI does not contain .env. Existing shell values still take
// precedence when a developer has a local file.
export function loadOptionalLocalEnv(filename) {
    if (fs.existsSync(filename)) process.loadEnvFile(filename);
}

export function verificationDatabaseConfig(env = process.env) {
    if (env.NODE_ENV === 'production') throw new Error('Verification must not run in production.');
    const host = env.VERIFY_DB_HOST || env.DB_HOST || '127.0.0.1';
    if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
        throw new Error('Verification requires a loopback PostgreSQL host.');
    }
    // VERIFY_DB_* is the explicit CI/admin connection. Keep the Docker port
    // fallback for the supported existing Windows disposable-cluster helper.
    const rawPort = env.VERIFY_DB_PORT || env.DOCKER_POSTGRES_PORT || env.DB_PORT || '15432';
    if (!/^\d+$/.test(String(rawPort)) || Number(rawPort) < 1 || Number(rawPort) > 65535) {
        throw new Error('Verification requires a valid PostgreSQL port.');
    }
    return {
        host, port: Number(rawPort),
        database: env.VERIFY_DB_ADMIN_DATABASE || 'skillbridge',
        user: env.VERIFY_DB_USER || env.DB_USER || 'skillbridge',
        password: env.VERIFY_DB_PASSWORD || env.POSTGRES_PASSWORD || env.DB_PASSWORD,
        max: 1, connectionTimeoutMillis: 10000,
    };
}

// Invoke npm's JavaScript entry point with node on both Windows and Unix.
// No cmd.exe, shell interpolation or quoting of workspace paths is needed.
export function resolveNpmCli({ env = process.env, execPath = process.execPath } = {}) {
    const nodeDirectory = path.dirname(execPath);
    const candidates = [
        env.npm_execpath,
        path.join(nodeDirectory, 'node_modules/npm/bin/npm-cli.js'),
        path.resolve(nodeDirectory, '../lib/node_modules/npm/bin/npm-cli.js'),
    ];
    for (const directory of (env.PATH || env.Path || '').split(path.delimiter).filter(Boolean)) {
        candidates.push(path.join(directory, 'npm'), path.join(directory, 'npm-cli.js'),
            path.join(directory, 'node_modules/npm/bin/npm-cli.js'));
    }
    for (const candidate of candidates.filter(Boolean)) {
        try {
            const resolved = fs.realpathSync(candidate);
            if (path.basename(resolved) === 'npm-cli.js' && fs.statSync(resolved).isFile()) return resolved;
        } catch { /* Try the next installed npm location. */ }
    }
    throw new Error('Cannot locate npm-cli.js. Run verification through npm run verify:integration with a supported Node/npm installation.');
}

export function npmInvocation(args, options = {}) {
    return { executable: options.execPath || process.execPath, args: [resolveNpmCli(options), ...args] };
}

export function verificationStepEnvironment(name, env = process.env) {
    return { ...env, ...(name === 'build' ? { NODE_ENV: 'production' } : {}) };
}
