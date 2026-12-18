import test from 'node:test';
import assert from 'node:assert/strict';
import { recordedValue, accountStorageKey } from '../lib/workspaceRecords.js';

test('missing metrics stay missing while recorded zero stays zero', () => {
  assert.equal(recordedValue(undefined), 'Not recorded');
  assert.equal(recordedValue(null, '%'), 'Not recorded');
  assert.equal(recordedValue(''), 'Not recorded');
  assert.equal(recordedValue(NaN), 'Not recorded');
  assert.equal(recordedValue(0, '%'), '0%');
  assert.equal(recordedValue('12'), '12');
});

test('recruitment drafts and notes are separated by account', () => {
  assert.notEqual(accountStorageKey('drafts', 'one'), accountStorageKey('drafts', 'two'));
  assert.notEqual(accountStorageKey('drafts', 'one'), accountStorageKey('shortlist', 'one'));
});
