import { Router } from 'express';
import { pool } from '../services/db.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);


/*
|--------------------------------------------------------------------------
| ROADMAP BLUEPRINT
|--------------------------------------------------------------------------
|
| This is the learning dependency model.
|
| IMPORTANT:
| This is NOT the student's final roadmap.
|
| The final roadmap is generated dynamically from:
|
|   Student skills
|   +
|   Target role
|   +
|   Live job-market demand
|   +
|   Skill gaps
|   +
|   Prerequisites
|   +
|   Available study time
|
|--------------------------------------------------------------------------
*/

const ROADMAP_BLUEPRINT = [
    {
        phase: 'Foundation',

        nodes: [
            {
                key: 'programming-fundamentals',
                title: 'Programming Fundamentals',
                category: 'foundation',
                nodeType: 'skill',
                skillNames: [
                    'Programming Fundamentals'
                ],
                prerequisites: [],
                hours: 12
            },

            {
                key: 'python',
                title: 'Python',
                category: 'foundation',
                nodeType: 'skill',
                skillNames: [
                    'Python'
                ],
                prerequisites: [
                    'programming-fundamentals'
                ],
                hours: 18
            },

            {
                key: 'data-structures',
                title: 'Data Structures',
                category: 'foundation',
                nodeType: 'skill',
                skillNames: [
                    'Data Structures'
                ],
                prerequisites: [
                    'python'
                ],
                hours: 20
            },

            {
                key: 'problem-solving',
                title: 'Problem Solving',
                category: 'foundation',
                nodeType: 'skill',
                skillNames: [
                    'Problem Solving'
                ],
                prerequisites: [
                    'data-structures'
                ],
                hours: 16
            },

            {
                key: 'git',
                title: 'Git & GitHub',
                category: 'foundation',
                nodeType: 'skill',
                skillNames: [
                    'Git',
                    'GitHub'
                ],
                prerequisites: [
                    'programming-fundamentals'
                ],
                hours: 10
            }
        ]
    },


    {
        phase: 'Core Backend',

        nodes: [
            {
                key: 'sql',
                title: 'SQL',
                category: 'database',
                nodeType: 'skill',
                skillNames: [
                    'SQL'
                ],
                prerequisites: [
                    'programming-fundamentals'
                ],
                hours: 18
            },

            {
                key: 'postgresql',
                title: 'PostgreSQL',
                category: 'database',
                nodeType: 'skill',
                skillNames: [
                    'PostgreSQL'
                ],
                prerequisites: [
                    'sql'
                ],
                hours: 16
            },

            {
                key: 'database-design',
                title: 'Database Design',
                category: 'database',
                nodeType: 'skill',
                skillNames: [
                    'Database Design',
                    'SQL'
                ],
                prerequisites: [
                    'postgresql'
                ],
                hours: 16
            },

            {
                key: 'rest-api',
                title: 'REST APIs',
                category: 'backend',
                nodeType: 'skill',
                skillNames: [
                    'REST API'
                ],
                prerequisites: [
                    'python',
                    'sql'
                ],
                hours: 16
            },

            {
                key: 'javascript',
                title: 'JavaScript',
                category: 'backend',
                nodeType: 'skill',
                skillNames: [
                    'JavaScript'
                ],
                prerequisites: [
                    'programming-fundamentals'
                ],
                hours: 18
            },

            {
                key: 'nodejs',
                title: 'Node.js',
                category: 'backend',
                nodeType: 'skill',
                skillNames: [
                    'Node.js'
                ],
                prerequisites: [
                    'javascript',
                    'rest-api'
                ],
                hours: 18
            },

            {
                key: 'authentication',
                title: 'Authentication & Security',
                category: 'backend',
                nodeType: 'skill',
                skillNames: [
                    'Authentication',
                    'Cybersecurity'
                ],
                prerequisites: [
                    'rest-api'
                ],
                hours: 14
            }
        ]
    },


    {
        phase: 'Backend Engineering',

        nodes: [
            {
                key: 'typescript',
                title: 'TypeScript',
                category: 'backend',
                nodeType: 'skill',
                skillNames: [
                    'TypeScript'
                ],
                prerequisites: [
                    'javascript'
                ],
                hours: 16
            },

            {
                key: 'testing',
                title: 'Backend Testing',
                category: 'engineering',
                nodeType: 'skill',
                skillNames: [
                    'Testing',
                    'Problem Solving'
                ],
                prerequisites: [
                    'rest-api'
                ],
                hours: 14
            },

            {
                key: 'docker',
                title: 'Docker',
                category: 'devops',
                nodeType: 'skill',
                skillNames: [
                    'Docker'
                ],
                prerequisites: [
                    'rest-api'
                ],
                hours: 14
            },

            {
                key: 'ci-cd',
                title: 'CI/CD',
                category: 'devops',
                nodeType: 'skill',
                skillNames: [
                    'CI/CD'
                ],
                prerequisites: [
                    'docker',
                    'git'
                ],
                hours: 14
            }
        ]
    },


    {
        phase: 'Production Engineering',

        nodes: [
            {
                key: 'linux',
                title: 'Linux',
                category: 'production',
                nodeType: 'skill',
                skillNames: [
                    'Linux'
                ],
                prerequisites: [
                    'docker'
                ],
                hours: 14
            },

            {
                key: 'cloud',
                title: 'Cloud Readiness',
                category: 'production',
                nodeType: 'skill',
                skillNames: [
                    'AWS',
                    'Azure'
                ],
                prerequisites: [
                    'linux',
                    'docker'
                ],
                hours: 20
            },

            {
                key: 'kubernetes',
                title: 'Kubernetes',
                category: 'production',
                nodeType: 'skill',
                skillNames: [
                    'Kubernetes'
                ],
                prerequisites: [
                    'docker',
                    'cloud'
                ],
                hours: 20
            },

            {
                key: 'system-design',
                title: 'System Design',
                category: 'production',
                nodeType: 'assessment',
                skillNames: [
                    'System Design'
                ],
                prerequisites: [
                    'rest-api',
                    'database-design',
                    'cloud'
                ],
                hours: 20
            }
        ]
    },


    {
        phase: 'Career Readiness',

        nodes: [
            {
                key: 'backend-project',
                title: 'Backend Project',
                category: 'project',
                nodeType: 'project',
                skillNames: [
                    'REST API',
                    'PostgreSQL',
                    'Docker'
                ],
                prerequisites: [
                    'rest-api',
                    'postgresql',
                    'docker'
                ],
                hours: 30
            },

            {
                key: 'capstone',
                title: 'Production Backend Capstone',
                category: 'project',
                nodeType: 'project',
                skillNames: [
                    'REST API',
                    'PostgreSQL',
                    'Docker',
                    'Git'
                ],
                prerequisites: [
                    'backend-project',
                    'cloud',
                    'system-design'
                ],
                hours: 40
            },

            {
                key: 'readiness',
                title: 'Backend Developer Readiness',
                category: 'career',
                nodeType: 'milestone',
                skillNames: [
                    'Problem Solving',
                    'Communication'
                ],
                prerequisites: [
                    'capstone',
                    'problem-solving'
                ],
                hours: 10
            }
        ]
    }
];


