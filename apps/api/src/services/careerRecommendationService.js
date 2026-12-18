import { query as defaultQuery } from './db.js';
import { generateAI as defaultGenerateAI } from './ai/provider.js';
import { buildManagedContext } from './ai/contextManager.js';
import { getStudentSkillGaps } from './skillIntelligenceService.js';
import { getCareerOutcomeSummary } from './careerOutcomeService.js';

const COURSE_CATALOG = [
    {
        key: 'course-postgresql-indexing',
        title: 'PostgreSQL Query Tuning & Indexing Mastery',
        provider: 'SkillBridge Academy · SQL Track',
        skill: 'PostgreSQL',
        level: 'Intermediate',
        estimatedHours: 8,
        url: 'https://www.postgresql.org/docs/current/indexes.html',
        outcomes: ['Composite & partial B-tree indexes', 'EXPLAIN ANALYZE query plans', 'Safe transactional migrations']
    },
    {
        key: 'course-node-express-apis',
        title: 'Production REST APIs with Node.js & Express',
        provider: 'SkillBridge Academy · Backend Track',
        skill: 'Node.js',
        level: 'Intermediate',
        estimatedHours: 10,
        url: 'https://nodejs.org/en/learn',
        outcomes: ['Validation & structured error envelopes', 'Rate limiting & pagination', 'Integration testing with node:test']
    },
    {
        key: 'course-react-architecture',
        title: 'Accessible React 19 Interfaces & State Patterns',
        provider: 'SkillBridge Academy · Frontend Track',
        skill: 'React',
        level: 'Intermediate',
        estimatedHours: 9,
        url: 'https://react.dev/learn',
        outcomes: ['WCAG keyboard navigation', 'Lazy route code splitting', 'Predictable form state & caching']
    },
    {
        key: 'course-docker-compose',
        title: 'Docker Containers, Compose & Multi-Service Local Dev',
        provider: 'SkillBridge Academy · DevOps Track',
        skill: 'Docker',
        level: 'Beginner-Intermediate',
        estimatedHours: 6,
        url: 'https://docs.docker.com/get-started/',
        outcomes: ['Multi-stage Dockerfiles', 'Healthchecks & Postgres networking', 'Environment isolation']
    },
    {
        key: 'course-python-fastapi-ai',
        title: 'FastAPI Microservices & Applied AI Pipelines',
        provider: 'SkillBridge Academy · AI Track',
        skill: 'Python',
        level: 'Intermediate',
        estimatedHours: 10,
        url: 'https://fastapi.tiangolo.com/learn/',
        outcomes: ['Pydantic schema validation', 'Async API endpoints', 'Vector retrieval & evaluation']
    },
    {
        key: 'course-git-collaboration',
        title: 'Git Branching, Rebasing & Team Code Review Workflows',
        provider: 'SkillBridge Academy · Core Engineering',
        skill: 'Git',
        level: 'Foundational',
        estimatedHours: 4,
        url: 'https://git-scm.com/doc',
        outcomes: ['Worktree isolation & conflict resolution', 'Atomic commits & PR hygiene', 'CI-friendly verification']
    },
    {
        key: 'course-js-async-patterns',
        title: 'Modern JavaScript, Async Control Flow & Testing',
        provider: 'SkillBridge Academy · Core Engineering',
        skill: 'JavaScript',
        level: 'Foundational',
        estimatedHours: 7,
        url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript',
        outcomes: ['Promises, AbortController & streams', 'Modular ESM architecture', 'Zero-dependency unit tests']
    }
];

