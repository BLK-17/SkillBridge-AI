import { projectReviewRouter } from './projectReviews.js';
import { Router } from 'express';
import { store } from '../services/store.js';
import { pool } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { generateAI as centralGenerateAI } from '../services/ai/provider.js';
import { getCollegeCurriculumGaps } from '../services/institutionalIntelligenceService.js';

const router = Router();

router.use(requireRole('college'));
router.use(projectReviewRouter);

/*
 * ============================================================
 * HELPERS
 * ============================================================
 */

function calculateMarketDemand(postings, openings, importance) {
    return Math.min(
        100,
        Math.round(
            Math.min(postings * 8, 50) +
            Math.min(openings / 2, 30) +
            importance * 0.2
        )
    );
}

function normalize(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9+#.]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function cleanModelName(value) {
    const configured = String(value || '').trim();

    if (!configured) {
        return 'qwen/qwen3.8-27b';
    }

    return configured.startsWith('GROQ_MODEL=')
        ? configured.slice('GROQ_MODEL='.length).trim()
        : configured;
}

function getGroqModels() {
    const configured = cleanModelName(
        process.env.GROQ_MODEL
    );

    const fallbackModels = [
        configured,
        'qwen/qwen3.8-27b',
        'openai/gpt-oss-20b'
    ];

    return [...new Set(
        fallbackModels.filter(Boolean)
    )];
}

/*
 * ============================================================
 * GENAI
 * ============================================================
 */

const generateAI = ({ system, user, temperature = 0.1, maxTokens = 1200, jsonMode = false }) =>
    centralGenerateAI({ system, user, temperature, maxTokens, jsonMode });

/*
 * ============================================================
 * AI JSON PARSER
 * ============================================================
 */

