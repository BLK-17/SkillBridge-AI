import { query } from './db.js';
import { resolveCanonicalSkills } from './skillIntelligenceService.js';

export const EVIDENCE_RULES = Object.freeze({
    project_review: Object.freeze({ strength: 0.9, label: 'Faculty-reviewed project' }),
    self_report: Object.freeze({ strength: 0.25, label: 'Self-report' }),
    assessment: Object.freeze({ strength: 0.85, label: 'Assessment' }),
    roadmap: Object.freeze({ strength: 0.35, label: 'Roadmap activity' }),
    mock_interview: Object.freeze({ strength: 0.45, label: 'Mock interview' })
});

const DAY_MS = 24 * 60 * 60 * 1000;
const FRESHNESS_HALF_LIFE_DAYS = 180;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertIdentifier(value, label) {
    const identifier = String(value || '').trim();
    if (!UUID_PATTERN.test(identifier)) {
        const error = new Error(`Invalid ${label}`);
        error.statusCode = 400;
        throw error;
    }
    return identifier;
}

function number(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min = 0, max = 1) {
    return Math.max(min, Math.min(max, number(value)));
}

function freshnessFactor(timestamp, now = Date.now()) {
    if (!timestamp) return 0.75;
    const parsed = new Date(timestamp).getTime();
    if (!Number.isFinite(parsed)) return 0.75;
    const ageDays = Math.max(0, (now - parsed) / DAY_MS);
    return Math.max(0.5, Math.pow(0.5, ageDays / FRESHNESS_HALF_LIFE_DAYS));
}

function normalizeLookup(value) {
    return String(value || '').trim().toLowerCase();
}

function parseWeakSkills(value) {
    if (Array.isArray(value)) {
        return value.flatMap(item => {
            if (typeof item === 'string') return [item];
            if (item && typeof item === 'object') return [item.skill || item.name || item.title].filter(Boolean);
            return [];
        });
    }
    return [];
}

async function loadEvidenceRows(studentId) {
    const [skillsResult, assessmentsResult, roadmapResult, interviewsResult, projectsResult] = await Promise.all([
        query(`
            SELECT
                us.skill_id,
                s.name AS skill_name,
                s.category,
                us.current_level,
                us.confidence,
                us.source,
                us.updated_at
            FROM user_skills us
            INNER JOIN skills s ON s.id = us.skill_id
            WHERE us.user_id = $1
        `, [studentId]),
        query(`
            SELECT
                a.id,
                a.skill_id,
                s.name AS skill_name,
                a.name,
                a.score,
                a.max_score,
                a.metadata,
                a.completed_at
            FROM assessments a
            LEFT JOIN skills s ON s.id = a.skill_id
            WHERE a.user_id = $1
            ORDER BY a.completed_at DESC NULLS LAST, a.created_at DESC
        `, [studentId]),
        query(`
            SELECT
                rn.id,
                rn.skill_id,
                s.name AS skill_name,
                rn.title,
                rn.status,
                rn.progress,
                COALESCE(rn.activity_at,rn.updated_at) AS updated_at
            FROM roadmap_nodes rn
            INNER JOIN roadmaps r ON r.id = rn.roadmap_id
            LEFT JOIN skills s ON s.id = rn.skill_id
            WHERE r.user_id = $1
              AND r.status = 'active'
              AND rn.skill_id IS NOT NULL
              AND (rn.progress > 0 OR rn.status = 'completed')
            ORDER BY rn.updated_at DESC
        `, [studentId]),
        query(`
            SELECT
                id,
                target_role,
                overall_score,
                weak_skills,
                feedback_summary,
                created_at,
                ended_at
            FROM interview_sessions
            WHERE user_id = $1
              AND status = 'completed'
              AND weak_skills IS NOT NULL
              AND weak_skills <> '[]'::jsonb
            ORDER BY created_at DESC
        `, [studentId])
        ,query(`SELECT r.id, rs.skill_id, s.name AS skill_name, s.category, rs.score, r.reviewed_at,
            r.reviewer_id, u.name AS reviewer_name, r.repository_url, r.rubric_version, r.rubric, r.feedback
            FROM project_reviews r JOIN project_review_skills rs ON rs.review_id=r.id
            JOIN skills s ON s.id=rs.skill_id JOIN users u ON u.id=r.reviewer_id
            JOIN student_project_progress p ON p.student_id=r.student_id AND p.project_id=r.project_id AND p.revision=r.revision
            WHERE r.student_id=$1 AND r.decision='approved'`,[studentId])
    ]);

    return {
        projects: projectsResult.rows,
        skills: skillsResult.rows,
        assessments: assessmentsResult.rows,
        roadmap: roadmapResult.rows,
        interviews: interviewsResult.rows
    };
}

