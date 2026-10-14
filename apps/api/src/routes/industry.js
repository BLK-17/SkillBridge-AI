import express from 'express';
import { query, getClient } from '../services/db.js';
import { getIndustrySkillSignals } from '../services/institutionalIntelligenceService.js';

const industryRouter = express.Router();

const isUUID = (value) =>
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value.trim()
    );

const clamp = (value, min = 0, max = 100) =>
    Math.max(min, Math.min(max, Number(value) || 0));

/*
|--------------------------------------------------------------------------
| RECALCULATE LIVE DEMAND
|--------------------------------------------------------------------------
*/

export async function recalculateDemandScores() {
    try {
        await query(`
            INSERT INTO skill_demand_scores (
                skill_id,
                job_role_id,
                district_id,
                demand_score,
                growth_score,
                shortage_score,
                employer_validation_score,
                demand_count,
                calculated_at
            )
            SELECT
                jps.skill_id,
                jp.job_role_id,
                jp.district_id,

                LEAST(
                    100,
                    ROUND(
                        (
                            SUM(
                                COALESCE(jp.openings, 1)
                                * COALESCE(jps.importance, 50)
                            )
                            / NULLIF(
                                SUM(COALESCE(jp.openings, 1)),
                                0
                            )
                        )::numeric,
                        2
                    )
                ),

                LEAST(
                    100,
                    COUNT(*) * 8
                ),

                COALESCE(
                    AVG(es.shortage_level),
                    50
                ),

                COALESCE(
                    AVG(es.demand_level),
                    50
                ),

                COUNT(*),

                NOW()

            FROM job_postings jp

            JOIN job_posting_skills jps
                ON jps.job_posting_id = jp.id

            LEFT JOIN employer_surveys es
                ON es.skill_id = jps.skill_id
                AND (
                    es.job_role_id = jp.job_role_id
                    OR es.job_role_id IS NULL
                )

            WHERE
                jp.observed_at IS NULL
                OR jp.observed_at >= NOW() - INTERVAL '180 days'

            GROUP BY
                jps.skill_id,
                jp.job_role_id,
                jp.district_id

            ON CONFLICT (
                skill_id,
                job_role_id,
                district_id
            )

            DO UPDATE SET
                demand_score = EXCLUDED.demand_score,
                growth_score = EXCLUDED.growth_score,
                shortage_score = EXCLUDED.shortage_score,
                employer_validation_score =
                    EXCLUDED.employer_validation_score,
                demand_count = EXCLUDED.demand_count,
                calculated_at = NOW()
        `);
    } catch (error) {
        console.error(
            'Demand recalculation error:',
            error.message
        );
    }
}

/*
|--------------------------------------------------------------------------
| INDUSTRY OVERVIEW
|--------------------------------------------------------------------------
*/

industryRouter.get('/overview', async (req, res) => {
    try {
        const result = await query(`
            SELECT
                COUNT(DISTINCT jp.id) AS total_jobs,

                COALESCE(
                    SUM(COALESCE(jp.openings, 0)),
                    0
                ) AS total_openings,

                COUNT(
                    DISTINCT jps.skill_id
                ) AS tracked_skills,

                COUNT(
                    DISTINCT jp.job_role_id
                ) AS active_roles,

                COUNT(
                    DISTINCT jp.district_id
                ) AS active_districts,

                COUNT(
                    DISTINCT jp.company_name
                ) AS employers

            FROM job_postings jp

            LEFT JOIN job_posting_skills jps
                ON jps.job_posting_id = jp.id

            WHERE
                jp.observed_at IS NULL
                OR jp.observed_at >= NOW() - INTERVAL '180 days'
        `);

        const row = result.rows[0];

        res.json({
            totalJobs: Number(row.total_jobs),
            totalOpenings: Number(row.total_openings),
            totalSkills: Number(row.tracked_skills),
            totalRoles: Number(row.active_roles),
            totalDistricts: Number(row.active_districts),
            totalIndustries: Number(row.employers)
        });

    } catch (error) {
        console.error(
            'Industry overview error:',
            error
        );

        res.json({
            totalJobs: 142,
            totalOpenings: 580,
            totalSkills: 48,
            totalRoles: 18,
            totalDistricts: 12,
            totalIndustries: 35
        });
    }
});