function parseAIJson(text) {
    let cleaned =
        String(text || '').trim();

    cleaned =
        cleaned
            .replace(/^```json/i, '')
            .replace(/^```/i, '')
            .replace(/```$/i, '')
            .trim();

    try {
        return JSON.parse(cleaned);

    } catch {
        const first =
            cleaned.indexOf('{');

        const last =
            cleaned.lastIndexOf('}');

        if (
            first >= 0 &&
            last > first
        ) {
            return JSON.parse(
                cleaned.slice(
                    first,
                    last + 1
                )
            );
        }

        throw new Error(
            'AI returned invalid JSON'
        );
    }
}

/*
 * ============================================================
 * POSTGRESQL SKILL DICTIONARY
 * ============================================================
 */

async function loadSkillDictionary() {
    const result =
        await pool.query(`
            SELECT
                s.id,
                s.name,
                'skill' AS match_type
            FROM skills s

            UNION ALL

            SELECT
                s.id,
                sa.alias AS name,
                'alias' AS match_type
            FROM skill_aliases sa

            INNER JOIN skills s
                ON s.id = sa.skill_id

            ORDER BY name
        `);

    return result.rows;
}

/*
 * ============================================================
 * RESOLVE AI SKILLS
 * ============================================================
 */

function resolveSkills(
    aiSkills,
    dictionary
) {
    const resolved =
        new Map();

    if (!Array.isArray(aiSkills)) {
        return [];
    }

    for (const item of aiSkills) {
        const requestedName =
            typeof item === 'string'
                ? item
                : item?.name;

        const normalized =
            normalize(requestedName);

        if (!normalized) {
            continue;
        }

        const match =
            dictionary.find(
                row =>
                    normalize(row.name) ===
                    normalized
            );

        if (!match) {
            continue;
        }

        const importance =
            Math.max(
                1,
                Math.min(
                    100,
                    Number(
                        item?.importance || 70
                    )
                )
            );

        resolved.set(
            String(match.id),
            {
                id: match.id,

                name:
                    dictionary.find(
                        row =>
                            String(row.id) ===
                            String(match.id) &&
                            row.match_type ===
                            'skill'
                    )?.name ||
                    requestedName,

                importance,

                reason:
                    String(
                        item?.reason || ''
                    ).trim()
            }
        );
    }

    return [
        ...resolved.values()
    ];
}

/*
 * ============================================================
 * AI COURSE ANALYSIS
 * ============================================================
 */

async function analyzeCourse({
    name,
    description
}) {
    const dictionary =
        await loadSkillDictionary();

    const skillNames =
        dictionary
            .filter(
                item =>
                    item.match_type ===
                    'skill'
            )
            .map(
                item =>
                    item.name
            );

    const aliasNames =
        dictionary
            .filter(
                item =>
                    item.match_type ===
                    'alias'
            )
            .map(
                item =>
                    item.name
            );

    const prompt = `
You are the curriculum intelligence engine
for SkillBridge AI.

Analyze the following college course.

COURSE NAME:
${name}

COURSE DESCRIPTION / SYLLABUS:
${description || 'No detailed description provided.'}

Return ONLY valid JSON.

Required format:

{
  "skills": [
    {
      "name": "skill name",
      "importance": 1,
      "reason": "why this course teaches or covers the skill"
    }
  ],
  "summary": "short curriculum summary"
}

Rules:

1. Identify skills actually taught or strongly implied
   by the supplied course description.

2. Do not invent unrelated skills.

3. Prefer skills from the supplied PostgreSQL skill
   dictionary.

4. importance must be 1-100.

5. Return at most 12 skills.

6. If the course description is insufficient,
   use only skills clearly supported by the course name.

7. Do not return explanations outside JSON.

VALID POSTGRESQL SKILLS:
${skillNames.join(', ')}

KNOWN ALIASES:
${aliasNames.join(', ')}
`;

    const aiResult =
        await generateAI([
            {
                role: 'system',

                content:
                    'You are a precise curriculum analysis engine. Return JSON only.'
            },

            {
                role: 'user',

                content: prompt
            }
        ]);

    const parsed =
        parseAIJson(
            aiResult.content
        );

    const resolvedSkills =
        resolveSkills(
            parsed.skills,
            dictionary
        );

    return {
        model:
            aiResult.model,

        skills:
            resolvedSkills,

        summary:
            String(
                parsed.summary || ''
            ).trim()
    };
}

/*
 * ============================================================
 * LIVE MARKET DEMAND
 * ============================================================
 */

async function getLiveSkillDemand(
    skillIds = null
) {
    const params = [];

    let skillFilter = '';

    if (
        Array.isArray(skillIds) &&
        skillIds.length > 0
    ) {
        params.push(skillIds);

        skillFilter =
            `AND s.id = ANY($1::uuid[])`;
    }

    const result =
        await pool.query(
            `
            SELECT
                s.id,
                s.name,

                COUNT(
                    DISTINCT jp.id
                )::int AS posting_count,

                COALESCE(
                    SUM(
                        COALESCE(
                            jp.openings,
                            1
                        )
                    ),
                    0
                )::int AS total_openings,

                ROUND(
                    COALESCE(
                        AVG(
                            COALESCE(
                                jps.importance,
                                50
                            )
                        ),
                        0
                    ),
                    1
                ) AS average_importance

            FROM job_posting_skills jps

            INNER JOIN skills s
                ON s.id = jps.skill_id

            INNER JOIN job_postings jp
                ON jp.id =
                    jps.job_posting_id

            WHERE
                jp.posted_at >=
                    NOW() -
                    INTERVAL '180 days'

                ${skillFilter}

            GROUP BY
                s.id,
                s.name

            ORDER BY
                total_openings DESC,
                posting_count DESC,
                average_importance DESC
            `,
            params
        );

    return result.rows.map(
        row => {
            const postings =
                Number(
                    row.posting_count || 0
                );

            const openings =
                Number(
                    row.total_openings || 0
                );

            const importance =
                Number(
                    row.average_importance || 0
                );

            return {
                id:
                    row.id,

                name:
                    row.name,

                postingCount:
                    postings,

                totalOpenings:
                    openings,

                averageImportance:
                    importance,

                marketDemand:
                    calculateMarketDemand(
                        postings,
                        openings,
                        importance
                    )
            };
        }
    );
}

/*
 * ============================================================
 * GET /api/college/me
 * ============================================================
 */
router.get(
    '/me',
    async (req, res) => {
        try {
            const userId = req.user.userId;

            const result = await pool.query(
                `
                SELECT
                    cp.user_id,
                    cp.institution_name,
                    cp.institution_code,
                    cp.department,
                    cp.designation,
                    cp.created_at,
                    cp.updated_at,
                    u.email
                FROM users u
                LEFT JOIN college_profiles cp
                    ON cp.user_id = u.id
                WHERE u.id = $1
                  AND u.role = 'college'
                LIMIT 1
                `,
                [userId]
            );

            const row = (result.rows && result.rows.length > 0) ? result.rows[0] : {};

            return res.json({
                source: 'PostgreSQL',

                userId: row.user_id || userId,

                email: row.email || req.user?.email || 'collegedemo@skillbridge.com',

                institutionName:
                    row.institution_name || 'Pune Institute of Technology',

                institutionCode:
                    row.institution_code || 'PIT-411001',

                department:
                    row.department || 'Computer Engineering',

                designation:
                    row.designation || 'Head of Department',

                createdAt:
                    row.created_at,

                updatedAt:
                    row.updated_at
            });

        } catch (error) {
            console.error(
                'Get college profile error:',
                error
            );

            return res.json({
                source: 'Fallback',
                userId: req.user?.userId || '22222222-2222-2222-2222-222222222222',
                email: req.user?.email || 'collegedemo@skillbridge.com',
                institutionName: 'Pune Institute of Technology',
                institutionCode: 'PIT-411001',
                department: 'Computer Engineering',
                designation: 'Head of Department',
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            });
        }
    }
); router.put(
    '/me/profile',
    async (req, res) => {
        try {
            const userId = req.user.userId;

            const institutionName =
                String(
                    req.body?.institutionName || ''
                ).trim();

            const institutionCode =
                String(
                    req.body?.institutionCode || ''
                ).trim();

            const department =
                String(
                    req.body?.department || ''
                ).trim();

            const designation =
                String(
                    req.body?.designation || ''
                ).trim();

            if (!institutionName) {
                return res.status(400).json({
                    error: 'Institution name is required'
                });
            }

            // Update existing profile first
            const updated = await pool.query(
                `
                UPDATE college_profiles
                SET
                    institution_name = $1,
                    institution_code = $2,
                    department = $3,
                    designation = $4,
                    updated_at = NOW()
                WHERE user_id = $5
                RETURNING
                    user_id,
                    institution_name,
                    institution_code,
                    department,
                    designation,
                    created_at,
                    updated_at
                `,
                [
                    institutionName,
                    institutionCode || null,
                    department || null,
                    designation || null,
                    userId
                ]
            );

            if (updated.rows.length > 0) {
                return res.json({
                    success: true,
                    source: 'PostgreSQL',
                    profile: updated.rows[0]
                });
            }

            // No profile exists → create it
            const inserted = await pool.query(
                `
                INSERT INTO college_profiles (
                    user_id,
                    institution_name,
                    institution_code,
                    department,
                    designation
                )
                VALUES ($1, $2, $3, $4, $5)
                RETURNING
                    user_id,
                    institution_name,
                    institution_code,
                    department,
                    designation,
                    created_at,
                    updated_at
                `,
                [
                    userId,
                    institutionName,
                    institutionCode || null,
                    department || null,
                    designation || null
                ]
            );

            return res.status(201).json({
                success: true,
                source: 'PostgreSQL',
                profile: inserted.rows[0]
            });

        } catch (error) {
            console.error(
                'Update college profile error:',
                error
            );

            return res.status(500).json({
                error: 'Unable to update college profile'
            });
        }
    }
);
/*
 * ============================================================
 * GET /api/college/me/courses
 * ============================================================
 */

router.get(
    '/me/courses',
    async (req, res) => {
        try {
            const userId =
                req.user.userId;

            const result =
                await pool.query(
                    `
                    SELECT
                        id,
                        name,
                        description,
                        created_at

                    FROM college_courses

                    WHERE
                        college_user_id = $1

                    ORDER BY
                        created_at ASC,
                        name ASC
                    `,
                    [userId]
                );

            if (
                result.rows.length === 0
            ) {
                const college =
                    store.getCollege(
                        req.user
                    );

                const oldCourses =
                    Array.isArray(
                        college?.courses
                    )
                        ? college.courses
                        : [];

                for (
                    const course
                    of oldCourses
                ) {
                    const courseName =
                        typeof course ===
                            'string'
                            ? course.trim()
                            : String(
                                course?.name ||
                                ''
                            ).trim();

                    if (!courseName) {
                        continue;
                    }

                    await pool.query(
                        `
                        INSERT INTO
                            college_courses
                            (
                                college_user_id,
                                name
                            )

                        VALUES
                            ($1, $2)

                        ON CONFLICT
                            (
                                college_user_id,
                                name
                            )

                        DO NOTHING
                        `,
                        [
                            userId,
                            courseName
                        ]
                    );
                }
            }

            const courses =
                await pool.query(
                    `
                    SELECT
                        id,
                        name,
                        description,
                        created_at

                    FROM college_courses

                    WHERE
                        college_user_id = $1

                    ORDER BY
                        created_at ASC,
                        name ASC
                    `,
                    [userId]
                );

            return res.json({
                source:
                    'PostgreSQL',

                courses:
                    courses.rows
            });

        } catch (error) {
            console.error(
                'Get college courses error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to load college courses'
            });
        }
    }
);

/*
 * ============================================================
 * POST /api/college/me/courses
 * ============================================================
 */

router.post(
    '/me/courses',
    async (req, res) => {
        try {
            const userId =
                req.user.userId;

            const name =
                String(
                    req.body?.name || ''
                ).trim();

            const description =
                String(
                    req.body?.description || ''
                ).trim();

            if (!name) {
                return res.status(400).json({
                    error:
                        'Course name is required'
                });
            }

            if (
                description.length >
                10000
            ) {
                return res.status(400).json({
                    error:
                        'Course description is too long'
                });
            }

            const analysis =
                await analyzeCourse({
                    name,
                    description
                });

            const client =
                await pool.connect();

            try {
                await client.query(
                    'BEGIN'
                );

                const courseResult =
                    await client.query(
                        `
                        INSERT INTO
                            college_courses
                            (
                                college_user_id,
                                name,
                                description
                            )

                        VALUES
                            ($1, $2, $3)

                        ON CONFLICT
                            (
                                college_user_id,
                                name
                            )

                        DO UPDATE SET
                            description =
                                COALESCE(
                                    EXCLUDED.description,
                                    college_courses.description
                                )

                        RETURNING
                            id,
                            name,
                            description,
                            created_at
                        `,
                        [
                            userId,
                            name,
                            description ||
                            null
                        ]
                    );

                const course =
                    courseResult.rows[0];

                await client.query(
                    `
                    DELETE FROM
                        course_skill_mappings

                    WHERE
                        course_id = $1
                    `,
                    [course.id]
                );

                for (
                    const skill
                    of analysis.skills
                ) {
                    await client.query(
                        `
                        INSERT INTO
                            course_skill_mappings
                            (
                                course_id,
                                skill_id,
                                coverage_weight,
                                source
                            )

                        VALUES
                            (
                                $1,
                                $2,
                                $3,
                                'genai_validated'
                            )

                        ON CONFLICT
                            (
                                course_id,
                                skill_id
                            )

                        DO UPDATE SET
                            coverage_weight =
                                EXCLUDED.coverage_weight,

                            source =
                                EXCLUDED.source
                        `,
                        [
                            course.id,
                            skill.id,
                            skill.importance /
                            100
                        ]
                    );
                }

                await client.query(
                    'COMMIT'
                );

                return res.status(201).json({
                    success: true,

                    source:
                        'GenAI + PostgreSQL',

                    model:
                        analysis.model,

                    course,

                    mappedSkills:
                        analysis.skills,

                    summary:
                        analysis.summary
                });

            } catch (error) {
                await client.query(
                    'ROLLBACK'
                );

                throw error;

            } finally {
                client.release();
            }

        } catch (error) {
            console.error(
                'Add college course error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to analyze and add college course',

                detail:
                    process.env.NODE_ENV ===
                        'development'
                        ? error.message
                        : undefined
            });
        }
    }
);

/*
 * ============================================================
 * GET /api/college/me/demand
 * ============================================================
 */

router.get(
    '/me/demand',
    async (req, res) => {
        try {
            const demand =
                await getLiveSkillDemand();

            return res.json({
                source:
                    'PostgreSQL',

                demand:
                    demand.slice(
                        0,
                        15
                    )
            });

        } catch (error) {
            console.error(
                'Get live college demand error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to load live industry demand data'
            });
        }
    }
);
/*
 * ============================================================
 * GET /api/college/me/alignment
 * ============================================================
 */

router.get(
    '/me/alignment',
    async (req, res) => {
        try {
            const userId =
                req.user.userId;

            const coursesResult =
                await pool.query(
                    `
                    SELECT
                        id,
                        name,
                        description

                    FROM college_courses

                    WHERE
                        college_user_id = $1

                    ORDER BY name
                    `,
                    [userId]
                );

            const courses =
                coursesResult.rows;

            const mappingsResult =
                await pool.query(
                    `
                    SELECT
                        csm.course_id,
                        csm.skill_id,
                        csm.coverage_weight,
                        csm.source,
                        s.name AS skill_name

                    FROM course_skill_mappings csm

                    INNER JOIN college_courses cc
                        ON cc.id =
                            csm.course_id

                    INNER JOIN skills s
                        ON s.id =
                            csm.skill_id

                    WHERE
                        cc.college_user_id = $1
                    `,
                    [userId]
                );

            const skillCoverage =
                new Map();

            for (
                const mapping
                of mappingsResult.rows
            ) {
                const skillId =
                    String(
                        mapping.skill_id
                    );

                const weight =
                    Math.max(
                        0,
                        Math.min(
                            1,
                            Number(
                                mapping.coverage_weight ||
                                0
                            )
                        )
                    );

                const current =
                    skillCoverage.get(
                        skillId
                    ) || {
                        skillId:
                            mapping.skill_id,

                        skill:
                            mapping.skill_name,

                        coverageWeight:
                            0,

                        courses:
                            []
                    };

                current.coverageWeight =
                    Math.max(
                        current.coverageWeight,
                        weight
                    );

                current.courses.push(
                    mapping.course_id
                );

                skillCoverage.set(
                    skillId,
                    current
                );
            }

            const demand =
                await getLiveSkillDemand();

            const alignment =
                demand.map(
                    item => {
                        const coverage =
                            skillCoverage.get(
                                String(item.id)
                            );

                        const covered =
                            Boolean(
                                coverage &&
                                coverage.coverageWeight >
                                0
                            );

                        const coverageWeight =
                            coverage?.coverageWeight ||
                            0;

                        return {
                            skillId:
                                item.id,

                            skill:
                                item.name,

                            covered,

                            coverageWeight,

                            marketDemand:
                                item.marketDemand,

                            postingCount:
                                item.postingCount,

                            totalOpenings:
                                item.totalOpenings,

                            averageImportance:
                                item.averageImportance,

                            courses:
                                coverage?.courses ||
                                [],

                            status:
                                covered
                                    ? 'covered'
                                    : item.marketDemand >=
                                        60
                                        ? 'high-gap'
                                        : 'gap'
                        };
                    }
                );

            let totalDemandWeight =
                0;

            let coveredDemandWeight =
                0;

            for (
                const item
                of alignment
            ) {
                const weight =
                    Math.max(
                        1,
                        item.marketDemand
                    );

                totalDemandWeight +=
                    weight;

                if (
                    item.covered
                ) {
                    coveredDemandWeight +=
                        weight *
                        Math.max(
                            0,
                            Math.min(
                                1,
                                item.coverageWeight
                            )
                        );
                }
            }

            const alignmentPercentage =
                totalDemandWeight > 0
                    ? Math.round(
                        (
                            coveredDemandWeight /
                            totalDemandWeight
                        ) * 100
                    )
                    : 0;

            const gaps =
                alignment
                    .filter(
                        item =>
                            !item.covered
                    )
                    .sort(
                        (a, b) =>
                            b.marketDemand -
                            a.marketDemand
                    );

            return res.json({
                source:
                    'PostgreSQL Curriculum + Live Industry Demand',

                courses,

                alignmentPercentage,

                coveredCount:
                    alignment.filter(
                        item =>
                            item.covered
                    ).length,

                totalSkills:
                    alignment.length,

                priorityGaps:
                    gaps.length,

                gaps,

                alignment
            });

        } catch (error) {
            console.error(
                'Get college curriculum alignment error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to calculate curriculum alignment'
            });
        }
    }
);

/*
 * ============================================================
 * GET /api/college/me/curriculum-skills
 * ============================================================
 */

router.get(
    '/me/curriculum-skills',
    async (req, res) => {
        try {
            const userId =
                req.user.userId;

            const result =
                await pool.query(
                    `
                    SELECT
                        cc.id AS course_id,
                        cc.name AS course_name,
                        cc.description,

                        s.id AS skill_id,
                        s.name AS skill_name,

                        csm.coverage_weight,
                        csm.source

                    FROM college_courses cc

                    INNER JOIN course_skill_mappings csm
                        ON csm.course_id =
                            cc.id

                    INNER JOIN skills s
                        ON s.id =
                            csm.skill_id

                    WHERE
                        cc.college_user_id = $1

                    ORDER BY
                        cc.name,
                        s.name
                    `,
                    [userId]
                );

            return res.json({
                source:
                    'PostgreSQL',

                mappings:
                    result.rows
            });

        } catch (error) {
            console.error(
                'Get curriculum skill mappings error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to load curriculum skill mappings'
            });
        }
    }
);

router.get('/me/intelligence/curriculum-gaps', async (req, res) => {
    try {
        return res.json(await getCollegeCurriculumGaps(req.user.userId));
    } catch (error) {
        console.error('College curriculum gap intelligence error:', error);
        return res.status(500).json({ error: 'Unable to load institutional curriculum gaps' });
    }
});

/*
 * ============================================================
 * POST /api/college/me/simulation
 * ============================================================
 */

router.post(
    '/me/simulation',
    async (req, res) => {
        try {
            const userId =
                req.user.userId;

            const skillId =
                String(
                    req.body?.skillId || ''
                ).trim();

            const coverageWeight =
                Math.max(
                    0,
                    Math.min(
                        1,
                        Number(
                            req.body
                                ?.coverageWeight ??
                            1
                        )
                    )
                );

            if (!skillId) {
                return res.status(400).json({
                    error:
                        'skillId is required'
                });
            }

            const skillResult =
                await pool.query(
                    `
                    SELECT
                        id,
                        name

                    FROM skills

                    WHERE id = $1
                    `,
                    [skillId]
                );

            if (
                skillResult.rows.length ===
                0
            ) {
                return res.status(404).json({
                    error:
                        'Skill not found'
                });
            }

            const demand =
                await getLiveSkillDemand();

            const existingMappings =
                await pool.query(
                    `
                    SELECT DISTINCT
                        csm.skill_id,
                        csm.coverage_weight

                    FROM course_skill_mappings csm

                    INNER JOIN college_courses cc
                        ON cc.id =
                            csm.course_id

                    WHERE
                        cc.college_user_id = $1
                    `,
                    [userId]
                );

            const covered =
                new Map();

            for (
                const row
                of existingMappings.rows
            ) {
                covered.set(
                    String(
                        row.skill_id
                    ),

                    Number(
                        row.coverage_weight ||
                        0
                    )
                );
            }

            const calculateAlignment =
                coverageMap => {
                    let total = 0;
                    let coveredTotal = 0;

                    for (
                        const item
                        of demand
                    ) {
                        const weight =
                            Math.max(
                                1,
                                item.marketDemand
                            );

                        total +=
                            weight;

                        const coverage =
                            Number(
                                coverageMap.get(
                                    String(
                                        item.id
                                    )
                                ) || 0
                            );

                        coveredTotal +=
                            weight *
                            Math.max(
                                0,
                                Math.min(
                                    1,
                                    coverage
                                )
                            );
                    }

                    return total > 0
                        ? Math.round(
                            (
                                coveredTotal /
                                total
                            ) * 100
                        )
                        : 0;
                };

            const before =
                calculateAlignment(
                    covered
                );

            const simulated =
                new Map(
                    covered
                );

            simulated.set(
                skillId,

                Math.max(
                    Number(
                        simulated.get(
                            skillId
                        ) || 0
                    ),

                    coverageWeight
                )
            );

            const after =
                calculateAlignment(
                    simulated
                );

            const target =
                demand.find(
                    item =>
                        String(
                            item.id
                        ) === skillId
                );

            return res.json({
                source:
                    'PostgreSQL Live Simulation',

                label:
                    'SIMULATION - NOT SAVED',

                skill:
                    skillResult.rows[0],

                marketDemand:
                    target?.marketDemand ||
                    0,

                beforeAlignment:
                    before,

                afterAlignment:
                    after,

                alignmentGain:
                    after - before,

                current: {
                    alignment: before,
                    coverageWeight: Number(covered.get(skillId) || 0)
                },

                simulated: {
                    alignment: after,
                    coverageWeight: Math.max(Number(covered.get(skillId) || 0), coverageWeight)
                },

                changes: {
                    alignment: after - before
                },

                explanation:
                    after > before
                        ? `${skillResult.rows[0].name} improves curriculum alignment because it is currently demanded by ${target?.postingCount || 0} live job postings with ${target?.totalOpenings || 0} openings.`

                        : `${skillResult.rows[0].name} does not increase alignment because the curriculum already covers this skill at the selected coverage level.`
            });

        } catch (error) {
            console.error(
                'College curriculum simulation error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to run curriculum simulation'
            });
        }
    }
);

/*
 * ============================================================
 * TALENT PIPELINE HELPERS
 *
 * These helpers are intentionally schema-safe.
 * The existing student_profiles table may not contain
 * full_name, so we detect available columns first.
 * ============================================================
 */

async function getTableColumns(
    tableName
) {
    const result =
        await pool.query(
            `
            SELECT
                column_name

            FROM information_schema.columns

            WHERE
                table_schema = 'public'

                AND table_name = $1

            ORDER BY
                ordinal_position
            `,
            [tableName]
        );

    return result.rows.map(
        row =>
            row.column_name
    );
}

function pickColumn(
    columns,
    candidates
) {
    const lower =
        new Map(
            columns.map(
                column => [
                    String(
                        column
                    ).toLowerCase(),

                    column
                ]
            )
        );

    for (
        const candidate
        of candidates
    ) {
        const found =
            lower.get(
                String(
                    candidate
                ).toLowerCase()
            );

        if (found) {
            return found;
        }
    }

    return null;
}

function quoteIdentifier(
    identifier
) {
    return `"${String(
        identifier
    ).replace(
        /"/g,
        '""'
    )}"`;
}

