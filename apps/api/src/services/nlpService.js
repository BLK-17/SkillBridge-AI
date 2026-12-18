import pool from './db.js';

const DEFAULT_SKILL_CATALOG = [
  'React',
  'JavaScript',
  'TypeScript',
  'Node.js',
  'Python',
  'Java',
  'PostgreSQL',
  'MongoDB',
  'SQL',
  'REST API',
  'Docker',
  'AWS',
  'Azure',
  'Git',
  'CI/CD',
  'Machine Learning',
  'Natural Language Processing',
  'Problem Solving',
  'Communication',
  'Agile'
];

const NORMALIZED_ALIAS_MAP = {
  reactjs: 'React',
  react: 'React',
  reactjsapp: 'React',
  js: 'JavaScript',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  ts: 'TypeScript',
  nodejs: 'Node.js',
  node: 'Node.js',
  postgres: 'PostgreSQL',
  postgresql: 'PostgreSQL',
  mongodb: 'MongoDB',
  mongo: 'MongoDB',
  restapi: 'REST API',
  api: 'REST API',
  'rest api': 'REST API',
  docker: 'Docker',
  aws: 'AWS',
  azure: 'Azure',
  git: 'Git',
  github: 'Git',
  cicd: 'CI/CD',
  'ci cd': 'CI/CD',
  ml: 'Machine Learning',
  machinelearning: 'Machine Learning',
  'natural language processing': 'Natural Language Processing',
  nlp: 'Natural Language Processing',
  problem: 'Problem Solving',
  problemsolving: 'Problem Solving',
  communication: 'Communication',
  agile: 'Agile'
};

function toLowerAlpha(value = '') {
  return String(value)
    .toLowerCase()
    .trim();
}

