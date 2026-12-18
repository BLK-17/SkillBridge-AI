import { query } from './db.js';
import { getJobSkillMatch, getStudentSkillGraph } from './skillIntelligenceService.js';
import { getStudentSkillEvidence } from './skillEvidenceService.js';

function number(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function readiness(current, target) {
    return target > 0 ? Math.round((current / target) * 100) : 0;
}

export async function getCareerOutcomeSummary(studentId) {
    const [profile, graph, evidence, assessments, interviews, roadmap, placements] = await Promise.all([
        query(`
            SELECT u.id, u.name, sp.target_role, sp.hours_per_week, sp.target_timeline_weeks
            FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
            WHERE u.id = $1 AND u.role = 'student' LIMIT 1
        `, [studentId]),
        getStudentSkillGraph(studentId),
        getStudentSkillEvidence(studentId),
        query(`
            SELECT id, name, skill_id, score, max_score, metadata, completed_at
            FROM assessments WHERE user_id = $1 ORDER BY completed_at DESC NULLS LAST, created_at DESC
        `, [studentId]),
        query(`
            SELECT s.id, s.target_role, s.interview_type, s.status, s.overall_score,
                   s.feedback_summary, s.weak_skills, s.created_at, s.ended_at,
                   COUNT(r.id)::int AS questions_attempted
            FROM interview_sessions s
            LEFT JOIN interview_responses r ON r.session_id = s.id
            WHERE s.user_id = $1
            GROUP BY s.id
            ORDER BY s.created_at DESC
        `, [studentId]),
        query(`
            SELECT r.id, r.version, r.target_role, r.status, r.created_at,
                   COUNT(rn.id)::int AS node_count,
                   COALESCE(AVG(rn.progress), 0) AS average_progress
            FROM roadmaps r LEFT JOIN roadmap_nodes rn ON rn.roadmap_id = r.id
            WHERE r.user_id = $1
            GROUP BY r.id
            ORDER BY r.version DESC
        `, [studentId]),
        query(`
            SELECT id, placement_status, placement_date, feedback_score, created_at
            FROM placement_outcomes WHERE student_user_id = $1 ORDER BY created_at DESC
        `, [studentId])
    ]);

    const student = profile.rows[0] || { id: studentId, name: null, target_role: null };
    const graphBySkill = new Map(graph.skills.map(skill => [skill.skillId, skill]));
    const skills = evidence.skills.map(skill => ({
        skillId: skill.skillId,
        name: skill.name,
        proficiency: skill.proficiency ?? graphBySkill.get(skill.skillId)?.currentLevel ?? null,
        confidence: skill.confidence,
        evidenceCount: skill.evidenceCount,
        evidenceSources: skill.evidenceSources,
        evidence: skill.evidence,
        latestEvidenceAt: skill.latestEvidenceAt,
        verificationStatus: skill.status
    }));
    const currentAverage = graph.skills.length
        ? Math.round(graph.skills.reduce((sum, skill) => sum + number(skill.currentLevel), 0) / graph.skills.length)
        : 0;
    const targetAverage = graph.skills.length
        ? Math.round(graph.skills.reduce((sum, skill) => sum + number(skill.targetLevel), 0) / graph.skills.length)
        : 0;
    const latestJob = graph.jobs?.[0] || null;
    const jobMatch = latestJob ? await getJobSkillMatch(studentId, latestJob.id) : null;
    const roadmapRows = roadmap.rows.map(row => ({
        id: row.id,
        version: row.version,
        targetRole: row.target_role,
        status: row.status,
        createdAt: row.created_at,
        nodeCount: number(row.node_count),
        averageProgress: Number(number(row.average_progress).toFixed(1))
    }));
    const currentRoadmap = roadmapRows.find(row => row.status === 'active') || roadmapRows[0] || null;
    const latestEvidenceAt = skills.map(skill => skill.latestEvidenceAt).filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0] || null;
    const assessmentHistory = assessments.rows.map(row => ({
        id: row.id,
        name: row.name,
        skillId: row.skill_id,
        score: number(row.score),
        maxScore: number(row.max_score),
        percentage: row.score !== null && row.max_score > 0 ? Math.round((number(row.score) / number(row.max_score)) * 100) : null,
        completedAt: row.completed_at,
        metadata: row.metadata
    }));
    const interviewHistory = interviews.rows.map(row => ({
        id: row.id,
        targetRole: row.target_role,
        interviewType: row.interview_type,
        status: row.status,
        overallScore: row.overall_score === null ? null : number(row.overall_score),
        weakSkills: Array.isArray(row.weak_skills) ? row.weak_skills : [],
        questionsAttempted: number(row.questions_attempted),
        createdAt: row.created_at,
        endedAt: row.ended_at
    }));

    return {
        source: 'PostgreSQL skills + user_skills + assessments + interview_sessions + roadmaps + roadmap_nodes + job matches',
        student: { id: student.id, name: student.name, targetRole: student.target_role },
        skills,
        verifiedSkills: skills.filter(skill => skill.verificationStatus === 'verified'),
        skillGaps: graph.gaps,
        jobMatch: jobMatch ? {
            job: jobMatch.job,
            matchScore: jobMatch.matchScore,
            blockers: jobMatch.blockers,
            matchedSkills: jobMatch.matchedSkills.length,
            weakSkills: jobMatch.weakSkills.length,
            missingSkills: jobMatch.missingSkills.length
        } : null,
        readiness: {
            skillReadiness: readiness(currentAverage, targetAverage),
            evidenceConfidence: skills.length ? Number((skills.reduce((sum, skill) => sum + number(skill.confidence), 0) / skills.length).toFixed(2)) : 0,
            jobMatch: jobMatch?.matchScore ?? null
        },
        assessments: { completed: assessmentHistory.length, history: assessmentHistory },
        interviews: { completed: interviewHistory.length, history: interviewHistory },
        roadmap: {
            current: currentRoadmap,
            history: roadmapRows,
            completedNodes: currentRoadmap ? null : 0
        },
        evidenceFreshness: { latestEvidenceAt, freshnessHalfLifeDays: evidence.evidenceRules.freshnessHalfLifeDays },
        outcomes: {
            available: placements.rows.length > 0,
            records: placements.rows.map(row => ({
                id: row.id,
                status: row.placement_status,
                placementDate: row.placement_date,
                feedbackScore: row.feedback_score === null ? null : number(row.feedback_score),
                createdAt: row.created_at
            }))
        },
        trends: {
            assessment: assessmentHistory.length > 1 ? assessmentHistory : [],
            interview: interviewHistory.length > 1 ? interviewHistory : [],
            roadmap: roadmapRows.length > 1 ? roadmapRows : [],
            skill: [],
            readiness: [],
            limitations: ['Historical skill and readiness snapshots are unavailable because the schema stores current user_skills state without version history.']
        },
        unavailableSources: evidence.unavailableSources
    };
}