import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadOptionalLocalEnv, verificationDatabaseConfig, resolveNpmCli, npmInvocation, verificationStepEnvironment } from './verification-tools.mjs';

test('build uses production behavior without changing regression or parent environment', () => {
    const env = { NODE_ENV: 'test', DB_NAME: 'disposable-only' };
    assert.deepEqual(verificationStepEnvironment('build', env), { NODE_ENV: 'production', DB_NAME: 'disposable-only' });
    assert.equal(verificationStepEnvironment('regression', env).NODE_ENV, 'test');
    assert.equal(env.NODE_ENV, 'test');
});

test('CI admin connection is explicit and takes precedence over local application values', () => {
    const config = verificationDatabaseConfig({ NODE_ENV: 'test',
        VERIFY_DB_HOST: '127.0.0.1', VERIFY_DB_PORT: '5432', VERIFY_DB_ADMIN_DATABASE: 'postgres',
        VERIFY_DB_USER: 'postgres', VERIFY_DB_PASSWORD: 'ci-only',
        DB_HOST: 'remote.example.invalid', DB_PORT: '5433', DB_NAME: 'existing-data', DB_USER: 'app',
        DB_PASSWORD: 'app-only', DOCKER_POSTGRES_PORT: '15432' });
    assert.deepEqual(config, { host: '127.0.0.1', port: 5432, database: 'postgres', user: 'postgres',
        password: 'ci-only', max: 1, connectionTimeoutMillis: 10000 });
});

test('legacy disposable Windows helper connection remains supported', () => {
    const config = verificationDatabaseConfig({ DOCKER_POSTGRES_PORT: '25123', POSTGRES_PASSWORD: 'local-only',
        DB_HOST: '127.0.0.1', DB_PORT: '5433', DB_USER: 'skillbridge' });
    assert.equal(config.port, 25123);
    assert.equal(config.database, 'skillbridge');
    assert.equal(config.password, 'local-only');
});

test('production, remote hosts and malformed ports are rejected before connecting', () => {
    assert.throws(() => verificationDatabaseConfig({ NODE_ENV: 'production' }), /production/);
    for (const host of ['db', '0.0.0.0', '127.0.0.1.example.invalid', 'remote.example.invalid']) {
        assert.throws(() => verificationDatabaseConfig({ VERIFY_DB_HOST: host }), /loopback/);
    }
    for (const port of ['0', '65536', '-1', '5432x', '5432; echo bad', '1.5']) {
        assert.throws(() => verificationDatabaseConfig({ VERIFY_DB_PORT: port }), /valid PostgreSQL port/);
    }
    for (const host of ['localhost', '127.0.0.1', '::1']) {
        assert.equal(verificationDatabaseConfig({ VERIFY_DB_HOST: host }).host, host);
    }
});

test('a missing .env is allowed in a clean checkout', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'skillbridge-env-check-'));
    try { assert.doesNotThrow(() => loadOptionalLocalEnv(path.join(directory, '.env'))); }
    finally { fs.rmdirSync(directory); }
});

test('npm runs through node with literal arguments even when paths contain spaces', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'skillbridge portable & npm-'));
    const cli = path.join(directory, 'npm-cli.js');
    try {
        fs.writeFileSync(cli, 'process.stdout.write(JSON.stringify(process.argv.slice(2)));');
        const args = ['run', 'example with spaces', '$(echo should-not-run); & literal'];
        const invocation = npmInvocation(args, { env: { npm_execpath: cli } });
        assert.equal(invocation.executable, process.execPath);
        assert.deepEqual(invocation.args, [fs.realpathSync(cli), ...args]);
        const child = spawnSync(invocation.executable, invocation.args, { encoding: 'utf8', shell: false });
        assert.equal(child.status, 0, child.stderr);
        assert.deepEqual(JSON.parse(child.stdout), args);
    } finally {
        fs.unlinkSync(cli); fs.rmdirSync(directory);
    }
});

test('npm resolution supports Node installation layout and refuses a shell launcher', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'skillbridge-npm-layout-'));
    const installedCli = path.join(directory, 'node_modules/npm/bin/npm-cli.js');
    try {
        assert.throws(() => resolveNpmCli({ env: { npm_execpath: path.join(directory, 'npm.cmd') },
            execPath: path.join(directory, 'node') }), /Cannot locate npm-cli/);
        fs.mkdirSync(path.dirname(installedCli), { recursive: true });
        fs.writeFileSync(installedCli, '');
        assert.equal(resolveNpmCli({ env: {}, execPath: path.join(directory, 'node') }), fs.realpathSync(installedCli));
    } finally {
        // Remove only files/directories this test created, without recursive deletion.
        if (fs.existsSync(installedCli)) fs.unlinkSync(installedCli);
        for (const segment of ['node_modules/npm/bin', 'node_modules/npm', 'node_modules', '']) {
            const target = path.join(directory, segment);
            if (fs.existsSync(target)) fs.rmdirSync(target);
        }
    }
});
