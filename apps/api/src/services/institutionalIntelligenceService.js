import { query } from './db.js';
import { getStudentSkillGraph } from './skillIntelligenceService.js';

function number(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

function coverageStatus(courseCount, coverageWeight) {
    if (courseCount === 0) return 'not_covered';
    if (coverageWeight < 0.75) return 'partially_covered';
    return 'covered';
}

async function getIndustryRows(skillIds = null) {
    if (Array.isArray(skillIds) && skillIds.length === 0) return [];
    const params = [];
    let filter = '';
    if (Array.isArray(skillIds) && skillIds.length > 0) {
        params.push(skillIds);
        filter = 'AND s.id = ANY($1::uuid[])';
    }

    const result = await query(`
        WITH job_signal AS (
            SELECT jps.skill_id, COUNT(DISTINCT jp.id)::int AS posting_count,
                COALESCE(SUM(COALESCE(jp.openings, 0)), 0)::int AS total_openings,
                ROUND(AVG(COALESCE(jps.importance, 0))::numeric, 2) AS average_importance
            FROM job_posting_skills jps
            INNER JOIN job_postings jp ON jp.id = jps.job_posting_id
            GROUP BY jps.skill_id
        ), demand_signal AS (
            SELECT skill_id, ROUND(AVG(demand_score)::numeric, 2) AS demand_score,
                ROUND(AVG(growth_score)::numeric, 2) AS growth_score,
                ROUND(AVG(shortage_score)::numeric, 2) AS shortage_score
            FROM skill_demand_scores GROUP BY skill_id
        ), employer_signal AS (
            SELECT skill_id, COUNT(*)::int AS survey_count,
                ROUND(AVG(demand_level)::numeric, 2) AS employer_demand,
                ROUND(AVG(shortage_level)::numeric, 2) AS employer_shortage,
                ROUND(AVG(future_relevance)::numeric, 2) AS future_relevance
            FROM employer_surveys WHERE skill_id IS NOT NULL GROUP BY skill_id
        )
        SELECT s.id AS skill_id, s.name AS skill_name, s.category,
            COALESCE(js.posting_count, 0)::int AS posting_count,
            COALESCE(js.total_openings, 0)::int AS total_openings,
            COALESCE(js.average_importance, 0) AS average_importance,
            COALESCE(ds.demand_score, 0) AS demand_score,
            COALESCE(ds.growth_score, 0) AS growth_score,
            COALESCE(ds.shortage_score, 0) AS shortage_score,
            COALESCE(es.survey_count, 0)::int AS survey_count,
            es.employer_demand, es.employer_shortage, es.future_relevance
        FROM skills s
        LEFT JOIN job_signal js ON js.skill_id = s.id
        LEFT JOIN demand_signal ds ON ds.skill_id = s.id
        LEFT JOIN employer_signal es ON es.skill_id = s.id
        WHERE (js.skill_id IS NOT NULL OR ds.skill_id IS NOT NULL OR es.skill_id IS NOT NULL)
        ${filter}
        ORDER BY COALESCE(js.posting_count, 0) DESC, COALESCE(js.total_openings, 0) DESC, s.name ASC
    `, params);

    return result.rows.map(row => ({
        skillId: row.skill_id,
        skillName: row.skill_name,
        category: row.category,
        postingCount: number(row.posting_count),
        totalOpenings: number(row.total_openings),
        averageImportance: number(row.average_importance),
        demandScore: number(row.demand_score),
        growthScore: number(row.growth_score),
        shortageScore: number(row.shortage_score),
        employerSignals: {
            surveyCount: number(row.survey_count),
            averageDemand: row.employer_demand === null ? null : number(row.employer_demand),
            averageShortage: row.employer_shortage === null ? null : number(row.employer_shortage),
            averageFutureRelevance: row.future_relevance === null ? null : number(row.future_relevance)
        }
    }));
}

async function getCoverageRows(collegeUserId = null) {
    const params = collegeUserId ? [collegeUserId] : [];
    const scope = collegeUserId ? 'WHERE cc.college_user_id = $1' : '';
    const result = await query(`
        SELECT csm.skill_id, COUNT(DISTINCT cc.id)::int AS course_count,
            COALESCE(MAX(csm.coverage_weight), 0) AS coverage_weight,
            COALESCE(jsonb_agg(DISTINCT jsonb_build_object(
                'courseId', cc.id, 'courseName', cc.name, 'coverageWeight', csm.coverage_weight
            )), '[]'::jsonb) AS courses,
            COUNT(DISTINCT cc.college_user_id)::int AS college_count
        FROM course_skill_mappings csm
        INNER JOIN college_courses cc ON cc.id = csm.course_id
        ${scope}
        GROUP BY csm.skill_id
    `, params);
    return new Map(result.rows.map(row => [String(row.skill_id), {
        courseCount: number(row.course_count),
        coverageWeight: number(row.coverage_weight),
        courses: Array.isArray(row.courses) ? row.courses : [],
        collegeCount: number(row.college_count)
    }]));
}

export async function getCollegeCurriculumGaps(collegeUserId) {
    const [industry, coverage] = await Promise.all([getIndustryRows(), getCoverageRows(collegeUserId)]);
    const skills = industry.map(signal => {
        const covered = coverage.get(String(signal.skillId)) || { courseCount: 0, coverageWeight: 0, courses: [], collegeCount: 0 };
        return { ...signal, ...covered, status: coverageStatus(covered.courseCount, covered.coverageWeight) };
    });
    return {
        source: 'PostgreSQL job_postings + job_posting_skills + skill_demand_scores + employer_surveys + college_courses + course_skill_mappings',
        collegeUserId,
        skills,
        gaps: skills.filter(skill => skill.status !== 'covered')
    };
}

export async function getIndustrySkillSignals() {
    const [industry, coverage] = await Promise.all([getIndustryRows(), getCoverageRows()]);
    return industry.map(signal => {
        const covered = coverage.get(String(signal.skillId)) || { courseCount: 0, coverageWeight: 0, courses: [], collegeCount: 0 };
        return {
            ...signal,
            collegeCoverage: {
                status: coverageStatus(covered.courseCount, covered.coverageWeight),
                courseCount: covered.courseCount,
                collegeCount: covered.collegeCount
            }
        };
    });
}

export async function getStudentIndustryImpact(studentId) {
    const graph = await getStudentSkillGraph(studentId);
    const signals = await getIndustryRows(graph.gaps.map(gap => gap.skillId));
    const signalBySkill = new Map(signals.map(signal => [signal.skillId, signal]));
    const skillById = new Map(graph.skills.map(skill => [skill.skillId, skill]));
    const roadmapBySkill = new Map();
    graph.roadmapLinks.forEach(link => {
        const current = roadmapBySkill.get(link.skill_id) || [];
        current.push(link);
        roadmapBySkill.set(link.skill_id, current);
    });
    return {
        source: 'PostgreSQL student_profiles + user_skills + job_postings + job_posting_skills + skill_demand_scores + roadmaps + roadmap_nodes',
        studentId,
        targetRole: graph.targetRole,
        affectedSkills: graph.gaps.map(gap => ({
            ...gap,
            currentSkill: skillById.get(gap.skillId) || null,
            industrySignal: signalBySkill.get(gap.skillId) || null,
            roadmapLinks: roadmapBySkill.get(gap.skillId) || []
        })),
        collegeCoverage: null,
        limitation: 'student_profiles has no college foreign key, so college-specific coverage is not attributed to this student.'
    };
}