const PROJECT_CATALOG = [
    {
        key: 'proj-paginated-job-api',
        title: 'Multi-Tenant Job Portal REST API with Cursor Pagination',
        skill: 'PostgreSQL',
        difficulty: 'Intermediate',
        estimatedHours: 12,
        deliverables: ['Parameterized SQL search & indexes', 'Role-gated recruiter routes', 'Automated API test suite']
    },
    {
        key: 'proj-streaming-ai-mentor',
        title: 'Fault-Tolerant Multi-Provider AI Streaming Service',
        skill: 'Node.js',
        difficulty: 'Intermediate-Advanced',
        estimatedHours: 14,
        deliverables: ['SSE token streaming endpoint', 'Circuit-breaker failover across providers', 'Token usage telemetry ledger']
    },
    {
        key: 'proj-accessible-dashboard',
        title: 'Accessible Career Analytics SPA with i18n Support',
        skill: 'React',
        difficulty: 'Intermediate',
        estimatedHours: 10,
        deliverables: ['Keyboard-accessible modals & tabs', 'Responsive card/table views', 'Multi-locale date & currency formatting']
    },
    {
        key: 'proj-containerized-stack',
        title: 'Dockerized Three-Tier App with Zero-Downtime Migrations',
        skill: 'Docker',
        difficulty: 'Intermediate',
        estimatedHours: 8,
        deliverables: ['Compose healthchecks', 'Idempotent SQL migration runner', 'Automated backup verification script']
    },
    {
        key: 'proj-resume-parser-eval',
        title: 'Structured Resume Skill Extractor & Role Gap Scorer',
        skill: 'Python',
        difficulty: 'Intermediate',
        estimatedHours: 11,
        deliverables: ['Canonical skill dictionary matching', 'ATS readiness rubric', 'Precision/recall evaluation fixtures']
    }
];

function normalizeSkillName(name) {
    return String(name || '').trim().toLowerCase();
}

export async function buildPersonalizedRecommendations(userId, deps = {}) {
    const dbQuery = deps.query || defaultQuery;
    const gapLoader = deps.getStudentSkillGaps || getStudentSkillGaps;
    const outcomeLoader = deps.getCareerOutcomeSummary || getCareerOutcomeSummary;

    const [profileRes, gapReport, outcomeSummary, savedRes] = await Promise.all([
        dbQuery(
            `SELECT u.name, sp.target_role, sp.hours_per_week, sp.target_timeline_weeks
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             WHERE u.id = $1 LIMIT 1`,
            [userId]
        ),
        gapLoader(userId).catch(() => ({ gaps: [], targetRole: null })),
        outcomeLoader(userId).catch(() => null),
        dbQuery(
            `SELECT rec_type, item_key, status, updated_at
             FROM student_saved_recommendations
             WHERE user_id = $1`,
            [userId]
        ).catch(() => ({ rows: [] }))
    ]);

    const profile = profileRes.rows[0] || {};
    const targetRole = gapReport?.targetRole?.name || profile.target_role || 'Backend Developer';
    const gaps = Array.isArray(gapReport?.gaps) ? gapReport.gaps : [];
    const savedMap = new Map(savedRes.rows.map((r) => [`${r.rec_type}:${r.item_key}`, r.status]));

    const gapBySkill = new Map();
    for (const g of gaps) {
        const key = normalizeSkillName(g.name || g.skillName);
        if (key) gapBySkill.set(key, g);
    }

    const scoreCourseOrProject = (item) => {
        const matchedGap = gapBySkill.get(normalizeSkillName(item.skill));
        const gapPoints = Number(matchedGap?.gap || 0);
        const demandWeight = Number(matchedGap?.demandScore || 50);
        const relevanceScore = Math.min(100, Math.round(gapPoints * 0.7 + demandWeight * 0.3 + (matchedGap ? 15 : 0)));
        return {
            ...item,
            matchedGapPoints: gapPoints,
            priorityReason: matchedGap
                ? `Addresses a ${gapPoints}-point gap in ${item.skill} for ${targetRole}.`
                : `Core capability supporting ${targetRole} readiness.`,
            relevanceScore
        };
    };

    const courses = COURSE_CATALOG.map((c) => ({
        ...scoreCourseOrProject(c),
        recType: 'course',
        savedStatus: savedMap.get(`course:${c.key}`) || null
    })).sort((a, b) => b.relevanceScore - a.relevanceScore);

    const projects = PROJECT_CATALOG.map((p) => ({
        ...scoreCourseOrProject(p),
        recType: 'project',
        savedStatus: savedMap.get(`project:${p.key}`) || null
    })).sort((a, b) => b.relevanceScore - a.relevanceScore);

    return {
        targetRole,
        hoursPerWeek: Number(profile.hours_per_week || 10),
        readinessScore: Number(outcomeSummary?.readiness?.skillReadiness ?? 0),
        topGaps: gaps.slice(0, 5),
        courses,
        projects
    };
}

