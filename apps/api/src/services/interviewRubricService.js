import { query as defaultQuery } from './db.js';
import { ValidationError } from '../middleware/errorHandler.js';

export const STRUCTURED_INTERVIEW_MODES = Object.freeze(['DSA', 'System Design', 'Behavioral']);

export const SUPPORTED_TARGET_ROLES = Object.freeze([
    'Frontend Developer',
    'Backend Developer',
    'Full-Stack Developer',
    'MERN Stack Developer',
    'Java Developer',
    'Python Developer',
    'Data Analyst',
    'Data Scientist',
    'AI/ML Engineer',
    'DevOps Engineer',
    'Software Engineer'
]);

export const STRUCTURED_DIFFICULTIES = Object.freeze(['Easy', 'Medium', 'Hard']);
export const STRUCTURED_DURATIONS_MIN = Object.freeze([15, 30, 45, 60]);
export const STRUCTURED_EXPERIENCE_LEVELS = Object.freeze(['Student', 'Entry-level', 'Experienced']);

export const INTERVIEW_MODES_META = Object.freeze({
    DSA: {
        id: 'DSA',
        label: 'Data Structures & Algorithms',
        shortLabel: 'DSA Coding',
        description: 'Timed coding and algorithmic reasoning backed by the isolated Coding Arena judge.',
        topics: [
            'Arrays and Strings',
            'Linked Lists',
            'Stacks and Queues',
            'Trees and Graphs',
            'Searching and Sorting',
            'Recursion and Dynamic Programming',
            'Greedy Algorithms',
            'Hashing'
        ],
        guidance: 'Think aloud, clarify constraints, state time/space complexity, and run public tests before submitting.'
    },
    'System Design': {
        id: 'System Design',
        label: 'System Design',
        shortLabel: 'System Design',
        description: 'Scalable architecture, schema/API modeling, caching, reliability, and explicit engineering tradeoffs.',
        topics: [
            'Scalable Architecture',
            'Database Design',
            'API Design',
            'Caching',
            'Load Balancing',
            'Microservices',
            'Fault Tolerance',
            'Security',
            'Distributed Systems'
        ],
        guidance: 'Start with functional/non-functional requirements and scale estimates, draw your component flow, then defend tradeoffs.'
    },
    Behavioral: {
        id: 'Behavioral',
        label: 'Behavioral Interview',
        shortLabel: 'Behavioral (STAR)',
        description: 'Scenario-based behavioral prompts evaluated with the STAR method for clarity, ownership, and judgment.',
        topics: [
            'Communication',
            'Leadership',
            'Teamwork',
            'Conflict Resolution',
            'Problem-Solving',
            'Adaptability',
            'Decision-Making',
            'Professional Experiences'
        ],
        guidance: 'Structure each story with STAR: Situation, Task, Action (your personal contribution), and Result (measurable outcome).'
    }
});