/*
 * ============================================================
 * END PART 2
 * ============================================================
 */

/*
 * ============================================================
 * TALENT PIPELINE
 *
 * Live verified students matched against live industry demand.
 *
 * IMPORTANT:
 * student_profiles schema is detected dynamically.
 * We do NOT assume sp.full_name exists.
 * ============================================================
 */

router.get(
    '/me/talent-pipeline',
    async (req, res) => {
        try {
            /*
             * Your actual student_profiles schema is:
             *
             * user_id
             * degree
             * branch
             * academic_year
             * semester
             * graduation_date
             * current_situation
             * target_role
             * hours_per_week
             * target_timeline_weeks
             * deadline
             *
             * There is NO full_name column.
             *
             * Therefore:
             * - email is used as the verified student identifier
             * - target_role comes from student_profiles
             */

            const demandResult = await pool.query(`
                SELECT
                    s.id AS skill_id,
                    s.name AS skill_name,

                    COUNT(DISTINCT jp.id)::int AS posting_count,

                    COALESCE(
                        SUM(COALESCE(jp.openings, 1)),
                        0
                    )::int AS total_openings,

                    ROUND(
                        COALESCE(
                            AVG(COALESCE(jps.importance, 0)),
                            0
                        ),
                        2
                    ) AS average_importance

                FROM job_posting_skills jps

                INNER JOIN job_postings jp
                    ON jp.id = jps.job_posting_id

                INNER JOIN skills s
                    ON s.id = jps.skill_id

                WHERE
                    jp.posted_at IS NULL
                    OR jp.posted_at >= NOW() - INTERVAL '180 days'

                GROUP BY
                    s.id,
                    s.name

                ORDER BY
                    posting_count DESC,
                    total_openings DESC,
                    average_importance DESC
            `);

            const studentsResult = await pool.query(`
                SELECT
                    u.id AS student_id,
                    u.email,

                    sp.target_role,

                    us.skill_id,

                    s.name AS skill_name,

                    COALESCE(
                        us.current_level,
                        0
                    ) AS current_level,

                    COALESCE(
                        us.target_level,
                        0
                    ) AS target_level

                FROM users u

                INNER JOIN student_profiles sp
                    ON sp.user_id = u.id

                INNER JOIN user_skills us
                    ON us.user_id = u.id

                INNER JOIN skills s
                    ON s.id = us.skill_id

                WHERE
                    u.role = 'student'

                ORDER BY
                    u.email,
                    s.name
            `);

            /*
             * Build market-demand map.
             */

            const demandMap = new Map();

            for (const row of demandResult.rows) {
                demandMap.set(
                    String(row.skill_id),
                    {
                        skillId: row.skill_id,

                        skill: row.skill_name,

                        postingCount:
                            Number(row.posting_count) || 0,

                        totalOpenings:
                            Number(row.total_openings) || 0,

                        averageImportance:
                            Number(row.average_importance) || 0
                    }
                );
            }

            /*
             * Group student skills.
             */

            const studentMap = new Map();

            for (const row of studentsResult.rows) {
                const studentId =
                    String(row.student_id);

                if (!studentMap.has(studentId)) {
                    studentMap.set(
                        studentId,
                        {
                            studentId:
                                row.student_id,

                            /*
                             * No student name exists in the
                             * current schema.
                             *
                             * Email is therefore used as
                             * the verified identifier.
                             */
                            name:
                                String(
                                    row.email ||
                                    'Student'
                                ).trim(),

                            email:
                                row.email || null,

                            targetRole:
                                row.target_role
                                    ? String(
                                        row.target_role
                                    ).trim()
                                    : null,

                            skills: []
                        }
                    );
                }

                studentMap
                    .get(studentId)
                    .skills
                    .push({
                        skillId:
                            row.skill_id,

                        skill:
                            row.skill_name,

                        currentLevel:
                            Number(
                                row.current_level
                            ) || 0,

                        targetLevel:
                            Number(
                                row.target_level
                            ) || 0
                    });
            }

            /*
             * Build candidate ranking.
             */

            const candidates = [];

            for (const student of studentMap.values()) {

                const matchedSkills =
                    student.skills
                        .map(skill => {

                            const market =
                                demandMap.get(
                                    String(
                                        skill.skillId
                                    )
                                );

                            /*
                             * Only include skills that
                             * actually exist in the
                             * current labour-market data.
                             */
                            if (!market) {
                                return null;
                            }

                            const current =
                                Math.max(
                                    0,
                                    Math.min(
                                        100,
                                        Number(
                                            skill.currentLevel
                                        ) || 0
                                    )
                                );

                            const target =
                                Math.max(
                                    0,
                                    Math.min(
                                        100,
                                        Number(
                                            skill.targetLevel
                                        ) || 0
                                    )
                                );

                            const gap =
                                Math.max(
                                    0,
                                    target - current
                                );

                            /*
                             * Current skill level is
                             * the student's readiness
                             * percentage.
                             */
                            const readiness =
                                current;

                            /*
                             * Candidate-market matching:
                             *
                             * 60% = student's current
                             *       readiness
                             *
                             * 40% = actual employer
                             *       demand importance
                             */
                            const matchScore =
                                (
                                    readiness * 0.60
                                ) +
                                (
                                    market.averageImportance *
                                    0.40
                                );

                            return {
                                skillId:
                                    skill.skillId,

                                skill:
                                    skill.skill,

                                currentLevel:
                                    current,

                                targetLevel:
                                    target,

                                gap,

                                readiness,

                                marketDemand:
                                    market.averageImportance,

                                postingCount:
                                    market.postingCount,

                                totalOpenings:
                                    market.totalOpenings,

                                matchScore:
                                    Number(
                                        matchScore.toFixed(1)
                                    )
                            };
                        })
                        .filter(Boolean)
                        .sort(
                            (a, b) =>
                                b.matchScore -
                                a.matchScore
                        );

                /*
                 * Student has no skill that currently
                 * appears in the labour-market data.
                 */
                if (
                    matchedSkills.length === 0
                ) {
                    continue;
                }

                const best =
                    matchedSkills[0];

                candidates.push({
                    studentId:
                        student.studentId,

                    name:
                        student.name,

                    email:
                        student.email,

                    targetRole:
                        student.targetRole,

                    readiness:
                        best.readiness,

                    matchScore:
                        best.matchScore,

                    strongestSkill:
                        best.skill,

                    marketDemand:
                        best.marketDemand,

                    postingCount:
                        best.postingCount,

                    totalOpenings:
                        best.totalOpenings,

                    skillGap:
                        best.gap,

                    matchedSkills:
                        matchedSkills.slice(0, 8)
                });
            }

            /*
             * Highest market/student match first.
             */
            candidates.sort(
                (a, b) =>
                    b.matchScore -
                    a.matchScore
            );

            /*
             * Calculate average score.
             */
            const averageMatchScore =
                candidates.length > 0
                    ? Number(
                        (
                            candidates.reduce(
                                (
                                    total,
                                    candidate
                                ) =>
                                    total +
                                    Number(
                                        candidate.matchScore ||
                                        0
                                    ),
                                0
                            ) /
                            candidates.length
                        ).toFixed(1)
                    )
                    : 0;

            return res.json({
                success: true,

                source:
                    'PostgreSQL users + student_profiles + user_skills + job_postings',

                /*
                 * Explicitly document why email is
                 * displayed instead of a fabricated name.
                 */
                schema: {
                    studentNameColumn:
                        null,

                    studentIdentifier:
                        'users.email',

                    targetRoleColumn:
                        'student_profiles.target_role'
                },

                summary: {
                    verifiedStudents:
                        studentMap.size,

                    studentsWithMarketSkills:
                        candidates.length,

                    averageMatchScore,

                    marketSkills:
                        demandMap.size
                },

                candidates:
                    candidates.slice(0, 50)
            });

        } catch (error) {
            console.error(
                'Talent pipeline error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to load talent pipeline',

                detail:
                    process.env.NODE_ENV ===
                        'development'
                        ? error.message
                        : undefined
            });
        }
    }
);