/*
|--------------------------------------------------------------------------
| HELPERS
|--------------------------------------------------------------------------
*/

function normalize(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
}

function extractInterviewSkillNames(value) {
    if (!Array.isArray(value)) return [];

    return value.flatMap(item => {
        if (typeof item === 'string') return [normalize(item)];
        if (item && typeof item === 'object') {
            return [normalize(item.skill || item.name || item.title)].filter(Boolean);
        }
        return [];
    });
}


function clamp(value, min = 0, max = 100) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
        return min;
    }

    return Math.max(
        min,
        Math.min(max, number)
    );
}


/*
 * SkillBridge normally stores skill levels as 0-100.
 *
 * Older 0-5 values are converted safely.
 */
function normalizeLevel(value) {
    const number = Number(value);

    if (!Number.isFinite(number)) {
        return 0;
    }

    if (
        number > 0 &&
        number <= 5
    ) {
        return Math.round(
            (number / 5) * 100
        );
    }

    return Math.round(
        clamp(number)
    );
}


function priorityFromScore(score) {
    if (score >= 75) {
        return 'critical';
    }

    if (score >= 55) {
        return 'high';
    }

    if (score >= 30) {
        return 'medium';
    }

    return 'low';
}


function priorityWeight(priority) {
    switch (priority) {
        case 'critical':
            return 4;

        case 'high':
            return 3;

        case 'medium':
            return 2;

        default:
            return 1;
    }
}


function makeReason(
    node,
    market,
    prerequisiteReady
) {
    if (
        node.nodeType === 'project'
    ) {
        if (market.demand >= 60) {
            return `${node.title} is included to turn high-demand skills into practical portfolio evidence.`;
        }

        return `${node.title} gives you practical experience across the skills required for your target career path.`;
    }


    if (
        node.nodeType === 'assessment'
    ) {
        return `This assessment validates whether you can apply the required concepts before progressing to the next production stage.`;
    }


    if (
        market.gap >= 40 &&
        market.demand >= 60
    ) {
        return `${node.title} is a high priority because your skill gap is significant and current industry demand is strong.`;
    }


    if (
        market.gap >= 40
    ) {
        return `${node.title} is prioritized because your current proficiency is significantly below the target level.`;
    }


    if (
        market.demand >= 70
    ) {
        return `${node.title} is prioritized because it has strong demand in current job postings.`;
    }


    if (
        market.demand >= 40
    ) {
        return `${node.title} is relevant to the current labour market and supports your target role.`;
    }


    if (!prerequisiteReady) {
        return `${node.title} will become available after its prerequisite skills are completed.`;
    }


    return `${node.title} supports the learning path required for your target role.`;
}


/*
|--------------------------------------------------------------------------
| FLATTEN BLUEPRINT
|--------------------------------------------------------------------------
*/

function flattenBlueprint() {
    return ROADMAP_BLUEPRINT.flatMap(
        (phase, phaseIndex) =>
            phase.nodes.map(
                (node, nodeIndex) => ({
                    ...node,

                    phase:
                        phase.phase,

                    phaseIndex,

                    nodeIndex
                })
            )
    );
}


/*
|--------------------------------------------------------------------------
| LOAD STUDENT CONTEXT
|--------------------------------------------------------------------------
*/

async function getStudentContext(
    userId,
    client
) {
    const profileResult =
        await client.query(
            `
            SELECT
                user_id,
                target_role,
                hours_per_week,
                target_timeline_weeks,
                deadline
            FROM student_profiles
            WHERE user_id = $1
            LIMIT 1
            `,
            [userId]
        );


    const skillsResult =
        await client.query(
            `
            SELECT
                us.skill_id,
                s.name,
                s.category,
                us.current_level,
                us.target_level,
                us.confidence
            FROM user_skills us
            INNER JOIN skills s
                ON s.id = us.skill_id
            WHERE us.user_id = $1
            ORDER BY s.name
            `,
            [userId]
        );


    const assessmentsResult =
        await client.query(
            `
            SELECT
                id,
                name,
                score,
                max_score,
                completed_at,
                metadata
            FROM assessments
            WHERE user_id = $1
            ORDER BY
                completed_at DESC NULLS LAST,
                created_at DESC
            `,
            [userId]
        );

    const [jobResult, interviewsResult, roadmapProgressResult] =
        await Promise.all([
            client.query(
                `
                SELECT
                    jp.id,
                    jp.title,
                    jr.name AS role_name,
                    COUNT(jps.skill_id)::int AS required_skill_count
                FROM job_postings jp
                LEFT JOIN job_roles jr ON jr.id = jp.job_role_id
                INNER JOIN job_posting_skills jps
                    ON jps.job_posting_id = jp.id
                     WHERE LOWER(COALESCE(jr.name, jp.title)) = LOWER($1)
                         OR LOWER(jp.title) = LOWER($1)
                GROUP BY jp.id, jp.title, jr.name, jp.posted_at, jp.created_at
                ORDER BY jp.posted_at DESC NULLS LAST, jp.created_at DESC
                LIMIT 1
                `,
                [profileResult.rows[0]?.target_role || 'Backend Developer']
            ),
            client.query(
                `
                SELECT weak_skills, created_at
                FROM interview_sessions
                WHERE user_id = $1
                  AND weak_skills IS NOT NULL
                  AND weak_skills <> '[]'::jsonb
                ORDER BY created_at DESC
                `,
                [userId]
            ),
            client.query(
                `
                SELECT
                    rn.skill_id,
                    rn.title,
                    rn.status,
                    rn.progress,
                    r.version
                FROM roadmap_nodes rn
                INNER JOIN roadmaps r ON r.id = rn.roadmap_id
                WHERE r.user_id = $1
                  AND r.status <> 'archived'
                  AND rn.skill_id IS NOT NULL
                ORDER BY r.version DESC, rn.updated_at DESC
                `,
                [userId]
            )
        ]);

    const jobMatch = jobResult.rows[0]
        ? await (async () => {
            try {
                const { getJobSkillMatch } = await import('../services/skillIntelligenceService.js');
                return getJobSkillMatch(userId, jobResult.rows[0].id);
            } catch (error) {
                console.warn('Adaptive roadmap job match unavailable:', error.message);
                return null;
            }
        })()
        : null;


    return {
        profile:
            profileResult.rows[0] || null,

        skills:
            skillsResult.rows,

        assessments:
            assessmentsResult.rows,

        adaptive: {
            job: jobResult.rows[0] || null,
            jobMatch,
            interviewWeaknesses: interviewsResult.rows,
            roadmapProgress: roadmapProgressResult.rows
        }
    };
}