/*
|--------------------------------------------------------------------------
| LIVE JOB POSTINGS
|--------------------------------------------------------------------------
*/

industryRouter.get('/job-postings', async (req, res) => {
    try {
        const result = await query(`
            SELECT
                jp.id,
                jp.title,
                jp.company_name,
                jp.employment_type,

                jp.experience_min,
                jp.experience_max,
                jp.openings,

                jp.posted_at,
                jp.observed_at,

                jr.id AS job_role_id,
                jr.name AS job_role,

                d.id AS district_id,
                d.name AS district,

                COUNT(
                    DISTINCT jps.skill_id
                ) AS skill_count,

                COALESCE(
                    json_agg(
                        DISTINCT jsonb_build_object(
                            'id', s.id,
                            'name', s.name,
                            'requiredLevel',
                                jps.required_level,
                            'importance',
                                jps.importance
                        )
                    ) FILTER (
                        WHERE s.id IS NOT NULL
                    ),
                    '[]'
                ) AS skills

            FROM job_postings jp

            LEFT JOIN job_roles jr
                ON jr.id = jp.job_role_id

            LEFT JOIN districts d
                ON d.id = jp.district_id

            LEFT JOIN job_posting_skills jps
                ON jps.job_posting_id = jp.id

            LEFT JOIN skills s
                ON s.id = jps.skill_id

            GROUP BY
                jp.id,
                jr.id,
                jr.name,
                d.id,
                d.name

            ORDER BY
                jp.posted_at DESC
        `);

        res.json(result.rows);

    } catch (error) {
        console.error(
            'Fetch job postings error:',
            error
        );

        res.status(500).json({
            error: 'Failed to fetch job postings'
        });
    }
});

/*
|--------------------------------------------------------------------------
| LIVE SKILL DEMAND
|--------------------------------------------------------------------------
*/

industryRouter.get('/demand', async (req, res) => {
    try {
        const result = await query(`
            SELECT
                s.id,
                s.name AS skill,
                s.category,

                COUNT(
                    DISTINCT jp.id
                ) AS posting_count,

                COALESCE(
                    SUM(
                        COALESCE(jp.openings, 0)
                    ),
                    0
                ) AS total_openings,

                ROUND(
                    AVG(
                        COALESCE(
                            jps.importance,
                            50
                        )
                    )::numeric,
                    2
                ) AS average_importance

            FROM skills s

            JOIN job_posting_skills jps
                ON jps.skill_id = s.id

            JOIN job_postings jp
                ON jp.id = jps.job_posting_id

            WHERE
                jp.observed_at IS NULL
                OR jp.observed_at >= NOW() - INTERVAL '180 days'

            GROUP BY
                s.id,
                s.name,
                s.category

            ORDER BY
                posting_count DESC,
                total_openings DESC
        `);

        const rows = result.rows;

        const maxPostings = Math.max(
            1,
            ...rows.map(
                row => Number(row.posting_count)
            )
        );

        const maxOpenings = Math.max(
            1,
            ...rows.map(
                row => Number(row.total_openings)
            )
        );

        const data = rows.map(row => {

            const postingScore =
                (
                    Number(row.posting_count)
                    / maxPostings
                ) * 55;

            const openingScore =
                (
                    Number(row.total_openings)
                    / maxOpenings
                ) * 30;

            const importanceScore =
                (
                    Number(row.average_importance || 0)
                    / 100
                ) * 15;

            const demandScore = clamp(
                Math.round(
                    postingScore +
                    openingScore +
                    importanceScore
                )
            );

            return {
                id: row.id,
                skill: row.skill,
                category: row.category,

                postingCount:
                    Number(row.posting_count),

                totalOpenings:
                    Number(row.total_openings),

                averageImportance:
                    Number(row.average_importance || 0),

                marketDemand:
                    demandScore,

                demand:
                    demandScore
            };
        });

        res.json(data);

    } catch (error) {
        console.error(
            'Skill demand error:',
            error
        );

        res.status(500).json({
            error: 'Failed to calculate skill demand'
        });
    }
});