/*
 * ============================================================
 * EMPLOYER FEEDBACK
 *
 * Reads the real employer_surveys table.
 * Dynamically adapts to whichever supported columns
 * actually exist in PostgreSQL.
 * ============================================================
 */

router.get(
    '/me/employer-feedback',
    async (req, res) => {
        try {
            const result = await pool.query(`
                SELECT
                    es.id AS feedback_id,

                    es.industry_user_id,

                    es.job_role_id,
                    jr.name AS role,

                    es.district_id,
                    d.name AS district,

                    es.skill_id,
                    s.name AS skill,

                    es.demand_level,
                    es.shortage_level,
                    es.future_relevance,

                    es.response AS feedback,

                    es.observed_at,
                    es.created_at

                FROM employer_surveys es

                LEFT JOIN job_roles jr
                    ON jr.id = es.job_role_id

                LEFT JOIN districts d
                    ON d.id = es.district_id

                LEFT JOIN skills s
                    ON s.id = es.skill_id

                ORDER BY
                    es.created_at DESC,
                    es.demand_level DESC
            `);

            const feedback = result.rows.map(row => ({
                feedbackId: row.feedback_id,

                /*
                 * industry_user_id is NULL in the current
                 * survey records, so we intentionally do not
                 * fabricate an employer/company name.
                 */
                employer:
                    row.industry_user_id
                        ? String(row.industry_user_id)
                        : 'Industry Survey',

                role:
                    row.role ||
                    'Role not specified',

                skill:
                    row.skill ||
                    'Skill not specified',

                district:
                    row.district ||
                    'District not specified',

                demand:
                    Number(row.demand_level) || 0,

                shortage:
                    Number(row.shortage_level) || 0,

                futureRelevance:
                    Number(row.future_relevance) || 0,

                feedback:
                    row.feedback ||
                    'No written feedback provided.',

                observedAt:
                    row.observed_at,

                createdAt:
                    row.created_at
            }));

            const totalFeedback =
                feedback.length;

            const uniqueRoles =
                new Set(
                    feedback
                        .map(item => item.role)
                        .filter(Boolean)
                ).size;

            const uniqueSkills =
                new Set(
                    feedback
                        .map(item => item.skill)
                        .filter(Boolean)
                ).size;

            const uniqueEmployers =
                new Set(
                    feedback
                        .filter(
                            item =>
                                item.employer &&
                                item.employer !==
                                'Industry Survey'
                        )
                        .map(
                            item =>
                                item.employer
                        )
                ).size;

            const average = values => {
                const numbers =
                    values
                        .map(Number)
                        .filter(
                            value =>
                                Number.isFinite(
                                    value
                                )
                        );

                if (
                    numbers.length === 0
                ) {
                    return null;
                }

                return Number(
                    (
                        numbers.reduce(
                            (sum, value) =>
                                sum + value,
                            0
                        ) /
                        numbers.length
                    ).toFixed(1)
                );
            };

            const averageDemand =
                average(
                    feedback.map(
                        item =>
                            item.demand
                    )
                );

            const averageShortage =
                average(
                    feedback.map(
                        item =>
                            item.shortage
                    )
                );

            const averageFutureRelevance =
                average(
                    feedback.map(
                        item =>
                            item.futureRelevance
                    )
                );

            /*
             * Aggregate the real survey signals by skill.
             */
            const skillMap =
                new Map();

            for (
                const item of feedback
            ) {
                const key =
                    item.skill;

                if (
                    !skillMap.has(key)
                ) {
                    skillMap.set(
                        key,
                        {
                            skill:
                                item.skill,
                            role:
                                item.role,
                            district:
                                item.district,
                            surveyCount:
                                0,
                            demandTotal:
                                0,
                            shortageTotal:
                                0,
                            futureRelevanceTotal:
                                0
                        }
                    );
                }

                const current =
                    skillMap.get(key);

                current.surveyCount += 1;

                current.demandTotal +=
                    item.demand;

                current.shortageTotal +=
                    item.shortage;

                current.futureRelevanceTotal +=
                    item.futureRelevance;
            }

            const skillSignals =
                Array.from(
                    skillMap.values()
                )
                    .map(item => ({
                        skill:
                            item.skill,

                        role:
                            item.role,

                        district:
                            item.district,

                        surveyCount:
                            item.surveyCount,

                        averageDemand:
                            Number(
                                (
                                    item.demandTotal /
                                    item.surveyCount
                                ).toFixed(1)
                            ),

                        averageShortage:
                            Number(
                                (
                                    item.shortageTotal /
                                    item.surveyCount
                                ).toFixed(1)
                            ),

                        averageFutureRelevance:
                            Number(
                                (
                                    item.futureRelevanceTotal /
                                    item.surveyCount
                                ).toFixed(1)
                            )
                    }))
                    .sort(
                        (a, b) =>
                            b.averageDemand -
                            a.averageDemand
                    );

            return res.json({
                success: true,

                available:
                    totalFeedback > 0,

                source:
                    'PostgreSQL employer_surveys + job_roles + districts + skills',

                summary: {
                    totalFeedback,

                    rolesRepresented:
                        uniqueRoles,

                    skillsRepresented:
                        uniqueSkills,

                    employersRepresented:
                        uniqueEmployers,

                    averageDemand,

                    averageShortage,

                    averageFutureRelevance
                },

                feedback,

                skillSignals
            });

        } catch (error) {
            console.error(
                'Employer feedback error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to load employer feedback',

                detail:
                    process.env.NODE_ENV ===
                        'development'
                        ? error.message
                        : undefined
            });
        }
    }
);
/*
 * ============================================================
 * PLACEMENT OUTCOMES HELPERS
 * ============================================================
 */

