import test from 'node:test';
import assert from 'node:assert/strict';
import { getCareerMilestones } from '../components/student/careerMilestones.js';
import { extractInterviewKitProfile } from '../../../api/src/services/interviewKitProfile.js';

test('empty profile has no invented achievements or candidate history', () => {
  assert.ok(getCareerMilestones().every(item => !item.done));
  const profile = extractInterviewKitProfile('Graduate seeking an internship');
  assert.deepEqual(profile.skills, []);
  assert.deepEqual(profile.projects, []);
  assert.equal(profile.experience, 'Not determined');
});
test('keyword extraction does not confuse JavaScript with Java or PostgreSQL with Go', () => {
  const profile = extractInterviewKitProfile('JavaScript and PostgreSQL projects', 'Python and JavaScript required');
  assert.deepEqual(profile.skills, ['JavaScript', 'PostgreSQL']);
  assert.deepEqual(profile.jdMatch, { matched: ['JavaScript'], missing: ['Python'] });
  assert.deepEqual(extractInterviewKitProfile('C++ and Node.js').skills, ['Node.js', 'C++']);
});
test('milestones use actual assessment scale and reject impossible scores', () => {
  assert.equal(getCareerMilestones([], [{ score: 4, max_score: 5 }])[3].done, true);
  assert.equal(getCareerMilestones([], [{ score: 400, max_score: 100 }])[3].done, false);
  assert.ok(getCareerMilestones([{ have: 100, need: 0 }]).every(item => !item.title.includes('verified')));
});