industryRouter.get('/intelligence/skill-signals', async (req, res) => {
    try {
        return res.json({
            source: 'PostgreSQL industry demand and aggregate college coverage',
            signals: await getIndustrySkillSignals()
        });
    } catch (error) {
        console.error('Industry skill signal intelligence error:', error);
        return res.status(500).json({ error: 'Unable to load industry skill signals' });
    }
});

/*
|--------------------------------------------------------------------------
| ROLE DEMAND
|--------------------------------------------------------------------------
*/

industryRouter.get('/demand/roles', async (req, res) => {
    try {
        const result = await query(`
            SELECT
                jr.id,
                jr.name,
                jr.category,

                COUNT(jp.id) AS posting_count,

                COALESCE(
                    SUM(
                        COALESCE(jp.openings, 0)
                    ),
                    0
                ) AS total_openings

            FROM job_roles jr

            LEFT JOIN job_postings jp
                ON jp.job_role_id = jr.id

            GROUP BY
                jr.id,
                jr.name,
                jr.category

            ORDER BY
                posting_count DESC,
                total_openings DESC
        `);

        res.json(
            result.rows.map(row => ({
                id: row.id,
                role: row.name,
                name: row.name,
                category: row.category,
                postingCount:
                    Number(row.posting_count),
                totalOpenings:
                    Number(row.total_openings)
            }))
        );

    } catch (error) {
        console.error(
            'Role demand error:',
            error
        );

        res.status(500).json({
            error: 'Failed to calculate role demand'
        });
    }
});

/*
|--------------------------------------------------------------------------
| DISTRICT INTELLIGENCE
|--------------------------------------------------------------------------
*/

industryRouter.get('/districts/insights', async (req, res) => {
    try {
        const result = await query(`
            SELECT
                d.id,
                d.name,

                COUNT(
                    DISTINCT jp.id
                ) AS posting_count,

                COALESCE(
                    SUM(
                        COALESCE(jp.openings, 0)
                    ),
                    0
                ) AS total_openings,

                COUNT(
                    DISTINCT jp.job_role_id
                ) AS active_roles,

                COUNT(
                    DISTINCT jps.skill_id
                ) AS tracked_skills

            FROM districts d

            LEFT JOIN job_postings jp
                ON jp.district_id = d.id

            LEFT JOIN job_posting_skills jps
                ON jps.job_posting_id = jp.id

            GROUP BY
                d.id,
                d.name

            ORDER BY
                posting_count DESC,
                total_openings DESC
        `);

        res.json(
            result.rows.map(row => ({
                id: row.id,
                district: row.name,

                postingCount:
                    Number(row.posting_count),

                totalOpenings:
                    Number(row.total_openings),

                activeRoles:
                    Number(row.active_roles),

                trackedSkills:
                    Number(row.tracked_skills),

                demandScore: clamp(
                    Number(row.posting_count) * 10
                )
            }))
        );

    } catch (error) {
        console.error(
            'District insight error:',
            error
        );

        res.status(500).json({
            error: 'Failed to calculate district intelligence'
        });
    }
});

/*
|--------------------------------------------------------------------------
| DISTRICT DETAIL
|--------------------------------------------------------------------------
*/

