import { getStudentJourney } from '../services/studentJourneyService.js';
import {
    ASSESSMENT_VERIFICATION_LEVELS,
    stripClientVerificationMetadata,
    resolveEffectiveVerificationLevel
} from '../services/assessmentVerification.js';
import express from 'express';
import { practiceAssessments } from './practiceAssessments.js';
import { listProjects } from '../services/projectReviewService.js';
import { query } from '../services/db.js';
import { saveStudentSkill } from '../services/studentSkillService.js';
import {
    getStudentSkillGraph,
    getStudentSkillGaps,
    getSkillDependencies,
    getJobSkillMatch
} from '../services/skillIntelligenceService.js';
import {
    getStudentSkillEvidence,
    getSkillEvidence
} from '../services/skillEvidenceService.js';
import { getStudentIndustryImpact } from '../services/institutionalIntelligenceService.js';
import {
    simulateSkillImprovement,
    simulateSkillAddition,
    simulateTargetRoleChange,
    simulateStudyTimeChange
} from '../services/careerSimulationService.js';
import { getCareerOutcomeSummary } from '../services/careerOutcomeService.js';

const router = express.Router();
router.use('/me/practice-assessments', practiceAssessments);
router.get('/me/journey',async(req,res,next)=>{try{res.json(await getStudentJourney(req.user.userId));}catch(error){next(error);}});
router.delete('/me/pilot-consent', async (req, res, next) => {
 try { await query('UPDATE student_project_progress SET pilot_consent=FALSE WHERE student_id=$1',[req.user.userId]); res.json({withdrawn:true}); }
 catch(error) {next(error);}
});
router.get('/me/projects', async (req, res, next) => {
 try {
  const projects = await listProjects(req.user.userId);
  const reviewers = await query("SELECT u.id, u.name, cp.institution_name FROM users u LEFT JOIN college_profiles cp ON cp.user_id=u.id WHERE u.role='college' ORDER BY u.name");
  res.json({ projects, reviewers: reviewers.rows });
 } catch (error) { next(error); }
});
router.put('/me/projects/:projectId', async (req, res, next) => {
 try {
  const { projectId } = req.params;
  const { taskIndex, completed, repositoryUrl, reviewerId, pilotConsent = false } = req.body || {};
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(projectId)) return res.status(400).json({error:'Invalid project identifier'});
  let url = null;
  if (repositoryUrl !== undefined) {
   try {
    const parsed = new URL(repositoryUrl);
    if (typeof repositoryUrl !== 'string' || repositoryUrl.length > 2048 || parsed.protocol !== 'https:' || parsed.username || parsed.password || !['github.com','gitlab.com','bitbucket.org'].includes(parsed.hostname) || parsed.pathname.split('/').filter(Boolean).length < 2) throw new Error();
    url = parsed.href;
   } catch { return res.status(400).json({error:'Enter an HTTPS GitHub, GitLab or Bitbucket repository URL.'}); }
  } else if (!Number.isInteger(taskIndex) || taskIndex < 0 || taskIndex > 100 || typeof completed !== 'boolean') return res.status(400).json({error:'Invalid milestone'});
  if (url) {
   if (typeof reviewerId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reviewerId) || typeof pilotConsent !== 'boolean') return res.status(400).json({error:'Choose a college reviewer and valid consent.'});
   const reviewer = await query("SELECT id FROM users WHERE id=$1 AND role='college'",[reviewerId]);
   if (!reviewer.rows.length) return res.status(400).json({error:'College reviewer not found.'});
  }
  const tasks = url ? {} : {[taskIndex]:completed};
  const result = await query(`INSERT INTO student_project_progress (student_id, project_id, tasks, repository_url, submitted_at, reviewer_id, revision, pilot_consent)
   VALUES ($1,$2,$3::jsonb,$4,CASE WHEN $4::text IS NULL THEN NULL ELSE NOW() END,$5,CASE WHEN $4::text IS NULL THEN 0 ELSE 1 END,$6)
   ON CONFLICT (student_id,project_id) DO UPDATE SET
   tasks=student_project_progress.tasks || EXCLUDED.tasks,
   repository_url=COALESCE(EXCLUDED.repository_url,student_project_progress.repository_url),
   submitted_at=COALESCE(EXCLUDED.submitted_at,student_project_progress.submitted_at),
   reviewer_id=CASE WHEN EXCLUDED.repository_url IS NULL THEN student_project_progress.reviewer_id ELSE EXCLUDED.reviewer_id END,
   revision=student_project_progress.revision + CASE WHEN EXCLUDED.repository_url IS NULL THEN 0 ELSE 1 END,
   pilot_consent=CASE WHEN EXCLUDED.repository_url IS NULL THEN student_project_progress.pilot_consent ELSE EXCLUDED.pilot_consent END
   RETURNING *`,[req.user.userId,projectId,JSON.stringify(tasks),url,url?reviewerId:null,url?pilotConsent:false]);
  res.json({project:result.rows[0]});
 } catch (error) { next(error); }
});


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
                sp.deadline,
                sp.talent_visible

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
            return res.status(404).json({ error: 'Student account not found.' });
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
            throw skillsErr;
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
                verification_level,
                verified_by_service,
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

                    verificationLevel:
                        resolveEffectiveVerificationLevel(assessment),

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
            talentVisible: student.talent_visible === true,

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

        return res.status(503).json({ error: 'Unable to load your student profile. Please try again.' });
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
            const graph = await getStudentSkillGraph(req.user.userId);
            const skills = graph.gaps.map(gap => ({
                skillId: gap.skillId,
                skillName: gap.skillName,
                currentLevel: gap.currentLevel,
                targetLevel: gap.targetLevel,
                gap: gap.gap,
                marketDemand: gap.demandScore,
                postingCount: gap.postingCount,
                totalOpenings: gap.totalOpenings,
                recommendationScore: Math.round((gap.gap * 0.6) + (gap.demandScore * 0.4))
            }));

            return res.json({
                targetRole: graph.targetRole?.name || graph.student.targetRole,
                recommendation: skills[0] || null,
                skills,
                generatedFrom: graph.generatedFrom
            });

            /* Legacy response construction retained below for compatibility history. */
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

