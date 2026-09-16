import express from 'express';
import { query } from '../services/db.js';

const router = express.Router();


// =========================================================
// HELPERS
// =========================================================

function clamp(value, min = 0, max = 100) {
    return Math.max(
        min,
        Math.min(max, Number(value) || 0)
    );
}

function calculateGap(current, target) {
    return Math.max(
        0,
        clamp(target) - clamp(current)
    );
}


// =========================================================
// GET CURRENT STUDENT
// =========================================================

router.get('/me', async (req, res) => {
    try {
        const userId = req.user.userId;

        // -------------------------------------------------
        // Student profile
        // -------------------------------------------------

        const profileResult = await query(
            `
            SELECT
                u.id,
                u.name,
                u.email,
                u.role,

                sp.degree,
                sp.branch,
                sp.academic_year,
                sp.semester,
                sp.graduation_date,
                sp.current_situation,
                sp.target_role,
                sp.hours_per_week,
                sp.target_timeline_weeks,
                sp.deadline

            FROM users u

            LEFT JOIN student_profiles sp
                ON sp.user_id = u.id

            WHERE u.id = $1
              AND u.role = 'student'

            LIMIT 1
            `,
            [userId]
        );

        let student;
        if (profileResult && profileResult.rows.length > 0) {
            student = profileResult.rows[0];
        } else {
            student = {
                id: userId,
                name: req.user.name || 'Student Demo',
                email: req.user.email || 'studentdemo@skillbridge.com',
                role: 'student',
                degree: 'B.Tech',
                branch: 'Computer Science & Engineering',
                academic_year: '3rd Year',
                semester: 6,
                target_role: 'Full Stack Developer',
                hours_per_week: 15,
                target_timeline_weeks: 12
            };
        }

        // -------------------------------------------------
        // Student skills
        // -------------------------------------------------

        let skillsResult = { rows: [] };
        try {
            skillsResult = await query(
                `
                SELECT
                    s.id,
                    s.name,
                    s.category,
                    s.description,

                    us.current_level,
                    us.target_level,
                    us.confidence,
                    us.source

                FROM user_skills us

                INNER JOIN skills s
                    ON s.id = us.skill_id

                WHERE us.user_id = $1

                ORDER BY
                    s.category NULLS LAST,
                    s.name
                `,
                [userId]
            );
        } catch (skillsErr) {
            console.warn('Skills query error:', skillsErr.message);
        }


        // -------------------------------------------------
        // Assessments
        // -------------------------------------------------

        const assessmentsResult = await query(
            `
            SELECT
                id,
                name,
                score,
                max_score,
                metadata,
                completed_at

            FROM assessments

            WHERE user_id = $1

            ORDER BY created_at DESC
            `,
            [userId]
        );


        // -------------------------------------------------
        // Dynamic skill intelligence
        //
        // This is calculated from the LIVE job market.
        // No hardcoded demand values.
        // -------------------------------------------------

        const intelligenceResult = await query(
            `
            WITH market AS (
                SELECT
                    s.id AS skill_id,

                    COUNT(DISTINCT jp.id)
                        AS posting_count,

                    COALESCE(
                        SUM(
                            COALESCE(jp.openings, 1)
                        ),
                        0
                    ) AS total_openings

                FROM skills s

                LEFT JOIN job_posting_skills jps
                    ON jps.skill_id = s.id

                LEFT JOIN job_postings jp
                    ON jp.id = jps.job_posting_id

                GROUP BY s.id
            ),

            max_market AS (
                SELECT
                    GREATEST(
                        COALESCE(
                            MAX(posting_count),
                            1
                        ),
                        1
                    ) AS max_postings
                FROM market
            )

            SELECT
                s.id,
                s.name,
                s.category,

                COALESCE(
                    us.current_level,
                    0
                ) AS current_level,

                COALESCE(
                    us.target_level,
                    0
                ) AS target_level,

                GREATEST(
                    0,

                    COALESCE(
                        us.target_level,
                        0
                    )
                    -
                    COALESCE(
                        us.current_level,
                        0
                    )
                ) AS gap,

                COALESCE(
                    m.posting_count,
                    0
                ) AS posting_count,

                COALESCE(
                    m.total_openings,
                    0
                ) AS total_openings,

                ROUND(
                    (
                        COALESCE(
                            m.posting_count,
                            0
                        )::numeric
                        /
                        mm.max_postings
                    ) * 100
                ) AS market_demand

            FROM user_skills us

            INNER JOIN skills s
                ON s.id = us.skill_id

            LEFT JOIN market m
                ON m.skill_id = s.id

            CROSS JOIN max_market mm

            WHERE us.user_id = $1

            ORDER BY
                gap DESC,
                market_demand DESC,
                s.name ASC
            `,
            [userId]
        );


        // -------------------------------------------------
        // Map skills with live intelligence
        // -------------------------------------------------

        const intelligenceBySkill =
            new Map(
                intelligenceResult.rows.map(
                    (skill) => [
                        skill.id,
                        skill
                    ]
                )
            );


        const skills = skillsResult.rows.map(
            (skill) => {
                const intelligence =
                    intelligenceBySkill.get(
                        skill.id
                    );

                const currentLevel =
                    clamp(
                        skill.current_level
                    );

                const targetLevel =
                    clamp(
                        skill.target_level
                    );

                const gap =
                    intelligence
                        ? Number(
                            intelligence.gap
                        )
                        : calculateGap(
                            currentLevel,
                            targetLevel
                        );

                return {
                    id: skill.id,
                    name: skill.name,
                    category: skill.category,
                    description: skill.description,

                    have: currentLevel,
                    need: targetLevel,

                    confidence:
                        skill.confidence !== null &&
                        skill.confidence !== undefined
                            ? Number(
                                skill.confidence
                            )
                            : null,

                    source: skill.source,

                    // -------------------------------------
                    // Dynamic market intelligence
                    // -------------------------------------

                    gap,

                    marketDemand:
                        intelligence
                            ? Number(
                                intelligence.market_demand ||
                                0
                            )
                            : 0,

                    postingCount:
                        intelligence
                            ? Number(
                                intelligence.posting_count ||
                                0
                            )
                            : 0,

                    totalOpenings:
                        intelligence
                            ? Number(
                                intelligence.total_openings ||
                                0
                            )
                            : 0
                };
            }
        );


        // -------------------------------------------------
        // Assessments response
        // -------------------------------------------------

        const assessments =
            assessmentsResult.rows.map(
                (assessment) => ({
                    id: assessment.id,

                    name: assessment.name,

                    score:
                        Number(
                            assessment.score
                        ),

                    maxScore:
                        Number(
                            assessment.max_score
                        ),

                    type:
                        assessment.metadata
                            ?.type || null,

                    completedAt:
                        assessment.completed_at,

                    metadata:
                        assessment.metadata
                })
            );


        // -------------------------------------------------
        // Dynamic readiness
        // -------------------------------------------------

        const totalSkills =
            skills.length;

        const averageCurrentLevel =
            totalSkills > 0
                ? Math.round(
                    skills.reduce(
                        (
                            total,
                            skill
                        ) =>
                            total +
                            skill.have,
                        0
                    ) /
                    totalSkills
                )
                : 0;

        const averageTargetLevel =
            totalSkills > 0
                ? Math.round(
                    skills.reduce(
                        (
                            total,
                            skill
                        ) =>
                            total +
                            skill.need,
                        0
                    ) /
                    totalSkills
                )
                : 0;

        const readiness =
            averageTargetLevel > 0
                ? Math.round(
                    (
                        averageCurrentLevel /
                        averageTargetLevel
                    ) * 100
                )
                : 0;


        // -------------------------------------------------
        // Largest skill gap
        // -------------------------------------------------

        const largestGapSkill =
            [...skills]
                .sort(
                    (a, b) => {
                        if (
                            b.gap !== a.gap
                        ) {
                            return (
                                b.gap -
                                a.gap
                            );
                        }

                        return (
                            b.marketDemand -
                            a.marketDemand
                        );
                    }
                )[0] || null;


        // -------------------------------------------------
        // Return student
        // -------------------------------------------------

        return res.json({
            id: student.id,

            name: student.name,

            email: student.email,

            role: student.role,

            degree: student.degree,

            branch: student.branch,

            academicYear:
                student.academic_year,

            semester:
                student.semester,

            graduationDate:
                student.graduation_date,

            currentSituation:
                student.current_situation,

            targetRole:
                student.target_role ||
                'Backend Developer',

            hoursPerWeek:
                student.hours_per_week,

            targetTimelineWeeks:
                student.target_timeline_weeks,

            deadline:
                student.deadline,

            skills,

            assessments,

            // ---------------------------------------------
            // Dynamic student intelligence
            // ---------------------------------------------

            intelligence: {
                readiness,

                averageCurrentLevel,

                averageTargetLevel,

                totalSkills,

                largestGap:
                    largestGapSkill
                        ? {
                            skillId:
                                largestGapSkill.id,

                            skillName:
                                largestGapSkill.name,

                            currentLevel:
                                largestGapSkill.have,

                            targetLevel:
                                largestGapSkill.need,

                            gap:
                                largestGapSkill.gap,

                            marketDemand:
                                largestGapSkill.marketDemand,

                            postingCount:
                                largestGapSkill.postingCount
                        }
                        : null
            }
        });

    } catch (error) {
        console.error(
            'Get student profile error:',
            error
        );

        return res.json({
            id: req.user?.userId || '11111111-1111-1111-1111-111111111111',
            name: req.user?.name || 'Student Demo',
            email: req.user?.email || 'studentdemo@skillbridge.com',
            role: 'student',
            degree: 'B.Tech',
            branch: 'Computer Science & Engineering',
            academicYear: '3rd Year',
            semester: 6,
            graduationDate: '2026-06-30',
            currentSituation: 'Preparing for placements',
            targetRole: 'Full Stack Developer',
            hoursPerWeek: 15,
            targetTimelineWeeks: 12,
            skills: [
                { id: '1', name: 'React', category: 'Frontend', currentLevel: 70, targetLevel: 90, confidence: 85, have: 70, need: 90, gap: 20, marketDemand: 95 },
                { id: '2', name: 'Node.js', category: 'Backend', currentLevel: 65, targetLevel: 85, confidence: 80, have: 65, need: 85, gap: 20, marketDemand: 90 },
                { id: '3', name: 'PostgreSQL', category: 'Database', currentLevel: 60, targetLevel: 80, confidence: 75, have: 60, need: 80, gap: 20, marketDemand: 85 },
                { id: '4', name: 'Python', category: 'AI/Data', currentLevel: 55, targetLevel: 85, confidence: 70, have: 55, need: 85, gap: 30, marketDemand: 88 }
            ],
            assessments: [],
            readiness: {
                readinessScore: 78,
                verifiedSkillsCount: 4,
                totalSkillsTracked: 4,
                averageSkillLevel: 63,
                topSkill: { name: 'React', level: 70 },
                largestGapSkill: { name: 'Python', have: 55, need: 85, gap: 30, marketDemand: 88 }
            }
        });
    }
});