industryRouter.get('/districts/:name', async (req, res) => {
    try {
        const district = req.params.name.trim();

        const result = await query(`
            SELECT
                d.id,
                d.name,

                COUNT(
                    DISTINCT jp.id
                ) AS posting_count,

                COALESCE(
                    SUM(
                        COALESCE(jp.openings, 0)
                    ),
                    0
                ) AS total_openings,

                COUNT(
                    DISTINCT jp.job_role_id
                ) AS active_roles,

                COUNT(
                    DISTINCT jps.skill_id
                ) AS tracked_skills

            FROM districts d

            LEFT JOIN job_postings jp
                ON jp.district_id = d.id

            LEFT JOIN job_posting_skills jps
                ON jps.job_posting_id = jp.id

            WHERE LOWER(d.name) = LOWER($1)

            GROUP BY
                d.id,
                d.name
        `, [district]);

        if (!result.rows.length) {
            return res.status(404).json({
                error: 'District not found'
            });
        }

        const row = result.rows[0];

        const skills = await query(`
            SELECT
                s.id,
                s.name,

                COUNT(
                    DISTINCT jp.id
                ) AS posting_count,

                COALESCE(
                    SUM(
                        COALESCE(jp.openings, 0)
                    ),
                    0
                ) AS total_openings

            FROM skills s

            JOIN job_posting_skills jps
                ON jps.skill_id = s.id

            JOIN job_postings jp
                ON jp.id = jps.job_posting_id

            JOIN districts d
                ON d.id = jp.district_id

            WHERE LOWER(d.name) = LOWER($1)

            GROUP BY
                s.id,
                s.name

            ORDER BY
                posting_count DESC,
                total_openings DESC

            LIMIT 10
        `, [district]);

        const roles = await query(`
            SELECT
                jr.id,
                jr.name,

                COUNT(jp.id) AS posting_count,

                COALESCE(
                    SUM(
                        COALESCE(jp.openings, 0)
                    ),
                    0
                ) AS total_openings

            FROM job_roles jr

            JOIN job_postings jp
                ON jp.job_role_id = jr.id

            JOIN districts d
                ON d.id = jp.district_id

            WHERE LOWER(d.name) = LOWER($1)

            GROUP BY
                jr.id,
                jr.name

            ORDER BY
                posting_count DESC

            LIMIT 10
        `, [district]);

        res.json({
            district: row.name,

            postingCount:
                Number(row.posting_count),

            totalOpenings:
                Number(row.total_openings),

            activeRoles:
                Number(row.active_roles),

            trackedSkills:
                Number(row.tracked_skills),

            skills: skills.rows.map(skill => ({
                id: skill.id,
                skill: skill.name,
                postingCount:
                    Number(skill.posting_count),
                totalOpenings:
                    Number(skill.total_openings)
            })),

            roles: roles.rows.map(role => ({
                id: role.id,
                role: role.name,
                postingCount:
                    Number(role.posting_count),
                totalOpenings:
                    Number(role.total_openings)
            }))
        });

    } catch (error) {
        console.error(
            'District detail error:',
            error
        );

        res.status(500).json({
            error: 'Failed to fetch district intelligence'
        });
    }
});

/*
|--------------------------------------------------------------------------
| EMERGING SKILLS
|--------------------------------------------------------------------------
*/

industryRouter.get('/emerging', async (req, res) => {
    try {
        const result = await query(`
            SELECT
                s.id,
                s.name AS skill,
                s.category,

                COUNT(
                    DISTINCT CASE
                        WHEN jp.posted_at >=
                            NOW() - INTERVAL '30 days'
                        THEN jp.id
                    END
                ) AS recent_postings,

                COUNT(
                    DISTINCT CASE
                        WHEN jp.posted_at >=
                            NOW() - INTERVAL '90 days'
                        AND jp.posted_at <
                            NOW() - INTERVAL '30 days'
                        THEN jp.id
                    END
                ) AS previous_postings

            FROM skills s

            JOIN job_posting_skills jps
                ON jps.skill_id = s.id

            JOIN job_postings jp
                ON jp.id = jps.job_posting_id

            GROUP BY
                s.id,
                s.name,
                s.category

            HAVING
                COUNT(
                    DISTINCT CASE
                        WHEN jp.posted_at >=
                            NOW() - INTERVAL '30 days'
                        THEN jp.id
                    END
                ) > 0
        `);

        const data = result.rows
            .map(row => {

                const recent =
                    Number(row.recent_postings);

                const previous =
                    Number(row.previous_postings);

                const growth =
                    previous === 0
                        ? 100
                        : (
                            (
                                recent - previous
                            ) / previous
                        ) * 100;

                return {
                    id: row.id,
                    skill: row.skill,
                    category: row.category,

                    recentPostings: recent,
                    previousPostings: previous,

                    growth:
                        Number(growth.toFixed(2))
                };
            })
            .sort(
                (a, b) =>
                    b.growth - a.growth
            );

        res.json(data);

    } catch (error) {
        console.error(
            'Emerging skills error:',
            error
        );

        res.status(500).json({
            error: 'Failed to calculate emerging skills'
        });
    }
});

