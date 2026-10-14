import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeText,
  tokenize,
  extractSkills,
  analyzeResumeText,
  analyzeJobDescription,
  analyzeSkillGap,
  analyzeMockInterviewAnswer,
  buildNlpOutput
} from '../services/nlpService.js';

test('normalizeText collapses punctuation and lowercases text', () => {
  const result = normalizeText('React.js, TypeScript & REST API!');
  assert.equal(result, 'react js typescript rest api');
});

test('tokenize produces stable terms without empty tokens', () => {
  const result = tokenize('I built React.js apps with TypeScript and PostgreSQL.');
  assert.ok(result.includes('react'));
  assert.ok(result.includes('typescript'));
  assert.ok(!result.includes(''));
});

test('extractSkills normalizes ReactJS and React JS to React', () => {
  const result = extractSkills('Worked with ReactJS and React JS for UI. Built Node.js APIs using PostgreSQL.');
  assert.ok(result.normalizedSkills.includes('React'));
  assert.ok(result.normalizedSkills.includes('Node.js'));
  assert.ok(result.normalizedSkills.includes('PostgreSQL'));
  assert.equal(new Set(result.normalizedSkills).size, result.normalizedSkills.length);
});

test('analyzeResumeText extracts core resume fields and entities', () => {
  const result = analyzeResumeText(`Aarav Mehta
Email: aarav@example.com
Phone: +1 (555) 123-4567
B.Tech in Computer Science from IIT Delhi
Certifications: AWS Solutions Architect, Google Cloud Associate
Projects: Built a React dashboard and a Node.js analytics API
Skills: React, TypeScript, PostgreSQL, Docker, AWS`);

  assert.equal(result.entities.name, 'Aarav Mehta');
  assert.equal(result.entities.email, 'aarav@example.com');
  assert.equal(result.entities.phone, '+1 (555) 123-4567');
  assert.ok(result.skills.some(skill => skill.name === 'React'));
  assert.ok(result.skills.some(skill => skill.name === 'AWS'));
  assert.ok(result.entities.education.some(item => item.includes('B.Tech')));
});

test('analyzeJobDescription extracts role requirements and technologies', () => {
  const result = analyzeJobDescription('Looking for a frontend engineer with React, TypeScript, REST API, responsive UI, and accessibility experience. Must know Git and CI/CD.');
  assert.ok(result.skills.some(skill => skill.name === 'React'));
  assert.ok(result.skills.some(skill => skill.name === 'TypeScript'));
  assert.ok(result.skills.some(skill => skill.name === 'REST API'));
  assert.ok(result.topics.some(topic => /frontend|react|ui/i.test(topic)));
});

test('analyzeSkillGap identifies missing and matched skills deterministically', () => {
  const result = analyzeSkillGap({
    resumeSkills: ['React', 'JavaScript', 'Node.js'],
    targetRole: 'Frontend Engineer',
    roleRequirements: ['React', 'TypeScript', 'REST API', 'CI/CD']
  });

  assert.ok(result.matchedSkills.includes('React'));
  assert.ok(result.missingSkills.includes('TypeScript'));
  assert.ok(result.relatedSkills.length >= 1);
  assert.ok(Array.isArray(result.evidence));
});

test('analyzeMockInterviewAnswer surfaces technical concepts and communication cues', () => {
  const result = analyzeMockInterviewAnswer('I explained the API design and used React state management to handle user updates. I also discussed performance and scaling trade-offs.');
  assert.ok(result.topics.some(topic => /api|react|performance|scaling/i.test(topic)));
  assert.ok(result.skills.some(skill => skill.name === 'React'));
  assert.ok(result.communicationIndicators.length >= 1);
});

test('buildNlpOutput rejects invalid input gracefully', () => {
  const result = buildNlpOutput('');
  assert.equal(result.entities.length, 0);
  assert.equal(result.skills.length, 0);
  assert.equal(result.keywords.length, 0);
  assert.equal(result.normalizedSkills.length, 0);
});