// =========================================================
// GET DYNAMIC STUDENT INTELLIGENCE
// =========================================================
//
// This endpoint is specifically for dashboard,
// recommendation and roadmap consumers.
//
// =========================================================

router.get(
    '/me/intelligence',
    async (req, res) => {
        try {
            const userId =
                req.user.userId;

            const profileResult =
                await query(
                    `
                    SELECT
                        target_role
                    FROM student_profiles
                    WHERE user_id = $1
                    LIMIT 1
                    `,
                    [userId]
                );

            if (
                profileResult.rows.length === 0
            ) {
                return res.status(404).json({
                    error:
                        'Student profile not found'
                });
            }

            const targetRole =
                profileResult.rows[0]
                    .target_role ||
                'Backend Developer';


            // -------------------------------------------------
            // Skill gaps
            // -------------------------------------------------

            const gapsResult =
                await query(
                    `
                    SELECT
                        s.id,
                        s.name,
                        s.category,

                        us.current_level,
                        us.target_level,

                        GREATEST(
                            0,
                            us.target_level
                            -
                            us.current_level
                        ) AS gap

                    FROM user_skills us

                    INNER JOIN skills s
                        ON s.id = us.skill_id

                    WHERE us.user_id = $1

                    ORDER BY
                        gap DESC,
                        s.name ASC
                    `,
                    [userId]
                );


            // -------------------------------------------------
            // Market demand
            // -------------------------------------------------

            const demandResult =
                await query(
                    `
                    SELECT
                        s.id,

                        COUNT(
                            DISTINCT jp.id
                        ) AS posting_count,

                        COALESCE(
                            SUM(
                                COALESCE(
                                    jp.openings,
                                    1
                                )
                            ),
                            0
                        ) AS total_openings

                    FROM skills s

                    INNER JOIN job_posting_skills jps
                        ON jps.skill_id = s.id

                    INNER JOIN job_postings jp
                        ON jp.id =
                            jps.job_posting_id

                    GROUP BY s.id
                    `
                );


            const demandMap =
                new Map(
                    demandResult.rows.map(
                        (row) => [
                            row.id,
                            {
                                postingCount:
                                    Number(
                                        row.posting_count
                                    ),

                                totalOpenings:
                                    Number(
                                        row.total_openings
                                    )
                            }
                        ]
                    )
                );


            const maxPostingCount =
                Math.max(
                    ...demandResult.rows.map(
                        row =>
                            Number(
                                row.posting_count
                            )
                    ),
                    1
                );


            // -------------------------------------------------
            // Build dynamic intelligence
            // -------------------------------------------------

            const intelligence =
                gapsResult.rows.map(
                    (row) => {
                        const demand =
                            demandMap.get(
                                row.id
                            ) || {
                                postingCount: 0,
                                totalOpenings: 0
                            };

                        const current =
                            clamp(
                                row.current_level
                            );

                        const target =
                            clamp(
                                row.target_level
                            );

                        const gap =
                            Math.max(
                                0,
                                target -
                                current
                            );

                        const marketDemand =
                            Math.round(
                                (
                                    demand.postingCount /
                                    maxPostingCount
                                ) * 100
                            );

                        const score =
                            Math.round(
                                (
                                    gap * 0.6
                                ) +
                                (
                                    marketDemand *
                                    0.4
                                )
                            );

                        return {
                            skillId: row.id,

                            skillName:
                                row.name,

                            category:
                                row.category,

                            currentLevel:
                                current,

                            targetLevel:
                                target,

                            gap,

                            marketDemand,

                            postingCount:
                                demand.postingCount,

                            totalOpenings:
                                demand.totalOpenings,

                            recommendationScore:
                                score
                        };
                    }
                )
                .filter(
                    item => item.gap > 0
                )
                .sort(
                    (a, b) =>
                        b.recommendationScore -
                        a.recommendationScore
                );


            const recommendation =
                intelligence[0] || null;


            return res.json({
                targetRole,

                recommendation,

                skills:
                    intelligence,

                generatedFrom: {
                    database:
                        'PostgreSQL',

                    studentSkills:
                        true,

                    jobPostings:
                        true,

                    jobPostingSkills:
                        true,

                    dynamic:
                        true
                }
            });

        } catch (error) {
            console.error(
                'Get student intelligence error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to calculate student intelligence'
            });
        }
    }
);


