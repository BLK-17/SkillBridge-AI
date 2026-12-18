/*
 * ============================================================
 * SKILLBRIDGE ROADMAP KNOWLEDGE MODEL
 * ============================================================
 *
 * This file defines the career knowledge structure.
 *
 * IMPORTANT:
 * This is NOT the student's final roadmap.
 *
 * Roadmap.jsx uses this knowledge model together with:
 *
 *   - target role
 *   - current skill levels
 *   - target skill levels
 *   - available hours/week
 *   - target timeline
 *   - assessments
 *
 * to generate the student's personalized execution plan.
 * ============================================================
 */

export const ROADMAP_ROLES = {

    'Backend Developer': {

        title: 'Backend Developer',

        description:
            'Build APIs, databases, backend services and production-ready applications.',

        phases: [

            {
                id: 'foundations',

                title: 'Foundation',

                description:
                    'Build the programming and engineering foundations required for backend development.',

                skills: [
                    'Programming Fundamentals',
                    'Python',
                    'Git'
                ]
            },

            {
                id: 'core-backend',

                title: 'Core Backend',

                description:
                    'Learn data structures, SQL, database design and REST API development.',

                skills: [
                    'Data Structures',
                    'SQL',
                    'Database Design',
                    'REST APIs'
                ]
            },

            {
                id: 'backend-engineering',

                title: 'Backend Engineering',

                description:
                    'Build production-style backend services with FastAPI, testing and reliable engineering practices.',

                skills: [
                    'FastAPI',
                    'Testing'
                ]
            },

            {
                id: 'production',

                title: 'Production Engineering',

                description:
                    'Containerize, deploy and operate backend applications.',

                skills: [
                    'Docker',
                    'Cloud Readiness'
                ]
            },

            {
                id: 'career-readiness',

                title: 'Career Readiness',

                description:
                    'Demonstrate your skills through projects, assessments and a production-style capstone.',

                skills: [
                    'Backend Development'
                ]
            }

        ],

        nodes: [

            {
                id: 'programming-fundamentals',

                title: 'Programming Fundamentals',

                type: 'skill',

                category: 'Foundation',

                prerequisites: [],

                estimatedHours: 8,

                priority: 'high',

                description:
                    'Variables, control flow, functions, data structures basics and problem-solving.'
            },

            {
                id: 'python',

                title: 'Python',

                type: 'skill',

                category: 'Programming',

                prerequisites: [
                    'Programming Fundamentals'
                ],

                estimatedHours: 12,

                priority: 'high',

                description:
                    'Build practical Python skills for backend development.'
            },

            {
                id: 'git',

                title: 'Git',

                type: 'skill',

                category: 'Tools',

                prerequisites: [
                    'Programming Fundamentals'
                ],

                estimatedHours: 6,

                priority: 'medium',

                description:
                    'Version control, branching, commits, pull requests and collaborative workflows.'
            },

            {
                id: 'data-structures',

                title: 'Data Structures',

                type: 'skill',

                category: 'Core CS',

                prerequisites: [
                    'Programming Fundamentals',
                    'Python'
                ],

                estimatedHours: 14,

                priority: 'high',

                description:
                    'Arrays, maps, stacks, queues, trees, complexity and practical problem solving.'
            },

            {
                id: 'sql',

                title: 'SQL',

                type: 'skill',

                category: 'Database',

                prerequisites: [
                    'Programming Fundamentals'
                ],

                estimatedHours: 10,

                priority: 'high',

                description:
                    'Queries, joins, aggregation, indexes and relational data modeling.'
            },

            {
                id: 'database-design',

                title: 'Database Design',

                type: 'skill',

                category: 'Database',

                prerequisites: [
                    'SQL'
                ],

                estimatedHours: 10,

                priority: 'high',

                description:
                    'Schema design, relationships, constraints, normalization and migrations.'
            },

            {
                id: 'rest-apis',

                title: 'REST APIs',

                type: 'skill',

                category: 'Backend',

                prerequisites: [
                    'Python',
                    'SQL'
                ],

                estimatedHours: 12,

                priority: 'critical',

                description:
                    'HTTP, REST principles, CRUD endpoints, validation, authentication and error handling.'
            },

            {
                id: 'rest-api-project',

                title: 'Core REST API Project',

                type: 'project',

                category: 'Portfolio',

                prerequisites: [
                    'REST APIs',
                    'Database Design'
                ],

                estimatedHours: 14,

                priority: 'critical',

                description:
                    'Build a complete database-backed REST API demonstrating backend fundamentals.'
            },

            {
                id: 'fastapi',

                title: 'FastAPI',

                type: 'skill',

                category: 'Backend',

                prerequisites: [
                    'Python',
                    'REST APIs'
                ],

                estimatedHours: 12,

                priority: 'critical',

                description:
                    'Build typed, validated and production-oriented APIs using FastAPI.'
            },

            {
                id: 'testing',

                title: 'Backend Testing',

                type: 'skill',

                category: 'Engineering',

                prerequisites: [
                    'Python',
                    'REST APIs'
                ],

                estimatedHours: 10,

                priority: 'high',

                description:
                    'Unit testing, API testing, fixtures, edge cases and regression protection.'
            },

            {
                id: 'system-design-assessment',

                title: 'Practical System Design Assessment',

                type: 'assessment',

                category: 'Assessment',

                prerequisites: [
                    'REST APIs',
                    'Database Design',
                    'FastAPI'
                ],

                estimatedHours: 6,

                priority: 'high',

                description:
                    'Evaluate API, database, scalability, availability and trade-off reasoning.'
            },

            {
                id: 'docker',

                title: 'Docker',

                type: 'skill',

                category: 'DevOps',

                prerequisites: [
                    'Git',
                    'REST APIs'
                ],

                estimatedHours: 8,

                priority: 'high',

                description:
                    'Images, containers, Dockerfiles, networking, volumes and Compose.'
            },

            {
                id: 'docker-project',

                title: 'Containerize Project with Docker',

                type: 'project',

                category: 'Portfolio',

                prerequisites: [
                    'Docker',
                    'Core REST API Project'
                ],

                estimatedHours: 8,

                priority: 'high',

                description:
                    'Containerize the backend application and its supporting services.'
            },

            {
                id: 'cloud-readiness',

                title: 'Cloud Readiness',

                type: 'skill',

                category: 'Cloud',

                prerequisites: [
                    'Docker'
                ],

                estimatedHours: 10,

                priority: 'medium',

                description:
                    'Deployment, networking, environment configuration, monitoring and secure operations.'
            },

            {
                id: 'backend-capstone',

                title: 'Production Backend Capstone',

                type: 'project',

                category: 'Portfolio',

                prerequisites: [
                    'FastAPI',
                    'Testing',
                    'Docker',
                    'Database Design'
                ],

                estimatedHours: 20,

                priority: 'critical',

                description:
                    'Build and deploy a production-style backend application.'
            },

            {
                id: 'backend-readiness',

                title: 'Backend Developer Readiness',

                type: 'milestone',

                category: 'Milestone',

                prerequisites: [
                    'Production Backend Capstone',
                    'Practical System Design Assessment'
                ],

                estimatedHours: 2,

                priority: 'critical',

                description:
                    'Complete the core learning path and demonstrate readiness for backend opportunities.'
            },

            {
                id: 'ai-recommendation',

                title: 'AI Recommended Next Step',

                type: 'ai_recommendation',

                category: 'AI',

                prerequisites: [],

                estimatedHours: 4,

                priority: 'high',

                description:
                    "A dynamic recommendation generated from the student's largest current skill gap."
            }

        ]

    }

};


