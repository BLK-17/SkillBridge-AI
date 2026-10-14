import { query } from './db.js';
import { getJobSkillMatch, getStudentSkillGraph } from './skillIntelligenceService.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function identifier(value, label) {
    const result = String(value || '').trim();
    if (!UUID_PATTERN.test(result)) {
        const error = new Error(`Invalid ${label}`);
        error.statusCode = 400;
        throw error;
    }
    return result;
}

function level(value, fallback = 0) {
    const result = Number(value);
    return Number.isFinite(result) ? Math.max(0, Math.min(100, result)) : fallback;
}

function difference(current, simulated) {
    return Number((Number(simulated || 0) - Number(current || 0)).toFixed(2));
}

async function chooseJob(studentId, jobId = null, targetRole = null) {
    if (jobId) return identifier(jobId, 'job id');
    if (targetRole) {
        const roleJob = await query(`
            SELECT jp.id
            FROM job_postings jp
            LEFT JOIN job_roles jr ON jr.id = jp.job_role_id
            WHERE LOWER(COALESCE(jr.name, jp.title)) = LOWER($1)
            ORDER BY jp.posted_at DESC NULLS LAST, jp.created_at DESC
            LIMIT 1
        `, [String(targetRole).trim()]);
        if (!roleJob.rows[0]) {
            const error = new Error('No job posting exists for the simulated target role');
            error.statusCode = 404;
            throw error;
        }
        return roleJob.rows[0].id;
    }
    const graph = await getStudentSkillGraph(studentId);
    if (!graph.jobs?.[0]?.id) {
        const error = new Error('No job posting is available for the student target role');
        error.statusCode = 404;
        throw error;
    }
    return graph.jobs[0].id;
}

async function roadmapImpact(studentId, skillId = null) {
    const result = await query(`
        SELECT rn.skill_id, rn.title, rn.status, rn.progress, rn.priority,
               rn.estimated_hours, rn.weekly_hours, r.id AS roadmap_id
        FROM roadmap_nodes rn
        INNER JOIN roadmaps r ON r.id = rn.roadmap_id
        WHERE r.user_id = $1 AND r.status = 'active'
          AND rn.skill_id IS NOT NULL
          AND ($2::uuid IS NULL OR rn.skill_id = $2::uuid)
        ORDER BY rn.position_y NULLS LAST, rn.created_at
    `, [studentId, skillId]);
    return result.rows;
}

function compareMatches(current, simulated) {
    const currentBySkill = new Map(current.skills.map(skill => [skill.skillId, skill]));
    const simulatedBySkill = new Map(simulated.skills.map(skill => [skill.skillId, skill]));
    const changedSkills = simulated.skills
        .map(skill => ({ current: currentBySkill.get(skill.skillId) || null, simulated: skill }))
        .filter(item => JSON.stringify(item.current) !== JSON.stringify(item.simulated));
    return {
        current: current.matchScore,
        simulated: simulated.matchScore,
        difference: simulated.matchScore - current.matchScore,
        changedSkills,
        currentBlockers: current.blockers,
        simulatedBlockers: simulated.blockers
    };
}

async function simulateSkill(studentId, input, mode) {
    const student = identifier(studentId, 'student id');
    const skillId = identifier(input.skillId, 'skill id');
    const graph = await getStudentSkillGraph(student);
    const skill = graph.skills.find(item => item.skillId === skillId);
    if (!skill && mode === 'improvement') {
        const error = new Error('Skill is not present in the student profile');
        error.statusCode = 404;
        throw error;
    }
    const jobId = await chooseJob(student, input.jobId);
    const current = await getJobSkillMatch(student, jobId);
    const required = current.skills.find(item => item.skillId === skillId)?.requiredLevel || 50;
    const simulatedLevel = level(input.simulatedLevel, mode === 'addition' ? required : level(skill?.currentLevel));
    if (mode === 'improvement' && simulatedLevel <= level(skill.currentLevel)) {
        const error = new Error('Simulated skill level must be higher than the current level');
        error.statusCode = 400;
        throw error;
    }
    const simulated = await getJobSkillMatch(student, jobId, {
        skillOverrides: {
            [skillId]: {
                currentLevel: simulatedLevel,
                confidence: level(input.confidence, 80),
                evidenceSources: ['simulation']
            }
        }
    });
    const skillRows = await query('SELECT id, name FROM skills WHERE id = $1', [skillId]);
    const currentRoadmap = await roadmapImpact(student, skillId);
    return {
        scenario: mode === 'addition' ? 'skill_addition' : 'skill_improvement',
        label: 'SIMULATION - NOT SAVED',
        current: {
            skill: skillRows.rows[0],
            level: skill?.currentLevel || 0,
            jobMatch: current.matchScore,
            roadmap: currentRoadmap
        },
        simulated: {
            skill: skillRows.rows[0],
            level: simulatedLevel,
            jobMatch: simulated.matchScore,
            roadmap: currentRoadmap
        },
        changes: {
            skillLevel: difference(skill?.currentLevel || 0, simulatedLevel),
            jobMatch: simulated.matchScore - current.matchScore,
            match: compareMatches(current, simulated)
        },
        reasons: [
            `${skillRows.rows[0].name} is evaluated against the selected job's stored requirements.`,
            `The existing deterministic job-match calculation was run with a temporary in-memory skill state.`,
            currentRoadmap.length > 0 ? 'The existing roadmap contains a node for this skill; no roadmap row was changed.' : 'No active roadmap node exists for this skill.'
        ]
    };
}