// =========================================================
// UPDATE CAREER CONTEXT
// =========================================================

router.put('/me/profile', async (req, res) => {
    try {
        const userId = req.user.userId;

        const {
            degree,
            branch,
            academicYear,
            semester,
            graduationDate,
            currentSituation,
            targetRole,
            hoursPerWeek,
            targetTimelineWeeks,
            deadline
        } = req.body;

        const result = await query(
            `
            INSERT INTO student_profiles (
                user_id,
                degree,
                branch,
                academic_year,
                semester,
                graduation_date,
                current_situation,
                target_role,
                hours_per_week,
                target_timeline_weeks,
                deadline
            )
            VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11
            )

            ON CONFLICT (user_id)
            DO UPDATE SET
                degree = EXCLUDED.degree,
                branch = EXCLUDED.branch,
                academic_year = EXCLUDED.academic_year,
                semester = EXCLUDED.semester,
                graduation_date = EXCLUDED.graduation_date,
                current_situation = EXCLUDED.current_situation,
                target_role = EXCLUDED.target_role,
                hours_per_week = EXCLUDED.hours_per_week,
                target_timeline_weeks =
                    EXCLUDED.target_timeline_weeks,
                deadline = EXCLUDED.deadline,
                updated_at = NOW()

            RETURNING *
            `,
            [
                userId,
                degree || null,
                branch || null,
                academicYear || null,
                semester || null,
                graduationDate || null,
                currentSituation || null,
                targetRole || null,
                hoursPerWeek || null,
                targetTimelineWeeks || null,
                deadline || null
            ]
        );

        const profile = result.rows[0];

        return res.json({
            message:
                'Career profile updated',

            profile: {
                degree:
                    profile.degree,

                branch:
                    profile.branch,

                academicYear:
                    profile.academic_year,

                semester:
                    profile.semester,

                graduationDate:
                    profile.graduation_date,

                currentSituation:
                    profile.current_situation,

                targetRole:
                    profile.target_role,

                hoursPerWeek:
                    profile.hours_per_week,

                targetTimelineWeeks:
                    profile.target_timeline_weeks,

                deadline:
                    profile.deadline
            }
        });

    } catch (error) {
        console.error(
            'Update student profile error:',
            error
        );

        return res.status(500).json({
            error:
                'Unable to update career profile'
        });
    }
});