export function buildRawEvidence(rows, canonicalByLookup) {
    const evidence = [];
    const seen = new Set();
    const add = (skillId, item) => {
        const key = `${skillId}:${item.source}:${item.sourceId}`;
        if (skillId && item.sourceId && !seen.has(key)) {
            seen.add(key);
            evidence.push({ skillId, ...item });
        }
    };

    rows.skills.forEach(row => add(row.skill_id, {
        source: 'self_report',
        sourceId: row.skill_id,
        strength: EVIDENCE_RULES.self_report.strength,
        proficiencySignal: clamp(number(row.current_level) / 100),
        confidenceSignal: row.confidence == null ? null : clamp(number(row.confidence) / 100),
        timestamp: row.updated_at,
        detail: { source: row.source || 'self_reported' }
    }));

    rows.assessments.forEach(row => {
        const metadataSkill = row.metadata?.skill;
        const canonical = row.skill_id
            ? null
            : canonicalByLookup.get(normalizeLookup(metadataSkill));
        const skillId = row.skill_id || canonical?.id;
        if (!skillId) return;
        if (row.score == null || !Number.isFinite(Number(row.score)) || !Number.isFinite(Number(row.max_score))
            || Number(row.max_score) <= 0 || Number(row.score) < 0 || Number(row.score) > Number(row.max_score)
            || !row.completed_at) return;

        const score = row.max_score > 0 ? (number(row.score) / number(row.max_score)) : null;
        const serverGraded = row.metadata?.source === 'server_practice_v1';
        add(skillId, {
            source: 'assessment',
            sourceId: row.id,
            strength: serverGraded ? EVIDENCE_RULES.assessment.strength : EVIDENCE_RULES.self_report.strength,
            proficiencySignal: score === null ? null : clamp(score),
            confidenceSignal: serverGraded ? 0.85 : 0.25,
            timestamp: row.completed_at,
            detail: {
                name: row.name,
                serverGraded,
                mappingSource: row.skill_id ? 'assessments.skill_id' : 'assessments.metadata.skill'
            }
        });
    });

    rows.roadmap.forEach(row => add(row.skill_id, {
        source: 'roadmap',
        sourceId: row.id,
        strength: EVIDENCE_RULES.roadmap.strength,
        proficiencySignal: null,
        confidenceSignal: 0.35,
        timestamp: row.updated_at,
        detail: {
            title: row.title,
            status: row.status,
            progress: number(row.progress)
        }
    }));

    const interviewNames = [];
    rows.interviews.forEach(row => {
        parseWeakSkills(row.weak_skills).forEach(name => {
            interviewNames.push({ name, row });
        });
    });

    const interviewCanonical = new Map();
    for (const item of interviewNames) {
        const canonical = canonicalByLookup.get(normalizeLookup(item.name));
        if (canonical) interviewCanonical.set(normalizeLookup(item.name), canonical);
    }

    interviewNames.forEach(({ name, row }) => {
        const canonical = interviewCanonical.get(normalizeLookup(name));
        if (!canonical) return;
        add(canonical.id, {
            source: 'mock_interview',
            sourceId: row.id,
            strength: EVIDENCE_RULES.mock_interview.strength,
            proficiencySignal: null,
            confidenceSignal: 0.25,
            timestamp: row.ended_at || row.created_at,
            detail: {
                weakness: name,
                feedbackSummary: row.feedback_summary || null
            }
        });
    });

    rows.projects.forEach(row => add(row.skill_id, {
        source:'project_review', sourceId:row.id, strength:EVIDENCE_RULES.project_review.strength,
        proficiencySignal:clamp(number(row.score)/100), confidenceSignal:0.9, timestamp:row.reviewed_at,
        detail:{reviewerId:row.reviewer_id, reviewerName:row.reviewer_name, repositoryUrl:row.repository_url, rubricVersion:row.rubric_version, rubric:row.rubric, feedback:row.feedback}
    }));
    return evidence;
}