/*
|--------------------------------------------------------------------------
| CALCULATE TIMELINE
|--------------------------------------------------------------------------
*/

function calculateTimeline(
    totalHours,
    weeklyHours,
    deadline
) {
    const safeWeeklyHours =
        Math.max(
            1,
            Number(weeklyHours) || 10
        );


    const requiredWeeks =
        Math.ceil(
            totalHours /
            safeWeeklyHours
        );


    let availableWeeks = null;


    if (deadline) {
        const deadlineDate =
            new Date(deadline);

        if (
            !Number.isNaN(
                deadlineDate.getTime()
            )
        ) {
            const difference =
                deadlineDate.getTime() -
                Date.now();

            availableWeeks =
                Math.max(
                    0,
                    Math.ceil(
                        difference /
                        (
                            1000 *
                            60 *
                            60 *
                            24 *
                            7
                        )
                    )
                );
        }
    }


    return {
        weeklyHours:
            safeWeeklyHours,

        requiredWeeks,

        availableWeeks,

        feasible:
            availableWeeks === null ||
            requiredWeeks <=
                availableWeeks
    };
}

function summarizeAdaptiveContext(context, nextFocus = null) {
    const jobMatch = context.adaptive?.jobMatch;
    const interviewWeaknesses = new Set(
        (context.adaptive?.interviewWeaknesses || [])
            .flatMap(row => extractInterviewSkillNames(row.weak_skills))
    );
    const roadmapProgress = context.adaptive?.roadmapProgress || [];

    return {
        source: 'PostgreSQL',
        job: context.adaptive?.job || null,
        jobMatch: jobMatch
            ? {
                matchScore: jobMatch.matchScore,
                requiredSkillCount: jobMatch.skills.length,
                matchedCount: jobMatch.matchedSkills.length,
                weakCount: jobMatch.weakSkills.length,
                missingCount: jobMatch.missingSkills.length,
                unverifiedCount: jobMatch.unverifiedSkills.length,
                blockersCount: jobMatch.blockers.length
            }
            : null,
        evidenceSkillCount: jobMatch?.skills
            ?.filter(skill => skill.evidenceSources?.length > 0).length || 0,
        assessmentCount: context.assessments.length,
        interviewWeaknessCount: interviewWeaknesses.size,
        roadmapProgressCount: roadmapProgress.length,
        availableStudyHours: Number(context.profile?.hours_per_week) || 10,
        nextFocus
    };
}


/*
|--------------------------------------------------------------------------
| GENERATE DYNAMIC PLAN
|--------------------------------------------------------------------------
*/