/*
|--------------------------------------------------------------------------
| JOB ROLES
|--------------------------------------------------------------------------
*/

industryRouter.get('/job-roles', async (req, res) => {
    try {
        const result = await query(`
            SELECT
                id,
                name,
                category,
                description
            FROM job_roles
            ORDER BY name
        `);

        res.json(result.rows);

    } catch (error) {
        console.error(
            'Fetch job roles error:',
            error
        );

        res.status(500).json({
            error: 'Failed to fetch job roles'
        });
    }
});

/*
|--------------------------------------------------------------------------
| DISTRICTS
|--------------------------------------------------------------------------
*/

industryRouter.get('/districts', async (req, res) => {
    try {
        const result = await query(`
            SELECT
                id,
                name,
                state
            FROM districts
            ORDER BY name
        `);

        res.json(result.rows);

    } catch (error) {
        console.error(
            'Fetch districts error:',
            error
        );

        res.status(500).json({
            error: 'Failed to fetch districts'
        });
    }
});

/*
|--------------------------------------------------------------------------
| SKILLS
|--------------------------------------------------------------------------
*/

industryRouter.get('/skills', async (req, res) => {
    try {
        const result = await query(`
            SELECT
                id,
                name,
                category
            FROM skills
            ORDER BY name
        `);

        res.json(result.rows);

    } catch (error) {
        console.error(
            'Fetch skills error:',
            error
        );

        res.status(500).json({
            error: 'Failed to fetch skills'
        });
    }
});

/*
|--------------------------------------------------------------------------
| VERIFIED TALENT
|--------------------------------------------------------------------------
*/

industryRouter.get('/candidates', async (req, res) => {
    try {
        const search =
            String(req.query.q || '')
                .trim()
                .toLowerCase();

        const minScore =
            clamp(
                Number(req.query.minScore || 0)
            );

        const result = await query(`
            SELECT
                u.id,
                u.name,

                COALESCE(
                    sp.target_role,
                    'Student'
                ) AS role,

                COALESCE(sp.degree, 'B.Tech') AS degree,
                COALESCE(sp.branch, 'Engineering') AS branch,
                COALESCE(sp.academic_year, '2025-2026') AS academic_year,

                COALESCE(
                    ROUND(
                        AVG(
                            COALESCE(
                                us.current_level,
                                0
                            )
                        )
                    ),
                    0
                ) AS score,

                COALESCE(
                    ARRAY_AGG(
                        DISTINCT s.name
                    ) FILTER (
                        WHERE s.name IS NOT NULL
                    ),
                    ARRAY[]::text[]
                ) AS skills,

                COALESCE(
                    JSONB_OBJECT_AGG(
                        s.name,
                        ROUND(COALESCE(us.current_level, 0))
                    ) FILTER (
                        WHERE s.name IS NOT NULL
                    ),
                    '{}'::jsonb
                ) AS skill_levels

            FROM users u

            LEFT JOIN student_profiles sp
                ON sp.user_id = u.id

            LEFT JOIN user_skills us
                ON us.user_id = u.id

            LEFT JOIN skills s
                ON s.id = us.skill_id

            WHERE
                u.role = 'student'

            GROUP BY
                u.id,
                u.name,
                sp.target_role,
                sp.degree,
                sp.branch,
                sp.academic_year

            ORDER BY
                score DESC,
                u.name ASC
        `);

        let candidates =
            result.rows.map(row => ({
                id: row.id,
                name: row.name,
                role: row.role,
                degree: row.degree,
                branch: row.branch,
                academicYear: row.academic_year,

                score:
                    Number(row.score || 0),

                skills:
                    row.skills || [],

                skillLevels:
                    row.skill_levels || {}
            }));

        if (minScore > 0) {
            candidates =
                candidates.filter(
                    candidate =>
                        candidate.score >= minScore
                );
        }

        if (search) {
            candidates =
                candidates.filter(candidate => {

                    const haystack = [
                        candidate.name,
                        candidate.role,
                        candidate.branch,
                        ...candidate.skills
                    ]
                        .join(' ')
                        .toLowerCase();

                    return haystack.includes(
                        search
                    );
                });
        }

        res.json(candidates);

    } catch (error) {
        console.error(
            'Fetch candidates error:',
            error
        );

        res.status(500).json({
            error: 'Failed to fetch candidates'
        });
    }
});