export function aggregateSkill(skill, evidence, now = Date.now()) {
    const items = evidence.filter(item => item.skillId === skill.skillId);
    const weightedSignals = items.filter(item => item.proficiencySignal !== null);
    const weights = items.map(item => item.strength * freshnessFactor(item.timestamp, now));
    const totalWeight = weights.reduce((sum, value) => sum + value, 0);
    const signalWeight = weightedSignals.reduce((sum, item) => sum + item.strength * freshnessFactor(item.timestamp, now), 0);
    const proficiency = signalWeight > 0
        ? weightedSignals.reduce((sum, item) => sum + (item.proficiencySignal * item.strength * freshnessFactor(item.timestamp, now)), 0) / signalWeight
        : null;
    const evidenceStrength = clamp(1 - items.reduce((product, item) => (
        product * (1 - (item.strength * freshnessFactor(item.timestamp, now)))
    ), 1));
    const confidenceSignals = items.filter(item => item.confidenceSignal !== null);
    const confidenceWeight = confidenceSignals.reduce((sum, item) => sum + item.strength * freshnessFactor(item.timestamp, now), 0);
    const confidence = confidenceWeight > 0
        ? clamp(confidenceSignals.reduce((sum, item) => sum + (item.confidenceSignal * item.strength * freshnessFactor(item.timestamp, now)), 0) / confidenceWeight)
        : evidenceStrength;
    const sources = [...new Set(items.map(item => item.source))];
    const hasAssessment = items.some(item => item.source === 'assessment' && item.detail?.serverGraded) || sources.includes('project_review');

    return {
        skillId: skill.skillId,
        name: skill.name,
        category: skill.category,
        proficiency: proficiency === null ? null : Math.round(proficiency * 100),
        confidence: Number(confidence.toFixed(2)),
        evidenceStrength: Number(evidenceStrength.toFixed(2)),
        evidenceCount: items.length,
        evidenceSources: sources,
        latestEvidenceAt: items
            .map(item => item.timestamp)
            .filter(Boolean)
            .sort((left, right) => new Date(right) - new Date(left))[0] || null,
        status: hasAssessment && confidence >= 0.7
            ? 'verified'
            : sources.length > 1 && confidence >= 0.6
                ? 'strong_evidence'
                : sources.length > 0
                    ? 'limited_evidence'
                    : 'unverified',
        evidence: items,
        _totalWeight: totalWeight
    };
}

export async function getStudentSkillEvidence(studentId) {
    const id = assertIdentifier(studentId, 'student id');
    const rows = await loadEvidenceRows(id);
    const metadataNames = rows.assessments.map(row => row.metadata?.skill).filter(Boolean);
    const interviewNames = rows.interviews.flatMap(row => parseWeakSkills(row.weak_skills));
    const canonicalByLookup = await resolveCanonicalSkills([...metadataNames, ...interviewNames]);
    const rawEvidence = buildRawEvidence(rows, canonicalByLookup);
    const skillRows=new Map(rows.skills.map(row=>[row.skill_id,row]));
    for (const row of rows.projects) if (!skillRows.has(row.skill_id)) skillRows.set(row.skill_id,row);
    // Evidence can introduce a skill even when the student never self-reported it.
    for (const row of [...rows.assessments, ...rows.roadmap]) {
        const canonical = canonicalByLookup.get(normalizeLookup(row.metadata?.skill));
        const id = row.skill_id || canonical?.id;
        if (id && !skillRows.has(id)) skillRows.set(id, { skill_id: id, skill_name: row.skill_name || canonical?.name, category: canonical?.category });
    }
    for (const name of interviewNames) {
        const canonical = canonicalByLookup.get(normalizeLookup(name));
        if (canonical && !skillRows.has(canonical.id)) skillRows.set(canonical.id, { skill_id: canonical.id, skill_name: canonical.name, category: canonical.category });
    }
    const skills = [...skillRows.values()].map(row => aggregateSkill({
        skillId: row.skill_id,
        name: row.skill_name,
        category: row.category
    }, rawEvidence));

    return {
        studentId: id,
        skills: skills.map(({ _totalWeight, ...skill }) => skill),
        evidenceRules: {
            freshnessHalfLifeDays: FRESHNESS_HALF_LIFE_DAYS,
            sources: EVIDENCE_RULES,
            distinction: 'Proficiency estimates the demonstrated skill signal; confidence estimates how strongly and recently stored evidence supports it.'
        },
        availableSources: ['self_report', 'assessment', 'roadmap', 'mock_interview', 'project_review'],
        unavailableSources: ['resume', 'github']
    };
}

export async function getSkillEvidence(studentId, skillId) {
    const id = assertIdentifier(skillId, 'skill id');
    const summary = await getStudentSkillEvidence(studentId);
    const skill = summary.skills.find(item => item.skillId === id);
    if (!skill) {
        const error = new Error('Skill evidence not found');
        error.statusCode = 404;
        throw error;
    }
    return skill;
}

export async function calculateSkillConfidence(studentId, skillId) {
    const skill = await getSkillEvidence(studentId, skillId);
    return skill.confidence;
}

export async function calculateEvidenceStrength(studentId, skillId) {
    const skill = await getSkillEvidence(studentId, skillId);
    return skill.evidenceStrength;
}

export async function getVerifiedStudentSkills(studentId) {
    const summary = await getStudentSkillEvidence(studentId);
    return summary.skills.filter(skill => skill.status === 'verified');
}

export async function getUnverifiedOrWeakSkills(studentId) {
    const summary = await getStudentSkillEvidence(studentId);
    return summary.skills.filter(skill => skill.status !== 'verified');
}

export async function getSkillEvidenceSummary(studentId) {
    return getStudentSkillEvidence(studentId);
}
