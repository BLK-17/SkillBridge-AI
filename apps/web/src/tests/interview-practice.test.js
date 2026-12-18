import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInterviewPracticeItems, interviewPracticeResources, interviewPracticeStorageKey,
  readInterviewPracticeProgress, saveInterviewPracticeProgress, recordedPracticeSkillResources
} from '../lib/interviewPractice.js';

const session = '11111111-1111-4111-8111-111111111111';
const otherSession = '22222222-2222-4222-8222-222222222222';
const account = '33333333-3333-4333-8333-333333333333';
const otherAccount = '44444444-4444-4444-8444-444444444444';
const memory = () => { const values = new Map(); return { getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); return true; } }; };

test('practice cards preserve real recommendations and discard invalid or duplicate entries', () => {
  const items = buildInterviewPracticeItems([' Explain your own contribution. ', null, 4, '', 'Explain your own contribution.', 'Review SQL joins.']);
  assert.deepEqual(items.map(item => item.advice), ['Explain your own contribution.', 'Review SQL joins.']);
  assert.deepEqual(buildInterviewPracticeItems('invent a plan'), []);
  assert.equal(items[0].resources[0].kind, 'general');
  assert.equal(items[1].resources[0].provider, 'www.postgresql.org');
});

test('curated resource matching uses whole skill terms, never Java/JavaScript or git/digital substrings', () => {
  const java = interviewPracticeResources('Practise Java interview examples.');
  const digital = interviewPracticeResources('Explain your digital project.');
  assert.equal(java[0].kind, 'general'); assert.equal(digital[0].kind, 'general');
  const javascript = interviewPracticeResources('Review JavaScript arrays.');
  assert.match(javascript[0].url, /developer\.mozilla\.org.*Array\/map/);
  assert.match(interviewPracticeResources('Review Git branches.')[0].url, /git-scm\.com/);
});

test('ambiguous speaking advice does not acquire unrelated technical learning links', () => {
  assert.equal(interviewPracticeResources('Improve your performance and presentation in interviews.')[0].kind, 'general');
  assert.equal(interviewPracticeResources('React calmly to follow-up questions and explain your problem solving.')[0].kind, 'general');
  assert.equal(interviewPracticeResources('Review React components.', ['React'])[0].kind, 'skill');
  assert.equal(interviewPracticeResources('Measure performance.', ['Performance'])[0].kind, 'skill');
  const resources = interviewPracticeResources('Review PostgreSQL transactions and Python data structures.');
  assert.equal(resources.length, 2);
  assert.equal(new Set(resources.map(resource => resource.url)).size, 2);
  assert.ok(resources.every(resource => resource.url.startsWith('https://')));
});

test('user or AI supplied URLs cannot become learning links; unknown gaps add no invented resource', () => {
  const resources = interviewPracticeResources('Read javascript:alert(1) or https://untrusted.example/free-course');
  assert.deepEqual(resources.map(resource => resource.provider), ['capd.mit.edu']);
  assert.deepEqual(recordedPracticeSkillResources(['Unknown skill', null]), []);
  assert.equal(recordedPracticeSkillResources(['SQL', 'Joins', 'SQL']).length, 1);
});

test('practice progress is scoped to a genuine interview and optional account identity', () => {
  assert.notEqual(interviewPracticeStorageKey(session, account), interviewPracticeStorageKey(otherSession, account));
  assert.notEqual(interviewPracticeStorageKey(session, account), interviewPracticeStorageKey(session, otherAccount));
  assert.equal(interviewPracticeStorageKey('missing'), null);
  assert.equal(interviewPracticeStorageKey(null, account), null);
});

test('reload retains only unchanged current activities and cannot copy progress between interviews', () => {
  const storage = memory(), items = buildInterviewPracticeItems(['Review SQL joins.', 'Explain your contribution.']);
  const key = interviewPracticeStorageKey(session, account);
  assert.equal(saveInterviewPracticeProgress(storage, key, new Set(items.map(item => item.advice)), items), true);
  assert.deepEqual([...readInterviewPracticeProgress(storage, key, [items[1], { advice: 'Practise a new example.' }])], [items[1].advice]);
  assert.equal(readInterviewPracticeProgress(storage, interviewPracticeStorageKey(otherSession, account), items).size, 0);
  assert.equal(saveInterviewPracticeProgress(storage, key, new Set(), items), true);
  assert.equal(readInterviewPracticeProgress(storage, key, items).size, 0);
});

test('corrupt, denied and unavailable storage never prevent the practice plan from working', () => {
  const items = buildInterviewPracticeItems(['Review SQL joins.']);
  const key = interviewPracticeStorageKey(session);
  for (const storage of [{ getItem: () => '{' }, { getItem: () => '{"version":2,"completed":["Review SQL joins."]}' }, { getItem: () => { throw new Error('Denied'); } }]) {
    assert.equal(readInterviewPracticeProgress(storage, key, items).size, 0);
  }
  assert.equal(saveInterviewPracticeProgress({ setItem: () => { throw new Error('Quota'); } }, key, new Set(), items), false);
  assert.equal(saveInterviewPracticeProgress({ setItem: () => false }, key, new Set(), items), false);
  assert.equal(saveInterviewPracticeProgress(memory(), null, new Set(), items), false);
});
