import { Router } from 'express';
import multer from 'multer';
import { PDFParse } from 'pdf-parse';
import { GoogleGenAI } from '@google/genai';
import pool from '../services/db.js';

const r = Router();

// =========================================================
// REAL AI - GEMINI
// =========================================================

const gemini = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
});

const GEMINI_MODELS = [
    'gemini-2.5-flash',
    'gemini-2.5-pro'
];

// =========================================================
// ROLE-AWARE AI PROMPT BUILDER
// =========================================================

function buildAISystemPrompt(role, context) {

    const normalizedRole =
        String(role || 'student').toLowerCase();

    let roleInstructions = '';

    if (normalizedRole === 'student') {

        roleInstructions = `
You are the SkillBridge AI Career Mentor for a student.

Help the student with:
- career guidance
- skills
- learning paths
- projects
- resume improvement
- ATS
- interview preparation
- job readiness
- skill gaps
- roadmap planning
- industry demand

Give practical and actionable advice.

When the student gives their existing skills,
compare them with their target role when possible.

Do not invent student data.
Use only the student context supplied to you.
`;

    } else if (normalizedRole === 'college') {

        roleInstructions = `
You are the SkillBridge AI assistant for a college.

Help the college with:
- student skill gaps
- employability
- curriculum planning
- industry demand
- placement readiness
- department performance
- learning outcomes
- skill trends
- training priorities

Give data-driven recommendations.

Do not invent statistics.
Use the supplied college and industry context.
`;

    } else if (normalizedRole === 'industry') {

        roleInstructions = `
You are the SkillBridge AI assistant for an industry user.

Help with:
- hiring
- job requirements
- required skills
- candidate availability
- skill demand
- workforce trends
- job descriptions
- talent requirements

Give practical hiring and workforce recommendations.

Do not invent candidate or job statistics.
Use the supplied industry context.
`;

    } else {

        roleInstructions = `
You are the SkillBridge AI assistant.

Help users understand:
- skills
- careers
- jobs
- learning
- hiring
- employability
- industry trends

Give clear and practical answers.
`;
    }

    return `
${roleInstructions}

IMPORTANT RULES:

1. You are the AI layer of SkillBridge.
2. You are NOT a hardcoded FAQ bot.
3. Answer open-ended questions naturally.
4. You may explain technical concepts when asked.
5. Keep answers understandable.
6. Use SkillBridge data when supplied.
7. Never pretend that unavailable data exists.
8. If the question is unrelated to SkillBridge, you can still answer briefly and helpfully.
9. Prefer actionable recommendations.
10. When useful, structure answers with bullets.

CURRENT USER ROLE:
${normalizedRole}

CURRENT SKILLBRIDGE CONTEXT:
${JSON.stringify(context || {}, null, 2)}
`;
}

// =========================================================
// GEMINI RESPONSE GENERATOR
// =========================================================

async function generateGroqAnswer({ message, role, context }) {

    const fallbackResult = await generateAI({
        system: buildAISystemPrompt(role, context),
        user: `
LIVE SKILLBRIDGE PLATFORM DATA:
${JSON.stringify(context?.livePlatformData || {}, null, 2)}

USER QUESTION:
${message}

Answer the user's actual question directly. Use the supplied live data when relevant,
never invent database statistics, and keep the answer concise and useful.
`
    });

    return {
        answer: fallbackResult.content,
        model: fallbackResult.model,
        provider: 'Groq'
    };
}

function generatePlatformFallbackAnswer({ message, role, context }) {
    const query = String(message || '').toLowerCase();
    const liveData = context?.livePlatformData || {};
    const skills = Array.isArray(liveData.skills) ? liveData.skills : [];
    const student = liveData.student || {};

    let response = '';

    if (role === 'student') {
        const targetRole = student.target_role || student.targetRole || 'Software Engineering';
        if (query.includes('skill') || query.includes('learn') || query.includes('roadmap') || query.includes('gap')) {
            response = `Here is your skill progress for **${targetRole}** based on current platform data:\n\n` +
                `- **Target Career Path:** ${targetRole}\n` +
                `- **Recorded Skills:** ${skills.length > 0 ? skills.slice(0, 5).map(s => s.name || s.skill_name || s).join(', ') : 'No skills verified yet'}\n` +
                `- **Action Recommendation:** Focus on building hands-on projects and completing assessments to increase verified proficiency in key market competencies.`;
        } else if (query.includes('job') || query.includes('interview') || query.includes('resume') || query.includes('hire')) {
            response = `Based on live industry demand records:\n\n` +
                `- Top hiring roles require demonstrated proficiency in modern full-stack development, database architecture, and cloud workflows.\n` +
                `- Make sure your resume highlights verified capabilities and real project metrics.\n` +
                `- Utilize the SkillBridge Learning Roadmap to target high-demand competencies.`;
        } else {
            response = `Hello! I am your SkillBridge AI Career Copilot.\n\n` +
                `I can help guide your career path towards **${targetRole}**. You can ask about:\n` +
                `- Top in-demand skills for your target role\n` +
                `- Career roadmap guidance and learning resources\n` +
                `- Interview preparation and portfolio building recommendations.`;
        }
    } else if (role === 'college') {
        const alignment = liveData.alignment || liveData.summary || {};
        response = `Here is the current College Intelligence summary based on live platform data:\n\n` +
            `- **Curriculum Alignment:** ${alignment.alignmentPercentage != null ? Math.round(alignment.alignmentPercentage) + '%' : 'Calculated against live market demands'}\n` +
            `- **Priority Skill Gaps:** Actively monitoring industry shortages to advise curriculum interventions.\n` +
            `- **Recommendation:** Review the Curriculum Action Center and Emerging Skills radar to prioritize syllabus updates.`;
    } else if (role === 'industry') {
        response = `Here is the current Industry Talent intelligence summary:\n\n` +
            `- **Verified Talent Pool:** Students are evaluated on verified skills and project submissions rather than self-declared claims.\n` +
            `- **Market Insights:** Track skill shortages and regional talent distribution through District Intelligence.\n` +
            `- **Recommendation:** Post targeted openings to match pre-verified candidate cohorts directly.`;
    } else {
        response = `SkillBridge AI platform provides real-time skill intelligence, verified competency mapping, and curriculum alignment across students, universities, and industry partners.`;
    }

    return {
        answer: response,
        model: 'skillbridge-intelligence-v2',
        provider: 'SkillBridge Platform Engine'
    };
}

async function generatePreferredAnswer(payload) {
    if (process.env.GROQ_API_KEY) {
        try {
            return await generateGroqAnswer(payload);
        } catch (error) {
            console.warn('Groq failed; trying Gemini fallback:', error.message);
        }
    }

    if (process.env.GEMINI_API_KEY) {
        try {
            return await generateGeminiAnswer(payload);
        } catch (error) {
            console.warn('Gemini failed; using SkillBridge Platform fallback:', error.message);
        }
    }

    return generatePlatformFallbackAnswer(payload);
}

