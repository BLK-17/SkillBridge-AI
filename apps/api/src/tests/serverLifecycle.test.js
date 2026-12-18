import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { serverLifecycle, readinessHandler } from '../services/serverLifecycle.js';

const silent = { log() {}, error() {} };

test('readiness distinguishes a live process from an unavailable database and draining', async () => {
    let outage = false, draining = false, probes = 0;
    const app = express();
    app.get('/ready', readinessHandler({ pool: { async query(options) {
        probes++; assert.equal(options.query_timeout, 2000);
        if (outage) throw new Error('private database detail');
    } }, isDraining: () => draining }));
    const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    try {
        const url = `http://127.0.0.1:${server.address().port}/ready`;
        assert.equal((await fetch(url)).status, 200);
        outage = true;
        const unavailable = await fetch(url);
        assert.equal(unavailable.status, 503);
        assert.equal(unavailable.headers.get('retry-after'), '5');
        assert.equal(unavailable.headers.get('cache-control'), 'no-store');
        assert.deepEqual(await unavailable.json(), { ok: false, status: 'dependency_unavailable' });
        draining = true;
        assert.equal((await fetch(url)).status, 503);
        assert.equal(probes, 2);
    } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('graceful shutdown drains an in-flight HTTP answer before closing its database pool', async () => {
    const app = express(); let received;
    const entered = new Promise(resolve => { received = resolve; });
    let respond, poolClosed = 0, shutdownCalls = 0, exitCalls = 0;
    app.get('/answer', (_req, res) => { respond = () => res.json({ saved: true }); received(); });
    const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    let done;
    const ended = new Promise(resolve => { done = resolve; });
    const lifecycle = serverLifecycle({ server, logger: silent,
        closeDatabase: async () => { poolClosed++; }, onShutdown: () => { shutdownCalls++; },
        exit: code => { exitCalls++; done(code); } });
    assert.equal(server.headersTimeout, 30000);
    const pending = fetch(`http://127.0.0.1:${server.address().port}/answer`);
    await entered;
    lifecycle.shutdown('test'); lifecycle.shutdown('test-again');
    assert.equal(lifecycle.isDraining(), true);
    assert.equal(poolClosed, 0);
    respond();
    assert.deepEqual(await (await pending).json(), { saved: true });
    assert.equal(await ended, 0);
    assert.equal(poolClosed, 1); assert.equal(shutdownCalls, 1); assert.equal(exitCalls, 1);
});

test('graceful shutdown reports pool-close failure instead of a successful exit', async () => {
    const server = express().listen(0, '127.0.0.1'); await once(server, 'listening');
    let done;
    const ended = new Promise(resolve => { done = resolve; });
    serverLifecycle({ server, logger: silent, closeDatabase: async () => { throw new Error('offline'); }, exit: done }).shutdown('test');
    assert.equal(await ended, 1);
});
