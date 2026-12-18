import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequestCache } from '../lib/requestCache.js';

test('invalid memory limits cannot create an eviction loop', () => {
  for (const maxEntries of [0, -1, 1.5, Infinity]) {
    assert.throws(() => createRequestCache({ maxEntries }), RangeError);
  }
});

test('concurrent reads share one request and cache falsy values', async () => {
  const cache = createRequestCache();
  let calls = 0;
  const loader = async () => { calls += 1; return 0; };
  assert.deepEqual(await Promise.all([cache.fetch('/me', 100, loader), cache.fetch('/me', 100, loader)]), [0, 0]);
  assert.equal(await cache.fetch('/me', 100, loader), 0);
  assert.equal(calls, 1);
});

test('expired data is refreshed and memory is bounded', async () => {
  let time = 0;
  const cache = createRequestCache({ maxEntries: 2, now: () => time });
  await cache.fetch('/one', 10, async () => 1);
  time = 11;
  assert.equal(cache.read('/one'), undefined);
  for (const key of ['/two', '/three', '/four']) await cache.fetch(key, 10, async () => key);
  assert.equal(cache.read('/two'), undefined);
  assert.equal(cache.read('/four').data, '/four');
});

test('logout or mutation invalidation prevents stale requests repopulating cache', async () => {
  const cache = createRequestCache();
  let finish;
  const old = cache.fetch('/me', 100, () => new Promise(resolve => { finish = resolve; }));
  await Promise.resolve();
  cache.invalidate();
  await cache.fetch('/me', 100, async () => 'new session');
  finish('old session');
  await old;
  assert.equal(cache.read('/me').data, 'new session');
});

test('failed requests can be retried and prefix invalidation keeps unrelated data', async () => {
  const cache = createRequestCache();
  await assert.rejects(cache.fetch('/me', 100, async () => { throw new Error('offline'); }), /offline/);
  assert.equal(await cache.fetch('/me', 100, async () => 2), 2);
  await cache.fetch('/other', 100, async () => 3);
  cache.invalidate('/me');
  assert.equal(cache.read('/me'), undefined);
  assert.equal(cache.read('/other').data, 3);
});