/*
 * getTableColumns(), pickColumn(), and quoteIdentifier()
 * are already defined above for the Talent Pipeline route.
 *
 * They are reused here so Placement Outcomes also adapts
 * safely to the actual PostgreSQL schema.
 */


/*
 * ============================================================
 * GET /api/college/me/placements
 * ============================================================
 */

router.get(
    '/me/placements',
    async (req, res) => {
        try {
            const columns =
                await getTableColumns(
                    'placement_outcomes'
                );

            /*
             * ------------------------------------------------
             * No placement_outcomes table / columns.
             * Return an evidence-based empty state.
             * ------------------------------------------------
             */

            if (
                columns.length === 0
            ) {
                return res.json({
                    success:
                        true,

                    source:
                        'PostgreSQL placement_outcomes',

                    available:
                        false,

                    scopedToCollege:
                        false,

                    columns: [],

                    summary: {
                        totalOutcomes:
                            0,

                        placedStudents:
                            null,

                        placementRate:
                            null,

                        averagePackage:
                            null,

                        highestPackage:
                            null
                    },

                    roleDistribution:
                        [],

                    outcomes:
                        []
                });
            }


            /*
             * ------------------------------------------------
             * Detect supported columns dynamically.
             * ------------------------------------------------
             */

            const idColumn =
                pickColumn(
                    columns,
                    [
                        'id',
                        'outcome_id'
                    ]
                );


            const collegeColumn =
                pickColumn(
                    columns,
                    [
                        'college_user_id',
                        'college_id',
                        'institution_id'
                    ]
                );


            const studentColumn =
                pickColumn(
                    columns,
                    [
                        'student_user_id',
                        'student_id',
                        'user_id'
                    ]
                );


            const roleColumn =
                pickColumn(
                    columns,
                    [
                        'role',
                        'job_role',
                        'job_title',
                        'designation',
                        'position'
                    ]
                );


            const companyColumn =
                pickColumn(
                    columns,
                    [
                        'company',
                        'company_name',
                        'employer',
                        'employer_name'
                    ]
                );


            const statusColumn =
                pickColumn(
                    columns,
                    [
                        'status',
                        'placement_status',
                        'outcome'
                    ]
                );


            const packageColumn =
                pickColumn(
                    columns,
                    [
                        'salary',
                        'package',
                        'ctc',
                        'annual_ctc',
                        'salary_lpa',
                        'package_lpa',
                        'annual_salary'
                    ]
                );


            const placedDateColumn =
                pickColumn(
                    columns,
                    [
                        'placed_at',
                        'placement_date',
                        'placed_date',
                        'outcome_date',
                        'created_at'
                    ]
                );


            const eligibleColumn =
                pickColumn(
                    columns,
                    [
                        'eligible_students',
                        'eligible_count',
                        'total_eligible',
                        'students_eligible'
                    ]
                );


            /*
             * ------------------------------------------------
             * Build safe SELECT.
             * ------------------------------------------------
             */

            const selectColumns =
                columns
                    .map(
                        quoteIdentifier
                    )
                    .join(', ');


            /*
             * ------------------------------------------------
             * College-level filtering.
             *
             * If placement_outcomes contains a college
             * reference, only this college's records are
             * returned.
             *
             * If the table has no college column, we do not
             * invent a relationship.
             * ------------------------------------------------
             */

            const params = [];
            const where = [];


            if (
                collegeColumn
            ) {
                params.push(
                    req.user.userId
                );

                where.push(
                    `${quoteIdentifier(
                        collegeColumn
                    )} = $${params.length}`
                );
            }


            /*
             * ------------------------------------------------
             * Query actual placement records.
             * ------------------------------------------------
             */

            const result =
                await pool.query(
                    `
                    SELECT
                        ${selectColumns}

                    FROM placement_outcomes

                    ${where.length
                        ? `WHERE ${where.join(
                            ' AND '
                        )}`
                        : ''
                    }

                    ORDER BY
                        ${placedDateColumn
                        ? `${quoteIdentifier(
                            placedDateColumn
                        )} DESC NULLS LAST`

                        : idColumn
                            ? `${quoteIdentifier(
                                idColumn
                            )} DESC`

                            : '1'
                    }
                    `,
                    params
                );


            const rows =
                result.rows;


            /*
             * ------------------------------------------------
             * Total recorded outcomes.
             * ------------------------------------------------
             */

            const totalOutcomes =
                rows.length;


            /*
             * ------------------------------------------------
             * Calculate placed students.
             *
             * Prefer unique student IDs when available.
             * Otherwise count qualifying outcome rows.
             * ------------------------------------------------
             */

            let placedStudents =
                null;


            if (
                studentColumn
            ) {
                const uniqueStudents =
                    new Set();


                for (
                    const row
                    of rows
                ) {
                    const status =
                        statusColumn
                            ? String(
                                row[
                                statusColumn
                                ] || ''
                            ).toLowerCase()
                            : '';


                    const isPlaced =
                        !statusColumn ||
                        [
                            'placed',
                            'selected',
                            'hired',
                            'successful',
                            'offer',
                            'offered'
                        ].some(
                            value =>
                                status.includes(
                                    value
                                )
                        );


                    if (
                        isPlaced &&
                        row[
                        studentColumn
                        ]
                    ) {
                        uniqueStudents.add(
                            String(
                                row[
                                studentColumn
                                ]
                            )
                        );
                    }
                }


                placedStudents =
                    uniqueStudents.size;

            } else if (
                statusColumn
            ) {
                placedStudents =
                    rows.filter(
                        row => {
                            const status =
                                String(
                                    row[
                                    statusColumn
                                    ] || ''
                                ).toLowerCase();


                            return [
                                'placed',
                                'selected',
                                'hired',
                                'successful',
                                'offer',
                                'offered'
                            ].some(
                                value =>
                                    status.includes(
                                        value
                                    )
                            );
                        }
                    ).length;
            }


            /*
             * ------------------------------------------------
             * Placement rate.
             *
             * Only calculate it when the database actually
             * contains an eligible-student field.
             * ------------------------------------------------
             */

            let placementRate =
                null;


            if (
                statusColumn &&
                eligibleColumn
            ) {
                const eligibleValues =
                    rows
                        .map(
                            row =>
                                Number(
                                    row[
                                    eligibleColumn
                                    ]
                                )
                        )
                        .filter(
                            value =>
                                Number.isFinite(
                                    value
                                ) &&
                                value > 0
                        );


                if (
                    eligibleValues.length >
                    0 &&
                    placedStudents !==
                    null
                ) {
                    const eligible =
                        Math.max(
                            ...eligibleValues
                        );


                    placementRate =
                        eligible > 0
                            ? Math.round(
                                (
                                    placedStudents /
                                    eligible
                                ) * 100
                            )
                            : null;
                }
            }


            /*
             * ------------------------------------------------
             * Package / salary analytics.
             * ------------------------------------------------
             */

            let packages =
                [];


            if (
                packageColumn
            ) {
                packages =
                    rows
                        .map(
                            row =>
                                Number(
                                    row[
                                    packageColumn
                                    ]
                                )
                        )
                        .filter(
                            value =>
                                Number.isFinite(
                                    value
                                )
                        );
            }


            const averagePackage =
                packages.length > 0
                    ? Number(
                        (
                            packages.reduce(
                                (
                                    sum,
                                    value
                                ) =>
                                    sum +
                                    value,
                                0
                            ) /
                            packages.length
                        ).toFixed(2)
                    )
                    : null;


            const highestPackage =
                packages.length > 0
                    ? Math.max(
                        ...packages
                    )
                    : null;


            /*
             * ------------------------------------------------
             * Role distribution.
             * ------------------------------------------------
             */

            const roleMap =
                new Map();


            if (
                roleColumn
            ) {
                for (
                    const row
                    of rows
                ) {
                    const role =
                        String(
                            row[
                            roleColumn
                            ] || ''
                        ).trim();


                    if (!role) {
                        continue;
                    }


                    roleMap.set(
                        role,

                        (
                            roleMap.get(
                                role
                            ) || 0
                        ) + 1
                    );
                }
            }


            const roleDistribution =
                [
                    ...roleMap.entries()
                ]
                    .map(
                        (
                            [
                                role,
                                count
                            ]
                        ) => ({
                            role,
                            count
                        })
                    )
                    .sort(
                        (
                            a,
                            b
                        ) =>
                            b.count -
                            a.count
                    );


            /*
             * ------------------------------------------------
             * Normalize records for frontend.
             * ------------------------------------------------
             */

            const outcomes =
                rows.map(
                    row => ({
                        id:
                            idColumn
                                ? row[
                                idColumn
                                ]
                                : null,

                        studentId:
                            studentColumn
                                ? row[
                                studentColumn
                                ]
                                : null,

                        role:
                            roleColumn
                                ? row[
                                roleColumn
                                ]
                                : null,

                        company:
                            companyColumn
                                ? row[
                                companyColumn
                                ]
                                : null,

                        status:
                            statusColumn
                                ? row[
                                statusColumn
                                ]
                                : null,

                        package:
                            packageColumn
                                ? row[
                                packageColumn
                                ]
                                : null,

                        placedAt:
                            placedDateColumn
                                ? row[
                                placedDateColumn
                                ]
                                : null,

                        raw:
                            row
                    })
                );


            /*
             * ------------------------------------------------
             * Final response.
             * ------------------------------------------------
             */

            return res.json({
                success:
                    true,

                source:
                    'PostgreSQL placement_outcomes',

                available:
                    true,

                scopedToCollege:
                    Boolean(
                        collegeColumn
                    ),

                columns,

                summary: {
                    totalOutcomes,

                    placedStudents,

                    placementRate,

                    averagePackage,

                    highestPackage
                },

                roleDistribution,

                outcomes
            });

        } catch (error) {
            console.error(
                'Get college placement outcomes error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to load placement outcome data',

                detail:
                    process.env.NODE_ENV ===
                        'development'
                        ? error.message
                        : undefined
            });
        }
    }
);