export async function askCareerMentor({ userId, question, conversation = [], deps = {} }) {
    const dbQuery = deps.query || defaultQuery;
    const aiCall = deps.generateAI || defaultGenerateAI;
    const recLoader = deps.buildPersonalizedRecommendations || buildPersonalizedRecommendations;

    const cleanQuestion = String(question || '').trim();
    if (!cleanQuestion) {
        const err = new Error('Please enter a career question for the AI mentor.');
        err.statusCode = 400;
        throw err;
    }

    const [recData, goalsRes] = await Promise.all([
        recLoader(userId, deps),
        dbQuery(
            `SELECT title, category, target_skill, progress_percent, status
             FROM learning_goals WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 6`,
            [userId]
        ).catch(() => ({ rows: [] }))
    ]);

    const groundingContext = {
        targetRole: recData.targetRole,
        readinessScore: recData.readinessScore,
        hoursPerWeek: recData.hoursPerWeek,
        topSkillGaps: recData.topGaps.map((g) => ({
            skill: g.name || g.skillName,
            current: g.currentLevel,
            target: g.targetLevel,
            gap: g.gap
        })),
        activeGoals: goalsRes.rows,
        recommendedCourse: recData.courses[0]?.title || null,
        recommendedProject: recData.projects[0]?.title || null
    };

    const managed = buildManagedContext(conversation, groundingContext, 3200);
    const systemPrompt = [
        'You are the SkillBridge AI Career Mentor.',
        'Provide concise, practical, step-by-step career guidance grounded strictly in the student context below.',
        'Structure answers cleanly into: 1) Direct Answer, 2) Why (based on recorded gaps/goals), 3) Next Concrete Action.',
        'Never invent metrics or credentials not present in the context.',
        managed.systemPromptSuffix || ''
    ].filter(Boolean).join('\n\n');

    try {
        const aiResult = await aiCall({
            system: systemPrompt,
            user: cleanQuestion,
            temperature: 0.25,
            maxTokens: 900,
            taskType: 'general'
        });
        return {
            source: 'ai',
            provider: aiResult.provider,
            model: aiResult.model,
            answer: aiResult.content,
            contextSummary: {
                targetRole: recData.targetRole,
                readinessScore: recData.readinessScore,
                topGapCount: recData.topGaps.length
            }
        };
    } catch {
        const topGap = recData.topGaps[0];
        const gapText = topGap
            ? `Your largest recorded skill gap for ${recData.targetRole} is ${topGap.name || topGap.skillName} (${topGap.gap} points).`
            : `You are currently tracking toward ${recData.targetRole} at ${recData.hoursPerWeek} hours/week.`;
        const fallbackCourse = recData.courses[0]?.title || 'PostgreSQL Query Tuning & Indexing Mastery';
        const fallbackProject = recData.projects[0]?.title || 'Multi-Tenant Job Portal REST API';

        return {
            source: 'fallback',
            provider: 'SkillBridge Guided Fallback',
            model: 'deterministic-mentor-v1',
            answer: [
                `Guidance for "${cleanQuestion}"`,
                '',
                `Why: ${gapText}`,
                `Recommended Course: ${fallbackCourse}`,
                `Recommended Project: ${fallbackProject}`,
                `Next Action: Add a focused weekly goal in Learning Goals and complete a matching scenario assessment.`
            ].join('\n'),
            contextSummary: {
                targetRole: recData.targetRole,
                readinessScore: recData.readinessScore,
                topGapCount: recData.topGaps.length
            }
        };
    }
}