/*
 * ============================================================
 * FALLBACK ROLE
 * ============================================================
 */

export function getRoadmapRole(targetRole) {

    if (
        ROADMAP_ROLES[targetRole]
    ) {
        return ROADMAP_ROLES[targetRole];
    }

    return ROADMAP_ROLES['Backend Developer'];
}


/*
 * ============================================================
 * NORMALIZATION
 * ============================================================
 */

export function normalizeSkillName(name) {

    return String(name || '')
        .trim()
        .toLowerCase();

}


/*
 * ============================================================
 * USER SKILL LOOKUP
 * ============================================================
 */

export function buildSkillMap(skills = []) {

    const map = new Map();

    skills.forEach((skill) => {

        if (!skill?.name) {
            return;
        }

        map.set(
            normalizeSkillName(skill.name),
            skill
        );

    });

    return map;

}


/*
 * ============================================================
 * GAP
 * ============================================================
 */

export function getSkillGap(
    skill,
    skillMap
) {

    const userSkill =
        skillMap.get(
            normalizeSkillName(skill)
        );

    if (!userSkill) {

        return {
            current: 0,
            target: 80,
            gap: 80,
            tracked: false
        };

    }

    const current =
        Number(
            userSkill.have ??
            userSkill.currentLevel ??
            userSkill.current_level ??
            0
        );

    const target =
        Number(
            userSkill.need ??
            userSkill.targetLevel ??
            userSkill.target_level ??
            80
        );

    return {

        current: Math.max(
            0,
            Math.min(100, current)
        ),

        target: Math.max(
            0,
            Math.min(100, target)
        ),

        gap: Math.max(
            0,
            target - current
        ),

        tracked: true

    };

}