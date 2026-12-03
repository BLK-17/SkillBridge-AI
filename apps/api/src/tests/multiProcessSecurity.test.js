import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import pg from 'pg';
import { getDbConfig, closeDatabase } from '../services/db.js';
import { jwtSecret } from '../config/env.js';

test('independent API processes share revocation, limits and encrypted generation in an isolated database', { timeout: 45000 }, async () => {
    const config = getDbConfig();
    const host = config.connectionString ? new URL(config.connectionString).hostname : config.host;
    assert.ok(['localhost', '127.0.0.1', '::1', '[::1]'].includes(host), 'Only local disposable databases may be used');
    assert.notEqual(process.env.NODE_ENV, 'production');
    const database = `skillbridge_security_${randomUUID().replaceAll('-', '')}`;
    const admin = new pg.Pool({ ...config, max: 1 });
    const children = []; let isolated, created = false, connectionsDisabled = false;
    try {
        await admin.query(`CREATE DATABASE "${database}"`); created = true;
        const env = { ...process.env, NODE_ENV: 'test', DB_NAME: database, DB_POOL_MAX: '1', JWT_SECRET: jwtSecret,
            SHARED_COORDINATION_BACKEND: 'postgres', TEST_LIMIT_PREFIX: database + ':' };
        if (env.DATABASE_URL) { const url = new URL(env.DATABASE_URL); url.pathname = '/' + database; env.DATABASE_URL = url.toString(); }
        isolated = new pg.Pool({ ...getDbConfig(env), max: 1 });
        // Killing this scratch DB's idle sessions is intentional below.
        isolated.on('error', () => {});
        await isolated.query(await readFile(new URL('../sql/016_security_coordination.sql', import.meta.url), 'utf8'));
        const endpoints = [];
        for (let index = 0; index < 2; index++) {
            const child = fork(new URL('./fixtures/shared-security-child.mjs', import.meta.url), { env, execArgv: [], windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
            children.push(child);
            const message = await Promise.race([once(child, 'message').then(([value]) => value),
                once(child, 'exit').then(() => { throw new Error('Security fixture exited before startup'); }),
                new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Security fixture startup timeout')), 10000); timer.unref(); })]);
            assert.equal(message.ready, true); assert.equal(message.processId, child.pid);
            endpoints.push(`http://127.0.0.1:${message.port}`);
        }
        assert.notEqual(children[0].pid, children[1].pid);
        const token = jwt.sign({ userId: randomUUID(), role: 'student' }, jwtSecret, { expiresIn: '5m' });
        const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
        for (const url of endpoints) assert.equal((await fetch(url + '/private', { headers })).status, 200);
        const limited = await Promise.all(Array.from({ length: 8 }, (_, i) => fetch(endpoints[i % 2] + '/limited', { headers })));
        assert.equal(limited.filter(r => r.status === 200).length, 3);
        assert.equal(limited.filter(r => r.status === 429 && Number(r.headers.get('retry-after')) > 0).length, 5);
        const key = createHash('sha256').update(database).digest('hex');
        const generated = await Promise.all(endpoints.map(async url => {
            const r = await fetch(url + '/generate', { method: 'POST', headers, body: JSON.stringify({ key }) });
            assert.equal(r.status, 200); return r.json();
        }));
        assert.deepEqual(generated[0], generated[1]);
        assert.ok(children.some(child => child.pid === generated[0].processId));
        const stored = (await isolated.query('SELECT encrypted_result FROM ai_generation_leases WHERE request_hash=$1', [key])).rows[0];
        assert.ok(!stored.encrypted_result.includes(generated[0].generationId));
        assert.equal((await fetch(endpoints[0] + '/auth/logout', { method: 'POST', headers })).status, 200);
        assert.equal((await fetch(endpoints[1] + '/private', { headers })).status, 401);
        // Exercise a reversible database outage, not merely pool.end(). The
        // admin connection targets the original DB; only our new DB is denied.
        await admin.query(`ALTER DATABASE "${database}" ALLOW_CONNECTIONS false`);
        connectionsDisabled = true;
        await admin.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1', [database]);
        const recoveryToken = jwt.sign({ userId: randomUUID(), role: 'student' }, jwtSecret, { expiresIn: '5m' });
        for (const url of endpoints) {
            assert.equal((await fetch(url + '/ready', { signal: AbortSignal.timeout(3000) })).status, 503);
            assert.equal((await fetch(url + '/private', { headers: { Authorization: `Bearer ${recoveryToken}` }, signal: AbortSignal.timeout(3000) })).status, 503);
        }
        await admin.query(`ALTER DATABASE "${database}" ALLOW_CONNECTIONS true`);
        connectionsDisabled = false;
        for (const url of endpoints) {
            assert.equal((await fetch(url + '/ready')).status, 200);
            assert.equal((await fetch(url + '/private', { headers })).status, 401, 'revocation survives outage and recovery');
            assert.equal((await fetch(url + '/private', { headers: { Authorization: `Bearer ${recoveryToken}` } })).status, 200);
            assert.equal((await fetch(url + '/limited', { headers: { Authorization: `Bearer ${recoveryToken}` } })).status, 200);
        }
        const recoveredGeneration = await fetch(endpoints[1] + '/generate', { method: 'POST', headers: { ...headers, Authorization: `Bearer ${recoveryToken}` }, body: JSON.stringify({ key: createHash('sha256').update('recovered:' + database).digest('hex') }) });
        assert.equal(recoveredGeneration.status, 200, 'coordination can claim and finish after reconnection');
        const expiredHash = createHash('sha256').update('expired:' + database).digest('hex');
        await isolated.query("INSERT INTO revoked_access_tokens(token_hash,expires_at) VALUES($1,NOW()-INTERVAL '1 minute')", [expiredHash]);
        await isolated.query("INSERT INTO security_rate_windows(bucket,hits,expires_at) VALUES($1,1,NOW()-INTERVAL '1 minute')", [expiredHash]);
        await isolated.query("INSERT INTO ai_generation_leases(request_hash,owner_id,state,expires_at) VALUES($1,$2,'pending',NOW()-INTERVAL '1 minute')", [expiredHash, randomUUID()]);
        const cleanupDone = once(children[1], 'message'); children[1].send('cleanup');
        assert.equal((await cleanupDone)[0].cleanup, true);
        for (const [table, column] of [['revoked_access_tokens', 'token_hash'], ['security_rate_windows', 'bucket'], ['ai_generation_leases', 'request_hash']]) {
            assert.equal((await isolated.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column}=$1`, [expiredHash])).rows[0].n, 0);
        }
        assert.equal((await fetch(endpoints[1] + '/private', { headers })).status, 401, 'cleanup keeps unexpired revocation');
        const outageReady = once(children[0], 'message'); children[0].send('outage');
        assert.equal((await outageReady)[0].outage, true);
        assert.equal((await fetch(endpoints[0] + '/ready')).status, 503);
        const otherToken = jwt.sign({ userId: randomUUID(), role: 'student' }, jwtSecret, { expiresIn: '5m' });
        assert.equal((await fetch(endpoints[0] + '/private', { headers: { Authorization: `Bearer ${otherToken}` } })).status, 503);
        assert.equal((await fetch(endpoints[1] + '/ready')).status, 200);
        const poolState = await (await fetch(endpoints[1] + '/pool')).json();
        assert.ok(poolState.total <= 1); assert.equal(poolState.waiting, 0);
    } finally {
        if (connectionsDisabled && created) await admin.query(`ALTER DATABASE "${database}" ALLOW_CONNECTIONS true`);
        for (const child of children) {
            if (child.exitCode !== null || child.signalCode !== null) continue;
            const ended = once(child, 'exit');
            if (child.connected) child.send('shutdown'); else child.kill();
            const timer = setTimeout(() => child.kill(), 5000); timer.unref();
            await ended; clearTimeout(timer);
        }
        if (isolated) await isolated.end();
        if (created) {
            assert.match(database, /^skillbridge_security_[a-f0-9]{32}$/);
            await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
        }
        await admin.end();
    }
});
test.after(closeDatabase);