async function buildDynamicPlan(
    context,
    client
) {
    const profile =
        context.profile || {};


    const targetRole =
        profile.target_role ||
        'Backend Developer';


    /*
     * For now Backend Developer is the primary
     * supported roadmap. Unknown roles safely fall back
     * to the same dependency model.
     */
    const blueprint =
        flattenBlueprint();


    /*
     * ----------------------------------------------------------
     * STUDENT SKILL MAP
     * ----------------------------------------------------------
     */

    const studentSkillMap =
        new Map();


    for (
        const skill
        of context.skills || []
    ) {
        studentSkillMap.set(
            normalize(skill.name),
            {
                id:
                    skill.skill_id,

                current:
                    normalizeLevel(
                        skill.current_level
                    ),

                target:
                    normalizeLevel(
                        skill.target_level
                    ),

                confidence:
                    skill.confidence === null
                        ? null
                        : Number(
                            skill.confidence
                        )
            }
        );
    }

    const jobSkillMap = new Map(
        (context.adaptive?.jobMatch?.skills || []).map(skill => [
            normalize(skill.skillName),
            skill
        ])
    );

    const interviewWeaknesses = new Set(
        (context.adaptive?.interviewWeaknesses || [])
            .flatMap(row => extractInterviewSkillNames(row.weak_skills))
    );

    const roadmapProgressMap = new Map();
    (context.adaptive?.roadmapProgress || []).forEach(row => {
        if (!roadmapProgressMap.has(row.skill_id)) {
            roadmapProgressMap.set(row.skill_id, clamp(row.progress));
        }
    });


    /*
     * ----------------------------------------------------------
     * LIVE MARKET DEMAND
     * ----------------------------------------------------------
     *
     * Demand comes directly from:
     *
     * job_postings
     * +
     * job_posting_skills
     * +
     * skills
     *
     * No hardcoded market percentages.
     *
     * ----------------------------------------------------------
     */

    const demandResult =
        await client.query(
            `
            SELECT
                LOWER(TRIM(s.name))
                    AS skill_name,

                COUNT(
                    DISTINCT jp.id
                )::int
                    AS posting_count,

                COALESCE(
                    SUM(
                        COALESCE(
                            jp.openings,
                            1
                        )
                    ),
                    0
                )::int
                    AS total_openings,

                COALESCE(
                    AVG(
                        COALESCE(
                            jps.importance,
                            1
                        )
                    ),
                    0
                )::numeric
                    AS average_importance

            FROM job_postings jp

            INNER JOIN job_posting_skills jps
                ON jps.job_posting_id =
                    jp.id

            INNER JOIN skills s
                ON s.id = jps.skill_id

            WHERE
                jp.observed_at IS NULL
                OR jp.observed_at >=
                    CURRENT_DATE -
                    INTERVAL '180 days'

            GROUP BY
                LOWER(TRIM(s.name))

            ORDER BY
                posting_count DESC
            `
        );


    const maxPostings =
        Math.max(
            1,
            ...demandResult.rows.map(
                row =>
                    Number(
                        row.posting_count
                    ) || 0
            )
        );


    const maxOpenings =
        Math.max(
            1,
            ...demandResult.rows.map(
                row =>
                    Number(
                        row.total_openings
                    ) || 0
            )
        );


    const demandMap =
        new Map();


    for (
        const row
        of demandResult.rows
    ) {
        const postingCount =
            Number(
                row.posting_count
            ) || 0;


        const totalOpenings =
            Number(
                row.total_openings
            ) || 0;


        const averageImportance =
            Number(
                row.average_importance
            ) || 0;


        /*
         * Market demand is calculated from
         * actual relative market signals.
         *
         * Posting frequency = 60%
         * Openings          = 25%
         * Importance        = 15%
         */
        const postingScore =
            (
                postingCount /
                maxPostings
            ) * 60;


        const openingScore =
            (
                totalOpenings /
                maxOpenings
            ) * 25;


        const importanceScore =
            Math.min(
                15,
                averageImportance * 5
            );


        const demand =
            Math.round(
                clamp(
                    postingScore +
                    openingScore +
                    importanceScore
                )
            );


        demandMap.set(
            normalize(
                row.skill_name
            ),
            {
                demand,

                postingCount,

                totalOpenings,

                averageImportance
            }
        );
    }


    /*
     * ----------------------------------------------------------
     * DATABASE SKILL IDs
     * ----------------------------------------------------------
     */

    const skillIdsResult =
        await client.query(
            `
            SELECT
                id,
                LOWER(TRIM(name))
                    AS name
            FROM skills
            `
        );


    const skillIdMap =
        new Map(
            skillIdsResult.rows.map(
                row => [
                    normalize(row.name),
                    row.id
                ]
            )
        );


    /*
     * ----------------------------------------------------------
     * NODE CALCULATIONS
     * ----------------------------------------------------------
     */

    const calculated =
        new Map();


    for (
        const node
        of blueprint
    ) {
        let current = 0;
        let target = 80;

        let demand = 0;

        let postingCount = 0;
        let totalOpenings = 0;

        let averageImportance = 0;

        let skillId = null;

        let tracked = false;

        let jobStatus = null;
        let jobRequiredLevel = null;
        let evidenceConfidence = 0;
        let interviewWeakness = false;
        let priorRoadmapProgress = 0;


        for (
            const skillName
            of node.skillNames || []
        ) {
            const key =
                normalize(skillName);


            const student =
                studentSkillMap.get(
                    key
                );


            const market =
                demandMap.get(
                    key
                );

            const jobSkill = jobSkillMap.get(key);


            if (student) {
                tracked = true;

                current =
                    Math.max(
                        current,
                        student.current
                    );


                target =
                    Math.max(
                        target,
                        student.target
                    );


                if (!skillId) {
                    skillId =
                        student.id;
                }
            }

            if (jobSkill) {
                const statusWeight = {
                    matched: 1,
                    weak: 2,
                    unverified: 3,
                    missing: 4
                };
                if (
                    !jobStatus ||
                    statusWeight[jobSkill.status] > statusWeight[jobStatus]
                ) {
                    jobStatus = jobSkill.status;
                }
                jobRequiredLevel = Math.max(
                    jobRequiredLevel || 0,
                    normalizeLevel(jobSkill.requiredLevel)
                );
                evidenceConfidence = Math.max(
                    evidenceConfidence,
                    Number(jobSkill.confidence) || 0
                );
            }

            if (interviewWeaknesses.has(key)) {
                interviewWeakness = true;
            }

            if (market) {
                demand =
                    Math.max(
                        demand,
                        market.demand
                    );


                postingCount +=
                    market.postingCount;


                totalOpenings +=
                    market.totalOpenings;


                averageImportance =
                    Math.max(
                        averageImportance,
                        market.averageImportance
                    );
            }


            if (!skillId) {
                skillId =
                    skillIdMap.get(
                        key
                    ) || null;
            }
        }


        /*
         * Nodes without a directly tracked
         * skill still represent learning work.
         *
         * Default target is 80.
         */
        if (
            !tracked &&
            target === 0
        ) {
            target = 80;
        }

        if (jobRequiredLevel !== null) {
            target = Math.max(target, jobRequiredLevel);
        }

        if (skillId && roadmapProgressMap.has(skillId)) {
            priorRoadmapProgress = roadmapProgressMap.get(skillId);
        }


        const gap =
            Math.max(
                0,
                target -
                current
            );


        const jobUrgency =
            jobStatus === 'missing'
                ? 100
                : jobStatus === 'unverified'
                    ? 85
                    : jobStatus === 'weak'
                        ? 70
                        : jobStatus === 'matched'
                            ? 10
                            : 0;

        const progressPenalty =
            Math.min(20, priorRoadmapProgress * 0.2);

        const priorityScore =
            Math.round(
                (
                    gap * 0.35
                ) +
                (
                    demand * 0.25
                ) +
                (
                    jobUrgency * 0.25
                ) +
                (
                    (interviewWeakness ? 100 : 0) * 0.1
                ) +
                (
                    (100 - evidenceConfidence) * 0.05
                ) -
                progressPenalty
            );


        const priority =
            priorityFromScore(
                priorityScore
            );


        calculated.set(
            node.key,
            {
                node,

                market: {
                    skillId,

                    current,

                    target,

                    gap,

                    demand,

                    postingCount,

                    totalOpenings,

                    averageImportance,

                    priorityScore,

                    priority,

                    tracked,

                    jobStatus,

                    jobRequiredLevel,

                    evidenceConfidence,

                    interviewWeakness,

                    priorRoadmapProgress
                }
            }
        );
    }


    /*
     * ----------------------------------------------------------
     * PREREQUISITE STATUS
     * ----------------------------------------------------------
     */

    for (
        const node
        of blueprint
    ) {
        const calculation =
            calculated.get(
                node.key
            );


        const market =
            calculation.market;


        const prerequisites =
            node.prerequisites || [];


        const prerequisitesReady =
            prerequisites.every(
                prerequisiteKey => {
                    const prerequisite =
                        calculated.get(
                            prerequisiteKey
                        );


                    if (!prerequisite) {
                        return true;
                    }


                    return (
                        prerequisite.market.current >=
                        prerequisite.market.target
                    );
                }
            );


        let status =
            'available';


        if (
            market.current >=
            market.target
        ) {
            status =
                'completed';
        } else if (
            !prerequisitesReady
        ) {
            status =
                'locked';
        }


        calculation.prerequisitesReady =
            prerequisitesReady;


        calculation.status =
            status;
    }


    /*
     * ----------------------------------------------------------
     * DYNAMIC NEXT RECOMMENDATION
     * ----------------------------------------------------------
     *
     * Only currently available nodes can become
     * the immediate recommendation.
     *
     * This prevents a blocked high-demand node from
     * incorrectly appearing before its prerequisites.
     * ----------------------------------------------------------
     */

    const availableNodes =
        blueprint
            .map(
                node => ({
                    node,

                    calculation:
                        calculated.get(
                            node.key
                        )
                })
            )
            .filter(
                item =>
                    item.calculation.status ===
                    'available'
            )
            .filter(
                item =>
                    item.calculation.market.gap > 0
            )
            .sort(
                (a, b) => {
                    const scoreDifference =
                        b.calculation.market.priorityScore -
                        a.calculation.market.priorityScore;


                    if (
                        scoreDifference !== 0
                    ) {
                        return scoreDifference;
                    }


                    return (
                        b.calculation.market.gap -
                        a.calculation.market.gap
                    );
                }
            );


    const nextRecommendation =
        availableNodes[0] || null;


    /*
     * ----------------------------------------------------------
     * MARK NEXT NODE
     * ----------------------------------------------------------
     */

    if (nextRecommendation) {
        const calculation =
            nextRecommendation.calculation;


        calculation.isRecommended =
            true;


        calculation.status =
            'in-progress';
    }


    /*
     * ----------------------------------------------------------
     * TOTAL HOURS
     * ----------------------------------------------------------
     */

    const totalHours =
        blueprint.reduce(
            (
                total,
                node
            ) =>
                total +
                Number(
                    node.hours || 0
                ),
            0
        );


    /*
     * ----------------------------------------------------------
     * READINESS
     * ----------------------------------------------------------
     *
     * Calculated from actual node progress.
     * ----------------------------------------------------------
     */

    const readiness =
        blueprint.length > 0
            ? Math.round(
                blueprint.reduce(
                    (
                        total,
                        node
                    ) => {
                        const market =
                            calculated.get(
                                node.key
                            ).market;


                        return (
                            total +
                            clamp(
                                market.current
                            )
                        );
                    },
                    0
                ) /
                blueprint.length
            )
            : 0;


    /*
     * ----------------------------------------------------------
     * TIMELINE
     * ----------------------------------------------------------
     */

    const timeline =
        calculateTimeline(
            totalHours,
            profile.hours_per_week,
            profile.deadline
        );


    /*
     * ----------------------------------------------------------
     * FINAL NODE PLANS
     * ----------------------------------------------------------
 */

    const nodes =
        blueprint.map(
            node => {
                const calculation =
                    calculated.get(
                        node.key
                    );


                const market =
                    calculation.market;


                const progress =
                    Math.round(
                        clamp(
                            market.current
                        )
                    );


                const weeklyHours =
                    Math.max(
                        1,
                        Math.min(
                            Number(
                                profile.hours_per_week
                            ) || 10,
                            Number(
                                node.hours
                            ) || 1
                        )
                    );


                const reason =
                    makeReason(
                        node,
                        market,
                        calculation.prerequisitesReady
                    );


                return {
                    ...node,

                    progress,

                    status:
                        calculation.status,

                    priority:
                        calculation.priority,

                    priorityScore:
                        market.priorityScore,

                    jobMatchStatus:
                        market.jobStatus,

                    jobRequiredLevel:
                        market.jobRequiredLevel,

                    evidenceConfidence:
                        market.evidenceConfidence,

                    interviewWeakness:
                        market.interviewWeakness,

                    priorRoadmapProgress:
                        market.priorRoadmapProgress,

                    currentLevel:
                        market.current,

                    targetLevel:
                        market.target,

                    gap:
                        market.gap,

                    marketDemand:
                        market.demand,

                    postingCount:
                        market.postingCount,

                    totalOpenings:
                        market.totalOpenings,

                    averageImportance:
                        market.averageImportance,

                    tracked:
                        market.tracked,

                    skillId:
                        market.skillId,

                    weeklyHours,

                    isRecommended:
                        Boolean(
                            calculation.isRecommended
                        ),

                    reason,

                    aiRecommended:
                        Boolean(
                            calculation.isRecommended
                        ) ||
                        market.priority ===
                            'critical' ||
                        market.priority ===
                            'high'
                };
            }
        );


    return {
        targetRole,

        nodes,

        totalHours,

        readiness,

        timeline,

        nextRecommendation:
            nextRecommendation
                ? {
                    key:
                        nextRecommendation.node.key,

                    title:
                        nextRecommendation.node.title,

                    skillId:
                        nextRecommendation.calculation
                            .market
                            .skillId,

                    gap:
                        nextRecommendation.calculation
                            .market
                            .gap,

                    marketDemand:
                        nextRecommendation.calculation
                            .market
                            .demand,

                    priority:
                        nextRecommendation.calculation
                            .market
                            .priority,

                    reason:
                        makeReason(
                            nextRecommendation.node,
                            nextRecommendation.calculation.market,
                            true
                        )
                }
                : null,

        marketSkills:
            demandResult.rows.length,

        assessments:
            context.assessments.length,

        adaptive:
            summarizeAdaptiveContext(
                context,
                nextRecommendation
                    ? nextRecommendation.node.title
                    : null
            )
    };
}