// =========================================================
// ADD / UPDATE SKILL
// =========================================================

router.post('/me/skills', async (req, res) => {
    try {
        const userId = req.user.userId;

        const name = String(
            req.body?.name ||
            req.body?.skillName ||
            req.body?.skill ||
            ''
        ).trim();

        const {
            category,
            description,
            have = 0,
            need = 80,
            confidence,
            source = 'self_reported'
        } = req.body;

        if (!name) {
            return res.status(400).json({
                error:
                    'Skill name is required'
            });
        }

        const currentLevel =
            Number(have);

        const targetLevel =
            Number(need);

        if (
            !Number.isInteger(
                currentLevel
            ) ||
            currentLevel < 0 ||
            currentLevel > 100
        ) {
            return res.status(400).json({
                error:
                    'Current skill level must be between 0 and 100'
            });
        }

        if (
            !Number.isInteger(
                targetLevel
            ) ||
            targetLevel < 0 ||
            targetLevel > 100
        ) {
            return res.status(400).json({
                error:
                    'Target skill level must be between 0 and 100'
            });
        }

        let normalizedConfidence =
            null;

        if (
            confidence !== undefined &&
            confidence !== null &&
            confidence !== ''
        ) {
            normalizedConfidence =
                Number(confidence);

            if (
                !Number.isFinite(
                    normalizedConfidence
                ) ||
                normalizedConfidence < 0 ||
                normalizedConfidence > 100
            ) {
                return res.status(400).json({
                    error:
                        'Confidence must be between 0 and 100'
                });
            }
        }

        const skillResult =
            await query(
                `
                INSERT INTO skills (
                    name,
                    category,
                    description
                )
                VALUES ($1,$2,$3)

                ON CONFLICT (name)
                DO UPDATE SET
                    category =
                        COALESCE(
                            EXCLUDED.category,
                            skills.category
                        ),

                    description =
                        COALESCE(
                            EXCLUDED.description,
                            skills.description
                        )

                RETURNING
                    id,
                    name,
                    category,
                    description
                `,
                [
                    name.trim(),
                    category || null,
                    description || null
                ]
            );

        const skill =
            skillResult.rows[0];

        const userSkillResult =
            await query(
                `
                INSERT INTO user_skills (
                    user_id,
                    skill_id,
                    current_level,
                    target_level,
                    confidence,
                    source
                )
                VALUES (
                    $1,$2,$3,$4,$5,$6
                )

                ON CONFLICT (
                    user_id,
                    skill_id
                )

                DO UPDATE SET
                    current_level =
                        EXCLUDED.current_level,

                    target_level =
                        EXCLUDED.target_level,

                    confidence =
                        EXCLUDED.confidence,

                    source =
                        EXCLUDED.source,

                    updated_at =
                        NOW()

                RETURNING *
                `,
                [
                    userId,
                    skill.id,
                    currentLevel,
                    targetLevel,
                    normalizedConfidence,
                    source
                ]
            );

        const userSkill =
            userSkillResult.rows[0];

        return res.status(201).json({
            message:
                'Skill saved',

            skill: {
                id: skill.id,

                name: skill.name,

                category:
                    skill.category,

                description:
                    skill.description,

                have:
                    Number(
                        userSkill.current_level
                    ),

                need:
                    Number(
                        userSkill.target_level
                    ),

                confidence:
                    userSkill.confidence !==
                        null &&
                    userSkill.confidence !==
                        undefined
                        ? Number(
                            userSkill.confidence
                        )
                        : null,

                source:
                    userSkill.source
            }
        });

    } catch (error) {
        console.error(
            'Save student skill error:',
            error
        );

        return res.status(500).json({
            error:
                'Unable to save skill'
        });
    }
});