export const DEFAULT_RUBRICS = Object.freeze({
    DSA: Object.freeze({
        version: 'v2',
        criteria: Object.freeze([
            { key: 'problem_understanding', label: 'Problem Understanding', weight: 10, description: 'Clarifies constraints, inputs, outputs, and core problem structure.' },
            { key: 'correctness', label: 'Correctness', weight: 30, description: 'Produces accurate outputs across sample and hidden test cases.' },
            { key: 'time_complexity', label: 'Time Complexity', weight: 20, description: 'Selects an efficient algorithm and accurately states Big-O runtime.' },
            { key: 'space_complexity', label: 'Space Complexity', weight: 10, description: 'Minimizes auxiliary memory and analyzes space trade-offs.' },
            { key: 'code_efficiency', label: 'Code Efficiency', weight: 20, description: 'Clean, modular, readable implementation with idiomatic constructs.' },
            { key: 'edge_cases', label: 'Edge Cases', weight: 10, description: 'Handles empty inputs, boundaries, duplicates, overflow, and nulls.' }
        ])
    }),
    'System Design': Object.freeze({
        version: 'v2',
        criteria: Object.freeze([
            { key: 'requirement_understanding', label: 'Requirement Understanding', weight: 15, description: 'Clarifies functional, non-functional requirements, scale, and SLOs.' },
            { key: 'architecture_design', label: 'Architecture Design', weight: 20, description: 'Coherent component boundaries, data flow, and failure isolation.' },
            { key: 'scalability', label: 'Scalability', weight: 20, description: 'Horizontal scaling, partitioning, caching, queues, and load balancing.' },
            { key: 'database_api_design', label: 'Database & API Design', weight: 15, description: 'Sound schema modeling, indexing, contracts, and pagination/idempotency.' },
            { key: 'architectural_tradeoffs', label: 'Architectural Tradeoffs', weight: 20, description: 'Evaluates consistency vs availability, cost, latency, and operational complexity.' },
            { key: 'communication', label: 'Communication', weight: 10, description: 'Clear structured walkthrough of diagrams, bottlenecks, and mitigations.' }
        ])
    }),
    Behavioral: Object.freeze({
        version: 'v2',
        criteria: Object.freeze([
            { key: 'relevance', label: 'Relevance', weight: 20, description: 'Directly answers the prompt with a concrete personal example.' },
            { key: 'communication_clarity', label: 'Communication Clarity', weight: 25, description: 'Concise, articulate explanation free of filler or ambiguity.' },
            { key: 'structured_response', label: 'Structured Response', weight: 20, description: 'Follows STAR (Situation, Task, Action, Result) clearly.' },
            { key: 'problem_solving', label: 'Problem Solving & Ownership', weight: 20, description: 'Demonstrates initiative, sound judgment, measurable outcome, and learning.' },
            { key: 'professionalism', label: 'Professionalism', weight: 15, description: 'Shows empathy, accountability, adaptability, and constructive collaboration.' }
        ])
    })
});

export function normalizeInterviewMode(raw) {
    const val = String(raw || '').trim().toLowerCase();
    if (val === 'dsa' || val.includes('algorithm') || val.includes('data structure')) return 'DSA';
    if (val === 'system design' || val === 'system_design' || val.includes('design')) return 'System Design';
    if (val === 'behavioral' || val === 'hr' || val.includes('behavior')) return 'Behavioral';
    return null;
}

export function clampScore(value, fallback = 0) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.round(Math.max(0, Math.min(100, num)) * 100) / 100;
}

/**
 * Validates that a rubric's criteria array is well-formed and weights sum strictly to 100.
 */