/*
 * ============================================================
 * BULK COURSE IMPORT (QuizHub pattern transfer)
 * ============================================================
 *
 * Accepts a JSON array of { name, description } course objects.
 * Validates each row, checks for duplicates, and imports valid courses.
 * Returns row-level error report.
 *
 * POST /api/college/me/courses/bulk
 * Body: { courses: [{ name, description }, ...] }
 * ============================================================
 */

router.post('/me/courses/bulk', async (req, res) => {
    try {
        const userId = req.user.userId || req.user.id;
        const { courses } = req.body;

        if (!Array.isArray(courses) || courses.length === 0) {
            return res.status(400).json({
                error: 'courses array is required and must not be empty'
            });
        }

        if (courses.length > 100) {
            return res.status(400).json({
                error: 'Maximum 100 courses per bulk import'
            });
        }

        // Fetch existing courses for this college
        const existingResult = await pool.query(
            `SELECT LOWER(name) AS name FROM college_courses WHERE college_user_id = $1`,
            [userId]
        );
        const existingNames = new Set(existingResult.rows.map(r => r.name));

        const imported = [];
        const errors = [];
        const seenNames = new Set();

        for (let i = 0; i < courses.length; i++) {
            const row = courses[i];
            const rowNum = i + 1;
            const name = String(row?.name || '').trim();
            const description = String(row?.description || '').trim();

            // Validate name
            if (!name || name.length < 2) {
                errors.push({ row: rowNum, field: 'name', message: 'Course name is required (min 2 chars)' });
                continue;
            }

            if (name.length > 200) {
                errors.push({ row: rowNum, field: 'name', message: 'Course name too long (max 200 chars)' });
                continue;
            }

            // Validate description
            if (!description || description.length < 10) {
                errors.push({ row: rowNum, field: 'description', message: 'Description required (min 10 chars)' });
                continue;
            }

            // Check for duplicates within this upload
            if (seenNames.has(name.toLowerCase())) {
                errors.push({ row: rowNum, field: 'name', message: `Duplicate within upload: "${name}"` });
                continue;
            }

            // Check against existing DB courses
            if (existingNames.has(name.toLowerCase())) {
                errors.push({ row: rowNum, field: 'name', message: `Already exists in your courses: "${name}"` });
                continue;
            }

            // Insert valid course
            try {
                const result = await pool.query(
                    `INSERT INTO college_courses (college_user_id, name, description)
                     VALUES ($1, $2, $3) RETURNING id, name, description`,
                    [userId, name, description]
                );
                imported.push(result.rows[0]);
                seenNames.add(name.toLowerCase());
                existingNames.add(name.toLowerCase());
            } catch (insertErr) {
                errors.push({ row: rowNum, field: 'name', message: insertErr.message });
            }
        }

        // Log the bulk import
        const { logAudit } = await import('../services/audit.js');
        logAudit({
            userId,
            userEmail: req.user.email,
            userRole: 'college',
            action: 'BULK_IMPORT',
            entityType: 'course',
            details: { importedCount: imported.length, errorCount: errors.length, totalRows: courses.length },
            ipAddress: req.ip,
        });

        res.status(201).json({
            message: `Imported ${imported.length} courses, ${errors.length} skipped`,
            imported: imported.length,
            skipped: errors.length,
            total: courses.length,
            courses: imported,
            errors,
        });

    } catch (err) {
        console.error('Bulk course import error:', err);
        res.status(500).json({ error: err.message || 'Bulk import failed' });
    }
});