/*
|--------------------------------------------------------------------------
| CREATE ROADMAP
|--------------------------------------------------------------------------
*/

async function createRoadmap(
    userId,
    context,
    plan,
    source
) {
    const client =
        await pool.connect();


    try {
        await client.query(
            'BEGIN'
        );


        /*
         * Find next version.
         */
        const versionResult =
            await client.query(
                `
                SELECT
                    COALESCE(
                        MAX(version),
                        0
                    ) + 1 AS version
                FROM roadmaps
                WHERE user_id = $1
                `,
                [userId]
            );


        const version =
            Number(
                versionResult.rows[0].version
            );


        /*
         * Archive current roadmap.
         */
        await client.query(
            `
            UPDATE roadmaps

            SET
                status = 'archived',
                updated_at = NOW()

            WHERE user_id = $1
              AND status = 'active'
            `,
            [userId]
        );


        /*
         * Create roadmap.
         */
        const roadmapResult =
            await client.query(
                `
                INSERT INTO roadmaps (
                    user_id,
                    target_role,
                    version,
                    status,
                    source,
                    ai_reasoning,
                    optimization_summary,
                    created_at,
                    updated_at
                )

                VALUES (
                    $1,
                    $2,
                    $3,
                    'active',
                    $4,
                    $5,
                    $6,
                    NOW(),
                    NOW()
                )

                RETURNING *
                `,
                [
                    userId,

                    plan.targetRole,

                    version,

                    source,

                    `Roadmap dynamically generated from the student's target role, current skill levels, live labour-market demand, skill gaps and prerequisites.`,

                    `Readiness is ${plan.readiness}%. The roadmap contains ${plan.nodes.length} learning steps and approximately ${plan.totalHours} hours of work.`
                ]
            );


        const roadmap =
            roadmapResult.rows[0];


        /*
         * Map blueprint keys to DB node IDs.
         */
        const nodeIdMap =
            new Map();


        /*
         * Insert nodes.
         */
        for (
            const node
            of plan.nodes
        ) {
            const metadata = {
                roadmapKey:
                    node.key,

                phase:
                    node.phase,

                currentLevel:
                    node.currentLevel,

                targetLevel:
                    node.targetLevel,

                skillGap:
                    node.gap,

                marketDemand:
                    node.marketDemand,

                postingCount:
                    node.postingCount,

                totalOpenings:
                    node.totalOpenings,

                averageImportance:
                    node.averageImportance,

                priorityScore:
                    node.priorityScore,

                marketDriven:
                    true,

                tracked:
                    node.tracked,

                recommended:
                    node.isRecommended,

                jobMatchStatus:
                    node.jobMatchStatus,

                jobRequiredLevel:
                    node.jobRequiredLevel,

                evidenceConfidence:
                    node.evidenceConfidence,

                interviewWeakness:
                    node.interviewWeakness,

                priorRoadmapProgress:
                    node.priorRoadmapProgress
            };


            const positionX =
                node.phaseIndex *
                360;


            const positionY =
                node.nodeIndex *
                150;


            const nodeResult =
                await client.query(
                    `
                    INSERT INTO roadmap_nodes (
                        roadmap_id,
                        skill_id,
                        title,
                        node_type,
                        category,
                        status,
                        progress,
                        priority,
                        estimated_hours,
                        weekly_hours,
                        reason,
                        ai_recommended,
                        position_x,
                        position_y,
                        metadata,
                        created_at,
                        updated_at
                    )

                    VALUES (
                        $1,
                        $2,
                        $3,
                        $4,
                        $5,
                        $6,
                        $7,
                        $8,
                        $9,
                        $10,
                        $11,
                        $12,
                        $13,
                        $14,
                        $15,
                        NOW(),
                        NOW()
                    )

                    RETURNING id
                    `,
                    [
                        roadmap.id,

                        node.skillId,

                        node.title,

                        node.nodeType,

                        node.category,

                        node.status,

                        node.progress,

                        node.priority,

                        node.hours,

                        node.weeklyHours,

                        node.reason,

                        node.aiRecommended,

                        positionX,

                        positionY,

                        JSON.stringify(
                            metadata
                        )
                    ]
                );


            nodeIdMap.set(
                node.key,
                nodeResult.rows[0].id
            );
        }


        /*
         * Insert prerequisite edges.
         */
        for (
            const node
            of plan.nodes
        ) {
            const targetId =
                nodeIdMap.get(
                    node.key
                );


            if (!targetId) {
                continue;
            }


            for (
                const prerequisite
                of node.prerequisites || []
            ) {
                const sourceId =
                    nodeIdMap.get(
                        prerequisite
                    );


                if (
                    !sourceId
                ) {
                    continue;
                }


                await client.query(
                    `
                    INSERT INTO roadmap_edges (
                        roadmap_id,
                        source_node_id,
                        target_node_id,
                        edge_type,
                        created_at
                    )

                    VALUES (
                        $1,
                        $2,
                        $3,
                        'prerequisite',
                        NOW()
                    )
                    `,
                    [
                        roadmap.id,
                        sourceId,
                        targetId
                    ]
                );
            }
        }


        await client.query(
            'COMMIT'
        );


        return roadmap;

    } catch (error) {
        await client.query(
            'ROLLBACK'
        );

        throw error;

    } finally {
        client.release();
    }
}