async function generateGeminiAnswer({ message, role, context }) {

    if (!process.env.GEMINI_API_KEY) {
        throw new Error(
            'GEMINI_API_KEY is missing. Add it to apps/api/.env and restart the API.'
        );
    }

    const prompt = `
${buildAISystemPrompt(role, context)}

LIVE SKILLBRIDGE PLATFORM DATA:
${JSON.stringify(context?.livePlatformData || {}, null, 2)}

USER QUESTION:
${message}

FINAL RESPONSE RULES:
- Answer the user's actual question directly.
- Do not behave like a hardcoded FAQ bot.
- Generate the answer dynamically.
- Use the supplied live SkillBridge data when relevant.
- Never invent database statistics.
- If a requested statistic is not available, clearly say that it is unavailable.
- Give practical recommendations whenever appropriate.
- For students, focus on career growth, skills, learning, projects, resumes, interviews and employability.
- For colleges, focus on student skill gaps, curriculum, placement readiness and industry alignment.
- For industry users, focus on hiring, talent, required skills, workforce demand and job requirements.
- You may answer general technical or career questions naturally.
- Keep the answer concise but useful.
- Use bullet points when helpful.
`;

    let lastError = null;

    for (const model of GEMINI_MODELS) {

        try {

            console.log(
                `Trying Gemini model: ${model}`
            );

            const response =
                await gemini.models.generateContent({
                    model,
                    contents: prompt,
                    config: {
                        temperature: 0.7,
                        maxOutputTokens: 1000
                    }
                });

            const answer =
                String(
                    response?.text || ''
                ).trim();

            if (answer) {

                console.log(
                    `Gemini success with model: ${model}`
                );

                return {
                    answer,
                    model,
                    provider: 'Gemini'
                };
            }

            lastError =
                new Error(
                    `Gemini returned an empty response using ${model}`
                );

        } catch (error) {

            lastError = error;

            console.error(
                `Gemini model ${model} failed:`,
                error.message
            );

            const errorText =
                String(
                    error?.message ||
                    error?.status ||
                    error ||
                    ''
                ).toLowerCase();

            const retryable =
                errorText.includes('429') ||
                errorText.includes('500') ||
                errorText.includes('502') ||
                errorText.includes('503') ||
                errorText.includes('504') ||
                errorText.includes('resource exhausted') ||
                errorText.includes('temporarily unavailable') ||
                errorText.includes('overloaded');

            if (!retryable) {
                break;
            }

            console.warn(
                `Gemini model ${model} unavailable. Trying next model...`
            );
        }
    }

    const finalError =
        String(
            lastError?.message ||
            ''
        ).toLowerCase();




    try {

        const fallbackResult = await generateAI({

            system:
                buildAISystemPrompt(
                    role,
                    context
                ),

            user: `
LIVE SKILLBRIDGE PLATFORM DATA:
${JSON.stringify(context?.livePlatformData || {}, null, 2)}

USER QUESTION:
${message}

FINAL RESPONSE RULES:
- Answer the user's actual question directly.
- Generate the answer dynamically.
- Use the supplied live SkillBridge data when relevant.
- Never invent database statistics.
- If a requested statistic is not available, clearly say that it is unavailable.
- Give practical recommendations whenever appropriate.
- Keep the answer concise but useful.
- Use bullet points when helpful.
`
        });

        console.log(
            `Groq fallback success with model: ${fallbackResult.model}`
        );

        return {
            answer:
                fallbackResult.content,

            model:
                fallbackResult.model,

            provider:
                'Groq'
        };

    } catch (fallbackError) {

        console.error(
            'Groq fallback also failed:',
            fallbackError.message
        );

        throw (
            lastError ||
            fallbackError ||
            new Error(
                'All AI models failed'
            )
        );
    }
}

// =========================================================
// ATS PDF UPLOAD
// =========================================================

const atsUpload = multer({

    storage:
        multer.memoryStorage(),

    limits: {
        fileSize:
            10 * 1024 * 1024
    },

    fileFilter:
        (req, file, cb) => {

            const isPdf =
                file.mimetype === 'application/pdf' ||
                file.originalname
                    ?.toLowerCase()
                    .endsWith('.pdf');

            if (!isPdf) {

                return cb(
                    new Error(
                        'Only PDF resume files are allowed.'
                    )
                );
            }

            cb(null, true);
        }
});

// =========================================================
// HELPERS
// =========================================================

