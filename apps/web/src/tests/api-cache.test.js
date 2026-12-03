import test from 'node:test';
import assert from 'node:assert/strict';
import { api, cachedFetch, invalidateCache, logout } from '../lib/api.js';

test('structured API errors retain their readable message, status and code', async t => {
  const originalStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null };
  t.after(() => { globalThis.localStorage = originalStorage; });
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 429, json: async () => ({ error: { code: 'RATE_LIMITED', message: 'Please try again later.' } }) }));
  await assert.rejects(api('/ai/chat'), error => error.message === 'Please try again later.' && error.status === 429 && error.code === 'RATE_LIMITED');
});

test('account changes in another tab cannot reuse cached profile data', async t => {
  let token = 'account-one';
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, json: async () => ({ account: token }) }));
  const originalStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => token };
  t.after(() => { globalThis.localStorage = originalStorage; invalidateCache(); });
  assert.equal((await cachedFetch('/students/me')).account, 'account-one');
  token = 'account-two';
  assert.equal((await cachedFetch('/students/me')).account, 'account-two');
  assert.equal(globalThis.fetch.mock.callCount(), 2);
});

test('an old request receiving 401 does not sign out a new session', async t => {
  let token = 'old';
  let respond;
  let removed = false;
  const originalStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => token, removeItem: () => { removed = true; } };
  t.after(() => { globalThis.localStorage = originalStorage; invalidateCache(); });
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => { respond = resolve; }));
  const pending = api('/students/me');
  token = 'new';
  respond({ ok: false, status: 401, json: async () => ({ error: 'Expired' }) });
  await assert.rejects(pending, /Expired/);
  assert.equal(removed, false);
});

test('logout waits for server revocation before clearing client credentials', async t => {
  const original = globalThis.localStorage;
  let cleared = false, complete;
  globalThis.localStorage = { getItem: () => 'fixture-session', removeItem: () => { cleared = true; } };
  t.after(() => { globalThis.localStorage = original; invalidateCache(); });
  t.mock.method(globalThis, 'fetch', (_url, options) => {
    assert.equal(options.method, 'POST');
    return new Promise(resolve => { complete = resolve; });
  });
  const pending = logout();
  assert.equal(cleared, false);
  complete({ ok: true, status: 200, json: async () => ({ signedOut: true }) });
  await pending;
  assert.equal(cleared, true);
});

test('failed revocation preserves the client session so secure logout can be retried', async t => {
  const original = globalThis.localStorage;
  let cleared = false;
  globalThis.localStorage = { getItem: () => 'fixture-session', removeItem: () => { cleared = true; } };
  t.after(() => { globalThis.localStorage = original; invalidateCache(); });
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 503, json: async () => ({ error: 'Revocation unavailable' }) }));
  await assert.rejects(logout(), /Revocation unavailable/);
  assert.equal(cleared, false);
});

test('finishing an old logout cannot clear an account that signed in during revocation', async t => {
  const original = globalThis.localStorage;
  let current = 'old-session', cleared = false, complete;
  globalThis.localStorage = { getItem: () => current, removeItem: () => { cleared = true; } };
  t.after(() => { globalThis.localStorage = original; invalidateCache(); });
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => { complete = resolve; }));
  const pending = logout();
  current = 'new-session';
  complete({ ok: true, status: 200, json: async () => ({ signedOut: true }) });
  assert.equal(await pending, false);
  assert.equal(cleared, false);
});
