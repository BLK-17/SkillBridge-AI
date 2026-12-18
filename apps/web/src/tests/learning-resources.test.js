import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAREER_ROADMAPS } from '../data/roadmap.js';
import { getLearningResource, getCuratedProblems, getPracticalLesson } from '../components/roadmap/learningResources.js';

test('all shipped roadmap skills and backend steps have relevant reading and practical briefs', () => {
  const api = readFileSync(new URL('../../../api/src/routes/roadmap.js', import.meta.url), 'utf8');
  const backendTitles = [...api.matchAll(/title: '([^']+)'/g)].map(match => match[1]);
  const titles = new Set([...backendTitles, ...CAREER_ROADMAPS.flatMap(r => r.stages.flatMap(s => s.skills))]);
  for (const title of titles) {
    const resource = getLearningResource(title);
    assert.ok(resource, `Missing resource: ${title}`);
    assert.equal(new URL(resource.url).protocol, 'https:');
    const problems = getCuratedProblems({ id: title, data: { title } });
    assert.equal(problems.length, 3);
    assert.equal(new Set(problems.map(p => p.id)).size, 3);
    assert.equal(new Set(problems.map(p => p.title)).size, 3, `${title}: repeated titles`);
    assert.equal(new Set(problems.map(p => getPracticalLesson(p, title).overview)).size, 3, `${title}: repeated instructions`);
    assert.equal(new Set(problems.map(p => JSON.stringify(getPracticalLesson(p, title).points))).size, 3, `${title}: repeated checks`);
    for (const problem of problems) {
      const lesson = getPracticalLesson(problem, title);
      assert.ok(lesson.overview.length > 90);
      assert.equal(lesson.points.length, 3);
      assert.ok(lesson.plan.every(step => step.length > 20));
      assert.equal(problem.solved, false);
    }
  }
});

test('unstarted v2 rows get distinct exercises while completed work keeps its original assignment', () => {
  const saved = [1, 2, 3].map((n, i) => ({ id: `pf-practice-v2-${n}`, title: `${['Build', 'Test', 'Explain'][i]}: Campus fare calculator`, phase: ['Build', 'Test', 'Explain'][i], solved: i === 0 }));
  const problems = getCuratedProblems({ id: 'pf', data: { title: 'Programming Fundamentals', problems: saved } });
  assert.deepEqual(problems[0], saved[0]);
  assert.equal(problems[1].title, 'Grade classifier');
  assert.equal(problems[2].title, 'Weekly expense accumulator');
  assert.equal(getPracticalLesson(problems[1], 'Programming Fundamentals').title, 'Grade classifier');
  assert.equal(problems.filter(p => p.solved).length, 1);
});

test('saved practice ids and completion are preserved without assigning credit to new tasks', () => {
  const saved = [{ id: 'python-1', title: 'Python Fundamentals', solved: true }];
  const problems = getCuratedProblems({ id: 'python', data: { title: 'Python', problems: saved } });
  assert.deepEqual(problems, saved);
  assert.notEqual(problems[0], saved[0]);
});

test('skill lookup is exact and never sends unknown or security topics to unrelated JavaScript challenges', () => {
  assert.equal(getLearningResource('Unknown skill'), null);
  assert.match(getLearningResource(' Authentication & Security ').url, /owasp/);
  assert.match(getLearningResource('Kubernetes').url, /kubernetes.io/);
  assert.match(getLearningResource('Python').url, /python.org/);
});