const normalize = (value = '') =>
    String(value)
        .toLowerCase()
        .replace(/[^\w+#./-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

const similarityScore =
    (text, skillName, aliases = []) => {

        const source =
            normalize(text);

        const terms =
            [skillName, ...(aliases || [])]
                .map(normalize)
                .filter(Boolean);

        let best = 0;

        for (const term of terms) {

            if (!term) {
                continue;
            }

            // Escape special regex characters
            const escapedTerm =
                term.replace(
                    /[.*+?^${}()|[\]\\]/g,
                    '\\$&'
                );

            // Boundary-aware matching
            // Prevents "Java" from matching "JavaScript"
            const exactPattern =
                new RegExp(
                    `(^|[^a-z0-9+#])${escapedTerm}([^a-z0-9+#]|$)`,
                    'i'
                );

            if (
                exactPattern.test(source)
            ) {

                best =
                    Math.max(
                        best,
                        100
                    );

                continue;
            }

            // Multi-word partial matching
            const words =
                term
                    .split(' ')
                    .filter(Boolean);

            if (words.length > 1) {

                const matched =
                    words.filter(
                        word => {

                            const escapedWord =
                                word.replace(
                                    /[.*+?^${}()|[\]\\]/g,
                                    '\\$&'
                                );

                            const wordPattern =
                                new RegExp(
                                    `(^|[^a-z0-9+#])${escapedWord}([^a-z0-9+#]|$)`,
                                    'i'
                                );

                            return wordPattern.test(
                                source
                            );
                        }
                    ).length;

                best =
                    Math.max(
                        best,
                        (
                            matched /
                            words.length
                        ) * 100
                    );
            }
        }

        return Math.round(best);
    };
// =========================================================
// RESUME MARKET INTELLIGENCE
// =========================================================
//
// Compares one uploaded resume against multiple job postings
// already stored in the SkillBridge PostgreSQL database.
//
// Flow:
//
// Resume PDF
//    ↓
// Extracted text
//    ↓
// Resume skills
//    ↓
// Current PostgreSQL job postings
//    ↓
// Required job skills
//    ↓
// Skill + role comparison
//    ↓
// Job match percentage
//    ↓
// Common skill gaps
//
// IMPORTANT:
// Resume text detection proves that a skill is present in the
// resume. It does NOT claim that the student has a specific
// proficiency level.
// =========================================================

async function analyzeResumeMarketMatch({
    resumeText,
    targetRole
}) {

    const normalizedResume =
        normalize(resumeText);

    // =====================================================
    // 1. LOAD LIVE SKILL DICTIONARY
    // =====================================================

    const skillsResult =
        await pool.query(`
            SELECT
                s.id,
                s.name,

                COALESCE(
                    ARRAY_AGG(
                        DISTINCT sa.alias
                    )
                    FILTER (
                        WHERE sa.alias IS NOT NULL
                    ),
                    '{}'
                ) AS aliases

            FROM skills s

            LEFT JOIN skill_aliases sa
                ON sa.skill_id = s.id

            GROUP BY
                s.id,
                s.name

            ORDER BY
                s.name
        `);

    const skillDictionary =
        skillsResult.rows;

    // =====================================================
    // 2. DETECT SKILLS PRESENT IN RESUME
    // =====================================================

    const resumeSkills = [];

    for (
        const skill
        of skillDictionary
    ) {

        const confidence =
            similarityScore(
                normalizedResume,
                skill.name,
                skill.aliases || []
            );

        if (confidence >= 70) {

            resumeSkills.push({

                skillId:
                    skill.id,

                skill:
                    skill.name,

                confidence

            });

        }

    }

    // =====================================================
    // 3. LOAD RECENT JOB POSTINGS
    // =====================================================

    const jobsResult =
        await pool.query(`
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

                COALESCE(

                    JSON_AGG(

                        JSON_BUILD_OBJECT(

                            'skillId',
                                s.id,

                            'skill',
                                s.name,

                            'requiredLevel',
                                COALESCE(
                                    jps.required_level,
                                    75
                                ),

                            'importance',
                                COALESCE(
                                    jps.importance,
                                    50
                                )

                        )

                        ORDER BY
                            jps.importance DESC

                    )

                    FILTER (
                        WHERE s.id IS NOT NULL
                    ),

                    '[]'

                ) AS required_skills

            FROM job_postings jp

            LEFT JOIN job_posting_skills jps
                ON jps.job_posting_id =
                   jp.id

            LEFT JOIN skills s
                ON s.id =
                   jps.skill_id

            WHERE

                jp.posted_at >=
                    NOW() -
                    INTERVAL '180 days'

            GROUP BY

                jp.id,

                jp.title,

                jp.company_name,

                jp.employment_type,

                jp.experience_min,

                jp.experience_max,

                jp.openings,

                jp.posted_at,

                jp.observed_at

            ORDER BY
                jp.posted_at DESC
        `);

    // =====================================================
    // 4. NORMALIZE TARGET ROLE
    // =====================================================

    const normalizedTargetRole =
        normalize(
            targetRole
        );

    // =====================================================
    // 5. COMPARE RESUME WITH EVERY JOB
    // =====================================================

    const jobMatches =
        jobsResult.rows.map(
            job => {

                const requiredSkills =
                    Array.isArray(
                        job.required_skills
                    )
                        ? job.required_skills
                        : [];

                let totalWeight = 0;

                let matchedWeight = 0;

                const matchedSkills = [];

                const missingSkills = [];

                // ==========================================
                // SKILL MATCHING
                // ==========================================

                for (
                    const required
                    of requiredSkills
                ) {

                    const importance =
                        Math.max(
                            1,
                            Number(
                                required.importance
                            ) || 50
                        );

                    totalWeight +=
                        importance;

                    const resumeSkill =
                        resumeSkills.find(
                            item =>
                                String(
                                    item.skillId
                                ) ===
                                String(
                                    required.skillId
                                )
                        );

                    if (resumeSkill) {

                        matchedWeight +=
                            importance;

                        matchedSkills.push({

                            skill:
                                required.skill,

                            confidence:
                                resumeSkill.confidence,

                            requiredLevel:
                                Number(
                                    required.requiredLevel
                                ) || 75,

                            importance

                        });

                    } else {

                        missingSkills.push({

                            skill:
                                required.skill,

                            requiredLevel:
                                Number(
                                    required.requiredLevel
                                ) || 75,

                            importance

                        });

                    }

                }

                // ==========================================
                // SKILL MATCH %
                // ==========================================

                const skillMatch =
                    totalWeight > 0

                        ? Math.round(
                            (
                                matchedWeight /
                                totalWeight
                            ) * 100
                        )

                        : 0;

                // ==========================================
                // ROLE RELEVANCE
                // ==========================================

                const normalizedJobTitle =
                    normalize(
                        job.title
                    );

                const roleWords =
                    normalizedTargetRole
                        .split(' ')
                        .filter(
                            word =>
                                word.length >= 3
                        );

                const matchingRoleWords =
                    roleWords.filter(
                        word =>
                            normalizedJobTitle
                                .includes(word)
                    );

                const roleRelevance =
                    roleWords.length > 0

                        ? Math.round(
                            (
                                matchingRoleWords.length /
                                roleWords.length
                            ) * 100
                        )

                        : 0;

                // ==========================================
                // FINAL MATCH
                //
                // 85% = required skill coverage
                // 15% = target-role relevance
                // ==========================================

                const finalMatch =
                    Math.round(

                        skillMatch * 0.85 +

                        roleRelevance * 0.15

                    );

                return {

                    jobId:
                        job.id,

                    company:
                        job.company_name,

                    title:
                        job.title,

                    employmentType:
                        job.employment_type,

                    experienceMin:
                        Number(
                            job.experience_min
                        ) || 0,

                    experienceMax:
                        Number(
                            job.experience_max
                        ) || 0,

                    openings:
                        Number(
                            job.openings
                        ) || 0,

                    postedAt:
                        job.posted_at,

                    observedAt:
                        job.observed_at,

                    matchPercentage:
                        Math.min(
                            100,
                            Math.max(
                                0,
                                finalMatch
                            )
                        ),

                    skillMatchPercentage:
                        skillMatch,

                    roleRelevancePercentage:
                        roleRelevance,

                    requiredSkillCount:
                        requiredSkills.length,

                    matchedSkillCount:
                        matchedSkills.length,

                    matchedSkills,

                    missingSkills

                };

            }
        );

    // =====================================================
    // 6. BEST JOBS FIRST
    // =====================================================

    jobMatches.sort(
        (a, b) => {

            if (
                b.matchPercentage !==
                a.matchPercentage
            ) {

                return (
                    b.matchPercentage -
                    a.matchPercentage
                );

            }

            return (
                b.matchedSkillCount -
                a.matchedSkillCount
            );

        }
    );

    // =====================================================
    // 7. COMMON SKILL GAPS
    // =====================================================

    const gapMap =
        new Map();

    for (
        const job
        of jobMatches
    ) {

        for (
            const missing
            of job.missingSkills
        ) {

            const key =
                String(
                    missing.skill
                )
                    .trim()
                    .toLowerCase();

            const existing =
                gapMap.get(key);

            if (existing) {

                existing.jobCount += 1;

                existing.totalImportance +=
                    Number(
                        missing.importance
                    ) || 0;

                existing.maxRequiredLevel =
                    Math.max(
                        existing.maxRequiredLevel,
                        Number(
                            missing.requiredLevel
                        ) || 0
                    );

            } else {

                gapMap.set(
                    key,
                    {

                        skill:
                            missing.skill,

                        jobCount:
                            1,

                        totalImportance:
                            Number(
                                missing.importance
                            ) || 0,

                        maxRequiredLevel:
                            Number(
                                missing.requiredLevel
                            ) || 0

                    }
                );

            }

        }

    }

    // =====================================================
    // 8. PRIORITIZE GAPS
    // =====================================================

    const priorityGaps =
        Array.from(
            gapMap.values()
        )

            .map(
                gap => {

                    const averageImportance =
                        Math.round(
                            gap.totalImportance /
                            gap.jobCount
                        );

                    const priorityScore =
                        Math.round(

                            gap.jobCount *
                            averageImportance

                        );

                    let priority =
                        'Low';

                    if (
                        priorityScore >= 150
                    ) {

                        priority =
                            'High';

                    } else if (
                        priorityScore >= 75
                    ) {

                        priority =
                            'Medium';

                    }

                    return {

                        skill:
                            gap.skill,

                        jobCount:
                            gap.jobCount,

                        averageImportance,

                        requiredLevel:
                            gap.maxRequiredLevel,

                        priorityScore,

                        priority

                    };

                }
            )

            .sort(
                (a, b) =>
                    b.priorityScore -
                    a.priorityScore
            )

            .slice(
                0,
                10
            );

    // =====================================================
    // 9. OVERALL MARKET MATCH
    // =====================================================

    const overallMarketMatch =
        jobMatches.length > 0

            ? Math.round(

                jobMatches.reduce(
                    (
                        total,
                        job
                    ) =>
                        total +
                        job.matchPercentage,

                    0
                )

                /

                jobMatches.length

            )

            : 0;

    // =====================================================
    // 10. UNIQUE COMPANIES
    // =====================================================

    const companies =
        new Set(

            jobMatches

                .map(
                    job =>
                        job.company
                )

                .filter(Boolean)

        );

    // =====================================================
    // 11. RETURN MARKET INTELLIGENCE
    // =====================================================

    return {

        resumeSkills,

        resumeSkillCount:
            resumeSkills.length,

        jobsAnalyzed:
            jobMatches.length,

        companiesAnalyzed:
            companies.size,

        overallMarketMatch,

        topJobMatches:
            jobMatches.slice(
                0,
                20
            ),

        priorityGaps

    };

}
const inferRole = (text) => {

    const lower =
        normalize(text);

    const roles = [

        {
            name:
                'Backend Developer',

            terms: [
                'backend',
                'backend developer',
                'node.js',
                'nodejs',
                'express',
                'rest api',
                'api development',
                'microservices'
            ]
        },

        {
            name:
                'Frontend Developer',

            terms: [
                'frontend',
                'front end',
                'frontend developer',
                'react',
                'javascript',
                'typescript',
                'html',
                'css'
            ]
        },

        {
            name:
                'Full Stack Developer',

            terms: [
                'full stack',
                'fullstack',
                'frontend and backend',
                'mern',
                'mean stack'
            ]
        },

        {
            name:
                'Data Analyst',

            terms: [
                'data analyst',
                'data analysis',
                'power bi',
                'tableau',
                'pandas',
                'sql analytics'
            ]
        },

        {
            name:
                'Data Scientist',

            terms: [
                'data scientist',
                'data analysis',
                'machine learning',
                'statistics',
                'predictive modeling',
                'deep learning'
            ]
        },

        {
            name:
                'Machine Learning Engineer',

            terms: [
                'machine learning engineer',
                'ml engineer',
                'machine learning',
                'model deployment',
                'mlops'
            ]
        },

        {
            name:
                'DevOps Engineer',

            terms: [
                'devops',
                'docker',
                'kubernetes',
                'ci/cd',
                'jenkins',
                'deployment',
                'infrastructure'
            ]
        },

        {
            name:
                'Cloud Engineer',

            terms: [
                'cloud engineer',
                'aws',
                'azure',
                'gcp',
                'cloud infrastructure'
            ]
        },

        {
            name:
                'Cybersecurity Analyst',

            terms: [
                'cybersecurity',
                'cyber security',
                'network security',
                'ethical hacking',
                'penetration testing'
            ]
        }
    ];

    let bestRole = null;
    let bestScore = 0;

    for (const role of roles) {

        const matches =
            role.terms.filter(
                term =>
                    lower.includes(term)
            );

        const score =
            Math.min(
                100,
                Math.round(
                    (matches.length /
                        role.terms.length) *
                    100
                )
            );

        if (score > bestScore) {

            bestScore =
                score;

            bestRole =
                role.name;
        }
    }

    return {
        role:
            bestRole ||
            'Software Developer',

        confidence:
            bestScore
    };
};

// =========================================================
// GROQ CONFIGURATION
// =========================================================

function getGroqModels() {

    const configured =
        String(
            process.env.GROQ_MODEL || ''
        )
            .trim()
            .replace(
                /^['"]|['"]$/g,
                ''
            )
            .replace(
                /^GROQ_MODEL\s*=\s*/i,
                ''
            )
            .trim()
            .replace(
                /^['"]|['"]$/g,
                ''
            );

    const fallbackModels = [
        'qwen/qwen3.8-27b',
        'openai/gpt-oss-20b',
        'openai/gpt-oss-120b'
    ];

    const models = [];

    if (configured) {
        models.push(configured);
    }

    for (const model of fallbackModels) {

        if (!models.includes(model)) {
            models.push(model);
        }
    }

    return models;
}

// =========================================================
// GROQ GEN-AI
// =========================================================

async function generateAI({
    system,
    user,
    temperature = 0.2,
    maxTokens = 1200
}) {

    const apiKey =
        String(
            process.env.GROQ_API_KEY || ''
        ).trim();

    if (!apiKey) {

        throw new Error(
            'GROQ_API_KEY is not configured'
        );
    }

    const models =
        getGroqModels();

    let lastError = null;

    for (const model of models) {

        try {

            console.log(
                `Trying Groq model: ${model}`
            );

            const response =
                await fetch(
                    'https://api.groq.com/openai/v1/chat/completions',
                    {
                        method:
                            'POST',

                        headers: {

                            Authorization:
                                `Bearer ${apiKey}`,

                            'Content-Type':
                                'application/json'
                        },

                        body:
                            JSON.stringify({

                                model,

                                temperature,

                                max_tokens:
                                    maxTokens,

                                messages: [

                                    {
                                        role:
                                            'system',

                                        content:
                                            system
                                    },

                                    {
                                        role:
                                            'user',

                                        content:
                                            user
                                    }

                                ]
                            })
                    }
                );

            const responseText =
                await response.text();

            if (!response.ok) {

                lastError =
                    new Error(
                        `Groq error ${response.status}: ${responseText}`
                    );

                if (
                    response.status === 404 ||
                    response.status === 400 ||
                    response.status === 429 ||
                    response.status === 500 ||
                    response.status === 502 ||
                    response.status === 503 ||
                    response.status === 504
                ) {

                    console.warn(
                        `Model ${model} unavailable (${response.status}). Trying fallback model...`
                    );

                    continue;
                }

                throw lastError;
            }

            let data;

            try {

                data =
                    JSON.parse(
                        responseText
                    );

            } catch {

                throw new Error(
                    'Groq returned invalid JSON'
                );
            }

            const content =
                data
                    ?.choices?.[0]
                    ?.message?.content;

            if (!content) {

                throw new Error(
                    `Groq returned an empty AI response from ${model}`
                );
            }

            console.log(
                `Groq success with model: ${model}`
            );

            return {
                content,
                model
            };

        } catch (error) {

            lastError =
                error;

            console.warn(
                `Groq model ${model} failed: ${error.message}`
            );

            const message =
                String(
                    error?.message || ''
                );

            if (
                message.includes(
                    'Groq error 429'
                ) ||
                message.includes(
                    'Groq error 502'
                ) ||
                message.includes(
                    'Groq error 503'
                ) ||
                message.includes(
                    'Groq error 504'
                ) ||
                message.includes(
                    'temporarily rate-limited'
                )
            ) {

                continue;
            }

            throw error;
        }
    }

    throw (
        lastError ||
        new Error(
            'All Groq models failed'
        )
    );
}

// =========================================================
// AI JSON PARSER
// =========================================================

function parseAIJson(text) {

    const cleaned =
        String(text || '')
            .replace(
                /```json/gi,
                ''
            )
            .replace(
                /```/g,
                ''
            )
            .trim();

    const start =
        cleaned.indexOf('{');

    const end =
        cleaned.lastIndexOf('}');

    if (
        start === -1 ||
        end === -1
    ) {

        throw new Error(
            'AI returned invalid JSON'
        );
    }

    try {

        return JSON.parse(
            cleaned.slice(
                start,
                end + 1
            )
        );

    } catch {

        throw new Error(
            'AI returned malformed JSON'
        );
    }
}

// =========================================================
// AI JOB ANALYZER
// =========================================================

r.post(
    '/analyze-job',
    async (req, res) => {

        try {

            const description =
                String(
                    req.body?.description ||
                    req.body?.jobDescription ||
                    req.body?.text ||
                    ''
                ).trim();

            if (
                description.length < 20
            ) {

                return res.status(400).json({
                    error:
                        'Job description must contain at least 20 characters'
                });
            }

            // =================================================
            // 1. LOAD LIVE SKILLS
            // =================================================

            const skillsResult =
                await pool.query(`
                    SELECT
                        s.id,
                        s.name,
                        COALESCE(
                            ARRAY_AGG(
                                DISTINCT sa.alias
                            )
                            FILTER (
                                WHERE sa.alias IS NOT NULL
                            ),
                            '{}'
                        ) AS aliases
                    FROM skills s
                    LEFT JOIN skill_aliases sa
                        ON LOWER(
                            sa.skill_id::text
                        )
                        =
                        LOWER(
                            s.id::text
                        )
                    GROUP BY
                        s.id,
                        s.name
                    ORDER BY
                        s.name
                `);

            const skillDictionary =
                skillsResult.rows.map(
                    skill => ({
                        id:
                            skill.id,

                        name:
                            skill.name,

                        aliases:
                            skill.aliases || []
                    })
                );

            // =================================================
            // 2. GEN-AI ANALYSIS
            // =================================================

            const aiResult =
                await generateAI({

                    system: `
You are the SkillBridge AI Job Intelligence Agent.

Analyze the provided job description.

Return ONLY valid JSON.

Required JSON format:

{
  "role": "string",
  "roleConfidence": 0,
  "experienceMin": 0,
  "experienceMax": 0,
  "employmentType": "string",
  "skills": [
    {
      "name": "string",
      "importance": 1,
      "reason": "string"
    }
  ],
  "summary": "string"
}

Rules:
- Extract only skills explicitly supported by the job description.
- Do not invent requirements.
- importance must be between 1 and 5.
- roleConfidence must be between 0 and 100.
- experience values must be numbers.
- Keep summary concise.
- Return JSON only.
`,

                    user: `
JOB DESCRIPTION:

${description}

SKILLS AVAILABLE IN THE SKILLBRIDGE DATABASE:

${JSON.stringify(
                        skillDictionary
                    )}
`
                });

            const aiResponse =
                aiResult.content;

            const modelUsed =
                aiResult.model;

            const parsed =
                parseAIJson(
                    aiResponse
                );

            // =================================================
            // 3. VALIDATE AI SKILLS
            // =================================================

            const detectedSkills = [];

            for (
                const item of
                (
                    Array.isArray(
                        parsed.skills
                    )
                        ? parsed.skills
                        : []
                )
            ) {

                const requestedName =
                    normalize(
                        item.name
                    );

                const match =
                    skillDictionary.find(
                        skill => {

                            const skillName =
                                normalize(
                                    skill.name
                                );

                            const aliases =
                                skill.aliases
                                    .map(
                                        normalize
                                    );

                            return (
                                skillName ===
                                requestedName ||

                                aliases.includes(
                                    requestedName
                                )
                            );
                        }
                    );

                if (!match) {
                    continue;
                }

                detectedSkills.push({

                    id:
                        match.id,

                    name:
                        match.name,

                    importance:
                        Math.min(
                            5,
                            Math.max(
                                1,
                                Number(
                                    item.importance
                                ) || 3
                            )
                        ),

                    reason:
                        String(
                            item.reason || ''
                        )
                });
            }

            // =================================================
            // 4. FALLBACK ROLE DETECTION
            // =================================================

            const roleInfo =
                inferRole(
                    description
                );

            const role =
                String(
                    parsed.role || ''
                ).trim() ||
                roleInfo.role;

            const roleConfidence =
                Math.min(
                    100,
                    Math.max(
                        0,
                        Number(
                            parsed.roleConfidence
                        ) ||
                        roleInfo.confidence
                    )
                );

            // =================================================
            // 5. LIVE MARKET DEMAND
            // =================================================

            let market = [];

            const skillIds =
                detectedSkills.map(
                    skill =>
                        skill.id
                );

            if (
                skillIds.length > 0
            ) {

                const marketResult =
                    await pool.query(
                        `
                        SELECT
                            s.id,
                            s.name,

                            COUNT(
                                DISTINCT
                                jps.job_posting_id
                            )::int
                                AS posting_count,

                            COALESCE(
                                SUM(
                                    jp.openings
                                ),
                                0
                            )::int
                                AS openings,

                            ROUND(
                                AVG(
                                    COALESCE(
                                        jps.importance,
                                        1
                                    )
                                )::numeric,
                                2
                            )
                                AS average_importance

                        FROM skills s

                        JOIN job_posting_skills jps
                            ON jps.skill_id =
                               s.id

                        JOIN job_postings jp
                            ON jp.id =
                               jps.job_posting_id

                        WHERE
                            s.id =
                                ANY(
                                    $1::uuid[]
                                )

                            AND jp.posted_at >=
                                NOW() -
                                INTERVAL '180 days'

                        GROUP BY
                            s.id,
                            s.name

                        ORDER BY
                            posting_count DESC,
                            openings DESC
                        `,
                        [skillIds]
                    );

                market =
                    marketResult.rows;
            }

            // =================================================
            // 6. DISTRICT DEMAND
            // =================================================

            const districtResult =
                await pool.query(`
                    SELECT
                        d.name,

                        COUNT(
                            DISTINCT jp.id
                        )::int AS postings,

                        COALESCE(
                            SUM(
                                jp.openings
                            ),
                            0
                        )::int AS openings

                    FROM districts d

                    JOIN job_postings jp
                        ON jp.district_id =
                           d.id

                    WHERE
                        jp.posted_at >=
                            NOW() -
                            INTERVAL '180 days'

                    GROUP BY
                        d.id,
                        d.name

                    ORDER BY
                        postings DESC,
                        openings DESC

                    LIMIT 10
                `);

            // =================================================
            // 7. STUDENT TALENT POOL
            // =================================================

            const candidatesResult =
                await pool.query(`
                    SELECT
                        COUNT(*)::int
                            AS count
                    FROM users
                    WHERE role =
                        'student'
                `);

            // =================================================
            // 8. FINAL RESPONSE
            // =================================================

            return res.json({

                success:
                    true,

                role:
                    role,

                roleConfidence:
                    roleConfidence,

                experienceMin:
                    Number(
                        parsed.experienceMin
                    ) || 0,

                experienceMax:
                    Number(
                        parsed.experienceMax
                    ) || 0,

                employmentType:
                    String(
                        parsed.employmentType ||
                        ''
                    ).trim(),

                skills:
                    detectedSkills,

                summary:
                    String(
                        parsed.summary ||
                        ''
                    ).trim(),

                marketDemand:
                    market,

                districtDemand:
                    districtResult.rows,

                studentTalentPool:
                    candidatesResult
                        .rows[0]
                        ?.count || 0,

                model:
                    modelUsed
            });

        } catch (error) {

            console.error(
                'AI Job Analyzer error:',
                error
            );

            return res.status(500).json({
                error:
                    'Job analysis failed',

                message:
                    error.message
            });
        }
    }
);

// =========================================================
// AI SKILL EXTRACTION
// =========================================================

r.post(
    '/extract-skills',
    async (req, res) => {

        try {

            const text =
                String(
                    req.body?.jobDescription ||
                    req.body?.description ||
                    req.body?.text ||
                    ''
                ).trim();

            if (!text) {

                return res.status(400).json({
                    error:
                        'jobDescription required'
                });
            }

            const result =
                await pool.query(`
                    SELECT
                        s.id,
                        s.name,
                        COALESCE(
                            ARRAY_AGG(
                                DISTINCT sa.alias
                            )
                            FILTER (
                                WHERE sa.alias IS NOT NULL
                            ),
                            '{}'
                        ) AS aliases
                    FROM skills s
                    LEFT JOIN skill_aliases sa
                        ON LOWER(
                            sa.skill_id::text
                        )
                        =
                        LOWER(
                            s.id::text
                        )
                    GROUP BY
                        s.id,
                        s.name
                    ORDER BY
                        s.name
                `);

            const detected = [];

            for (
                const skill of result.rows
            ) {

                const score =
                    similarityScore(
                        text,
                        skill.name,
                        skill.aliases || []
                    );

                if (score >= 70) {

                    detected.push({

                        skillId:
                            skill.id,

                        skill:
                            skill.name,

                        confidence:
                            score,

                        aliases:
                            skill.aliases || []
                    });
                }
            }

            detected.sort(
                (a, b) =>
                    b.confidence -
                    a.confidence
            );

            const roleInfo =
                inferRole(
                    text
                );

            return res.json({

                success:
                    true,

                role:
                    roleInfo.role,

                roleConfidence:
                    roleInfo.confidence,

                skills:
                    detected,

                skillCount:
                    detected.length,

                source:
                    'postgresql',

                message:
                    detected.length > 0
                        ? 'Skills extracted and matched against the live skill database.'
                        : 'No matching skills were found in the current skill database.'
            });

        } catch (error) {

            console.error(
                'AI skill extraction error:',
                error
            );

            return res.status(500).json({
                error:
                    'Failed to extract skills'
            });
        }
    }
);

// =========================================================
// ATS ANALYSIS
// =========================================================

const keywords = [

    'rest api',
    'database',
    'system design',
    'docker',
    'container',
    'cloud',
    'sql',
    'git',
    'testing',
    'ci/cd'

];

const verbs = [

    'led',
    'built',
    'designed',
    'implemented',
    'improved',
    'increased',
    'managed',
    'created',
    'developed',
    'optimized',
    'launched',
    'reduced',
    'automated'

];

// =========================================================
// PDF RESUME ATS ENDPOINT
// =========================================================

r.post(
    '/ats',
    atsUpload.single('file'),
    async (req, res) => {

        try {

            let text = '';

            // =================================================
            // PDF UPLOAD
            // =================================================

            if (req.file) {

                const isPdf =
                    req.file.mimetype ===
                    'application/pdf' ||

                    req.file.originalname
                        .toLowerCase()
                        .endsWith('.pdf');

                if (!isPdf) {

                    return res.status(400).json({

                        error:
                            'Only PDF resume files are allowed.'
                    });
                }

                const parser =
                    new PDFParse({
                        data:
                            req.file.buffer
                    });

                const parsed =
                    await parser.getText();

                text =
                    String(
                        parsed?.text || ''
                    );

                await parser.destroy();
            }

            // =================================================
            // OLD JSON RESUME SUPPORT
            // =================================================

            else {

                text =
                    String(
                        req.body?.resume ||
                        ''
                    );
            }

            text =
                text.trim();

            // =================================================
            // EMPTY TEXT CHECK
            // =================================================

            if (!text) {

                return res.status(400).json({

                    error:
                        'Unable to extract text from resume PDF. Please upload a text-based PDF.'
                });
            }

            // =================================================
            // RESUME DOCUMENT VALIDATION
            // =================================================

            const normalizedResumeText =
                text
                    .toLowerCase()
                    .replace(
                        /\s+/g,
                        ' '
                    )
                    .trim();

            const resumeIndicators = [

                'resume',
                'curriculum vitae',
                'education',
                'skills',
                'experience',
                'projects',
                'certifications',
                'summary',
                'objective',
                'linkedin',
                'github',
                'email',
                'phone',
                'contact',
                'technical skills',
                'work experience',
                'internship'

            ];

            const nonResumeIndicators = [

                'question paper',
                'question bank',
                'examination',
                'mid examination',
                'mid-term examination',
                'lecture notes',
                'maximum marks',
                'instructions',
                'database management systems',
                'dbms',
                'course outcome',
                'course outcomes',
                'answer all questions',
                'part a',
                'part b'

            ];

            const resumeMatches =
                resumeIndicators.filter(
                    indicator =>
                        normalizedResumeText.includes(
                            indicator
                        )
                );

            const nonResumeMatches =
                nonResumeIndicators.filter(
                    indicator =>
                        normalizedResumeText.includes(
                            indicator
                        )
                );

            // =================================================
            // IMPROVED RESUME DETECTION
            // Uses multiple resume signals instead of requiring
            // exactly 3 indicator matches.
            // =================================================

            const resumeSignals = [

                // Personal/contact information
                /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/.test(
                    normalizedResumeText
                ),

                /\b(?:phone|mobile|contact|email)\b/.test(
                    normalizedResumeText
                ),

                // Common resume sections
                /\b(?:summary|profile|objective|about me)\b/.test(
                    normalizedResumeText
                ),

                /\b(?:experience|work experience|employment|internship)\b/.test(
                    normalizedResumeText
                ),

                /\b(?:education|academic|qualification|degree)\b/.test(
                    normalizedResumeText
                ),

                /\b(?:skills|technical skills|technical expertise)\b/.test(
                    normalizedResumeText
                ),

                /\b(?:projects|project experience|personal projects)\b/.test(
                    normalizedResumeText
                ),

                /\b(?:certifications|certificates|achievements)\b/.test(
                    normalizedResumeText
                ),

                // Technology / career terminology
                /\b(?:developer|engineer|analyst|designer|manager|intern|software|technology|programming)\b/.test(
                    normalizedResumeText
                ),

                // Existing indicator system
                resumeMatches.length >= 2

            ];

            const resumeSignalScore =
                resumeSignals.filter(Boolean).length;

            // Strong academic/exam/document signals
            const strongNonResume =
                nonResumeMatches.length >= 4;

            // Accept when the document has enough independent
            // resume characteristics and is not strongly
            // identified as another document type.
            const looksLikeResume =
                resumeSignalScore >= 3 &&
                (
                    !strongNonResume ||
                    resumeSignalScore > nonResumeMatches.length
                );

            if (!looksLikeResume) {

                return res.status(400).json({

                    success:
                        false,

                    isResume:
                        false,

                    validResume:
                        false,

                    documentType:
                        'non-resume',

                    message:
                        'This PDF does not appear to be a resume. Please upload your actual resume PDF.'
                });
            }

            // =================================================
            // TARGET ROLE
            // =================================================

            const targetRole =
                String(
                    req.body?.targetRole ||
                    'Backend Developer'
                ).trim();

            const lower =
                text.toLowerCase();

            // =================================================
            // KEYWORD MATCH
            // =================================================

            const matched =
                keywords.filter(
                    keyword =>
                        lower.includes(
                            keyword
                        )
                );

            const missing =
                keywords.filter(
                    keyword =>
                        !lower.includes(
                            keyword
                        )
                );

            const keyword =
                matched.length /
                keywords.length *
                100;

            // =================================================
            // CONTACT INFORMATION
            // =================================================

            const hasEmail =
                /\S+@\S+\.\S+/.test(
                    text
                );

            const hasPhone =
                /(\+?\d[\d\-\s]{8,}\d)/.test(
                    text
                );

            // =================================================
            // STRUCTURE
            // =================================================

            const structure =
                [
                    hasEmail ||
                    hasPhone,

                    /\bskills\b/i.test(
                        text
                    ),

                    /\bexperience\b/i.test(
                        text
                    ),

                    /\beducation\b/i.test(
                        text
                    )
                ].filter(
                    Boolean
                ).length /
                4 *
                100;

            // =================================================
            // QUANTIFIED IMPACT
            // =================================================

            const nums =
                (
                    text.match(
                        /\d+(?:\.\d+)?%|\b\d{2,}\b/g
                    ) || []
                ).length;

            const impact =
                Math.min(

                    100,

                    nums * 18 +

                    verbs.filter(
                        verb =>
                            lower.includes(
                                verb
                            )
                    ).length * 6
                );

            // =================================================
            // RESUME LENGTH
            // =================================================

            const words =
                text
                    .trim()
                    .split(/\s+/)
                    .length;

            const length =

                words < 80
                    ? 35

                    : words < 150
                        ? 65

                        : words <= 500
                            ? 100

                            : words <= 800
                                ? 85

                                : 60;

            // =================================================
            // FORMATTING
            // =================================================

            const formatting =
                /\t{2,}|\|{2,}/.test(
                    text
                )
                    ? 55
                    : 92;

            // =================================================
            // OVERALL ATS SCORE
            // =================================================

            const overall =
                Math.round(

                    keyword * 0.30 +

                    structure * 0.20 +

                    impact * 0.20 +

                    length * 0.15 +

                    formatting * 0.15
                );

            // =================================================
            // BASIC ATS FEEDBACK
            // =================================================

            const issues = [];

            if (!hasEmail) {

                issues.push(
                    'Add a professional email address.'
                );
            }

            if (!hasPhone) {

                issues.push(
                    'Add a phone number so recruiters can contact you.'
                );
            }

            if (!/\bskills\b/i.test(text)) {

                issues.push(
                    'Add a clearly labeled Skills section.'
                );
            }

            if (!/\bexperience\b/i.test(text)) {

                issues.push(
                    'Add an Experience section or relevant internship experience.'
                );
            }

            if (!/\beducation\b/i.test(text)) {

                issues.push(
                    'Add an Education section with your degree and institution.'
                );
            }

            if (!nums) {

                issues.push(
                    'Add measurable results such as percentages, numbers, performance improvements, or project impact.'
                );
            }

            if (missing.length) {

                issues.push(
                    `Missing important ${targetRole} keywords: ${missing
                        .slice(0, 5)
                        .join(', ')}.`
                );
            }
            // =================================================
            // MARKET-BASED RESUME INTELLIGENCE
            // =================================================
            //
            // Compare the uploaded resume against the current
            // SkillBridge job market stored in PostgreSQL.
            //
            // This runs independently from ATS scoring, so an
            // ATS failure does not destroy market analysis.
            // =================================================

            let marketMatch = {

                resumeSkills: [],

                resumeSkillCount: 0,

                jobsAnalyzed: 0,

                companiesAnalyzed: 0,

                overallMarketMatch: 0,

                topJobMatches: [],

                priorityGaps: []

            };

            try {

                marketMatch =
                    await analyzeResumeMarketMatch({

                        resumeText:
                            text,

                        targetRole

                    });

                console.log(
                    'Resume market analysis:',
                    {
                        jobs:
                            marketMatch.jobsAnalyzed,

                        companies:
                            marketMatch.companiesAnalyzed,

                        marketMatch:
                            marketMatch.overallMarketMatch,

                        resumeSkills:
                            marketMatch.resumeSkillCount
                    }
                );

            } catch (marketError) {

                console.error(
                    'Resume market matching failed:',
                    marketError
                );

            }
            // =================================================
            // REAL AI RESUME FEEDBACK
            // =================================================

            let aiFeedback = [];

            try {

                const aiResult =
                    await generateAI({

                        system: `
You are an expert ATS resume reviewer for SkillBridge AI.

Review the student's resume for the target role.

Return ONLY valid JSON in this exact format:

{
  "feedback": [
    "feedback point 1",
    "feedback point 2",
    "feedback point 3",
    "feedback point 4",
    "feedback point 5"
  ]
}

Rules:
- Give practical resume improvement suggestions.
- Focus on ATS compatibility.
- Check skills, projects, experience, achievements, keywords and clarity.
- Compare the resume with the target role.
- Do not invent information about the student.
- Do not rewrite the entire resume.
- Each feedback point must be short and actionable.
- Return 3 to 5 useful feedback points.
- JSON only.
`,

                        user: `
TARGET ROLE:
${targetRole}

RESUME TEXT:
${text}
`
                    });

                const parsedFeedback =
                    parseAIJson(
                        aiResult.content
                    );

                if (
                    Array.isArray(
                        parsedFeedback.feedback
                    )
                ) {

                    aiFeedback =
                        parsedFeedback.feedback
                            .map(
                                item =>
                                    String(
                                        item
                                    ).trim()
                            )
                            .filter(Boolean)
                            .slice(0, 5);
                }

            } catch (aiError) {

                console.warn(
                    'AI resume feedback unavailable:',
                    aiError.message
                );
            }

            // =================================================
            // COMBINE FEEDBACK
            // =================================================

            const combinedIssues = [
                ...aiFeedback,
                ...issues
            ]
                .filter(Boolean)
                .filter(
                    (item, index, array) =>
                        array.indexOf(item) ===
                        index
                )
                .slice(0, 8);

            if (!combinedIssues.length) {

                combinedIssues.push(
                    'Your resume has a strong ATS-ready structure. Continue tailoring keywords and achievements for the target role.'
                );
            }

            // =================================================
            // RESPONSE
            // =================================================

            return res.json({

                overall,

                targetRole,

                categories: [

                    {
                        name:
                            'Keyword match',

                        score:
                            Math.round(
                                keyword
                            )
                    },

                    {
                        name:
                            'Structure & sections',

                        score:
                            Math.round(
                                structure
                            )
                    },

                    {
                        name:
                            'Quantified impact',

                        score:
                            Math.round(
                                impact
                            )
                    },

                    {
                        name:
                            'Length',

                        score:
                            length
                    },

                    {
                        name:
                            'Formatting',

                        score:
                            formatting
                    }

                ],

                matchedKeywords:
                    matched,

                missingKeywords:
                    missing,

                issues:
                    combinedIssues,

                marketMatch

            });

        } catch (error) {

            console.error(
                'ATS resume analysis error:',
                error
            );

            if (
                error?.message
                    ?.toLowerCase()
                    .includes('pdf')
            ) {

                return res.status(400).json({

                    error:
                        'Unable to read the uploaded PDF. Please upload a valid text-based PDF resume.'
                });
            }

            return res.status(500).json({

                error:
                    'Unable to analyze the resume PDF.'
            });
        }
    }
);

// =========================================================
// REAL DYNAMIC AI CHAT
// =========================================================

r.post(
    '/chat',
    async (req, res) => {

        try {

            const message =
                String(
                    req.body?.message ||
                    ''
                ).trim();

            if (!message) {

                return res.status(400).json({

                    success:
                        false,

                    error:
                        'Message is required'
                });
            }

            const context =
                req.body?.context ||
                {};

            const role =
                String(
                    req.body?.role ||
                    context?.role ||
                    req.user?.role ||
                    'student'
                ).toLowerCase();

            // =================================================
            // LIVE PLATFORM DATA
            // =================================================

            const liveData = {

                studentCount:
                    0,

                jobMarket:
                    {},

                topDemandSkills:
                    [],

                collegeStats:
                    {},

                industryStats:
                    {}
            };

            // =================================================
            // STUDENT COUNT
            // =================================================

            try {

                const result =
                    await pool.query(`
                        SELECT
                            COUNT(*)::int
                                AS count
                        FROM users
                        WHERE role =
                            'student'
                    `);

                liveData.studentCount =
                    result.rows[0]
                        ?.count || 0;

            } catch (error) {

                console.error(
                    'AI live student count error:',
                    error.message
                );
            }

            // =================================================
            // JOB MARKET
            // =================================================

            try {

                const result =
                    await pool.query(`
                        SELECT
                            COUNT(*)::int
                                AS total_postings,

                            COALESCE(
                                SUM(openings),
                                0
                            )::int
                                AS total_openings

                        FROM job_postings

                        WHERE
                            posted_at >=
                                NOW() -
                                INTERVAL '180 days'
                    `);

                liveData.jobMarket = {

                    totalPostings:
                        result.rows[0]
                            ?.total_postings || 0,

                    totalOpenings:
                        result.rows[0]
                            ?.total_openings || 0
                };

            } catch (error) {

                console.error(
                    'AI live job market error:',
                    error.message
                );
            }

            // =================================================
            // TOP DEMAND SKILLS
            // =================================================

            try {

                const result =
                    await pool.query(`
                        SELECT
                            s.name,

                            COUNT(*)::int
                                AS demand_count

                        FROM job_posting_skills jps

                        JOIN skills s
                            ON s.id =
                               jps.skill_id

                        JOIN job_postings jp
                            ON jp.id =
                               jps.job_posting_id

                        WHERE
                            jp.posted_at >=
                                NOW() -
                                INTERVAL '180 days'

                        GROUP BY
                            s.id,
                            s.name

                        ORDER BY
                            demand_count DESC

                        LIMIT 10
                    `);

                liveData.topDemandSkills =
                    result.rows.map(
                        row => ({

                            skill:
                                row.name,

                            demand:
                                row.demand_count
                        })
                    );

            } catch (error) {

                console.error(
                    'AI live demand skills error:',
                    error.message
                );
            }

            // =================================================
            // COLLEGE DATA
            // =================================================

            if (
                role === 'college' ||
                role === 'admin'
            ) {

                try {

                    const result =
                        await pool.query(`
                            SELECT
                                COUNT(*)::int
                                    AS total_students
                            FROM users
                            WHERE role =
                                'student'
                        `);

                    liveData.collegeStats = {

                        totalStudents:
                            result.rows[0]
                                ?.total_students ||
                            0
                    };

                } catch (error) {

                    console.error(
                        'AI college stats error:',
                        error.message
                    );
                }
            }

            // =================================================
            // INDUSTRY DATA
            // =================================================

            if (
                role === 'industry' ||
                role === 'admin'
            ) {

                try {

                    const result =
                        await pool.query(`
                            SELECT
                                COUNT(*)::int
                                    AS total_jobs,

                                COALESCE(
                                    SUM(openings),
                                    0
                                )::int
                                    AS total_openings

                            FROM job_postings

                            WHERE
                                posted_at >=
                                    NOW() -
                                    INTERVAL '180 days'
                        `);

                    liveData.industryStats = {

                        totalJobs:
                            result.rows[0]
                                ?.total_jobs ||
                            0,

                        totalOpenings:
                            result.rows[0]
                                ?.total_openings ||
                            0
                    };

                } catch (error) {

                    console.error(
                        'AI industry stats error:',
                        error.message
                    );
                }
            }

            // =================================================
            // SEND DATA TO AI
            // =================================================

            const aiContext = {

                ...context,

                role,

                livePlatformData:
                    liveData
            };

            const result =
                await generatePreferredAnswer({

                    message,

                    role,

                    context:
                        aiContext
                });

            return res.json({

                success:
                    true,

                answer:
                    result.answer,

                role,

                model:
                    result.model,

                source:
                    `${result.provider || 'Gemini'} + SkillBridge live data`
            });

        } catch (error) {

            console.error(
                'AI CHAT ERROR:',
                error
            );

            const fallback = generatePlatformFallbackAnswer({
                message: req.body?.message || '',
                role: req.body?.role || 'student',
                context: req.body?.context || {}
            });

            return res.json({
                success: true,
                answer: fallback.answer,
                role: req.body?.role || 'student',
                model: fallback.model,
                source: 'SkillBridge Platform Fallback Engine'
            });
        }
    }
);

// =========================================================
// EXPORT
// =========================================================

export {
    r as aiRouter
};