/*
|--------------------------------------------------------------------------
| GET ROADMAP
|--------------------------------------------------------------------------
*/

async function getRoadmap(
    userId,
    roadmapId
) {
    const roadmapResult =
        await pool.query(
            `
            SELECT
                id,
                user_id,
                version,
                status,
                source,
                target_role,
                ai_reasoning,
                optimization_summary,
                created_at,
                updated_at

            FROM roadmaps

            WHERE id = $1
              AND user_id = $2

            LIMIT 1
            `,
            [
                roadmapId,
                userId
            ]
        );


    if (
        roadmapResult.rows.length === 0
    ) {
        return null;
    }


    const roadmap =
        roadmapResult.rows[0];


    const nodesResult =
        await pool.query(
            `
            SELECT
                rn.id,
                rn.roadmap_id,
                rn.skill_id,
                rn.title,
                rn.node_type,
                rn.category,
                rn.status,
                rn.progress,
                rn.priority,
                rn.estimated_hours,
                rn.weekly_hours,
                rn.reason,
                rn.ai_recommended,
                rn.deadline,
                rn.position_x,
                rn.position_y,
                rn.metadata

            FROM roadmap_nodes rn

            WHERE rn.roadmap_id = $1

            ORDER BY
                COALESCE(
                    rn.position_x,
                    0
                ),

                COALESCE(
                    rn.position_y,
                    0
                ),

                rn.created_at
            `,
            [roadmap.id]
        );


    const edgesResult =
        await pool.query(
            `
            SELECT
                id,
                roadmap_id,
                source_node_id,
                target_node_id,
                edge_type,
                created_at

            FROM roadmap_edges

            WHERE roadmap_id = $1

            ORDER BY
                created_at
            `,
            [roadmap.id]
        );


    const nodes =
        nodesResult.rows.map(
            node => {
                let metadata =
                    node.metadata;


                if (
                    typeof metadata ===
                    'string'
                ) {
                    try {
                        metadata =
                            JSON.parse(
                                metadata
                            );
                    } catch {
                        metadata = {};
                    }
                }


                return {
                    id:
                        node.id,

                    type:
                        'roadmapNode',

                    position: {
                        x:
                            Number(
                                node.position_x ||
                                0
                            ),

                        y:
                            Number(
                                node.position_y ||
                                0
                            )
                    },

                    data: {
                        id:
                            node.id,

                        skillId:
                            node.skill_id,

                        title:
                            node.title,

                        nodeType:
                            node.node_type,

                        category:
                            node.category,

                        status:
                            node.status ||
                            'available',

                        progress:
                            Number(
                                node.progress ||
                                0
                            ),

                        priority:
                            node.priority ||
                            'medium',

                        estimatedHours:
                            Number(
                                node.estimated_hours ||
                                0
                            ),

                        weeklyHours:
                            Number(
                                node.weekly_hours ||
                                0
                            ),

                        reason:
                            node.reason ||
                            '',

                        aiRecommended:
                            Boolean(
                                node.ai_recommended
                            ),

                        deadline:
                            node.deadline,

                        ...(metadata || {})
                    }
                };
            }
        );


    const edges =
        edgesResult.rows.map(
            edge => ({
                id:
                    edge.id,

                source:
                    edge.source_node_id,

                target:
                    edge.target_node_id,

                type:
                    'smoothstep',

                label:
                    edge.edge_type
            })
        );


    const completed =
        nodes.filter(
            node =>
                node.data.status ===
                'completed'
        ).length;


    const readiness =
        nodes.length > 0
            ? Math.round(
                nodes.reduce(
                    (
                        total,
                        node
                    ) =>
                        total +
                        Number(
                            node.data.progress ||
                            0
                        ),
                    0
                ) /
                nodes.length
            )
            : 0;


    const totalHours =
        nodes.reduce(
            (
                total,
                node
            ) =>
                total +
                Number(
                    node.data.estimatedHours ||
                    0
                ),
            0
        );


    const recommended =
        nodes
            .filter(
                node =>
                    node.data.isRecommended ||
                    node.data.recommended
            )
            .sort(
                (
                    a,
                    b
                ) =>
                    Number(
                        b.data
                            .priorityScore ||
                        0
                    ) -
                    Number(
                        a.data
                            .priorityScore ||
                        0
                    )
            )[0] || null;

    const adaptiveContext =
        await getStudentContext(
            userId,
            pool
        );


    return {
        roadmap,

        nodes,

        edges,

        readiness,

        completed,

        totalHours,

        recommendation:
            recommended
                ? {
                    title:
                        recommended.data.title,

                    reason:
                        recommended.data.reason,

                    gap:
                        Number(
                            recommended.data
                                .skillGap ||
                            0
                        ),

                    marketDemand:
                        Number(
                            recommended.data
                                .marketDemand ||
                            0
                        )
                }
                : null,

        analysis: {
            careerReadiness: readiness,
            totalHours,
            recommendation: recommended
                ? {
                    title: recommended.data.title,
                    reason: recommended.data.reason,
                    gap: Number(recommended.data.skillGap || 0),
                    marketDemand: Number(recommended.data.marketDemand || 0)
                }
                : null,
            adaptive: summarizeAdaptiveContext(
                adaptiveContext,
                recommended?.data?.title || null
            )
        }
    };
}