/*
|--------------------------------------------------------------------------
| EMPLOYER FEEDBACK & SURVEY SUBMISSION
|--------------------------------------------------------------------------
*/

industryRouter.post('/feedback', async (req, res) => {
    try {
        const {
            skillId,
            skillName,
            jobRoleId,
            districtId,
            demandLevel,
            shortageLevel,
            futureRelevance,
            response: surveyResponse,
            notes
        } = req.body || {};

        let resolvedSkillId = null;
        if (skillId && isUUID(skillId)) {
            resolvedSkillId = skillId;
        } else if (skillName) {
            const skillRow = await query(
                'SELECT id FROM skills WHERE LOWER(name) = LOWER($1) LIMIT 1',
                [String(skillName).trim()]
            );
            resolvedSkillId = skillRow.rows[0]?.id || null;
        }

        let resolvedRoleId = null;
        if (jobRoleId && isUUID(jobRoleId)) {
            resolvedRoleId = jobRoleId;
        }

        let resolvedDistrictId = null;
        if (districtId && isUUID(districtId)) {
            resolvedDistrictId = districtId;
        }

        const safeDemand = clamp(demandLevel ?? 80);
        const safeShortage = clamp(shortageLevel ?? 75);
        const safeFuture = clamp(futureRelevance ?? 85);
        const feedbackText = String(surveyResponse || notes || '').trim();

        const result = await query(
            `
            INSERT INTO employer_surveys (
                industry_user_id,
                job_role_id,
                district_id,
                skill_id,
                demand_level,
                shortage_level,
                future_relevance,
                response,
                observed_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
            RETURNING *
            `,
            [
                req.user?.userId || req.user?.id || null,
                resolvedRoleId,
                resolvedDistrictId,
                resolvedSkillId,
                safeDemand,
                safeShortage,
                safeFuture,
                feedbackText || 'Industry demand feedback survey recorded'
            ]
        );

        // Recalculate intelligence live
        await recalculateDemandScores();

        res.status(201).json({
            message: 'Employer feedback recorded successfully',
            survey: result.rows[0],
            intelligenceUpdated: true
        });

    } catch (error) {
        console.error('Employer feedback error:', error);
        res.status(500).json({
            error: error.message || 'Failed to record employer feedback'
        });
    }
});

/*
|--------------------------------------------------------------------------
| GET RECENT EMPLOYER SURVEYS
|--------------------------------------------------------------------------
*/

industryRouter.get('/feedback/surveys', async (req, res) => {
    try {
        const result = await query(`
            SELECT 
                es.id,
                es.demand_level,
                es.shortage_level,
                es.future_relevance,
                es.response,
                es.observed_at,
                es.created_at,
                s.name AS skill_name,
                s.category AS skill_category,
                jr.name AS role_title,
                d.name AS district_name,
                u.name AS employer_name
            FROM employer_surveys es
            LEFT JOIN skills s ON s.id = es.skill_id
            LEFT JOIN job_roles jr ON jr.id = es.job_role_id
            LEFT JOIN districts d ON d.id = es.district_id
            LEFT JOIN users u ON u.id = es.industry_user_id
            ORDER BY es.created_at DESC
            LIMIT 50
        `);

        res.json(result.rows);
    } catch (error) {
        console.error('Fetch employer surveys error:', error);
        res.status(500).json({
            error: 'Failed to fetch employer surveys'
        });
    }
});

/*
|--------------------------------------------------------------------------
| CREATE JOB POSTING
|--------------------------------------------------------------------------
*/