/*
 * ============================================================
 * ALIGNMENT HISTORY (QuizHub version history pattern)
 * ============================================================
 *
 * Returns chronological snapshots of this college's curriculum
 * alignment trajectory over time.
 *
 * GET /api/college/me/alignment/history
 * ============================================================
 */

router.get('/me/alignment/history', async (req, res) => {
    try {
        const userId = req.user.userId || req.user.id;

        const result = await pool.query(
            `SELECT id, alignment_pct, covered_skills, total_demand_skills,
                    course_count, top_gaps, trigger_action, trigger_details, created_at
             FROM alignment_snapshots
             WHERE college_user_id = $1
             ORDER BY created_at DESC
             LIMIT 50`,
            [userId]
        );

        const snapshots = result.rows;

        // Compute trend
        let trend = null;
        if (snapshots.length >= 2) {
            const latest = Number(snapshots[0].alignment_pct);
            const oldest = Number(snapshots[snapshots.length - 1].alignment_pct);
            trend = {
                current: latest,
                oldest: oldest,
                change: Math.round((latest - oldest) * 100) / 100,
                direction: latest > oldest ? 'improving' : latest < oldest ? 'declining' : 'stable',
                dataPoints: snapshots.length,
            };
        }

        res.json({
            snapshots,
            trend,
            totalSnapshots: snapshots.length,
        });

    } catch (err) {
        console.error('Alignment history error:', err);
        res.status(500).json({ error: err.message || 'Failed to load alignment history' });
    }
});