/*
|--------------------------------------------------------------------------
| GET CURRENT ROADMAP
|--------------------------------------------------------------------------
|
| GET /api/roadmap/me
|--------------------------------------------------------------------------
*/

router.get(
    '/me',
    async (
        req,
        res,
        next
    ) => {
        try {
            const userId =
                req.user.userId;


            const latestResult =
                await pool.query(
                    `
                    SELECT id

                    FROM roadmaps

                    WHERE user_id = $1

                    ORDER BY
                        version DESC,
                        created_at DESC

                    LIMIT 1
                    `,
                    [userId]
                );


            if (
                latestResult.rows.length ===
                0
            ) {
                return res.json({
                    roadmap: null,

                    nodes: [],

                    edges: [],

                    readiness: 0,

                    completed: 0,

                    totalHours: 0,

                    recommendation: null,

                    message:
                        'No roadmap generated yet.'
                });
            }


            const result =
                await getRoadmap(
                    userId,
                    latestResult.rows[0].id
                );


            return res.json(
                result
            );

        } catch (error) {
            next(error);
        }
    }
);


/*
|--------------------------------------------------------------------------
| GET ROADMAP VERSIONS
|--------------------------------------------------------------------------
*/

router.get(
    '/me/versions',
    async (
        req,
        res,
        next
    ) => {
        try {
            const result =
                await pool.query(
                    `
                    SELECT
                        id,
                        version,
                        status,
                        source,
                        target_role,
                        ai_reasoning,
                        optimization_summary,
                        created_at,
                        updated_at

                    FROM roadmaps

                    WHERE user_id = $1

                    ORDER BY
                        version DESC
                    `,
                    [req.user.userId]
                );


            return res.json({
                versions:
                    result.rows
            });

        } catch (error) {
            next(error);
        }
    }
);


/*
|--------------------------------------------------------------------------
| POST /roadmap/generate
|--------------------------------------------------------------------------
|
| Generate a NEW roadmap using the CURRENT database state.
|--------------------------------------------------------------------------
*/

router.post(
    '/generate',
    async (
        req,
        res,
        next
    ) => {
        try {
            const userId =
                req.user.userId;


            const client =
                await pool.connect();


            try {
                const context =
                    await getStudentContext(
                        userId,
                        client
                    );


                const plan =
                    await buildDynamicPlan(
                        context,
                        client
                    );


                const roadmap =
                    await createRoadmap(
                        userId,
                        context,
                        plan,
                        'system'
                    );


                const result =
                    await getRoadmap(
                        userId,
                        roadmap.id
                    );


                return res.status(
                    201
                ).json({
                    ...result,

                    success:
                        true,

                    analysis: {
                        targetRole:
                            plan.targetRole,

                        careerReadiness:
                            plan.readiness,

                        totalHours:
                            plan.totalHours,

                        requiredWeeks:
                            plan.timeline
                                .requiredWeeks,

                        availableWeeks:
                            plan.timeline
                                .availableWeeks,

                        feasible:
                            plan.timeline
                                .feasible,

                        marketSkills:
                            plan.marketSkills,

                        assessments:
                            plan.assessments,

                        recommendation:
                            plan.nextRecommendation
                        ,

                        adaptive:
                            plan.adaptive
                    }
                });

            } finally {
                client.release();
            }

        } catch (error) {
            console.error(
                'POST /roadmap/generate error:',
                error
            );

            next(error);
        }
    }
);

