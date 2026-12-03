import { learningCatalog, getLearningResource } from '../components/roadmap/learningResources.js';
import { isInterviewId } from '../../../../shared/interviewContract.mjs';

const generalResource = Object.freeze({
  title: 'General answer structure · MIT CAPD',
  url: 'https://capd.mit.edu/resources/the-star-method-for-behavioral-interviews/',
  provider: 'capd.mit.edu',
  kind: 'general'
});
const ambiguousTerms = new Set(['components', 'hooks', 'presentation', 'storytelling', 'performance', 'monitoring', 'deployment', 'cloud', 'testing', 'accessibility', 'routing', 'dashboards', 'react', 'problem solving']);
const normalize = value => value.trim().toLowerCase().replace(/\s+/g, ' ');
const escapePattern = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = new Map();
const mentions = (text, term) => {
  if (!patterns.has(term)) patterns.set(term, new RegExp(`(^|[^\\p{L}\\p{N}_])${escapePattern(term)}(?=$|[^\\p{L}\\p{N}_])`, 'iu'));
  return patterns.get(term).test(text);
};

function resourceLink(name, resource) {
  try {
    const url = new URL(resource.url);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return { title: `Learn ${name}`, url: url.href, provider: url.hostname, kind: 'skill' };
  } catch { return null; }
}

export function interviewPracticeResources(advice, skills = []) {
  if (typeof advice !== 'string') return [];
  // Links embedded in generated text are not resource suggestions, nor should
  // a technology name inside a URL be treated as a requested learning topic.
  const topicText = advice.replace(/\b(?:https?:\/\/|javascript:)\S+/gi, ' ');
  const explicitSkills = new Set((Array.isArray(skills) ? skills : []).filter(value => typeof value === 'string').map(normalize));
  const matches = [...learningCatalog.entries()]
    .filter(([name]) => (!ambiguousTerms.has(name) || explicitSkills.has(name)) && mentions(topicText, name))
    .sort(([a], [b]) => b.length - a.length);
  const resources = [], seen = new Set();
  for (const [name, resource] of matches) {
    const link = resourceLink(name, resource);
    if (link && !seen.has(link.url)) {
      seen.add(link.url); resources.push(link);
    }
    if (resources.length === 2) break;
  }
  return resources.length ? resources : [{ ...generalResource }];
}

export function buildInterviewPracticeItems(recommendations, skills = []) {
  const seen = new Set();
  return (Array.isArray(recommendations) ? recommendations : []).flatMap(value => {
    if (typeof value !== 'string' || !value.trim() || seen.has(value.trim())) return [];
    const advice = value.trim(); seen.add(advice);
    return [{ advice, resources: interviewPracticeResources(advice, skills) }];
  });
}

export function interviewPracticeStorageKey(sessionId, userId) {
  if (!isInterviewId(sessionId)) return null;
  // Interview UUIDs already belong to one account; an account id provides an
  // additional namespace when the caller has it available.
  const account = isInterviewId(userId) ? userId : 'session';
  return `skillbridge-interview-practice:v1:${account}:${sessionId}`;
}

export function readInterviewPracticeProgress(storage, key, items) {
  if (!key) return new Set();
  try {
    const saved = JSON.parse(storage.getItem(key) || 'null');
    if (saved?.version !== 1 || !Array.isArray(saved.completed)) return new Set();
    const allowed = new Set(items.map(item => item.advice));
    return new Set(saved.completed.filter(text => typeof text === 'string' && allowed.has(text)));
  } catch { return new Set(); }
}

export function saveInterviewPracticeProgress(storage, key, completed, items) {
  if (!key) return false;
  try {
    const values = items.filter(item => completed.has(item.advice)).map(item => item.advice);
    return storage.setItem(key, JSON.stringify({ version: 1, completed: values })) !== false;
  } catch { return false; }
}

export function recordedPracticeSkillResources(skills) {
  return (Array.isArray(skills) ? skills : []).flatMap(name => {
    if (typeof name !== 'string') return [];
    const resource = getLearningResource(name);
    const link = resource && resourceLink(name.trim(), resource);
    return link ? [link] : [];
  }).filter((resource, index, values) => values.findIndex(value => value.url === resource.url) === index);
}