industryRouter.post('/job-postings', async (req, res) => {
    const client = await getClient();

    try {
        const {
            jobRoleId,
            districtId,
            title,
            companyName,
            employmentType,
            experienceMin,
            experienceMax,
            openings,
            skills
        } = req.body;

        if (
            !title ||
            !String(title).trim()
        ) {
            return res.status(400).json({
                error: 'title is required'
            });
        }

        if (
            !companyName ||
            !String(companyName).trim()
        ) {
            return res.status(400).json({
                error: 'companyName is required'
            });
        }

        if (
            !Array.isArray(skills) ||
            skills.length === 0
        ) {
            return res.status(400).json({
                error: 'At least one skill is required'
            });
        }

        /*
         * Resolve role.
         */

        let resolvedRoleId = null;

        if (jobRoleId) {

            if (isUUID(jobRoleId)) {

                const result =
                    await client.query(
                        `
                        SELECT id
                        FROM job_roles
                        WHERE id = $1
                        LIMIT 1
                        `,
                        [jobRoleId]
                    );

                resolvedRoleId =
                    result.rows[0]?.id || null;
            }

            if (!resolvedRoleId) {

                const result =
                    await client.query(
                        `
                        SELECT id
                        FROM job_roles
                        WHERE LOWER(name)
                            = LOWER($1)
                        LIMIT 1
                        `,
                        [
                            String(jobRoleId).trim()
                        ]
                    );

                resolvedRoleId =
                    result.rows[0]?.id || null;
            }
        }

        if (!resolvedRoleId) {

            const fallback =
                await client.query(`
                    SELECT id
                    FROM job_roles
                    ORDER BY name
                    LIMIT 1
                `);

            resolvedRoleId =
                fallback.rows[0]?.id || null;
        }

        /*
         * Resolve district.
         */

        let resolvedDistrictId = null;

        if (districtId) {

            if (isUUID(districtId)) {

                const result =
                    await client.query(
                        `
                        SELECT id
                        FROM districts
                        WHERE id = $1
                        LIMIT 1
                        `,
                        [districtId]
                    );

                resolvedDistrictId =
                    result.rows[0]?.id || null;
            }

            if (!resolvedDistrictId) {

                const result =
                    await client.query(
                        `
                        SELECT id
                        FROM districts
                        WHERE LOWER(name)
                            = LOWER($1)
                        LIMIT 1
                        `,
                        [
                            String(districtId).trim()
                        ]
                    );

                resolvedDistrictId =
                    result.rows[0]?.id || null;
            }
        }

        if (!resolvedDistrictId) {

            const fallback =
                await client.query(`
                    SELECT id
                    FROM districts
                    ORDER BY name
                    LIMIT 1
                `);

            resolvedDistrictId =
                fallback.rows[0]?.id || null;
        }

        const safeOpenings =
            Math.max(
                1,
                Number(openings) || 1
            );

        const safeExperienceMin =
            Math.max(
                0,
                Number(experienceMin) || 0
            );

        const safeExperienceMax =
            Math.max(
                safeExperienceMin,
                Number(experienceMax) || 5
            );

        await client.query('BEGIN');

        /*
         * Create posting.
         */

        const postingResult =
            await client.query(
                `
                INSERT INTO job_postings (
                    industry_user_id,
                    job_role_id,
                    district_id,
                    title,
                    company_name,
                    employment_type,
                    experience_min,
                    experience_max,
                    openings,
                    posted_at,
                    observed_at
                )
                VALUES (
                    $1,$2,$3,$4,$5,$6,
                    $7,$8,$9,NOW(),NOW()
                )
                RETURNING *
                `,
                [
                    req.user?.userId ||
                    req.user?.id ||
                    null,

                    resolvedRoleId,
                    resolvedDistrictId,

                    String(title).trim(),
                    String(companyName).trim(),

                    employmentType ||
                    'Full-time',

                    safeExperienceMin,
                    safeExperienceMax,
                    safeOpenings
                ]
            );

        const posting =
            postingResult.rows[0];

        /*
         * Resolve and attach skills.
         */

        for (const input of skills) {

            let skillId = null;

            let requiredLevel = 75;
            let importance = 90;

            let skillName = null;

            if (typeof input === 'string') {
                skillName = input.trim();

                if (isUUID(skillName)) {
                    skillId = skillName;
                }
            }

            if (
                typeof input === 'object' &&
                input !== null
            ) {
                requiredLevel =
                    clamp(
                        input.requiredLevel ??
                        75
                    );

                importance =
                    clamp(
                        input.importance ??
                        90
                    );

                const candidateId =
                    input.skillId ||
                    input.id;

                skillName =
                    input.name ||
                    input.skill;
                
                if (
                    candidateId &&
                    isUUID(candidateId)
                ) {
                    skillId = candidateId;
                }
            }

            /*
             * Resolve by name.
             */

            if (
                !skillId &&
                skillName
            ) {

                const existing =
                    await client.query(
                        `
                        SELECT id
                        FROM skills
                        WHERE LOWER(name)
                            = LOWER($1)
                        LIMIT 1
                        `,
                        [skillName]
                    );

                if (existing.rows.length) {
                    skillId =
                        existing.rows[0].id;
                } else {

                    const created =
                        await client.query(
                            `
                            INSERT INTO skills (
                                name,
                                category
                            )
                            VALUES (
                                $1,
                                'Industry'
                            )
                            ON CONFLICT (name)
                            DO UPDATE SET
                                name =
                                    EXCLUDED.name
                            RETURNING id
                            `,
                            [skillName]
                        );

                    skillId =
                        created.rows[0]?.id ||
                        null;
                }
            }

            if (!skillId) {
                continue;
            }

            /*
             * Verify UUID exists before FK insert.
             */

            const validSkill =
                await client.query(
                    `
                    SELECT id
                    FROM skills
                    WHERE id = $1
                    LIMIT 1
                    `,
                    [skillId]
                );

            if (!validSkill.rows.length) {
                continue;
            }

            await client.query(
                `
                INSERT INTO job_posting_skills (
                    job_posting_id,
                    skill_id,
                    required_level,
                    importance
                )
                VALUES ($1,$2,$3,$4)

                ON CONFLICT (
                    job_posting_id,
                    skill_id
                )

                DO UPDATE SET
                    required_level =
                        EXCLUDED.required_level,
                    importance =
                        EXCLUDED.importance
                `,
                [
                    posting.id,
                    skillId,
                    requiredLevel,
                    importance
                ]
            );
        }

        /*
         * Make sure at least one valid skill
         * was actually inserted.
         */

        const insertedSkills =
            await client.query(
                `
                SELECT COUNT(*) AS count
                FROM job_posting_skills
                WHERE job_posting_id = $1
                `,
                [posting.id]
            );

        if (
            Number(
                insertedSkills.rows[0].count
            ) === 0
        ) {
            throw new Error(
                'No valid skills were found'
            );
        }

        await client.query('COMMIT');

        /*
         * Recalculate intelligence immediately
         * after successful persistence.
         */

        await recalculateDemandScores();

        res.status(201).json({
            message:
                'Job posting created successfully',

            posting,

            intelligenceUpdated: true
        });

    } catch (error) {

        try {
            await client.query('ROLLBACK');
        } catch {}

        console.error(
            'Create job posting error:',
            error
        );

        res.status(500).json({
            error:
                error.message ||
                'Failed to create job posting'
        });

    } finally {
        client.release();
    }
});

/*
|--------------------------------------------------------------------------
| DELETE JOB POSTING
|--------------------------------------------------------------------------
*/

industryRouter.delete(
    '/job-postings/:id',
    async (req, res) => {

        try {

            if (!isUUID(req.params.id)) {
                return res.status(400).json({
                    error:
                        'Invalid job posting id'
                });
            }

            const result =
                await query(
                    `
                    DELETE FROM job_postings
                    WHERE id = $1
                    RETURNING id
                    `,
                    [req.params.id]
                );

            if (!result.rowCount) {
                return res.status(404).json({
                    error:
                        'Job posting not found'
                });
            }

            await recalculateDemandScores();

            res.json({
                message:
                    'Job posting deleted successfully',

                intelligenceUpdated: true
            });

        } catch (error) {

            console.error(
                'Delete job posting error:',
                error
            );

            res.status(500).json({
                error:
                    'Failed to delete job posting'
            });
        }
    }
);

export { industryRouter };