function sanitizeText(value = '') {
  return String(value || '')
    .replace(/\u2013|\u2014/g, ' ')
    .replace(/[^\p{L}\p{N}#.+/\-\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeText(value = '') {
  return sanitizeText(value)
    .toLowerCase()
    .replace(/\breact\.js\b/g, 'react js')
    .replace(/\bnode\.js\b/g, 'node js')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(text = '') {
  if (!text || !String(text).trim()) {
    return [];
  }

  return normalizeText(text)
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token && token.length > 1);
}

export function splitSentences(text = '') {
  if (!text || !String(text).trim()) {
    return [];
  }

  return String(text)
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function canonicalizeSkillName(value = '') {
  const normalized = normalizeText(value);
  if (!normalized) {
    return '';
  }

  const direct = NORMALIZED_ALIAS_MAP[normalized];
  if (direct) {
    return direct;
  }

  if (normalized.includes('react') && (normalized.includes('js') || normalized.includes('javascript'))) {
    return 'React';
  }
  if (normalized.includes('react')) {
    return 'React';
  }
  if (normalized.includes('node')) {
    return 'Node.js';
  }
  if (normalized.includes('postgres')) {
    return 'PostgreSQL';
  }
  if (normalized.includes('typescript')) {
    return 'TypeScript';
  }
  if (normalized.includes('javascript')) {
    return 'JavaScript';
  }
  if (normalized.includes('rest') && normalized.includes('api')) {
    return 'REST API';
  }
  if (normalized.includes('machine') && normalized.includes('learning')) {
    return 'Machine Learning';
  }
  if (normalized.includes('natural') && normalized.includes('language') && normalized.includes('processing')) {
    return 'Natural Language Processing';
  }
  if (normalized.includes('ci') && normalized.includes('cd')) {
    return 'CI/CD';
  }
  return String(value).trim();
}

function makeSkillMatchScore(text, skillName, aliases = []) {
  const searchText = normalizeText(text);
  const terms = [skillName, ...aliases]
    .map((value) => canonicalizeSkillName(value))
    .filter(Boolean);

  if (!searchText || !terms.length) {
    return 0;
  }

  let bestScore = 0;
  for (const term of terms) {
    const normalizedTerm = normalizeText(term);
    if (!normalizedTerm) {
      continue;
    }

    const exactPattern = new RegExp(`(^|[^a-z0-9])${normalizedTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i');
    if (exactPattern.test(searchText)) {
      bestScore = Math.max(bestScore, 100);
      continue;
    }

    const termWords = normalizedTerm.split(/\s+/).filter(Boolean);
    if (termWords.length > 1) {
      const matchedWords = termWords.filter((word) => searchText.includes(word)).length;
      const partial = (matchedWords / termWords.length) * 100;
      bestScore = Math.max(bestScore, partial);
    }
  }

  return Math.round(bestScore);
}

export async function getSkillDictionary() {
  try {
    const { rows } = await pool.query(`
      SELECT
        s.id,
        s.name,
        s.category,
        COALESCE(
          JSON_AGG(DISTINCT sa.alias) FILTER (WHERE sa.alias IS NOT NULL),
          '[]'::json
        ) AS aliases
      FROM skills s
      LEFT JOIN skill_aliases sa ON sa.skill_id = s.id
      GROUP BY s.id, s.name, s.category
      ORDER BY s.name ASC
    `);

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category || 'General',
      aliases: Array.isArray(row.aliases) ? row.aliases.filter(Boolean) : []
    }));
  } catch (error) {
    console.warn('NLP skill dictionary fallback activated:', error.message);
    return DEFAULT_SKILL_CATALOG.map((name, index) => ({
      id: `fallback-${index}`,
      name,
      category: 'General',
      aliases: []
    }));
  }
}

export function extractSkills(text = '', options = {}) {
  const source = String(text || '').trim();
  const normalizedText = normalizeText(source);
  const skillDictionary = DEFAULT_SKILL_CATALOG.map((name, index) => ({
    id: `fallback-${index}`,
    name,
    category: 'General',
    aliases: []
  }));

  if (!normalizedText) {
    return {
      skills: [],
      normalizedSkills: [],
      keywords: [],
      topics: [],
      confidence: { overall: 0 },
      evidence: []
    };
  }

  const matches = [];
  for (const skill of skillDictionary) {
    const aliases = Array.isArray(skill.aliases) ? skill.aliases : [];
    const confidence = makeSkillMatchScore(source, skill.name, aliases);

    if (confidence >= (options.minimumConfidence ?? 65)) {
      matches.push({
        id: skill.id,
        name: canonicalizeSkillName(skill.name),
        category: skill.category || 'General',
        confidence,
        aliases
      });
    }
  }

  const deduped = [];
  const seen = new Set();
  for (const match of matches.sort((a, b) => b.confidence - a.confidence)) {
    const key = canonicalizeSkillName(match.name);
    if (!seen.has(key)) {
      deduped.push({
        name: key,
        category: match.category,
        confidence: match.confidence,
        aliases: match.aliases
      });
      seen.add(key);
    }
  }

  const normalizedSkills = deduped.map((item) => item.name);
  const keywords = deduped.map((item) => item.name).slice(0, 12);
  const topics = deduped.map((item) => item.name).slice(0, 8);

  return {
    skills: deduped,
    normalizedSkills,
    keywords,
    topics,
    confidence: {
      overall: deduped.length ? Math.round(deduped.reduce((sum, item) => sum + item.confidence, 0) / deduped.length) : 0,
      matchedSkillCount: deduped.length
    },
    evidence: deduped.map((item) => `${item.name} appears in the provided text with ${item.confidence}% match confidence.`)
  };
}

export function buildNlpOutput(text = '') {
  const source = String(text || '').trim();
  if (!source) {
    return {
      entities: [],
      entityList: [],
      skills: [],
      normalizedSkills: [],
      keywords: [],
      topics: [],
      sentences: [],
      confidence: { overall: 0 },
      evidence: []
    };
  }

  const sentences = splitSentences(source);
  const tokens = tokenize(source);
  const keywords = Array.from(new Set(tokens)).slice(0, 20);

  return {
    entities: [],
    entityList: [],
    skills: [],
    normalizedSkills: [],
    keywords,
    topics: [],
    sentences,
    confidence: { overall: 0 },
    evidence: []
  };
}

export function analyzeJobDescription(description = '') {
  const source = String(description || '').trim();
  const sentences = splitSentences(source);
  const keywords = tokenize(source).filter((token) => token.length > 2);
  const skillResult = extractSkills(source, { minimumConfidence: 55 });
  const skills = Array.isArray(skillResult.skills) ? skillResult.skills : [];
  const topics = Array.from(new Set([
    ...skills.map((item) => item.name),
    ...keywords.filter((token) => /react|node|typescript|python|java|sql|aws|azure|docker|api|database|security|ui|frontend|backend|ml|ai|cloud|devops/i.test(token)),
    'Role requirements',
    'Responsibilities',
    'Experience expectations'
  ])).slice(0, 12);

  return {
    entities: {
      role: source.match(/(frontend|backend|full stack|data engineer|ai engineer|software engineer|product engineer|devops engineer|security engineer)/i)?.[0] || 'General role',
      experienceKeywords: [...new Set((source.match(/(\d+\+?\s*(year|years)|junior|mid|senior|lead)/gi) || []).map((item) => item.trim()))]
    },
    entityList: [],
    skills,
    normalizedSkills: skillResult.normalizedSkills,
    keywords: Array.from(new Set([...(skillResult.keywords || []), ...keywords])).slice(0, 20),
    topics,
    sentences,
    confidence: {
      overall: skillResult.confidence?.overall || 0,
      role: 0
    },
    evidence: skillResult.evidence,
    summary: `Role analysis detected ${skills.length} relevant skill areas.`
  };
}

export function analyzeSkillGap({ resumeSkills = [], targetRole = '', roleRequirements = [], evidenceSource = '' } = {}) {
  const resumeSet = new Set((resumeSkills || []).map((skill) => canonicalizeSkillName(skill)).filter(Boolean));
  const requirements = (roleRequirements || []).map((skill) => canonicalizeSkillName(skill)).filter(Boolean);

  const matchedSkills = requirements.filter((skill) => resumeSet.has(skill));
  const missingSkills = requirements.filter((skill) => !resumeSet.has(skill));

  const relatedSkills = Array.from(new Set([
    ...matchedSkills,
    ...missingSkills.slice(0, 5)
  ])).slice(0, 12);

  const evidence = requirements.map((skill) => ({
    skill,
    status: resumeSet.has(skill) ? 'matched' : 'missing',
    evidence: resumeSet.has(skill)
      ? `Resume evidence includes ${skill}.`
      : `Target role requires ${skill}; evidence not found in the current profile.`,
    source: evidenceSource || targetRole || 'skill gap analysis'
  }));

  return {
    targetRole: targetRole || 'Target role',
    matchedSkills,
    missingSkills,
    relatedSkills,
    skillAliases: Array.from(new Set([...matchedSkills, ...missingSkills])),
    evidence,
    confidence: {
      overall: requirements.length ? Math.round((matchedSkills.length / requirements.length) * 100) : 0
    }
  };
}

export function analyzeResumeText(resumeText = '') {
  const source = String(resumeText || '').trim();
  const skillResult = extractSkills(source, { minimumConfidence: 58 });

  const extractedEmail = source.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || '';
  const extractedPhone = source.match(/(?:\+?\d[\d\s().-]{7,}\d)/)?.[0] || '';
  const extractedName = source.split(/\n+/).find((line) => {
    const clean = line.trim();
    return clean && clean.split(/\s+/).length >= 2 && !/[0-9]/.test(clean) && !/@/.test(clean) && !/[A-Z]{2,}/.test(clean.replace(/\s+/g, ''));
  }) || '';

  const educationMatches = Array.from(new Set((source.match(/(?:B\.?Tech|M\.?Tech|Bachelor|Master|Diploma|PhD|M\.Sc|B\.Sc|B\.E\.?|M\.E\.?)\s*(?:in)?[^\n\r]*/gi) || []).map((value) => value.trim())));
  const degree = educationMatches[0] || '';
  const institutionMatches = Array.from(new Set((source.match(/(?:from|at|university|college|institute|school)[^\n\r]{0,80}/gi) || []).map((value) => value.trim())));
  const certifications = Array.from(new Set((source.match(/(?:certifications?|certified|certificate)[^\n\r]{0,120}/gi) || []).map((value) => value.trim())));
  const projects = Array.from(new Set((source.match(/(?:project[s]?|portfolio)[^\n\r]{0,120}/gi) || []).map((value) => value.trim())));
  const workExperience = Array.from(new Set((source.match(/(?:worked|experience|internship|professional)[^\n\r]{0,160}/gi) || []).map((value) => value.trim())));

  const entities = {
    name: extractedName,
    email: extractedEmail,
    phone: extractedPhone,
    education: educationMatches,
    degree,
    institution: institutionMatches,
    certifications,
    projects,
    workExperience,
    jobTitles: Array.from(new Set((source.match(/(?:engineer|developer|analyst|manager|intern|consultant|specialist)/gi) || []).map((value) => value.trim()))),
    technicalSkills: skillResult.skills.map((item) => item.name),
    softSkills: ['Communication', 'Problem Solving', 'Agile'].filter((skill) => source.toLowerCase().includes(skill.toLowerCase())),
    tools: Array.from(new Set((source.match(/(git|docker|jira|figma|postman|slack|linux|aws|azure|jenkins|kubernetes|jira)/gi) || []).map((value) => value.trim()))),
    programmingLanguages: Array.from(new Set((source.match(/(python|javascript|typescript|java|c\+\+|sql|go|ruby|php)/gi) || []).map((value) => value.trim()))),
    frameworks: Array.from(new Set((source.match(/(react|node\.js|express|spring|django|flask|next\.js|vue|angular|tailwind)/gi) || []).map((value) => value.trim()))),
    databases: Array.from(new Set((source.match(/(postgresql|mysql|mongodb|sql|redis|sqlite)/gi) || []).map((value) => value.trim()))),
    cloudTechnologies: Array.from(new Set((source.match(/(aws|azure|gcp|docker|kubernetes|lambda|ec2|s3)/gi) || []).map((value) => value.trim())))
  };

  return {
    entities,
    entityList: [
      ...(extractedName ? [{ type: 'name', value: extractedName }] : []),
      ...(extractedEmail ? [{ type: 'email', value: extractedEmail }] : []),
      ...(extractedPhone ? [{ type: 'phone', value: extractedPhone }] : [])
    ],
    skills: skillResult.skills,
    normalizedSkills: skillResult.normalizedSkills,
    keywords: skillResult.keywords,
    topics: skillResult.topics,
    sentences: splitSentences(source),
    confidence: skillResult.confidence,
    evidence: skillResult.evidence,
    summary: {
      name: extractedName,
      email: extractedEmail,
      phone: extractedPhone,
      degree,
      education: educationMatches
    }
  };
}

export function analyzeMockInterviewAnswer(answerText = '') {
  const source = String(answerText || '').trim();
  const skillResult = extractSkills(source, { minimumConfidence: 50 });
  const sentences = splitSentences(source);
  const normalizedText = normalizeText(source);
  const skillTopics = Array.isArray(skillResult.topics) ? skillResult.topics : [];

  const communicationIndicators = [];
  if (/good|clear|structured|example|trade/.test(source.toLowerCase())) communicationIndicators.push('clear reasoning');
  if (/why|because|since|therefore|so/.test(source.toLowerCase())) communicationIndicators.push('causal explanation');
  if (/(example|for example|like when|such as)/.test(source.toLowerCase())) communicationIndicators.push('example-driven explanation');
  if (/(trade[- ]off|decision|impact|risk|scal|performance)/.test(source.toLowerCase())) communicationIndicators.push('trade-off awareness');

  const topics = Array.from(new Set([
    ...skillTopics,
    ...(normalizedText.match(/(api|database|react|performance|security|scal|debug|testing|architecture|cloud|ui|graphql|design)/gi) || [])
  ])).slice(0, 12);

  return {
    entities: {},
    entityList: [],
    skills: skillResult.skills,
    normalizedSkills: skillResult.normalizedSkills,
    keywords: skillResult.keywords,
    topics,
    sentences,
    communicationIndicators,
    missingConcepts: [],
    repeatedConcepts: [...new Set(tokenize(normalizedText).filter((token) => {
      const count = normalizedText.split(token).length - 1;
      return count > 1;
    }))],
    confidence: {
      overall: skillResult.confidence?.overall || 0,
      communication: communicationIndicators.length ? 80 : 40
    },
    evidence: skillResult.evidence,
    summary: `Answer analysis detected ${skillResult.normalizedSkills.length} relevant technical concepts.`
  };
}