export function validateRubricCriteria(criteria) {
    if (!Array.isArray(criteria) || criteria.length === 0) {
        throw new ValidationError('Rubric must contain at least one criterion.');
    }
    const seenKeys = new Set();
    let totalWeight = 0;
    const normalized = criteria.map((item) => {
        if (!item || typeof item !== 'object') {
            throw new ValidationError('Each rubric criterion must be an object.');
        }
        const key = String(item.key || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
        const label = String(item.label || '').trim().slice(0, 120);
        const weight = Number(item.weight);
        if (!key || !label) {
            throw new ValidationError('Each rubric criterion requires a key and label.');
        }
        if (seenKeys.has(key)) {
            throw new ValidationError(`Duplicate rubric criterion key: ${key}.`);
        }
        seenKeys.add(key);
        if (!Number.isFinite(weight) || weight <= 0 || weight > 100) {
            throw new ValidationError(`Criterion "${label}" weight must be between 1 and 100.`);
        }
        totalWeight += weight;
        return {
            key,
            label,
            weight: Math.round(weight * 100) / 100,
            description: String(item.description || '').trim().slice(0, 400)
        };
    });
    if (Math.abs(totalWeight - 100) > 0.01) {
        throw new ValidationError(`Rubric weights must sum to exactly 100 (currently ${Math.round(totalWeight * 100) / 100}).`);
    }
    return normalized;
}

export async function loadRubricTemplate(interviewType, targetRole = 'default', dbQuery = defaultQuery) {
    const mode = normalizeInterviewMode(interviewType) || String(interviewType || 'Behavioral').trim();
    const role = String(targetRole || 'default').trim();
    try {
        const res = await dbQuery(
            `SELECT id, interview_type, target_role, version, criteria, is_active, updated_at
             FROM interview_rubric_templates
             WHERE is_active = TRUE
               AND LOWER(interview_type) = LOWER($1)
               AND LOWER(target_role) IN (LOWER($2), 'default')
             ORDER BY CASE WHEN LOWER(target_role) = LOWER($2) THEN 0 ELSE 1 END, updated_at DESC
             LIMIT 1`,
            [mode, role]
        );
        const row = res.rows?.[0];
        if (row && Array.isArray(row.criteria) && row.criteria.length > 0) {
            return {
                id: row.id,
                interviewType: row.interview_type,
                targetRole: row.target_role,
                version: row.version || 'v2',
                criteria: validateRubricCriteria(row.criteria)
            };
        }
    } catch {
        // Fallback cleanly to built-in canonical defaults if template table lookup fails in unit mocks.
    }
    const builtIn = DEFAULT_RUBRICS[mode] || DEFAULT_RUBRICS.Behavioral;
    return {
        id: null,
        interviewType: mode,
        targetRole: 'default',
        version: builtIn.version,
        criteria: builtIn.criteria.map((c) => ({ ...c }))
    };
}

function estimateHeuristicCriterionScore({ key, answerText, questionText, codingJudgeResult = null }) {
    const text = String(answerText || '').trim();
    const tokens = text.toLowerCase().match(/[a-z0-9_+#]+/g) || [];
    const wordCount = tokens.length;
    const lower = text.toLowerCase();
    const qLower = String(questionText || '').toLowerCase();
    const qTerms = (qLower.match(/[a-z]{4,}/g) || []).filter((w) => !['what', 'with', 'that', 'this', 'from', 'your', 'would', 'could', 'about', 'explain', 'describe'].includes(w));
    const hasOverlap = qTerms.some((term) => lower.includes(term));

    if (wordCount === 0 && !codingJudgeResult) return { score: 0, rationale: 'No substantive response was submitted.' };
    if (wordCount < 5 && !codingJudgeResult) return { score: 15, rationale: 'Response is too brief to demonstrate understanding.' };

    // Anchor DSA correctness & edge cases strictly to isolated Coding Arena judge output when available.
    if (codingJudgeResult && typeof codingJudgeResult.total_count === 'number' && codingJudgeResult.total_count > 0) {
        const passed = Math.max(0, Number(codingJudgeResult.passed_count || 0));
        const total = Math.max(1, Number(codingJudgeResult.total_count));
        const ratioPct = Math.round((passed / total) * 100);
        if (key === 'correctness') {
            return { score: ratioPct, rationale: `Coding judge passed ${passed} of ${total} test cases (${codingJudgeResult.verdict || codingJudgeResult.status || 'evaluated'}).` };
        }
        if (key === 'edge_cases') {
            const edgeScore = passed === total ? 95 : Math.max(0, Math.round(ratioPct * 0.85));
            return { score: edgeScore, rationale: passed === total ? 'Passed all judge test suites including boundary cases.' : `Partial pass rate (${passed}/${total}) suggests missed edge or boundary cases.` };
        }
    }

    const base = wordCount >= 60 ? 62 : wordCount >= 30 ? 54 : 38;
    const bonus = (hasOverlap ? 8 : -8);

    const patterns = {
        problem_understanding: /constraint|input|output|assume|range|null|empty|bound/,
        correctness: /return|result|verify|assert|output|test/,
        time_complexity: /o\(|big.?o|linear|logarithm|constant|quadratic|n\s*log\s*n|time complex/,
        space_complexity: /o\(|space complex|auxiliary|memory|in-place|extra array|hash/,
        code_efficiency: /map|set|pointer|sliding|dp|memo|binary|queue|stack|refactor|helper|clean/,
        edge_cases: /edge|empty|null|zero|negative|duplicate|overflow|single|bound/,
        requirement_understanding: /requirement|functional|non-functional|slo|sla|latency|qps|rps|dau|throughput|constraint/,
        architecture_design: /service|gateway|load balanc|queue|worker|event|microservice|monolith|cdn|replica|component/,
        scalability: /scal|shard|partition|horizontal|cache|redis|kafka|queue|fan.?out|rate limit|cdn|autoscal/,
        database_api_design: /schema|index|postgres|sql|nosql|dynamo|acid|rest|grpc|graphql|pagination|idempoten|foreign key|table/,
        architectural_tradeoffs: /trade.?off|versus|vs\.?|cap|consistency|availability|eventual|cost|latency|downside|alternative|because/,
        communication: /first|second|then|finally|diagram|flow|step|summary|risk|mitigat/,
        relevance: /\bi\b|\bmy\b|team|project|built|led|resolve|incident|deadline/,
        communication_clarity: /specifically|clearly|summar|align|agreed|communicat|stakeholder|document/,
        structured_response: /situation|task|action|result|context|challenge|outcome|impact|measured/,
        problem_solving: /because|decided|investigat|root cause|solved|improv|learned|metric|\d+%/,
        professionalism: /listen|feedback|collaborat|mentor|respect|ownership|accountab|conflict|adapt/
    };

    const matched = patterns[key]?.test(lower) ? 12 : -6;
    const score = clampScore(Math.min(78, Math.max(10, base + bonus + matched)));
    return {
        score,
        rationale: matched > 0
            ? 'Heuristic practice signal detected relevant terminology; manual/AI depth verification recommended.'
            : 'Expand this area with concrete technical reasoning, numbers, or tradeoffs.'
    };
}

/**
 * Computes a validated, weighted rubric scorecard for a single answer or full session.
 * Never claims an AI-assisted interview is formally proctored.
 */
export function computeRubricScorecard({
    interviewType,
    rubricTemplate,
    rawCriteriaScores = null,
    codingJudgeResult = null,
    answerText = '',
    questionText = '',
    source = 'fallback'
}) {
    const mode = normalizeInterviewMode(interviewType) || 'Behavioral';
    const criteria = validateRubricCriteria(rubricTemplate?.criteria || DEFAULT_RUBRICS[mode].criteria);
    const aiMap = rawCriteriaScores && typeof rawCriteriaScores === 'object' ? rawCriteriaScores : {};

    const breakdown = [];
    let weightedSum = 0;

    for (const criterion of criteria) {
        const aiEntry = aiMap[criterion.key];
        let score;
        let explanation;
        let anchoredByJudge = false;

        if (codingJudgeResult && criterion.key === 'correctness' && Number(codingJudgeResult.total_count) > 0) {
            const h = estimateHeuristicCriterionScore({ key: criterion.key, answerText, questionText, codingJudgeResult });
            score = h.score;
            explanation = h.rationale;
            anchoredByJudge = true;
        } else if (source === 'ai' && aiEntry !== undefined) {
            const rawVal = typeof aiEntry === 'number' ? aiEntry : aiEntry?.score;
            const num = Number(rawVal);
            if (Number.isFinite(num)) {
                score = clampScore(num);
                explanation = typeof aiEntry === 'object' && typeof aiEntry?.explanation === 'string' && aiEntry.explanation.trim()
                    ? aiEntry.explanation.trim().slice(0, 500)
                    : `AI-assisted evaluation for ${criterion.label}.`;
            } else {
                const h = estimateHeuristicCriterionScore({ key: criterion.key, answerText, questionText, codingJudgeResult });
                score = h.score;
                explanation = h.rationale;
            }
        } else {
            const h = estimateHeuristicCriterionScore({ key: criterion.key, answerText, questionText, codingJudgeResult });
            score = h.score;
            explanation = h.rationale;
        }

        const weightedContribution = Math.round(((score * criterion.weight) / 100) * 100) / 100;
        weightedSum += weightedContribution;

        breakdown.push({
            key: criterion.key,
            label: criterion.label,
            weight: criterion.weight,
            score,
            weightedContribution,
            explanation,
            anchoredByJudge
        });
    }

    const overallScore = Math.round(clampScore(weightedSum));
    const strengths = breakdown.filter((c) => c.score >= 75).map((c) => `${c.label} (${Math.round(c.score)}%)`);
    const weaknesses = breakdown.filter((c) => c.score < 60).map((c) => `${c.label} (${Math.round(c.score)}%)`);

    const byKey = new Map(breakdown.map((b) => [b.key, b.score]));
    const rollups = {
        dsaScore: mode === 'DSA' ? overallScore : null,
        systemDesignScore: mode === 'System Design' ? overallScore : null,
        codeEfficiencyScore: byKey.has('code_efficiency') ? byKey.get('code_efficiency') : null,
        tradeoffScore: byKey.has('architectural_tradeoffs') ? byKey.get('architectural_tradeoffs') : null,
        communicationScore: byKey.get('communication_clarity') ?? byKey.get('communication') ?? byKey.get('structured_response') ?? null
    };

    return {
        rubricVersion: rubricTemplate?.version || 'v2',
        interviewType: mode,
        overallScore,
        source,
        verificationLevel: 'ai_assisted',
        isProctored: false,
        criteria: breakdown,
        strengths,
        weaknesses,
        rollups,
        confidenceNote: source === 'ai'
            ? 'AI-assisted practice evaluation. Not formally proctored or human-certified; verify critical claims independently.'
            : 'Heuristic fallback estimate generated because AI evaluation was unavailable or invalid. Not formally proctored or human-certified.'
    };
}

/**
 * Aggregates multiple per-response rubric scorecards into a single session-level scorecard.
 */
export function aggregateSessionRubric({ interviewType, rubricTemplate, responseRows = [] }) {
    const mode = normalizeInterviewMode(interviewType) || 'Behavioral';
    const criteria = validateRubricCriteria(rubricTemplate?.criteria || DEFAULT_RUBRICS[mode].criteria);

    const sums = new Map();
    const counts = new Map();
    const explanations = new Map();
    let anyAi = false;
    let anyJudgeAnchored = false;

    for (const row of responseRows) {
        const rs = row?.rubric_scores || row?.evaluation?.rubric || null;
        if (rs?.source === 'ai' || row?.generation_source === 'ai') anyAi = true;
        const list = Array.isArray(rs?.criteria) ? rs.criteria : [];
        for (const item of list) {
            if (!item || typeof item.key !== 'string') continue;
            const val = Number(item.score);
            if (!Number.isFinite(val)) continue;
            sums.set(item.key, (sums.get(item.key) || 0) + clampScore(val));
            counts.set(item.key, (counts.get(item.key) || 0) + 1);
            if (item.anchoredByJudge) anyJudgeAnchored = true;
            if (!explanations.has(item.key) && item.explanation) {
                explanations.set(item.key, item.explanation);
            }
        }
    }

    const averagedRaw = {};
    for (const c of criteria) {
        if (counts.get(c.key)) {
            averagedRaw[c.key] = {
                score: Math.round((sums.get(c.key) / counts.get(c.key)) * 100) / 100,
                explanation: explanations.get(c.key) || `Aggregated across ${counts.get(c.key)} evaluated response(s).`
            };
        }
    }

    // If responses had legacy scores without v2 rubric_scores, distribute evenly from recorded score.
    if (Object.keys(averagedRaw).length === 0 && responseRows.length > 0) {
        const avgLegacy = clampScore(
            responseRows.reduce((acc, r) => acc + Number(r.score || 0), 0) / responseRows.length
        );
        for (const c of criteria) {
            averagedRaw[c.key] = {
                score: avgLegacy,
                explanation: 'Derived from recorded response scores (legacy format).'
            };
        }
    }

    const finalCriteria = criteria.map((c) => {
        const entry = averagedRaw[c.key];
        const score = entry ? clampScore(entry.score) : 0;
        const weightedContribution = Math.round(((score * c.weight) / 100) * 100) / 100;
        return {
            key: c.key,
            label: c.label,
            weight: c.weight,
            score,
            weightedContribution,
            explanation: entry?.explanation || 'No evidence recorded for this criterion.'
        };
    });

    const overallScore = responseRows.length > 0
        ? Math.round(clampScore(finalCriteria.reduce((acc, c) => acc + c.weightedContribution, 0)))
        : 0;

    const byKey = new Map(finalCriteria.map((c) => [c.key, c.score]));

    return {
        rubricVersion: rubricTemplate?.version || 'v2',
        interviewType: mode,
        overallScore,
        source: anyAi ? 'ai' : 'fallback',
        verificationLevel: 'ai_assisted',
        isProctored: false,
        judgeVerifiedComponents: anyJudgeAnchored,
        criteria: finalCriteria,
        strengths: finalCriteria.filter((c) => c.score >= 75).map((c) => `${c.label} (${Math.round(c.score)}%)`),
        weaknesses: finalCriteria.filter((c) => c.score < 60).map((c) => `${c.label} (${Math.round(c.score)}%)`),
        rollups: {
            dsaScore: mode === 'DSA' ? overallScore : null,
            systemDesignScore: mode === 'System Design' ? overallScore : null,
            codeEfficiencyScore: byKey.has('code_efficiency') ? byKey.get('code_efficiency') : null,
            tradeoffScore: byKey.has('architectural_tradeoffs') ? byKey.get('architectural_tradeoffs') : null,
            communicationScore: byKey.get('communication_clarity') ?? byKey.get('communication') ?? byKey.get('structured_response') ?? null
        },
        confidenceNote: anyAi
            ? 'AI-assisted practice assessment (not formally proctored).'
            : 'Guided heuristic fallback assessment (AI provider unavailable; not formally proctored).'
    };
}

export async function listRubricTemplates(interviewType = null, dbQuery = defaultQuery) {
    const params = [];
    let where = 'WHERE is_active = TRUE';
    if (interviewType) {
        const mode = normalizeInterviewMode(interviewType) || String(interviewType).trim();
        params.push(mode);
        where += ` AND LOWER(interview_type) = LOWER($${params.length})`;
    }
    const res = await dbQuery(
        `SELECT id, interview_type, target_role, version, criteria, is_active, updated_at
         FROM interview_rubric_templates
         ${where}
         ORDER BY interview_type ASC, target_role ASC, updated_at DESC`,
        params
    );
    return res.rows;
}

export async function updateRubricTemplate({ id, criteria, isActive, dbQuery = defaultQuery }) {
    const validated = validateRubricCriteria(criteria);
    const res = await dbQuery(
        `UPDATE interview_rubric_templates
         SET criteria = $2::jsonb,
             is_active = COALESCE($3, is_active),
             updated_at = NOW()
         WHERE id = $1
         RETURNING id, interview_type, target_role, version, criteria, is_active, updated_at`,
        [id, JSON.stringify(validated), typeof isActive === 'boolean' ? isActive : null]
    );
    return res.rows[0] || null;
}

export async function listAvailableRoles(dbQuery = defaultQuery) {
    const merged = new Map();
    for (const r of SUPPORTED_TARGET_ROLES) {
        merged.set(r.toLowerCase(), { name: r, source: 'standard' });
    }
    try {
        const res = await dbQuery('SELECT id, name, category FROM job_roles ORDER BY name ASC');
        for (const row of res.rows || []) {
            if (!row.name) continue;
            const key = String(row.name).trim().toLowerCase();
            if (!merged.has(key)) {
                merged.set(key, { id: row.id, name: row.name, category: row.category || null, source: 'job_roles' });
            } else {
                const existing = merged.get(key);
                merged.set(key, { ...existing, id: row.id, category: row.category || null });
            }
        }
    } catch {
        // Return standard role list if job_roles table cannot be queried.
    }
    return [...merged.values()];
}