router.get('/me/intelligence/graph', async (req, res) => {
    try {
        const graph = await getStudentSkillGraph(req.user.userId);
        const evidence = await getStudentSkillEvidence(req.user.userId);
        const evidenceBySkill = new Map(evidence.skills.map(skill => [skill.skillId, skill]));
        return res.json({
            ...graph,
            skills: graph.skills.map(skill => ({
                ...skill,
                evidence: evidenceBySkill.get(skill.skillId) || null
            })),
            evidenceRules: evidence.evidenceRules,
            availableEvidenceSources: evidence.availableSources,
            unavailableEvidenceSources: evidence.unavailableSources
        });
    } catch (error) {
        console.error('Get student skill graph error:', error);
        return res.status(error.statusCode || 500).json({
            error: error.statusCode ? error.message : 'Unable to load student skill graph'
        });
    }
});

router.get('/me/intelligence/evidence', async (req, res) => {
    try {
        return res.json(await getStudentSkillEvidence(req.user.userId));
    } catch (error) {
        console.error('Get student skill evidence error:', error);
        return res.status(error.statusCode || 500).json({
            error: error.statusCode ? error.message : 'Unable to load student skill evidence'
        });
    }
});

router.get('/me/intelligence/skills/:skillId/evidence', async (req, res) => {
    try {
        return res.json(await getSkillEvidence(req.user.userId, req.params.skillId));
    } catch (error) {
        console.error('Get skill evidence error:', error);
        return res.status(error.statusCode || 500).json({
            error: error.statusCode ? error.message : 'Unable to load skill evidence'
        });
    }
});

router.get('/me/intelligence/gaps', async (req, res) => {
    try {
        const gaps = await getStudentSkillGaps(req.user.userId);
        return res.json(gaps);
    } catch (error) {
        console.error('Get student skill gaps error:', error);
        return res.status(error.statusCode || 500).json({
            error: error.statusCode ? error.message : 'Unable to load student skill gaps'
        });
    }
});

router.get('/me/intelligence/industry-impact', async (req, res) => {
    try {
        return res.json(await getStudentIndustryImpact(req.user.userId));
    } catch (error) {
        console.error('Get student industry impact error:', error);
        return res.status(error.statusCode || 500).json({
            error: error.statusCode ? error.message : 'Unable to load student industry impact'
        });
    }
});

router.get('/me/passport', async (req, res) => {
    try {
        return res.json(await getCareerOutcomeSummary(req.user.userId));
    } catch (error) {
        console.error('Get student passport error:', error);
        return res.status(error.statusCode || 500).json({ error: 'Unable to load student skill passport' });
    }
});

router.get('/me/outcomes', async (req, res) => {
    try {
        const passport = await getCareerOutcomeSummary(req.user.userId);
        return res.json({ studentId: passport.student.id, outcomes: passport.outcomes, trends: passport.trends });
    } catch (error) {
        console.error('Get student outcomes error:', error);
        return res.status(error.statusCode || 500).json({ error: 'Unable to load career outcomes' });
    }
});

router.post('/me/intelligence/simulation', async (req, res) => {
    try {
        const scenario = String(req.body?.scenario || '').trim();
        const input = req.body || {};
        const simulations = {
            skill_improvement: simulateSkillImprovement,
            skill_addition: simulateSkillAddition,
            target_role_change: simulateTargetRoleChange,
            study_time_change: simulateStudyTimeChange
        };
        if (!simulations[scenario]) {
            return res.status(400).json({
                error: 'Unsupported simulation scenario',
                supportedScenarios: Object.keys(simulations)
            });
        }
        return res.json(await simulations[scenario](req.user.userId, input));
    } catch (error) {
        console.error('Student career simulation error:', error);
        return res.status(error.statusCode || 500).json({
            error: error.statusCode ? error.message : 'Unable to run career simulation'
        });
    }
});