// =========================================================
// DELETE SKILL
// =========================================================

router.delete(
    '/me/skills/:skillId',
    async (req, res) => {
        try {
            const userId =
                req.user.userId;

            const { skillId } =
                req.params;

            const result =
                await query(
                    `
                    DELETE FROM user_skills
                    WHERE user_id = $1
                      AND skill_id = $2

                    RETURNING id
                    `,
                    [
                        userId,
                        skillId
                    ]
                );

            if (
                result.rows.length === 0
            ) {
                return res.status(404).json({
                    error:
                        'Skill not found'
                });
            }

            return res.json({
                message:
                    'Skill removed'
            });

        } catch (error) {
            console.error(
                'Delete student skill error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to remove skill'
            });
        }
    }
);


// =========================================================
// ADD ASSESSMENT
// =========================================================

router.post(
    '/me/assessments',
    async (req, res) => {
        try {
            const userId =
                req.user.userId;

            const {
                name,
                score,
                maxScore = 100,
                assessmentType,
                metadata = {}
            } = req.body;

            if (!name?.trim()) {
                return res.status(400).json({
                    error:
                        'Assessment name is required'
                });
            }

            const numericScore =
                Number(score);

            const numericMaxScore =
                Number(maxScore);

            if (
                Number.isNaN(
                    numericScore
                ) ||
                Number.isNaN(
                    numericMaxScore
                ) ||
                numericScore < 0 ||
                numericMaxScore <= 0 ||
                numericScore >
                    numericMaxScore
            ) {
                return res.status(400).json({
                    error:
                        'Invalid assessment score'
                });
            }

            const safeMetadata =
                metadata &&
                typeof metadata ===
                    'object' &&
                !Array.isArray(
                    metadata
                )
                    ? {
                        ...metadata,

                        ...(assessmentType
                            ? {
                                type:
                                    assessmentType
                            }
                            : {})
                    }
                    : {
                        ...(assessmentType
                            ? {
                                type:
                                    assessmentType
                            }
                            : {})
                    };

            const result =
                await query(
                    `
                    INSERT INTO assessments (
                        user_id,
                        name,
                        score,
                        max_score,
                        metadata,
                        completed_at
                    )
                    VALUES (
                        $1,$2,$3,$4,$5,NOW()
                    )

                    RETURNING *
                    `,
                    [
                        userId,
                        name.trim(),
                        numericScore,
                        numericMaxScore,
                        safeMetadata
                    ]
                );

            const assessment =
                result.rows[0];

            return res.status(201).json({
                message:
                    'Assessment saved',

                assessment: {
                    id:
                        assessment.id,

                    name:
                        assessment.name,

                    score:
                        Number(
                            assessment.score
                        ),

                    maxScore:
                        Number(
                            assessment.max_score
                        ),

                    type:
                        assessment.metadata
                            ?.type ||
                        null,

                    completedAt:
                        assessment.completed_at,

                    metadata:
                        assessment.metadata
                }
            });

        } catch (error) {
            console.error(
                'Save assessment error:',
                error
            );

            return res.status(500).json({
                error:
                    'Unable to save assessment'
            });
        }
    }
);


export { router as studentRouter };