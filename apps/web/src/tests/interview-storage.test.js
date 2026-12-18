import test from 'node:test';
import assert from 'node:assert/strict';
import { createSafeInterviewStorage } from '../lib/interviewStorage.js';

test('denied storage access and missing storage cannot interrupt interview work', () => {
  for (const getStorage of [() => { throw new Error('Storage access denied'); }, () => undefined]) {
    const storage = createSafeInterviewStorage(getStorage);
    assert.equal(storage.getItem('active-session'), null);
    assert.equal(storage.setItem('active-session', 'confirmed-server-session'), false);
    assert.equal(storage.removeItem('draft'), false);
  }
});

test('quota, read and deletion failures are isolated from server-confirmed operations', () => {
  const storage = createSafeInterviewStorage(() => ({
    getItem() { throw new Error('Storage read denied'); },
    setItem() { throw new Error('Quota exceeded'); },
    removeItem() { throw new Error('Storage deletion denied'); }
  }));
  assert.equal(storage.getItem('draft'), null);
  assert.equal(storage.setItem('active-session', 'saved-id'), false);
  assert.equal(storage.removeItem('confirmed-answer-draft'), false);
});

test('available storage preserves session pointers and draft text exactly', () => {
  const values = new Map();
  const storage = createSafeInterviewStorage(() => ({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  }));
  const draft = JSON.stringify({ questionId: 'question-2', text: 'My own project explanation' });
  assert.equal(storage.setItem('draft', draft), true);
  assert.equal(storage.getItem('draft'), draft);
  assert.equal(storage.removeItem('draft'), true);
  assert.equal(storage.getItem('draft'), null);
});