router.get('/me/intelligence/skills/:skillId', async (req, res) => {
    try {
        const graph = await getStudentSkillGraph(req.user.userId);
        const skill = graph.skills.find(item => item.skillId === req.params.skillId);
        if (!skill) {
            return res.status(404).json({ error: 'Skill not found in student profile' });
        }

        const dependencies = await getSkillDependencies(req.params.skillId);
        return res.json({
            skill,
            evidence: await getSkillEvidence(req.user.userId, req.params.skillId),
            dependencies,
            demand: graph.demandSignals.find(item => item.skillId === req.params.skillId) || null,
            roadmapLinks: graph.roadmapLinks.filter(item => item.skill_id === req.params.skillId),
            assessmentEvidence: graph.assessmentEvidence.filter(item => item.skill_id === req.params.skillId)
        });
    } catch (error) {
        console.error('Get student skill intelligence error:', error);
        return res.status(error.statusCode || 500).json({
            error: error.statusCode ? error.message : 'Unable to load student skill intelligence'
        });
    }
});

router.get('/me/intelligence/jobs/:jobId/match', async (req, res) => {
    try {
        const match = await getJobSkillMatch(req.user.userId, req.params.jobId);
        return res.json(match);
    } catch (error) {
        console.error('Get student job skill match error:', error);
        return res.status(error.statusCode || 500).json({
            error: error.statusCode ? error.message : 'Unable to calculate job skill match'
        });
    }
});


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
            deadline,
            talentVisible
        } = req.body || {};
        if (talentVisible !== undefined && typeof talentVisible !== 'boolean') {
            return res.status(400).json({ error: 'Talent visibility must be a boolean.' });
        }

        for (const [value, maximum, integer] of [[semester, 20, true], [hoursPerWeek, 168, false], [targetTimelineWeeks, 520, true]]) {
            if (value != null && value !== '' && (!Number.isFinite(Number(value)) || Number(value) <= 0 || Number(value) > maximum || (integer && !Number.isInteger(Number(value))))) {
                return res.status(400).json({ error: 'Invalid semester, weekly hours or timeline' });
            }
        }
        for (const value of [graduationDate, deadline]) {
            if (value && (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) {
                return res.status(400).json({ error: 'Dates must be valid YYYY-MM-DD calendar dates' });
            }
        }
        if ([degree, branch, academicYear, currentSituation, targetRole].some(value => value != null && (typeof value !== 'string' || value.length > 500))) {
            return res.status(400).json({ error: 'Profile text fields must be strings of at most 500 characters' });
        }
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
                deadline,
                talent_visible
            )
            VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12,FALSE)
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
                talent_visible = COALESCE($12,student_profiles.talent_visible),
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
                deadline || null,
                talentVisible ?? null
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
                talentVisible: profile.talent_visible,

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
            confidence
        } = req.body || {};

        if (!name || name.length > 120 || typeof (req.body?.name ?? req.body?.skillName ?? req.body?.skill) !== 'string'
            || (category != null && (typeof category !== 'string' || category.length > 120))
            || (description != null && (typeof description !== 'string' || description.length > 2000))) {
            return res.status(400).json({
                error:
                    'Enter a skill name (1–120 characters), valid category and description.'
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

        const { skill, userSkill } = await saveStudentSkill(userId, {
            name, category, description, currentLevel, targetLevel, confidence: normalizedConfidence
        });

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

            if (typeof name !== 'string' || !name.trim() || name.length > 200) {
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
                !Number.isFinite(
                    numericScore
                ) ||
                !Number.isFinite(
                    numericMaxScore
                ) ||
                numericScore < 0 ||
                numericMaxScore <= 0 || numericMaxScore > 100 ||
                numericScore >
                    numericMaxScore
            ) {
                return res.status(400).json({
                    error:
                        'Invalid assessment score'
                });
            }

            const sanitizedMetadata = stripClientVerificationMetadata(metadata);

            if (JSON.stringify(sanitizedMetadata).length > 4000) {
                return res.status(400).json({
                    error: 'Assessment metadata exceeds maximum allowed size'
                });
            }

            const cleanType =
                typeof assessmentType === 'string' && assessmentType.trim()
                    ? assessmentType.trim().slice(0, 80)
                    : null;

            const safeMetadata = {
                ...sanitizedMetadata,
                source: 'self_reported_assessment',
                verified: false,
                serverGraded: false,
                verificationLevel: ASSESSMENT_VERIFICATION_LEVELS.SELF_REPORTED,
                ...(cleanType ? { type: cleanType } : {})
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
                        verification_level,
                        completed_at
                    )
                    VALUES (
                        $1,$2,$3,$4,$5,$6,NOW()
                    )

                    RETURNING *
                    `,
                    [
                        userId,
                        name.trim(),
                        numericScore,
                        numericMaxScore,
                        safeMetadata,
                        ASSESSMENT_VERIFICATION_LEVELS.SELF_REPORTED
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

                    verificationLevel:
                        resolveEffectiveVerificationLevel(assessment),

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