export async function simulateSkillImprovement(studentId, input) {
    return simulateSkill(studentId, input, 'improvement');
}

export async function simulateSkillAddition(studentId, input) {
    return simulateSkill(studentId, input, 'addition');
}

export async function simulateTargetRoleChange(studentId, input) {
    const student = identifier(studentId, 'student id');
    const targetRole = String(input.targetRole || '').trim();
    if (!targetRole) {
        const error = new Error('targetRole is required');
        error.statusCode = 400;
        throw error;
    }
    const graph = await getStudentSkillGraph(student);
    const currentJobId = await chooseJob(student);
    const simulatedJobId = await chooseJob(student, null, targetRole);
    const current = await getJobSkillMatch(student, currentJobId);
    const simulated = await getJobSkillMatch(student, simulatedJobId);
    return {
        scenario: 'target_role_change',
        label: 'SIMULATION - NOT SAVED',
        current: { targetRole: graph.targetRole, job: current.job, jobMatch: current.matchScore },
        simulated: { targetRole, job: simulated.job, jobMatch: simulated.matchScore },
        changes: { jobMatch: simulated.matchScore - current.matchScore, match: compareMatches(current, simulated) },
        reasons: ['Both roles were resolved to stored job postings.', 'Required skills and blockers come from the existing deterministic job-match service.']
    };
}

export async function simulateStudyTimeChange(studentId, input) {
    const student = identifier(studentId, 'student id');
    const hoursPerWeek = Number(input.hoursPerWeek);
    if (!Number.isFinite(hoursPerWeek) || hoursPerWeek <= 0) {
        const error = new Error('hoursPerWeek must be greater than zero');
        error.statusCode = 400;
        throw error;
    }
    const profile = await query('SELECT hours_per_week FROM student_profiles WHERE user_id = $1', [student]);
    const roadmap = await roadmapImpact(student);
    const remainingHours = roadmap.reduce((sum, node) => sum + Math.max(0, Number(node.estimated_hours || 0) * (1 - Number(node.progress || 0) / 100)), 0);
    const currentHours = Number(profile.rows[0]?.hours_per_week || 0);
    const weeks = value => remainingHours > 0 && value > 0 ? Math.ceil(remainingHours / value) : null;
    return {
        scenario: 'study_time_change',
        label: 'SIMULATION - NOT SAVED',
        current: { hoursPerWeek: currentHours, remainingRoadmapHours: Number(remainingHours.toFixed(2)), estimatedWeeks: weeks(currentHours) },
        simulated: { hoursPerWeek, remainingRoadmapHours: Number(remainingHours.toFixed(2)), estimatedWeeks: weeks(hoursPerWeek) },
        changes: { estimatedWeeks: weeks(hoursPerWeek) === null || weeks(currentHours) === null ? null : weeks(hoursPerWeek) - weeks(currentHours) },
        reasons: ['Remaining hours come from active stored roadmap nodes.', 'The schedule estimate is a deterministic division by available hours per week; no completion guarantee is claimed.']
    };
}

export async function simulateCopilotWhatIf(studentId, message) {
    const text = String(message || '').trim();
    if (!/what if|if i learn|if i add|if i improve/i.test(text)) return null;
    const result = await query(`
        SELECT id, name
        FROM skills
        WHERE POSITION(LOWER(name) IN LOWER($1)) > 0
        ORDER BY LENGTH(name) DESC
        LIMIT 1
    `, [text]);
    if (!result.rows[0]) return null;
    return simulateSkillAddition(studentId, { skillId: result.rows[0].id });
}