export async function refreshAdaptiveRoadmapForStudent(userId, source = 'mock_interview') {
    const client = await pool.connect();
    try {
        const context = await getStudentContext(userId, client);
        const plan = await buildDynamicPlan(context, client);
        const roadmap = await createRoadmap(userId, context, plan, source);
        return {
            id: roadmap.id,
            version: roadmap.version,
            targetRole: roadmap.target_role,
            nextFocus: plan.nextRecommendation?.node?.title || null,
            nextReason: plan.nextRecommendation?.reason || null,
            adaptive: plan.adaptive
        };
    } finally {
        client.release();
    }
}


/*
|--------------------------------------------------------------------------
| POST /roadmap/optimize
|--------------------------------------------------------------------------
|
| IMPORTANT:
| Optimize now actually regenerates the roadmap from the
| latest student + market database state.
|--------------------------------------------------------------------------
*/

router.post(
    '/optimize',
    async (
        req,
        res,
        next
    ) => {
        try {
            const userId =
                req.user.userId;


            const client =
                await pool.connect();


            try {
                const context =
                    await getStudentContext(
                        userId,
                        client
                    );


                const plan =
                    await buildDynamicPlan(
                        context,
                        client
                    );


                const roadmap =
                    await createRoadmap(
                        userId,
                        context,
                        plan,
                        'optimized'
                    );


                const result =
                    await getRoadmap(
                        userId,
                        roadmap.id
                    );


                return res.status(
                    201
                ).json({
                    ...result,

                    success:
                        true,

                    analysis: {
                        targetRole:
                            plan.targetRole,

                        careerReadiness:
                            plan.readiness,

                        totalHours:
                            plan.totalHours,

                        requiredWeeks:
                            plan.timeline
                                .requiredWeeks,

                        availableWeeks:
                            plan.timeline
                                .availableWeeks,

                        feasible:
                            plan.timeline
                                .feasible,

                        recommendation:
                            plan.nextRecommendation,

                        optimization:
                            'Roadmap regenerated using the latest student skill state, live industry demand and prerequisite dependencies.',

                        adaptive:
                            plan.adaptive
                    }
                });

            } finally {
                client.release();
            }

        } catch (error) {
            console.error(
                'POST /roadmap/optimize error:',
                error
            );

            next(error);
        }
    }
);



/*
|--------------------------------------------------------------------------
| POST /roadmap/nodes/:nodeId/start
|--------------------------------------------------------------------------
|
| Starts a roadmap learning step for the current student.
| The node must belong to one of the student's roadmaps.
|--------------------------------------------------------------------------
*/

router.post(
    '/nodes/:nodeId/start',
    async (
        req,
        res,
        next
    ) => {
        try {
            const userId =
                req.user.userId;

            const nodeId =
                req.params.nodeId;

            const isUuid =
                /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
                    .test(nodeId);

            if (!isUuid) {
                return res.status(400).json({
                    error:
                        'This learning step belongs to a predefined roadmap and is tracked locally.'
                });
            }

            const result =
                await pool.query(
                    `
                    UPDATE roadmap_nodes rn

                    SET
                        status = 'in-progress',
                        updated_at = NOW()

                    FROM roadmaps r

                    WHERE
                        rn.id = $1
                        AND rn.roadmap_id = r.id
                        AND r.user_id = $2

                    RETURNING
                        rn.id,
                        rn.roadmap_id,
                        rn.skill_id,
                        rn.title,
                        rn.status,
                        rn.progress
                    `,
                    [
                        nodeId,
                        userId
                    ]
                );

            if (
                result.rows.length === 0
            ) {
                return res.status(404).json({
                    error:
                        'Roadmap step not found.'
                });
            }

            return res.json({
                success: true,
                node: result.rows[0]
            });

        } catch (error) {
            console.error(
                'POST /roadmap/nodes/:nodeId/start error:',
                error
            );

            next(error);
        }
    }
);


/*
|--------------------------------------------------------------------------
| POST /roadmap/nodes/:nodeId/complete
|--------------------------------------------------------------------------
|
| Completes a roadmap learning step for the current student, sets progress to 100%,
| and unlocks subsequent dependent nodes.
|--------------------------------------------------------------------------
*/
router.post(
    '/nodes/:nodeId/complete',
    async (req, res, next) => {
        try {
            const userId = req.user.userId;
            const nodeId = req.params.nodeId;

            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(nodeId);
            if (!isUuid) {
                return res.status(400).json({
                    error: 'This learning step belongs to a predefined roadmap and is tracked locally.'
                });
            }

            const result = await pool.query(
                `
                UPDATE roadmap_nodes rn
                SET
                    status = 'completed',
                    progress = 100,
                    completed_at = NOW(),
                    updated_at = NOW()
                FROM roadmaps r
                WHERE
                    rn.id = $1
                    AND rn.roadmap_id = r.id
                    AND r.user_id = $2
                RETURNING
                    rn.id,
                    rn.roadmap_id,
                    rn.skill_id,
                    rn.title,
                    rn.status,
                    rn.progress
                `,
                [nodeId, userId]
            );

            if (result.rows.length === 0) {
                return res.status(404).json({
                    error: 'Roadmap step not found.'
                });
            }

            const completedNode = result.rows[0];

            // Unlock dependent nodes in the same roadmap
            const outgoingEdges = await pool.query(
                `
                SELECT target_node_id
                FROM roadmap_edges
                WHERE roadmap_id = $1 AND source_node_id = $2
                `,
                [completedNode.roadmap_id, nodeId]
            );

            const unlocked = [];
            for (const row of outgoingEdges.rows) {
                const targetNodeId = row.target_node_id;
                const prereqCheck = await pool.query(
                    `
                    SELECT rn.status
                    FROM roadmap_edges re
                    JOIN roadmap_nodes rn ON rn.id = re.source_node_id
                    WHERE re.roadmap_id = $1 AND re.target_node_id = $2
                    `,
                    [completedNode.roadmap_id, targetNodeId]
                );

                const allPrereqsDone = prereqCheck.rows.every(r => r.status === 'completed');
                if (allPrereqsDone) {
                    const unlockResult = await pool.query(
                        `
                        UPDATE roadmap_nodes
                        SET status = 'available', updated_at = NOW()
                        WHERE id = $1 AND status = 'locked'
                        RETURNING id, title, status, progress
                        `,
                        [targetNodeId]
                    );
                    if (unlockResult.rows.length > 0) {
                        unlocked.push(unlockResult.rows[0]);
                    }
                }
            }

            return res.json({
                success: true,
                node: completedNode,
                unlocked
            });
        } catch (error) {
            console.error('POST /roadmap/nodes/:nodeId/complete error:', error);
            next(error);
        }
    }
);

export {
    router as roadmapRouter
};