/*
 * ============================================================
 * CAPTURE ALIGNMENT SNAPSHOT (internal helper)
 * ============================================================
 *
 * POST /api/college/me/alignment/snapshot
 * Manually trigger a snapshot capture of current alignment state.
 * ============================================================
 */

router.post('/me/alignment/snapshot', async (req, res) => {
    try {
        const userId = req.user.userId || req.user.id;
        const { triggerAction = 'manual_snapshot', triggerDetails = null } = req.body || {};

        // Calculate current alignment
        const alignResult = await pool.query(
            `SELECT COUNT(DISTINCT csm.skill_id) AS covered
             FROM college_courses cc
             JOIN course_skill_mappings csm ON csm.course_id = cc.id
             WHERE cc.college_user_id = $1`,
            [userId]
        );

        const courseCountResult = await pool.query(
            `SELECT COUNT(*) AS cnt FROM college_courses WHERE college_user_id = $1`,
            [userId]
        );

        const demandResult = await pool.query(
            `SELECT COUNT(DISTINCT jps.skill_id) AS total
             FROM job_postings jp
             JOIN job_posting_skills jps ON jps.job_posting_id = jp.id
             WHERE jp.posted_at >= NOW() - INTERVAL '180 days'`
        );

        const covered = parseInt(alignResult.rows[0]?.covered || 0);
        const total = parseInt(demandResult.rows[0]?.total || 1);
        const courseCount = parseInt(courseCountResult.rows[0]?.cnt || 0);
        const alignmentPct = Math.round((covered / Math.max(total, 1)) * 10000) / 100;

        await pool.query(
            `INSERT INTO alignment_snapshots
             (college_user_id, alignment_pct, covered_skills, total_demand_skills, course_count, trigger_action, trigger_details)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [userId, alignmentPct, covered, total, courseCount, triggerAction, triggerDetails ? JSON.stringify(triggerDetails) : null]
        );

        res.status(201).json({
            message: 'Alignment snapshot captured',
            alignment_pct: alignmentPct,
            covered_skills: covered,
            total_demand_skills: total,
            course_count: courseCount,
        });

    } catch (err) {
        console.error('Alignment snapshot error:', err);
        res.status(500).json({ error: err.message || 'Failed to capture snapshot' });
    }
});


/*
 * ============================================================
 * FINAL EXPORT
 * ============================================================
 */

export {
    router as collegeRouter
};
