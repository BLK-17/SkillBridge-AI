import {
    useCallback,
    useEffect,
    useMemo,
    useState
} from 'react';

import {
    useEdgesState,
    useNodesState
} from '@xyflow/react';

import {
    ArrowRight,
    BookOpen,
    CheckCircle2,
    Circle,
    Code2,
    Clock3,
    ExternalLink,
    Lock,
    Play,
    Sparkles,
    X
} from 'lucide-react';
import { api } from '../../lib/api';
import { getDefaultRoadmap } from '../../data/roadmap';
import RoadmapSelector from './RoadmapSelector';

import './roadmap.css';


/* ============================================================
   FILTERS
============================================================ */

const STATUS_FILTERS = [
    {
        id: 'all',
        label: 'All'
    },
    {
        id: 'completed',
        label: 'Completed'
    },
    {
        id: 'in-progress',
        label: 'In Progress'
    },
    {
        id: 'available',
        label: 'Next'
    },
    {
        id: 'locked',
        label: 'Locked'
    }
];


/* ============================================================
   PRACTICE PROBLEM DATA
============================================================ */

const PRACTICE_PROBLEMS = {

    'programming fundamentals': [
        {
            id: 'pf-1',
            title: 'Variables and Data Types',
            difficulty: 'Easy'
        },
        {
            id: 'pf-2',
            title: 'Conditional Logic',
            difficulty: 'Easy'
        },
        {
            id: 'pf-3',
            title: 'Loops and Iteration',
            difficulty: 'Easy'
        },
        {
            id: 'pf-4',
            title: 'Functions',
            difficulty: 'Medium'
        },
        {
            id: 'pf-5',
            title: 'Recursion Basics',
            difficulty: 'Medium'
        },
        {
            id: 'pf-6',
            title: 'Problem Solving Challenge',
            difficulty: 'Hard'
        }
    ],

    python: [
        {
            id: 'python-1',
            title: 'Python Fundamentals',
            difficulty: 'Easy'
        },
        {
            id: 'python-2',
            title: 'Two Sum with Python',
            difficulty: 'Easy'
        },
        {
            id: 'python-3',
            title: 'Dictionary and Hashing',
            difficulty: 'Medium'
        },
        {
            id: 'python-4',
            title: 'Build a Python API Client',
            difficulty: 'Medium'
        },
        {
            id: 'python-5',
            title: 'Async Python',
            difficulty: 'Hard'
        },
        {
            id: 'python-6',
            title: 'Production Python Service',
            difficulty: 'Hard'
        }
    ],

    javascript: [
        {
            id: 'js-1',
            title: 'JavaScript Fundamentals',
            difficulty: 'Easy'
        },
        {
            id: 'js-2',
            title: 'Array Methods',
            difficulty: 'Easy'
        },
        {
            id: 'js-3',
            title: 'Objects and Maps',
            difficulty: 'Medium'
        },
        {
            id: 'js-4',
            title: 'Promises and Async',
            difficulty: 'Medium'
        },
        {
            id: 'js-5',
            title: 'Event Loop',
            difficulty: 'Hard'
        },
        {
            id: 'js-6',
            title: 'Async Application',
            difficulty: 'Hard'
        }
    ],

    sql: [
        {
            id: 'sql-1',
            title: 'Basic SELECT Queries',
            difficulty: 'Easy'
        },
        {
            id: 'sql-2',
            title: 'Filtering and Sorting',
            difficulty: 'Easy'
        },
        {
            id: 'sql-3',
            title: 'JOIN Multiple Tables',
            difficulty: 'Medium'
        },
        {
            id: 'sql-4',
            title: 'Aggregation Queries',
            difficulty: 'Medium'
        },
        {
            id: 'sql-5',
            title: 'Indexes and Query Performance',
            difficulty: 'Hard'
        },
        {
            id: 'sql-6',
            title: 'Database Optimization',
            difficulty: 'Hard'
        }
    ],

    'data structures': [
        {
            id: 'ds-1',
            title: 'Arrays',
            difficulty: 'Easy'
        },
        {
            id: 'ds-2',
            title: 'Linked Lists',
            difficulty: 'Easy'
        },
        {
            id: 'ds-3',
            title: 'Stacks',
            difficulty: 'Medium'
        },
        {
            id: 'ds-4',
            title: 'Queues',
            difficulty: 'Medium'
        },
        {
            id: 'ds-5',
            title: 'Trees',
            difficulty: 'Hard'
        },
        {
            id: 'ds-6',
            title: 'Graphs',
            difficulty: 'Hard'
        }
    ],

    'rest apis': [
        {
            id: 'rest-1',
            title: 'HTTP Methods and Status Codes',
            difficulty: 'Easy'
        },
        {
            id: 'rest-2',
            title: 'Build CRUD Endpoints',
            difficulty: 'Easy'
        },
        {
            id: 'rest-3',
            title: 'Request Validation',
            difficulty: 'Medium'
        },
        {
            id: 'rest-4',
            title: 'JWT Authentication',
            difficulty: 'Medium'
        },
        {
            id: 'rest-5',
            title: 'API Error Handling',
            difficulty: 'Medium'
        },
        {
            id: 'rest-6',
            title: 'Production REST API',
            difficulty: 'Hard'
        }
    ],

    'database design': [
        {
            id: 'db-1',
            title: 'Database Tables',
            difficulty: 'Easy'
        },
        {
            id: 'db-2',
            title: 'Primary and Foreign Keys',
            difficulty: 'Easy'
        },
        {
            id: 'db-3',
            title: 'Database Normalization',
            difficulty: 'Medium'
        },
        {
            id: 'db-4',
            title: 'Entity Relationship Design',
            difficulty: 'Medium'
        },
        {
            id: 'db-5',
            title: 'Index Strategy',
            difficulty: 'Hard'
        },
        {
            id: 'db-6',
            title: 'Production Database Design',
            difficulty: 'Hard'
        }
    ],

    fastapi: [
        {
            id: 'fastapi-1',
            title: 'Create Your First FastAPI Route',
            difficulty: 'Easy'
        },
        {
            id: 'fastapi-2',
            title: 'Pydantic Request Validation',
            difficulty: 'Easy'
        },
        {
            id: 'fastapi-3',
            title: 'CRUD API with FastAPI',
            difficulty: 'Medium'
        },
        {
            id: 'fastapi-4',
            title: 'JWT Authentication',
            difficulty: 'Medium'
        },
        {
            id: 'fastapi-5',
            title: 'Async Database API',
            difficulty: 'Hard'
        },
        {
            id: 'fastapi-6',
            title: 'Production FastAPI Service',
            difficulty: 'Hard'
        }
    ],

    testing: [
        {
            id: 'testing-1',
            title: 'Write Your First Unit Test',
            difficulty: 'Easy'
        },
        {
            id: 'testing-2',
            title: 'Test API Endpoints',
            difficulty: 'Easy'
        },
        {
            id: 'testing-3',
            title: 'Mock External Services',
            difficulty: 'Medium'
        },
        {
            id: 'testing-4',
            title: 'Integration Testing',
            difficulty: 'Medium'
        },
        {
            id: 'testing-5',
            title: 'Test Database Operations',
            difficulty: 'Hard'
        },
        {
            id: 'testing-6',
            title: 'Production Test Suite',
            difficulty: 'Hard'
        }
    ],

    docker: [
        {
            id: 'docker-1',
            title: 'Build Your First Docker Image',
            difficulty: 'Easy'
        },
        {
            id: 'docker-2',
            title: 'Write a Dockerfile',
            difficulty: 'Easy'
        },
        {
            id: 'docker-3',
            title: 'Docker Compose',
            difficulty: 'Medium'
        },
        {
            id: 'docker-4',
            title: 'Container Networking',
            difficulty: 'Medium'
        },
        {
            id: 'docker-5',
            title: 'Production Containers',
            difficulty: 'Hard'
        },
        {
            id: 'docker-6',
            title: 'Deploy Containerized API',
            difficulty: 'Hard'
        }
    ],

    git: [
        {
            id: 'git-1',
            title: 'Git Init and Commit',
            difficulty: 'Easy'
        },
        {
            id: 'git-2',
            title: 'Branches and Merging',
            difficulty: 'Easy'
        },
        {
            id: 'git-3',
            title: 'Resolve Merge Conflicts',
            difficulty: 'Medium'
        },
        {
            id: 'git-4',
            title: 'Interactive Rebase',
            difficulty: 'Medium'
        },
        {
            id: 'git-5',
            title: 'Git Workflows',
            difficulty: 'Hard'
        },
        {
            id: 'git-6',
            title: 'Team Collaboration Workflow',
            difficulty: 'Hard'
        }
    ]

};


/* ============================================================
   HELPERS
============================================================ */

function normalizeNode(node, index) {

    const status =
        node.data?.status ||
        node.status ||
        'available';

    const progress =
        Number(
            node.data?.progress ??
            node.progress ??
            0
        );

    return {
        ...node,

        id: String(node.id),

        type:
            node.type ||
            node.node_type ||
            'skill',

        position:
            node.position || {
                x: (index % 4) * 320,
                y: Math.floor(index / 4) * 230
            },

        data: {
            ...node.data,

            id:
                node.data?.id ||
                node.id,

            title:
                node.data?.title ||
                node.title ||
                'Untitled Skill',

            category:
                node.data?.category ||
                node.category ||
                'Skill',

            status,

            progress,

            priority:
                node.data?.priority ||
                'medium',

            prerequisites:
                node.data?.prerequisites ||
                node.prerequisites ||
                [],

            description:
                node.data?.description ||
                node.description ||
                '',

            estimatedHours:
                node.data?.estimatedHours ??
                node.estimated_hours ??
                0,

            problems:
                node.data?.problems ||
                node.problems ||
                null
        }
    };
}


function normalizeEdge(edge) {

    return {
        ...edge,

        id: String(edge.id),

        source:
            String(
                edge.source ||
                edge.source_node_id
            ),

        target:
            String(
                edge.target ||
                edge.target_node_id
            ),

        type:
            edge.type ||
            'smoothstep'
    };
}


const getStorageKey = (roadmapId) => `skillbridge_roadmap_progress_${roadmapId || 'default'}`;

function loadSavedRoadmapProgress(roadmapId) {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    try {
        const raw = window.localStorage.getItem(getStorageKey(roadmapId));
        if (!raw) return {};
        return JSON.parse(raw) || {};
    } catch {
        return {};
    }
}

function saveRoadmapProgress(roadmapId, nodes) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        const progressMap = {};
        for (const n of nodes) {
            progressMap[n.id] = {
                status: n.data?.status,
                progress: n.data?.progress,
                problems: n.data?.problems
            };
        }
        window.localStorage.setItem(getStorageKey(roadmapId), JSON.stringify(progressMap));
    } catch (e) {
        console.warn('Failed to save roadmap progress:', e);
    }
}


function calculateReadiness(nodes) {

    if (!nodes.length) {
        return 0;
    }

    const total =
        nodes.reduce(
            (sum, node) =>
                sum +
                Number(
                    node.data?.status === 'completed'
                        ? 100
                        : (node.data?.progress || 0)
                ),
            0
        );

    return Math.round(
        total / nodes.length
    );
}


function getStatusCounts(nodes) {

    return nodes.reduce(
        (counts, node) => {

            const status =
                node.data?.status ||
                'available';

            counts[status] =
                (counts[status] || 0) + 1;

            return counts;

        },
        {}
    );
}


function getNextNode(nodes) {

    // 1. Pick currently in-progress node first if any
    const inProgress = nodes.find(
        node => node.data?.status === 'in-progress'
    );
    if (inProgress) {
        return inProgress;
    }

    // 2. Pick next available candidate
    const candidates =
        nodes.filter(
            node =>
                node.data?.status ===
                'available'
        );

    if (candidates.length > 0) {
        const priorityOrder = {
            high: 1,
            medium: 2,
            low: 3
        };

        return [...candidates].sort(
            (a, b) =>
                (priorityOrder[a.data?.priority] || 2) -
                (priorityOrder[b.data?.priority] || 2)
        )[0];
    }

    // 3. Fallback to first non-completed node
    const nonCompleted = nodes.find(
        node => node.data?.status !== 'completed'
    );
    if (nonCompleted) {
        return nonCompleted;
    }

    return null;
}


function normalizeTitle(value) {

    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');

}


function getProblemsForNode(node) {
    if (
        Array.isArray(
            node?.data?.problems
        )
    ) {

        return node.data.problems.map(
            problem => ({
                ...problem,
                solved:
                    Boolean(
                        problem.solved
                    )
            })
        );

    }


    const title =
        normalizeTitle(
            node?.data?.title
        );


    if (
        PRACTICE_PROBLEMS[title]
    ) {

        return PRACTICE_PROBLEMS[
            title
        ].map(
            problem => ({
                ...problem,
                solved: false
            })
        );

    }


    return [
        {
            id: `${node?.id}-1`,
            title:
                `Fundamentals of ${node?.data?.title || 'this skill'}`,
            difficulty: 'Easy',
            solved: false
        },
        {
            id: `${node?.id}-2`,
            title:
                `Practice ${node?.data?.title || 'this skill'}`,
            difficulty: 'Easy',
            solved: false
        },
        {
            id: `${node?.id}-3`,
            title:
                `Intermediate ${node?.data?.title || 'challenge'}`,
            difficulty: 'Medium',
            solved: false
        },
        {
            id: `${node?.id}-4`,
            title:
                `Build with ${node?.data?.title || 'this skill'}`,
            difficulty: 'Medium',
            solved: false
        },
        {
            id: `${node?.id}-5`,
            title:
                `Advanced ${node?.data?.title || 'challenge'}`,
            difficulty: 'Hard',
            solved: false
        },
        {
            id: `${node?.id}-6`,
            title:
                `Production ${node?.data?.title || 'challenge'}`,
            difficulty: 'Hard',
            solved: false
        }
    ];

}


/* Every practice row opens a coding challenge matching that exact topic. */
function getCodingPracticeResource(problemTitle, nodeTitle = '') {

    const topic =
        `${problemTitle} ${nodeTitle}`
            .toLowerCase();

    const directChallenges = [
        {
            match: /two sum/,
            url: 'https://leetcode.com/problems/two-sum/'
        },
        {
            match: /variables.*data types|data types.*variables/,
            url: 'https://www.hackerrank.com/challenges/js10-data-types/problem'
        },
        {
            match: /conditional|logic/,
            url: 'https://www.hackerrank.com/challenges/js10-if-else/problem'
        },
        {
            match: /loops|iteration/,
            url: 'https://www.hackerrank.com/challenges/js10-loops/problem'
        },
        {
            match: /functions?/,
            url: 'https://www.hackerrank.com/challenges/js10-function-factorial/problem'
        },
        {
            match: /recursion/,
            url: 'https://www.hackerrank.com/challenges/recursive-digit-sum/problem'
        },
        {
            match: /programming foundation|core computer science|problem solving|algorithms?/,
            url: 'https://www.hackerrank.com/domains/algorithms'
        },
        {
            match: /data structures?/,
            url: 'https://www.hackerrank.com/domains/data-structures'
        },
        {
            match: /web fundamentals?/,
            url: 'https://www.frontendmentor.io/challenges'
        },
        {
            match: /arrays?/,
            url: 'https://www.hackerrank.com/challenges/2d-array/problem'
        },
        {
            match: /linked lists?/,
            url: 'https://www.hackerrank.com/challenges/print-the-elements-of-a-linked-list/problem'
        },
        {
            match: /stacks?/,
            url: 'https://www.hackerrank.com/challenges/balanced-brackets/problem'
        },
        {
            match: /queues?/,
            url: 'https://www.hackerrank.com/challenges/queue-using-two-stacks/problem'
        },
        {
            match: /trees?/,
            url: 'https://www.hackerrank.com/challenges/tree-height-of-a-binary-tree/problem'
        },
        {
            match: /graphs?/,
            url: 'https://www.hackerrank.com/challenges/bfsshortreach/problem'
        },
        {
            match: /sql|select|joins?|aggregation|database/,
            url: 'https://www.hackerrank.com/domains/sql'
        },
        {
            match: /python/,
            url: 'https://www.hackerrank.com/domains/python'
        },
        {
            match: /javascript|dom|async|promises?|event loop/,
            url: 'https://www.hackerrank.com/domains/tutorials/10-days-of-javascript'
        },
        {
            match: /html|css|react|responsive|accessibility|performance/,
            url: 'https://www.frontendmentor.io/challenges'
        },
        {
            match: /node|express|authentication|jwt|api|fastapi/,
            url: 'https://www.hackerrank.com/domains/tutorials/10-days-of-javascript'
        },
        {
            match: /mongodb|mongoose/,
            url: 'https://learn.mongodb.com/'
        },
        {
            match: /data cleaning|pandas|numpy/,
            url: 'https://www.kaggle.com/learn/pandas'
        },
        {
            match: /machine learning|scikit|feature engineering|model evaluation/,
            url: 'https://www.kaggle.com/learn/intro-to-machine-learning'
        },
        {
            match: /neural|pytorch|deep learning|computer vision/,
            url: 'https://www.kaggle.com/learn/intro-to-deep-learning'
        },
        {
            match: /llm|vector database|ai engineering/,
            url: 'https://www.kaggle.com/learn/intro-to-machine-learning'
        },
        {
            match: /api|fastapi|express|node|authentication|deployment|docker|testing/,
            url: 'https://www.hackerrank.com/domains/algorithms'
        },
    ];

    const directChallenge = directChallenges.find(
        resource => resource.match.test(topic)
    );

    if (directChallenge) {
        return directChallenge;
    }

    return null;
}


/* Every practice row also has a topic-first learning resource. */
function getTopicLearningResource(problemTitle, nodeTitle = '') {

    const topic =
        `${problemTitle} ${nodeTitle}`
            .toLowerCase();

    const directTopics = [
        {
            match: /variables.*data types|data types.*variables/,
            url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Grammar_and_types'
        },
        {
            match: /conditional|logic/,
            url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting/Conditionals'
        },
        {
            match: /loops|iteration/,
            url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Loops_and_iteration'
        },
        {
            match: /functions?|recursion/,
            url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions'
        },
        {
            match: /arrays?/,
            url: 'https://www.geeksforgeeks.org/dsa/array-data-structure/'
        },
        {
            match: /linked lists?/,
            url: 'https://www.geeksforgeeks.org/dsa/linked-list-data-structure/'
        },
        {
            match: /stacks?/,
            url: 'https://www.geeksforgeeks.org/dsa/stack-data-structure/'
        },
        {
            match: /queues?/,
            url: 'https://www.geeksforgeeks.org/dsa/queue-data-structure/'
        },
        {
            match: /trees?/,
            url: 'https://www.geeksforgeeks.org/dsa/tree-data-structure/'
        },
        {
            match: /graphs?/,
            url: 'https://www.geeksforgeeks.org/dsa/graph-data-structure-and-algorithms/'
        },
        {
            match: /python/,
            url: 'https://docs.python.org/3/tutorial/introduction.html'
        },
        {
            match: /fastapi/,
            url: 'https://fastapi.tiangolo.com/tutorial/'
        },
        {
            match: /rest|api\b/,
            url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview'
        },
        {
            match: /react|hooks|state management/,
            url: 'https://react.dev/learn'
        },
        {
            match: /sql|database|postgres/,
            url: 'https://www.postgresql.org/docs/current/tutorial.html'
        },
        {
            match: /docker|deployment/,
            url: 'https://docs.docker.com/get-started/'
        },
        {
            match: /git|version control/,
            url: 'https://git-scm.com/docs/gittutorial'
        },
        {
            match: /html|css|responsive|accessibility/,
            url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics'
        },
        {
            match: /web.*programming foundation|programming foundation/,
            url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting'
        },
        {
            match: /core computer science|data fundamentals/,
            url: 'https://www.geeksforgeeks.org/fundamentals-of-algorithms/'
        },
        {
            match: /api development|api integration/,
            url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview'
        },
        {
            match: /database engineering/,
            url: 'https://www.postgresql.org/docs/current/tutorial.html'
        },
        {
            match: /production engineering|full stack production|production.*portfolio/,
            url: 'https://docs.docker.com/get-started/'
        },
        {
            match: /data foundations|analytics portfolio/,
            url: 'https://www.kaggle.com/learn/intro-to-programming'
        },
        {
            match: /algorithms?|problem solving/,
            url: 'https://www.geeksforgeeks.org/fundamentals-of-algorithms/'
        },
        {
            match: /git|version control/,
            url: 'https://git-scm.com/docs/gittutorial'
        },
        {
            match: /node|express/,
            url: 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs'
        },
        {
            match: /authentication|jwt/,
            url: 'https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html'
        },
        {
            match: /mongodb|mongoose/,
            url: 'https://www.mongodb.com/docs/manual/tutorial/getting-started/'
        },
        {
            match: /testing/,
            url: 'https://jestjs.io/docs/getting-started'
        },
        {
            match: /ci\/cd/,
            url: 'https://docs.github.com/en/actions/get-started/understand-github-actions'
        },
        {
            match: /system design/,
            url: 'https://github.com/donnemartin/system-design-primer'
        },
        {
            match: /excel/,
            url: 'https://support.microsoft.com/en-us/excel'
        },
        {
            match: /statistics/,
            url: 'https://www.khanacademy.org/math/statistics-probability'
        },
        {
            match: /linear algebra/,
            url: 'https://www.khanacademy.org/math/linear-algebra'
        },
        {
            match: /pandas/,
            url: 'https://pandas.pydata.org/docs/getting_started/intro_tutorials/index.html'
        },
        {
            match: /numpy/,
            url: 'https://numpy.org/doc/stable/user/absolute_beginners.html'
        },
        {
            match: /data cleaning/,
            url: 'https://www.kaggle.com/learn/data-cleaning'
        },
        {
            match: /power bi/,
            url: 'https://learn.microsoft.com/en-us/training/powerplatform/power-bi/'
        },
        {
            match: /data visualization|dashboards?/,
            url: 'https://www.kaggle.com/learn/data-visualization'
        },
        {
            match: /business analysis|storytelling|presentation/,
            url: 'https://www.coursera.org/learn/wharton-communication-skills'
        },
        {
            match: /machine learning|scikit|feature engineering|model evaluation/,
            url: 'https://scikit-learn.org/stable/getting_started.html'
        },
        {
            match: /neural networks?|deep learning|computer vision/,
            url: 'https://www.deeplearning.ai/courses/deep-learning-specialization/'
        },
        {
            match: /pytorch/,
            url: 'https://docs.pytorch.org/tutorials/'
        },
        {
            match: /llm applications?|vector databases?|ai engineering/,
            url: 'https://python.langchain.com/docs/tutorials/'
        },
        {
            match: /model deployment|monitoring|cloud/,
            url: 'https://cloud.google.com/learn/what-is-machine-learning-operations'
        }
    ];

    const directTopic = directTopics.find(
        resource => resource.match.test(topic)
    );

    if (directTopic) {
        return directTopic;
    }

    return {
        url: 'https://developer.mozilla.org/en-US/docs/Learn_web_development'
    };
}


/* Learn material stays inside SkillBridge, so a broken outside link never blocks learning. */
function getTopicLesson(problemTitle, nodeTitle = '') {

    const topic = `${problemTitle} ${nodeTitle}`.toLowerCase();

    const specificLessons = [
        [/variables and data types/, 'Variables hold values; data types decide what operations are valid for each value.', ['Declare a variable clearly.', 'Use strings, numbers and booleans correctly.', 'Check the value type before processing it.'], 'const name = "Asha";\nconst score = 84;\nconst isReady = true;'],
        [/conditional logic/, 'Conditions let a program choose the correct action when the input changes.', ['Use if for one decision.', 'Add else for the alternative path.', 'Combine conditions carefully.'], 'if (age >= 18) {\n  console.log("Eligible");\n} else {\n  console.log("Not eligible");\n}'],
        [/loops and iteration/, 'Loops repeat a task over a collection or until a condition is met.', ['Use for when the count is known.', 'Use while when the stopping condition matters.', 'Avoid loops that never stop.'], 'for (let index = 0; index < 3; index += 1) {\n  console.log(index);\n}'],
        [/\bfunctions?\b/, 'Functions package a task into a reusable, testable unit of code.', ['Give the function one clear job.', 'Use parameters for input.', 'Return a value when a result is needed.'], 'function add(a, b) {\n  return a + b;\n}'],
        [/recursion basics/, 'Recursion solves a problem by reducing it to a smaller version of the same problem.', ['Define a base case.', 'Make every call move toward it.', 'Trace calls with a small input first.'], 'function countDown(n) {\n  if (n === 0) return;\n  countDown(n - 1);\n}'],
        [/problem solving challenge/, 'Problem solving means understanding the input, choosing a method and testing edge cases.', ['Restate the problem first.', 'Try a small example manually.', 'Check empty, large and unusual inputs.'], null],
        [/python fundamentals/, 'Python uses simple syntax and indentation to make programs easy to read.', ['Indent blocks consistently.', 'Use lists and dictionaries for collections.', 'Write small functions often.'], 'message = "Hello"\nprint(message.upper())'],
        [/two sum/, 'Two Sum teaches how a hash map can find a matching value in one pass.', ['Store values you have seen.', 'Calculate the needed complement.', 'Check the map before adding the current value.'], 'seen = {}\nfor i, value in enumerate(numbers):\n    if target - value in seen:\n        return [seen[target - value], i]\n    seen[value] = i'],
        [/dictionary and hashing/, 'A dictionary maps a key to a value, giving fast lookup for many common problems.', ['Choose stable keys.', 'Check whether a key exists.', 'Use hashing to avoid repeated searching.'], 'counts = {}\nfor word in words:\n    counts[word] = counts.get(word, 0) + 1'],
        [/python api client/, 'An API client sends a request, checks the response and turns returned data into useful values.', ['Set a timeout.', 'Handle failed responses.', 'Read only the fields your app needs.'], 'response = requests.get(url, timeout=10)\nresponse.raise_for_status()\ndata = response.json()'],
        [/async python/, 'Async Python lets a service wait for network or database work without blocking other requests.', ['Use async for I/O work.', 'Await coroutine results.', 'Keep CPU-heavy work out of the event loop.'], 'async def load_user(client, url):\n    response = await client.get(url)\n    return response.json()'],
        [/production python service/, 'A production service needs configuration, validation, logs and reliable error handling.', ['Keep secrets in environment variables.', 'Validate input at the boundary.', 'Log useful failures without exposing private data.'], null],
        [/javascript fundamentals/, 'JavaScript works with values, functions and browser events to create interactive experiences.', ['Use const by default.', 'Understand arrays and objects.', 'Keep functions focused.'], 'const total = [2, 4, 6].reduce((sum, value) => sum + value, 0);'],
        [/array methods/, 'Array methods transform and filter collections without manually managing indexes.', ['Use map to transform.', 'Use filter to keep matches.', 'Use reduce to combine values.'], 'const activeNames = users\n  .filter(user => user.active)\n  .map(user => user.name);'],
        [/objects and maps/, 'Objects and maps store named information for quick access.', ['Use objects for simple records.', 'Use Map when key type matters.', 'Avoid mutating shared values unexpectedly.'], 'const user = { name: "Sam", role: "student" };\nconsole.log(user.role);'],
        [/promises and async/, 'Promises represent a result that will arrive later; async and await make that flow readable.', ['Await a promise inside async functions.', 'Use try/catch for failures.', 'Return data only after it is ready.'], 'try {\n  const response = await fetch("/api/tasks");\n  const tasks = await response.json();\n} catch (error) {\n  console.error(error);\n}'],
        [/event loop/, 'The event loop coordinates synchronous code, queued tasks and asynchronous callbacks.', ['Synchronous code runs first.', 'Promise callbacks run before timer callbacks.', 'Do not block the main thread with long work.'], 'console.log("first");\nPromise.resolve().then(() => console.log("second"));\nconsole.log("third");'],
        [/async application/, 'An async application needs loading, success and error states so the user always knows what is happening.', ['Show a loading state.', 'Display useful errors.', 'Keep a retry action available.'], null],
        [/basic select queries/, 'SELECT reads only the columns and rows you need from a table.', ['Name the required columns.', 'Use FROM to choose the table.', 'Use LIMIT while exploring large tables.'], 'SELECT id, name\nFROM students\nLIMIT 10;'],
        [/filtering and sorting/, 'WHERE selects matching rows and ORDER BY controls their display order.', ['Filter before sorting.', 'Use ASC or DESC deliberately.', 'Handle missing values explicitly.'], 'SELECT name, score\nFROM students\nWHERE score >= 50\nORDER BY score DESC;'],
        [/join multiple tables/, 'JOIN combines related rows from separate tables using a shared key.', ['Start with the relationship key.', 'Use INNER JOIN for matching records.', 'Use LEFT JOIN when unmatched records matter.'], 'SELECT orders.id, customers.name\nFROM orders\nJOIN customers ON customers.id = orders.customer_id;'],
        [/aggregation queries/, 'Aggregations summarize many records into counts, totals and averages.', ['Use COUNT, SUM and AVG.', 'Group before summarizing categories.', 'Use HAVING to filter grouped results.'], 'SELECT department, COUNT(*)\nFROM employees\nGROUP BY department;'],
        [/indexes and query performance/, 'Indexes speed up common lookups but add a cost to writes.', ['Index columns used in filters.', 'Inspect the query plan.', 'Avoid indexes you do not use.'], 'CREATE INDEX idx_orders_customer\nON orders(customer_id);'],
        [/database optimization/, 'Database optimization balances query speed, storage and reliable application behavior.', ['Measure before changing anything.', 'Reduce unnecessary data reads.', 'Use transactions for related writes.'], null],
        [/\barrays?\b/, 'An array stores ordered values and supports direct access by position.', ['Indexes start at zero.', 'Check boundaries before reading.', 'Choose traversal direction intentionally.'], 'const colors = ["teal", "purple"];\nconsole.log(colors[0]);'],
        [/linked lists/, 'A linked list connects nodes where each node points to the next item.', ['A node contains data and a link.', 'Traversal follows next pointers.', 'Insertion is efficient when the location is known.'], null],
        [/\bstacks?\b/, 'A stack processes the most recently added item first.', ['Push adds an item.', 'Pop removes the newest item.', 'Use stacks for undo and bracket matching.'], 'const stack = [];\nstack.push("task");\nstack.pop();'],
        [/\bqueues?\b/, 'A queue processes the earliest added item first.', ['Enqueue adds at the end.', 'Dequeue removes from the front.', 'Use queues for scheduling and breadth-first search.'], 'const queue = ["A", "B"];\nconst next = queue.shift();'],
        [/\btrees?\b/, 'A tree represents parent-child relationships such as folders or categories.', ['Every tree has a root.', 'Traversal visits nodes in an order.', 'Binary trees have at most two children per node.'], null],
        [/\bgraphs?\b/, 'A graph represents connections between items, such as routes, friends or dependencies.', ['Vertices represent items.', 'Edges represent relationships.', 'Breadth-first search explores level by level.'], null],
        [/http methods and status codes/, 'HTTP methods describe the action and status codes describe its result.', ['GET reads data.', 'POST creates data.', 'Use 2xx for success and 4xx for client errors.'], 'GET /tasks → 200 OK\nPOST /tasks → 201 Created'],
        [/build crud endpoints|crud api with fastapi/, 'CRUD endpoints create, read, update and delete one resource consistently.', ['Keep URL names resource-based.', 'Validate input.', 'Return the correct status code.'], null],
        [/request validation|pydantic request validation/, 'Validation rejects incomplete or unsafe input before business logic runs.', ['Define required fields.', 'Validate types and ranges.', 'Return clear validation messages.'], null],
        [/jwt authentication/, 'JWT authentication lets the server verify a signed token for each protected request.', ['Never place passwords in a token.', 'Check expiry time.', 'Protect routes with authorization rules.'], null],
        [/api error handling/, 'Good API errors are predictable, safe and useful to the client.', ['Use a consistent error shape.', 'Do not leak server internals.', 'Log the original error for developers.'], null],
        [/production rest api|production fastapi service/, 'A production API needs configuration, logging, health checks and safe failure handling.', ['Separate environments.', 'Monitor errors and response times.', 'Write tests for critical endpoints.'], null],
        [/database tables/, 'Tables group records of the same kind into rows and columns.', ['Give each table one purpose.', 'Choose meaningful column names.', 'Use suitable data types.'], null],
        [/primary and foreign keys/, 'Primary keys identify a row; foreign keys connect one table to another.', ['Keep primary keys unique.', 'Reference existing rows with foreign keys.', 'Protect data integrity with constraints.'], null],
        [/database normalization/, 'Normalization reduces duplicate data and keeps updates consistent.', ['Separate repeating groups.', 'Store each fact once.', 'Link related tables through keys.'], null],
        [/entity relationship design/, 'An ER design describes entities, their fields and their relationships before implementation.', ['Identify nouns as possible entities.', 'Define cardinality between entities.', 'Validate the design with real examples.'], null],
        [/index strategy/, 'An index strategy chooses the few indexes that speed up important queries.', ['Start with real query patterns.', 'Index filter and join columns.', 'Recheck performance after data grows.'], null],
        [/production database design/, 'Production database design considers data integrity, backups, access control and growth.', ['Plan migrations carefully.', 'Back up and restore regularly.', 'Restrict database permissions.'], null],
        [/first fastapi route/, 'A FastAPI route connects an HTTP path to a Python function.', ['Choose a clear path.', 'Return JSON-friendly data.', 'Use automatic docs to test the route.'], 'from fastapi import FastAPI\napp = FastAPI()\n@app.get("/health")\ndef health():\n    return {"ok": True}'],
        [/async database api/, 'An async database API keeps requests responsive while waiting for database operations.', ['Use an async-compatible driver.', 'Close connections safely.', 'Handle transaction failures.'], null],
        [/first unit test/, 'A unit test verifies one small behavior in isolation.', ['Arrange input.', 'Act by calling the code.', 'Assert the expected result.'], 'def test_add():\n    assert add(2, 3) == 5'],
        [/test api endpoints/, 'Endpoint tests verify request handling, response data and status codes.', ['Test successful requests.', 'Test invalid input.', 'Test unauthorized access.'], null],
        [/mock external services/, 'Mocks replace slow or unreliable external services during a test.', ['Mock only the outside boundary.', 'Keep the mock response realistic.', 'Test the failure path too.'], null],
        [/integration testing/, 'Integration tests check that multiple real parts of the system work together.', ['Use a safe test environment.', 'Prepare known test data.', 'Clean up after each test.'], null],
        [/test database operations/, 'Database tests verify queries, constraints and transactions against a real test database.', ['Use separate test data.', 'Test rollback behavior.', 'Verify constraints.'], null],
        [/production test suite/, 'A production test suite balances fast checks, integration coverage and reliable release gates.', ['Run unit tests often.', 'Run integration tests before release.', 'Track and fix flaky tests.'], null],
        [/docker image/, 'A Docker image packages an application and its dependencies into a reproducible artifact.', ['Start from a small base image.', 'Copy only required files.', 'Build the image before deployment.'], null],
        [/dockerfile/, 'A Dockerfile lists the exact steps used to build an image.', ['Order layers for caching.', 'Use a clear working directory.', 'Set the command that starts the app.'], 'FROM node:22-alpine\nWORKDIR /app\nCOPY . .\nCMD ["npm", "start"]'],
        [/docker compose/, 'Docker Compose runs related services together from one configuration file.', ['Define each service clearly.', 'Use named volumes for persistent data.', 'Expose only needed ports.'], null],
        [/container networking/, 'Container networking lets services communicate by their service names on an isolated network.', ['Use service names as hosts.', 'Keep internal services private.', 'Document required ports.'], null],
        [/production containers/, 'Production containers should be small, configured safely and easy to observe.', ['Use a non-root user.', 'Provide health checks.', 'Keep secrets out of the image.'], null],
        [/deploy containerized api/, 'Deploying a containerized API means providing configuration, health checks and a reliable release process.', ['Build an immutable image.', 'Supply environment configuration.', 'Verify health after deployment.'], null],
        [/git init and commit/, 'Git starts tracking a project with init and records a meaningful snapshot with commit.', ['Check status first.', 'Stage only intended files.', 'Write a focused commit message.'], 'git init\ngit add .\ngit commit -m "Start project"'],
        [/branches and merging/, 'Branches let you work safely without changing the main line until the work is ready.', ['Create a focused branch.', 'Keep it updated.', 'Review changes before merging.'], null],
        [/resolve merge conflicts/, 'A merge conflict means Git needs you to choose the correct version of overlapping changes.', ['Read both changes.', 'Keep the intended code.', 'Test before committing the resolution.'], null],
        [/interactive rebase/, 'Interactive rebase lets you clean up local commits before sharing them.', ['Use it only on your local branch.', 'Reword or squash related commits.', 'Avoid rewriting shared history.'], null],
        [/git workflows/, 'A Git workflow defines how a team creates branches, reviews work and releases changes.', ['Keep main stable.', 'Use pull requests for review.', 'Automate checks before merge.'], null],
        [/team collaboration workflow/, 'Team collaboration works best when ownership, review rules and communication are explicit.', ['Use clear issue descriptions.', 'Keep pull requests small.', 'Document release steps.'], null]
    ];

    const specificLesson = specificLessons.find(([match]) => match.test(topic));

    if (specificLesson) {
        const [, overview, points, example] = specificLesson;

        return {
            title: problemTitle,
            overview,
            points,
            example,
            plan: ['Read the explanation and key points.', 'Try the small example or write your own version.', 'Use the related practice activity when you are ready.']
        };
    }

    const genericProblemLesson = [
        [/^fundamentals of/, `Start with the core concepts of ${nodeTitle}. Learn the vocabulary, understand why the skill is useful and try the smallest possible example.`, ['Identify the basic building blocks.', 'Explain the concept in your own words.', 'Complete one small introductory exercise.']],
        [/^practice /, `Practice ${nodeTitle} by applying one concept at a time. The aim is to turn theory into a repeatable habit.`, ['Break the task into small steps.', 'Check the result after every step.', 'Repeat with a slightly different input.']],
        [/^intermediate /, `This intermediate ${nodeTitle} lesson combines the basics into a realistic task. Focus on choosing the right approach, not only finishing quickly.`, ['Review the relevant foundation concepts.', 'Plan the approach before starting.', 'Test normal and edge cases.']],
        [/^build with/, `Build a small ${nodeTitle} feature that shows you can use the skill in a practical situation.`, ['Define the feature goal.', 'Implement one part at a time.', 'Review the result from a user perspective.']],
        [/^advanced /, `The advanced ${nodeTitle} lesson focuses on trade-offs, reliability and stronger real-world decisions.`, ['Compare more than one approach.', 'Consider performance and maintainability.', 'Document your reasoning.']],
        [/^production /, `Production ${nodeTitle} means making your work reliable, secure and easy for others to operate.`, ['Add validation and safe failure handling.', 'Check performance and monitoring needs.', 'Write clear setup and usage notes.']]
    ].find(([match]) => match.test(problemTitle.toLowerCase()));

    if (genericProblemLesson) {
        const [, overview, points] = genericProblemLesson;

        return {
            title: problemTitle,
            overview,
            points,
            example: null,
            plan: ['Read the topic explanation.', 'Apply the key points to a small task.', 'Review your result and improve one part.']
        };
    }

    const lessons = [
        {
            match: /variables.*data types|data types.*variables|conditional|loops|iteration|functions?|recursion|programming foundation/,
            title: 'Programming fundamentals',
            overview: 'Programs store data, make decisions, repeat work and group reusable instructions into functions.',
            points: ['Use variables to store values.', 'Choose the right data type for each value.', 'Use conditions to choose a path and loops to repeat work.'],
            plan: ['Read the examples slowly.', 'Write one small program for each concept.', 'Run the coding practice after you understand the output.'],
            example: 'const score = 72;\nif (score >= 50) {\n  console.log("Passed");\n}'
        },
        {
            match: /python/,
            title: 'Python',
            overview: 'Python is a readable language used for automation, backend services, data work and AI.',
            points: ['Indentation defines code blocks.', 'Lists and dictionaries store collections.', 'Functions help you reuse logic.'],
            plan: ['Start with values and conditions.', 'Practice functions and collections.', 'Build one small command-line program.'],
            example: 'numbers = [2, 4, 6]\nfor number in numbers:\n    print(number * 2)'
        },
        {
            match: /javascript|dom|es6|async|promises?|event loop/,
            title: 'JavaScript',
            overview: 'JavaScript adds behavior to web pages and can also run on servers using Node.js.',
            points: ['The DOM lets code update a web page.', 'Promises handle work that finishes later.', 'Modern JavaScript uses let, const, arrow functions and modules.'],
            plan: ['Learn values, functions and arrays.', 'Update a simple page with the DOM.', 'Practice async requests with fetch.'],
            example: 'async function loadUser() {\n  const response = await fetch("/api/user");\n  return response.json();\n}'
        },
        {
            match: /arrays?|linked lists?|stacks?|queues?|trees?|graphs?|data structures?/,
            title: 'Data structures',
            overview: 'Data structures organize information so it can be stored, found and processed efficiently.',
            points: ['Arrays keep items in order.', 'Stacks use last-in, first-out behavior.', 'Graphs model connections such as routes and networks.'],
            plan: ['Draw the structure on paper first.', 'Trace each operation step by step.', 'Practice one lookup, insertion and traversal problem.'],
            example: 'const queue = ["A", "B"];\nqueue.push("C");\nconst next = queue.shift();'
        },
        {
            match: /sql|database|postgres|mongodb|mongoose|tables?|joins?|aggregation/,
            title: 'Databases',
            overview: 'Databases keep application data structured, reliable and easy to query.',
            points: ['Tables store related records.', 'Keys connect records safely.', 'Queries filter, join and summarize data.'],
            plan: ['Model a small set of tables.', 'Write SELECT and WHERE queries.', 'Add JOIN and aggregate queries after the basics.'],
            example: 'SELECT name, total\nFROM orders\nWHERE total >= 100\nORDER BY total DESC;'
        },
        {
            match: /rest|api|fastapi|node|express|authentication|jwt/,
            title: 'APIs and backend services',
            overview: 'An API lets a client and server exchange data through clear, predictable requests.',
            points: ['HTTP methods describe an action.', 'Status codes explain the result.', 'Authentication protects private data.'],
            plan: ['Design one resource endpoint.', 'Validate incoming data.', 'Add error handling and authentication.'],
            example: 'app.get("/tasks", async (request, reply) => {\n  return { tasks: [] };\n});'
        },
        {
            match: /html|css|responsive|react|components?|hooks|routing|state management|accessibility|performance/,
            title: 'Frontend development',
            overview: 'Frontend development turns designs and data into fast, accessible user experiences.',
            points: ['HTML provides structure.', 'CSS controls layout and visual design.', 'Components keep React interfaces reusable.'],
            plan: ['Build a small responsive page.', 'Split it into reusable components.', 'Test keyboard use and smaller screens.'],
            example: 'function Welcome({ name }) {\n  return <h1>Welcome, {name}</h1>;\n}'
        },
        {
            match: /excel|statistics|linear algebra|power bi|visualization|dashboards?|business analysis|storytelling|presentation/,
            title: 'Data analysis',
            overview: 'Data analysis turns raw information into trustworthy findings that people can act on.',
            points: ['Start with a clear question.', 'Check data quality before drawing conclusions.', 'Use the simplest chart that communicates the finding.'],
            plan: ['Clean one small dataset.', 'Calculate a useful summary.', 'Present one finding with a chart and plain-language explanation.'],
            example: null
        },
        {
            match: /pandas|numpy|data cleaning/,
            title: 'Data work with Python',
            overview: 'Python libraries help you clean, transform and explore large datasets efficiently.',
            points: ['DataFrames arrange data in rows and columns.', 'Missing values need an explicit decision.', 'Small checks prevent misleading results.'],
            plan: ['Load a CSV file.', 'Inspect missing and duplicate values.', 'Create one useful summary table.'],
            example: 'import pandas as pd\ndf = pd.read_csv("data.csv")\nprint(df.describe())'
        },
        {
            match: /machine learning|scikit|feature engineering|model evaluation|neural|pytorch|deep learning|computer vision|llm|vector database|ai engineering/,
            title: 'Machine learning and AI',
            overview: 'Machine learning learns patterns from examples; responsible evaluation is essential before using a model.',
            points: ['Features are the inputs used by a model.', 'Separate training and evaluation data.', 'Measure results with an appropriate metric.'],
            plan: ['Define the prediction goal.', 'Prepare a small clean dataset.', 'Train, evaluate and explain one baseline model.'],
            example: 'from sklearn.linear_model import LinearRegression\nmodel = LinearRegression().fit(features, target)\nprediction = model.predict(new_features)'
        },
        {
            match: /git|docker|deployment|testing|ci\/cd|system design|monitoring|cloud/,
            title: 'Production engineering',
            overview: 'Production engineering makes software repeatable, testable, observable and safe to release.',
            points: ['Version control records meaningful changes.', 'Tests catch regressions before release.', 'Monitoring shows whether a live system is healthy.'],
            plan: ['Write a small automated test.', 'Package the app consistently.', 'Document how to run and deploy it.'],
            example: null
        }
    ];

    const lesson = lessons.find(item => item.match.test(topic));

    return lesson || {
        title: problemTitle,
        overview: `This lesson helps you build practical capability in ${nodeTitle || problemTitle}.`,
        points: ['Understand the purpose of the topic.', 'Learn the important terms.', 'Apply it in a small practical task.'],
        plan: ['Read the overview.', 'Write your own notes.', 'Complete a small practice task.'],
        example: null
    };
}


/* ============================================================
   ROADMAP DRAWER
============================================================ */

function RoadmapDrawer({
    node,
    nodes = [],
    onClose,
    onCompleteStep,
    onSelectNextStep,
    onUpdateNodeProgress
}) {

    const initialProblems =
        useMemo(
            () =>
                getProblemsForNode(node),
            [node]
        );


    const [problems, setProblems] =
        useState(initialProblems);

    const [activeLesson, setActiveLesson] =
        useState(null);


    useEffect(
        () => {

            setProblems(
                getProblemsForNode(node)
            );

            setActiveLesson(null);

        },
        [node]
    );


    if (!node) {
        return null;
    }


    const isCompleted = node.data?.status === 'completed';

    const solvedCount =
        problems.filter(
            problem =>
                problem.solved
        ).length;


    const totalCount =
        problems.length;


    const progress =
        isCompleted
            ? 100
            : totalCount > 0
                ? Math.round(
                    (solvedCount /
                        totalCount) *
                    100
                )
                : Number(
                    node.data?.progress || 0
                );


    const currentIndex = nodes.findIndex(
        n => n.id === node.id || n.data?.id === node.id
    );

    const nextNode =
        currentIndex >= 0 && currentIndex + 1 < nodes.length
            ? nodes[currentIndex + 1]
            : null;


    const prerequisites =
        node.data?.prerequisites ||
        [];


    const prerequisiteNodes =
        prerequisites
            .map(
                prerequisite => {

                    const normalized =
                        normalizeTitle(
                            prerequisite
                        );

                    return nodes.find(
                        item =>
                            normalizeTitle(
                                item.data?.title
                            ) ===
                            normalized
                    );

                }
            )
            .filter(Boolean);


    const toggleProblem =
        problemId => {

            const nextProblems =
                problems.map(
                    problem =>
                        problem.id ===
                            problemId
                            ? {
                                ...problem,
                                solved:
                                    !problem.solved
                            }
                            : problem
                );

            setProblems(nextProblems);

            const nextSolved =
                nextProblems.filter(
                    problem => problem.solved
                ).length;

            const nextProg =
                totalCount > 0
                    ? Math.round(
                        (nextSolved / totalCount) * 100
                    )
                    : 0;

            onUpdateNodeProgress?.(node.id, {
                progress: nextProg,
                problems: nextProblems
            });

        };


    const markProblemUnderstood =
        problemId => {

            const nextProblems =
                problems.map(
                    problem =>
                        problem.id === problemId
                            ? {
                                ...problem,
                                solved: true
                            }
                            : problem
                );

            setProblems(nextProblems);

            const nextSolved =
                nextProblems.filter(
                    problem => problem.solved
                ).length;

            const nextProg =
                totalCount > 0
                    ? Math.round(
                        (nextSolved / totalCount) * 100
                    )
                    : 0;

            onUpdateNodeProgress?.(node.id, {
                progress: nextProg,
                problems: nextProblems
            });

        };


    return (

        <aside className="roadmap-learning-drawer">

            {/* ==================================================
                CLOSE
            ================================================== */}

            <div className="roadmap-drawer-header">

                <button
                    type="button"
                    className="roadmap-drawer-close"
                    onClick={onClose}
                    aria-label="Close roadmap node"
                >
                    <X size={20} />
                </button>

            </div>


            {/* ==================================================
                NODE HEADER
            ================================================== */}

            <div className="roadmap-drawer-title">

                <h2>
                    {node.data?.title}
                </h2>

                <div className="roadmap-drawer-count">

                    (
                    {solvedCount}
                    {' / '}
                    {totalCount}
                    )

                </div>


                <div className="roadmap-drawer-progress">

                    <div
                        className="roadmap-drawer-progress-ring"
                        style={{
                            background:
                                `conic-gradient(
                                    #4fe0ad ${progress * 3.6}deg,
                                    #33333a 0deg
                                )`
                        }}
                    >

                        <span>
                            {progress}%
                        </span>

                    </div>

                </div>

            </div>


            {/* ==================================================
                PREREQUISITES
            ================================================== */}

            <section className="roadmap-drawer-section">

                <h3>
                    Prerequisites
                </h3>


                {prerequisiteNodes.length === 0 ? (

                    <div className="roadmap-no-prerequisite">

                        <CheckCircle2
                            size={17}
                        />

                        No prerequisites

                    </div>

                ) : (

                    <div className="roadmap-prerequisite-list">

                        {prerequisiteNodes.map(
                            prerequisite => (

                                <div
                                    key={
                                        prerequisite.id
                                    }
                                    className="roadmap-prerequisite-card"
                                >

                                    <div className="roadmap-prerequisite-check">

                                        <CheckCircle2
                                            size={17}
                                        />

                                    </div>


                                    <div>

                                        <strong>
                                            {
                                                prerequisite
                                                    .data
                                                    ?.title
                                            }
                                        </strong>

                                        <span>
                                            {
                                                prerequisite
                                                    .data
                                                    ?.category ||
                                                'Skill'
                                            }
                                        </span>

                                    </div>


                                    <div className="roadmap-prerequisite-progress">

                                        {
                                            prerequisite
                                                .data
                                                ?.progress ||
                                            0
                                        }%

                                    </div>

                                </div>

                            )
                        )}

                    </div>

                )}

            </section>


            {/* ==================================================
                PRACTICE
            ================================================== */}

            <section className="roadmap-problems-section">

                <div className="roadmap-problems-header">

                    <div>

                        <h3>
                            Practice
                        </h3>

                        <span>
                            {solvedCount}
                            {' / '}
                            {totalCount}
                            {' solved'}
                        </span>

                    </div>

                </div>


                <div className="roadmap-problem-table">

                    <div className="roadmap-problem-table-head">

                        <span>
                            STATUS
                        </span>

                        <span>
                            PROBLEM
                        </span>

                        <span>
                            DIFFICULTY
                        </span>

                        <span>
                            RESOURCES
                        </span>

                    </div>


                    {problems.map(
                        problem => (

                            <div
                                key={
                                    problem.id
                                }
                                className={
                                    problem.solved
                                        ? 'roadmap-problem-row solved'
                                        : 'roadmap-problem-row'
                                }
                            >

                                {/* STATUS */}

                                <button
                                    type="button"
                                    className="roadmap-problem-status"
                                    onClick={() =>
                                        toggleProblem(
                                            problem.id
                                        )
                                    }
                                >

                                    {problem.solved ? (

                                        <CheckCircle2
                                            size={19}
                                        />

                                    ) : (

                                        <Circle
                                            size={19}
                                        />

                                    )}

                                </button>

                                {/* PROBLEM */}

                                <div className="roadmap-problem-name">

                                    <span>
                                        {problem.title}
                                    </span>

                                    <ExternalLink
                                        size={14}
                                    />

                                </div>


                                {/* DIFFICULTY */}

                                <span
                                    className={
                                        `roadmap-problem-difficulty roadmap-problem-${String(
                                            problem.difficulty ||
                                            'medium'
                                        ).toLowerCase()}`
                                    }
                                >
                                    {
                                        problem.difficulty
                                    }
                                </span>

                                {/* LEARN + CODE */}

                                <div className="roadmap-problem-actions">

                                    <button
                                        type="button"
                                        className="roadmap-problem-learn"
                                        title={`Learn ${problem.title}`}
                                        aria-label={`Learn ${problem.title}`}
                                        onClick={() => {
                                            setActiveLesson(
                                                {
                                                    ...getTopicLesson(
                                                        problem.title,
                                                        node.data?.title
                                                    ),
                                                    problemId: problem.id
                                                }
                                            );
                                        }}
                                    >
                                        <BookOpen size={13} />
                                        Learn
                                    </button>

                                    {getCodingPracticeResource(
                                        problem.title,
                                        node.data?.title
                                    ) && (
                                        <button
                                            type="button"
                                            className="roadmap-problem-code"
                                            title={`Open coding question for ${problem.title}`}
                                            aria-label={`Open coding question for ${problem.title}`}
                                            onClick={() => {
                                                const resource =
                                                    getCodingPracticeResource(
                                                        problem.title,
                                                        node.data?.title
                                                    );

                                                if (resource) {
                                                    window.open(
                                                        resource.url,
                                                        '_blank',
                                                        'noopener,noreferrer'
                                                    );
                                                }
                                            }}
                                        >
                                            <Code2 size={13} />
                                            Code
                                        </button>
                                    )}

                                </div>

                            </div>

                        )
                    )}

                </div>

            </section>


            {/* ==================================================
                NODE INFORMATION
            ================================================== */}

            {node.data?.description && (

                <section className="roadmap-node-description">

                    <div className="roadmap-node-description-label">
                        ABOUT THIS NODE
                    </div>

                    <p>
                        {node.data.description}
                    </p>

                </section>

            )}


            {/* ==================================================
                NODE META
            ================================================== */}

            <div className="roadmap-drawer-meta">

                <div>

                    <span>
                        STATUS
                    </span>

                    <strong>
                        {
                            node.data?.status ||
                            'available'
                        }
                    </strong>

                </div>


                <div>

                    <span>
                        PRIORITY
                    </span>

                    <strong>
                        {
                            node.data?.priority ||
                            'medium'
                        }
                    </strong>

                </div>


                <div>

                    <span>
                        EST. HOURS
                    </span>

                    <strong>
                        {
                            node.data?.estimatedHours ||
                            0
                        }h
                    </strong>

                </div>

            </div>

            {/* ==================================================
                COMPLETION & UNLOCK ACTION
            ================================================== */}
            <div className="roadmap-drawer-action-container">
                {isCompleted ? (
                    <div className="roadmap-drawer-status-card completed">
                        <div className="roadmap-drawer-status-badge">
                            <CheckCircle2 size={20} className="status-badge-icon" />
                            <div>
                                <strong>Step Completed! (100%)</strong>
                                <p>Great job! You mastered all practice requirements for {node.data?.title}.</p>
                            </div>
                        </div>

                        {nextNode ? (
                            <button
                                type="button"
                                className="roadmap-btn-next-step"
                                onClick={() => onSelectNextStep?.(node.id)}
                            >
                                <span>Go to Next Step: {nextNode.data?.title}</span>
                                <ArrowRight size={16} />
                            </button>
                        ) : (
                            <div className="roadmap-all-done-pill">
                                🏆 All roadmap steps finished!
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="roadmap-drawer-status-card in-progress">
                        {solvedCount === totalCount && totalCount > 0 ? (
                            <div className="roadmap-banner-ready">
                                <CheckCircle2 size={18} />
                                <span>All {totalCount} practice problems solved! Ready to complete.</span>
                            </div>
                        ) : null}

                        <button
                            type="button"
                            className={`roadmap-btn-complete-step ${solvedCount === totalCount && totalCount > 0 ? 'highlighted' : ''}`}
                            onClick={() => onCompleteStep?.(node.id)}
                        >
                            <CheckCircle2 size={18} />
                            <span>Mark Step as Completed & Unlock Next</span>
                        </button>

                        <p className="roadmap-btn-hint">
                            {nextNode 
                                ? `Clicking will complete this step and immediately unlock Step ${currentIndex + 2}: ${nextNode.data?.title}.`
                                : 'Completing this step will update your career readiness to 100%.'}
                        </p>
                    </div>
                )}
            </div>

            {activeLesson && (
                <div
                    className="roadmap-lesson-backdrop"
                    role="presentation"
                    onClick={() => setActiveLesson(null)}
                >
                    <article
                        className="roadmap-lesson-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-label={`${activeLesson.title} study material`}
                        onClick={event => event.stopPropagation()}
                    >
                        <div className="roadmap-lesson-header">
                            <div>
                                <span>STUDY MATERIAL</span>
                                <h2>{activeLesson.title}</h2>
                            </div>

                            <button
                                type="button"
                                onClick={() => setActiveLesson(null)}
                                aria-label="Close study material"
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <p className="roadmap-lesson-overview">
                            {activeLesson.overview}
                        </p>

                        <section>
                            <h3>Key points</h3>
                            <ul>
                                {activeLesson.points.map(point => (
                                    <li key={point}>{point}</li>
                                ))}
                            </ul>
                        </section>

                        {activeLesson.example && (
                            <section>
                                <h3>Small example</h3>
                                <pre><code>{activeLesson.example}</code></pre>
                            </section>
                        )}

                        <section>
                            <h3>How to study</h3>
                            <ol>
                                {activeLesson.plan.map(step => (
                                    <li key={step}>{step}</li>
                                ))}
                            </ol>
                        </section>

                        <button
                            type="button"
                            className="roadmap-lesson-done"
                            onClick={() => {
                                markProblemUnderstood(
                                    activeLesson.problemId
                                );

                                setActiveLesson(null);
                            }}
                        >
                            I understand
                        </button>
                    </article>
                </div>
            )}

        </aside>

    );

}


/* ============================================================
   MAIN ROADMAP
============================================================ */

export default function Roadmap() {

    const [nodes, setNodes, onNodesChange] =
        useNodesState([]);

    const [edges, setEdges, onEdgesChange] =
        useEdgesState([]);


    const [roadmap, setRoadmap] =
        useState(null);


    const [analysis, setAnalysis] =
        useState(null);

    const [recommendation, setRecommendation] =
        useState(null);

    const [recommendationLoading, setRecommendationLoading] =
        useState(true);

    const [versions, setVersions] =
        useState([]);


    const [activeFilter, setActiveFilter] =
        useState('all');


    const [loading, setLoading] =
        useState(true);


    const [optimizing, setOptimizing] =
        useState(false);


    const [generating, setGenerating] =
        useState(false);


    const [error, setError] =
        useState('');

    const [selectedNode, setSelectedNode] =
        useState(null);

    const [selectedRoadmapId, setSelectedRoadmapId] =
        useState(() => getDefaultRoadmap()?.id || 'backend-developer');

    const selectedPredefinedRoadmap =
        useMemo(
            () => getDefaultRoadmap(),
            []
        );


    /* ========================================================
       PREDEFINED ROADMAP
    ======================================================== */

    const buildPredefinedRoadmap = useCallback(
        (preset) => {

            if (!preset) {
                return;
            }

            const sourceItems = [];

            (preset.stages || []).forEach(
                (stage, stageIndex) => {

                    const items =
                        Array.isArray(stage.skills) &&
                            stage.skills.length
                            ? stage.skills
                            : (
                                Array.isArray(stage.projects)
                                    ? stage.projects
                                    : []
                            );

                    items.forEach(
                        (item, itemIndex) => {

                            const title =
                                typeof item === 'string'
                                    ? item
                                    : (
                                        item?.name ||
                                        item?.title ||
                                        item?.skill ||
                                        item?.project ||
                                        `Skill ${itemIndex + 1}`
                                    );

                            sourceItems.push({
                                id:
                                    `${preset.id}-${stageIndex}-${itemIndex}`,
                                title,
                                category:
                                    stage.title ||
                                    preset.category ||
                                    'Career Skill',
                                description:
                                    typeof item === 'object'
                                        ? (
                                            item.description ||
                                            `Build practical capability in ${title}.`
                                        )
                                        : `Build practical capability in ${title}.`,
                                estimatedHours:
                                    Number(
                                        typeof item === 'object'
                                            ? (
                                                item.estimatedHours ||
                                                item.hours ||
                                                8
                                            )
                                            : 8
                                    )
                            });

                        }
                    );

                }
            );

            if (!sourceItems.length) {
                return;
            }

            const savedProgress = loadSavedRoadmapProgress(preset.id);

            const nextNodes =
                sourceItems.map(
                    (item, index) => {
                        const saved = savedProgress[item.id];
                        const defaultStatus = index === 0 ? 'in-progress' : 'locked';
                        return normalizeNode(
                            {
                                id: item.id,
                                type: 'skill',
                                position: {
                                    x: (index % 4) * 320,
                                    y: Math.floor(index / 4) * 230
                                },
                                data: {
                                    id: item.id,
                                    title: item.title,
                                    category: item.category,
                                    description: item.description,
                                    estimatedHours: item.estimatedHours,
                                    progress: saved?.progress !== undefined ? saved.progress : (saved?.status === 'completed' ? 100 : 0),
                                    status: saved?.status || defaultStatus,
                                    priority:
                                        index < 3
                                            ? 'high'
                                            : 'medium',
                                    prerequisites:
                                        index > 0
                                            ? [sourceItems[index - 1].title]
                                            : [],
                                    problems: saved?.problems
                                }
                            },
                            index
                        );
                    }
                );

            const nextEdges =
                sourceItems
                    .slice(1)
                    .map(
                        (item, index) =>
                            normalizeEdge({
                                id:
                                    `${preset.id}-edge-${index}`,
                                source:
                                    sourceItems[index].id,
                                target:
                                    item.id,
                                type: 'smoothstep'
                            })
                    );

            setNodes(nextNodes);
            setEdges(nextEdges);

            setRoadmap({
                id: `predefined-${preset.id}`,
                version: 1,
                target_role:
                    preset.title ||
                    preset.name ||
                    'Career Roadmap',
                source: 'predefined',
                optimization_summary:
                    preset.description ||
                    'Predefined career roadmap based on a selected career path.'
            });

            setAnalysis(null);
            setSelectedNode(null);
            setActiveFilter('all');
            setError('');

        },
        [
            setNodes,
            setEdges
        ]
    );


    const handleRoadmapSelection =
        useCallback(
            (preset) => {

                if (!preset) {
                    return;
                }

                setSelectedRoadmapId(
                    preset.id
                );

                buildPredefinedRoadmap(
                    preset
                );

            },
            [
                buildPredefinedRoadmap
            ]
        );

/* ========================================================
       LOAD ROADMAP
    ======================================================== */

    const loadRoadmap =
        useCallback(
            async () => {

                try {

                    setLoading(true);
                    setError('');

                    const data =
                        await api(
                            '/roadmap/me'
                        );


                    setRoadmap(
                        data.roadmap ||
                        null
                    );


                    setAnalysis(
                        data.analysis ||
                        null
                    );


                    const currentRoadmapId = data.roadmap?.id || 'default';
                    const savedProgress = loadSavedRoadmapProgress(currentRoadmapId);
                    const loadedNodes = (data.nodes || []).map(normalizeNode);
                    const mergedNodes = loadedNodes.map(n => {
                        const saved = savedProgress[n.id];
                        if (saved) {
                            return {
                                ...n,
                                data: {
                                    ...n.data,
                                    status: saved.status || n.data?.status,
                                    progress: saved.progress !== undefined ? saved.progress : n.data?.progress,
                                    problems: saved.problems || n.data?.problems
                                }
                            };
                        }
                        return n;
                    });
                    setNodes(mergedNodes);


                    setEdges(
                        (data.edges || [])
                            .map(
                                normalizeEdge
                            )
                    );

                } catch (err) {

                    console.error(
                        'Roadmap load error:',
                        err
                    );

                    setError(
                        err.message ||
                        'Unable to load roadmap.'
                    );

                } finally {

                    setLoading(false);

                }

            },
            [
                setNodes,
                setEdges
            ]
        );


    /* ========================================================
       LOAD VERSIONS
    ======================================================== */

    const loadVersions =
        useCallback(
            async () => {

                try {

                    const data =
                        await api(
                            '/roadmap/me/versions'
                        );


                    setVersions(
                        data.versions ||
                        []
                    );

                } catch (err) {

                    console.error(
                        'Version loading error:',
                        err
                    );

                }

            },
            []
        );



    /* ========================================================
       LOAD AI CAREER RECOMMENDATION
    ======================================================== */

    const loadRecommendation = useCallback(async () => {

        try {

            setRecommendationLoading(true);

            const data = await api(
                '/intelligence/recommendation'
            );

            const item =
                data?.recommendation ||
                (
                    Array.isArray(data?.recommendations)
                        ? data.recommendations[0]
                        : null
                );

            setRecommendation(item || null);

        } catch (err) {

            console.error(
                'Recommendation loading error:',
                err
            );

            setRecommendation(null);

        } finally {

            setRecommendationLoading(false);

        }

    }, []);

    useEffect(
        () => {

            loadRoadmap();
            loadVersions();
            loadRecommendation();

        },
        [
            loadRoadmap,
            loadVersions,
            loadRecommendation
        ]
    );



    /* ========================================================
       GENERATE ROADMAP
    ======================================================== */

    const generateRoadmap =
        async () => {

            try {

                setGenerating(true);
                setError('');

                const data =
                    await api(
                        '/roadmap/generate',
                        {
                            method: 'POST'
                        }
                    );


                setRoadmap(
                    data.roadmap
                );


                setAnalysis(
                    data.analysis ||
                    null
                );


                setNodes(
                    (data.nodes || [])
                        .map(
                            normalizeNode
                        )
                );


                setEdges(
                    (data.edges || [])
                        .map(
                            normalizeEdge
                        )
                );


                setSelectedNode(
                    null
                );


                await loadVersions();

            } catch (err) {

                console.error(
                    'Roadmap generation error:',
                    err
                );

                setError(
                    err.message ||
                    'Unable to generate roadmap.'
                );

            } finally {

                setGenerating(false);

            }

        };


    /* ========================================================
       OPTIMIZE ROADMAP
    ======================================================== */

    const optimizeRoadmap =
        async () => {

            try {

                setOptimizing(true);
                setError('');

                const data =
                    await api(
                        '/roadmap/optimize',
                        {
                            method: 'POST'
                        }
                    );


                setRoadmap(
                    data.roadmap
                );


                setAnalysis(
                    data.analysis ||
                    null
                );


                setNodes(
                    (data.nodes || [])
                        .map(
                            normalizeNode
                        )
                );


                setEdges(
                    (data.edges || [])
                        .map(
                            normalizeEdge
                        )
                );


                setSelectedNode(
                    null
                );


                await loadVersions();

            } catch (err) {

                console.error(
                    'Roadmap optimization error:',
                    err
                );

                setError(
                    err.message ||
                    'Unable to optimize roadmap.'
                );

            } finally {

                setOptimizing(false);

            }

        };


    /* ========================================================
       FILTER NODES
    ======================================================== */

    const filteredNodes =
        useMemo(
            () => {

                if (
                    activeFilter ===
                    'all'
                ) {

                    return nodes;

                }


                return nodes.filter(
                    node =>
                        node.data?.status ===
                        activeFilter
                );

            },
            [
                nodes,
                activeFilter
            ]
        );


    /* ========================================================
       FILTER EDGES
    ======================================================== */

    const filteredEdges =
        useMemo(
            () => {

                const visibleIds =
                    new Set(
                        filteredNodes.map(
                            node =>
                                String(
                                    node.id
                                )
                        )
                    );


                return edges.filter(
                    edge =>
                        visibleIds.has(
                            String(
                                edge.source
                            )
                        ) &&
                        visibleIds.has(
                            String(
                                edge.target
                            )
                        )
                );

            },
            [
                filteredNodes,
                edges
            ]
        );


    /* ========================================================
       METRICS
    ======================================================== */

    const dynamicReadiness = calculateReadiness(nodes);
    const readiness =
        dynamicReadiness > 0
            ? dynamicReadiness
            : (analysis?.careerReadiness ?? 0);


    const statusCounts =
        getStatusCounts(nodes);


    const nextNode =
        getNextNode(nodes);


    /* ========================================================
       NODE ACTIONS: COMPLETE STEP & UNLOCK NEXT
    ======================================================== */

    const handleCompleteStep = useCallback((nodeId) => {
        const currentRoadmapId = roadmap?.id || selectedRoadmapId || 'default';

        setNodes(currentNodes => {
            const targetIndex = currentNodes.findIndex(
                n => n.id === nodeId || n.data?.id === nodeId
            );
            if (targetIndex === -1) return currentNodes;

            const currentNode = currentNodes[targetIndex];

            // All problems for this node marked solved
            const allProblems = (currentNode.data?.problems || getProblemsForNode(currentNode)).map(p => ({
                ...p,
                solved: true
            }));

            // Identify child / next nodes to unlock
            const nextNodeIds = new Set(
                edges
                    .filter(edge => edge.source === currentNode.id || edge.source === nodeId)
                    .map(edge => edge.target)
            );

            // Also next node by sequential index
            if (targetIndex + 1 < currentNodes.length) {
                nextNodeIds.add(currentNodes[targetIndex + 1].id);
            }

            const updatedNodes = currentNodes.map((n, idx) => {
                if (n.id === currentNode.id || n.data?.id === nodeId) {
                    return {
                        ...n,
                        data: {
                            ...n.data,
                            status: 'completed',
                            progress: 100,
                            problems: allProblems
                        }
                    };
                }

                if (nextNodeIds.has(n.id) || (idx === targetIndex + 1 && n.data?.status === 'locked')) {
                    // Unlock next step!
                    return {
                        ...n,
                        data: {
                            ...n.data,
                            status: n.data?.status === 'locked' ? 'in-progress' : n.data?.status
                        }
                    };
                }

                return n;
            });

            saveRoadmapProgress(currentRoadmapId, updatedNodes);
            return updatedNodes;
        });

        // Update selectedNode state
        setSelectedNode(prev => {
            if (!prev || (prev.id !== nodeId && prev.data?.id !== nodeId)) return prev;
            const allProblems = (prev.data?.problems || getProblemsForNode(prev)).map(p => ({
                ...p,
                solved: true
            }));
            return {
                ...prev,
                data: {
                    ...prev.data,
                    status: 'completed',
                    progress: 100,
                    problems: allProblems
                }
            };
        });

        // Trigger API if database UUID
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(nodeId);
        if (isUuid) {
            api(`/roadmap/nodes/${nodeId}/complete`, { method: 'POST' }).catch(err => {
                console.warn('API step complete non-fatal error:', err);
            });
        }
    }, [edges, roadmap?.id, selectedRoadmapId]);


    const handleSelectNext = useCallback((currentNodeId) => {
        const currentRoadmapId = roadmap?.id || selectedRoadmapId || 'default';
        setNodes(currentNodes => {
            const targetIndex = currentNodes.findIndex(
                n => n.id === currentNodeId || n.data?.id === currentNodeId
            );
            if (targetIndex === -1) return currentNodes;

            let nextNode = null;
            const outgoingEdge = edges.find(
                e => e.source === currentNodeId || e.source === currentNodes[targetIndex].id
            );
            if (outgoingEdge) {
                nextNode = currentNodes.find(n => n.id === outgoingEdge.target);
            }
            if (!nextNode && targetIndex + 1 < currentNodes.length) {
                nextNode = currentNodes[targetIndex + 1];
            }

            if (nextNode) {
                const updated = currentNodes.map(n => {
                    if (n.id === nextNode.id) {
                        return {
                            ...n,
                            data: {
                                ...n.data,
                                status: n.data?.status === 'locked' ? 'in-progress' : n.data?.status
                            }
                        };
                    }
                    return n;
                });

                saveRoadmapProgress(currentRoadmapId, updated);

                setSelectedNode({
                    ...nextNode,
                    data: {
                        ...nextNode.data,
                        status: nextNode.data?.status === 'locked' ? 'in-progress' : nextNode.data?.status
                    }
                });

                return updated;
            }

            return currentNodes;
        });
    }, [edges, roadmap?.id, selectedRoadmapId]);


    const handleUpdateNodeProgress = useCallback((nodeId, { progress, problems }) => {
        const currentRoadmapId = roadmap?.id || selectedRoadmapId || 'default';
        setNodes(currentNodes => {
            const updated = currentNodes.map(n => {
                if (n.id === nodeId || n.data?.id === nodeId) {
                    return {
                        ...n,
                        data: {
                            ...n.data,
                            progress,
                            problems
                        }
                    };
                }
                return n;
            });

            saveRoadmapProgress(currentRoadmapId, updated);
            return updated;
        });

        setSelectedNode(prev => {
            if (!prev || (prev.id !== nodeId && prev.data?.id !== nodeId)) return prev;
            return {
                ...prev,
                data: {
                    ...prev.data,
                    progress,
                    problems
                }
            };
        });
    }, [roadmap?.id, selectedRoadmapId]);


    /* ========================================================
       NODE CLICK
    ======================================================== */

    const onNodeClick =
        useCallback(
            (event, node) => {
                setSelectedNode(node);
            },
            []
        );

    const nodesWithActions = useMemo(
        () =>
            filteredNodes.map(node => ({
                ...node,
                data: {
                    ...node.data,
                    onStart: async () => {
                        if (node.data?.status === 'locked') {
                            return;
                        }

                        if (node.data?.status === 'completed') {
                            setSelectedNode(node);
                            return;
                        }

                        const currentRoadmapId =
                            roadmap?.id ||
                            selectedRoadmapId ||
                            'default';

                        setNodes(currentNodes => {
                            const updated = currentNodes.map(currentNode => {
                                if (currentNode.id === node.id) {
                                    return {
                                        ...currentNode,
                                        data: {
                                            ...currentNode.data,
                                            status: 'in-progress'
                                        }
                                    };
                                }
                                return currentNode;
                            });

                            saveRoadmapProgress(currentRoadmapId, updated);
                            return updated;
                        });

                        setSelectedNode({
                            ...node,
                            data: {
                                ...node.data,
                                status: 'in-progress'
                            }
                        });

                        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(node.id);
                        if (isUuid) {
                            try {
                                await api(`/roadmap/nodes/${node.id}/start`, { method: 'POST' });
                            } catch (err) {
                                console.warn('Non-fatal onStart error:', err);
                            }
                        }
                    },
                    onComplete: () => handleCompleteStep(node.id)
                }
            })),
        [
            edges,
            filteredNodes,
            handleCompleteStep,
            roadmap,
            selectedRoadmapId,
            setNodes
        ]
    );

/* ========================================================
       LOADING
    ======================================================== */

    if (loading) {

        return (
            <div className="roadmap-page">

                <div className="roadmap-loading">

                    <div className="roadmap-spinner" />

                    <h2>
                        Building your roadmap
                    </h2>

                    <p>
                        Loading your personalized
                        career path...
                    </p>

                </div>

            </div>
        );

    }


    /* ========================================================
       ERROR
    ======================================================== */

    if (
        error &&
        !nodes.length
    ) {

        return (
            <div className="roadmap-page">

                <div className="roadmap-empty">

                    <div className="roadmap-empty-icon">
                        !
                    </div>

                    <h2>
                        Roadmap unavailable
                    </h2>

                    <p>
                        {error}
                    </p>

                    <button
                        className="roadmap-primary-button"
                        onClick={loadRoadmap}
                    >
                        Retry
                    </button>

                </div>

            </div>
        );

    }


    /* ========================================================
       EMPTY
    ======================================================== */

    if (!nodes.length) {

        return (
            <div className="roadmap-page">

                <div className="roadmap-empty">

                    <div className="roadmap-empty-icon">
                        ✦
                    </div>

                    <h2>
                        Your career roadmap is ready
                    </h2>

                    <p>
                        Generate a personalized roadmap
                        based on your skills, target role,
                        assessments and available time.
                    </p>

                    <button
                        className="roadmap-primary-button"
                        onClick={generateRoadmap}
                        disabled={generating}
                    >
                        {generating
                            ? 'Generating...'
                            : 'Generate Roadmap'
                        }
                    </button>

                </div>

            </div>
        );

    }


    /* ========================================================
       RENDER
    ======================================================== */

    return (

        <div className="roadmap-page">

            {/* =================================================
                HEADER
            ================================================= */}

            <header className="roadmap-header">

                <div>

                    <div className="roadmap-eyebrow">
                        PERSONALIZED CAREER PLAN
                    </div>

                    <h1>
                        {
                            roadmap?.target_role ||
                            selectedPredefinedRoadmap?.title ||
                            'Career Roadmap'
                        }
                    </h1>

                    <p>
                        A skill path generated from
                        your current capabilities,
                        goals and career timeline.
                    </p>

                    <RoadmapSelector
                        value={selectedRoadmapId}
                        onChange={handleRoadmapSelection}
                    />

                </div>


                <div className="roadmap-actions">

                    <button
                        className="roadmap-secondary-button"
                        onClick={generateRoadmap}
                        disabled={generating}
                    >
                        {generating
                            ? 'Generating...'
                            : 'Regenerate'
                        }
                    </button>


                    <button
                        className="roadmap-ai-button"
                        onClick={optimizeRoadmap}
                        disabled={optimizing}
                    >

                        <span>
                            ✦
                        </span>

                        {optimizing
                            ? 'Optimizing...'
                            : 'AI Optimize'
                        }

                    </button>

                </div>

            </header>


            {/* =================================================
                ERROR
            ================================================= */}

            {error && (

                <div className="roadmap-error">
                    {error}
                </div>

            )}


            {/* =================================================
                METRICS
            ================================================= */}

            <section className="roadmap-metrics">

                <div className="roadmap-metric-card">

                    <div className="metric-label">
                        Career readiness
                    </div>

                    <div className="metric-value">
                        {readiness}%
                    </div>

                    <div className="metric-progress">

                        <span
                            style={{
                                width:
                                    `${readiness}%`
                            }}
                        />

                    </div>

                </div>


                <div className="roadmap-metric-card">

                    <div className="metric-label">
                        Skills completed
                    </div>

                    <div className="metric-value">

                        {
                            statusCounts.completed ||
                            0
                        }

                        <span className="metric-small">
                            {' '}
                            / {nodes.length}
                        </span>

                    </div>

                    <div className="metric-description">
                        Keep building momentum.
                    </div>

                </div>


                <div className="roadmap-metric-card">

                    <div className="metric-label">
                        Next milestone
                    </div>

                    <div className="metric-value metric-title">

                        {
                            nextNode?.data?.title ||
                            'All caught up'
                        }

                    </div>

                    <div className="metric-description">

                        {nextNode
                            ? `${nextNode.data.progress || 0}% complete`
                            : 'Your roadmap is complete.'
                        }

                    </div>

                </div>


                <div className="roadmap-metric-card">

                    <div className="metric-label">
                        Roadmap version
                    </div>

                    <div className="metric-value">

                        v{
                            roadmap?.version ||
                            1
                        }

                    </div>

                    <div className="metric-description">

                        {
                            roadmap?.source ||
                            'system'
                        }

                    </div>

                </div>

            </section>


            {/* =================================================
                FILTERS
            ================================================= */}

            <div className="roadmap-toolbar">

                <div className="roadmap-filters">

                    {STATUS_FILTERS.map(
                        filter => (

                            <button
                                key={
                                    filter.id
                                }
                                className={
                                    activeFilter ===
                                        filter.id
                                        ? 'roadmap-filter active'
                                        : 'roadmap-filter'
                                }
                                onClick={() =>
                                    setActiveFilter(
                                        filter.id
                                    )
                                }
                            >

                                {filter.label}

                                {filter.id !== 'all' && (

                                    <span>
                                        {
                                            statusCounts[
                                            filter.id
                                            ] ||
                                            0
                                        }
                                    </span>

                                )}

                            </button>

                        )
                    )}

                </div>


                <div className="roadmap-version">

                    {versions.length > 0 && (

                        <>

                            <span>

                                {versions.length}
                                {' '}
                                version
                                {
                                    versions.length !== 1
                                        ? 's'
                                        : ''
                                }

                            </span>

                            <span className="version-dot">
                                •
                            </span>

                            <span>
                                Live roadmap
                            </span>

                        </>

                    )}

                </div>

            </div>


            {/* =================================================
                WORKSPACE
            ================================================= */}

            <section className="roadmap-workspace">

                {/* Clear, readable learning path. Click a card for details. */}
                <div className="roadmap-canvas roadmap-sequence-canvas">

                    <div className="roadmap-sequence-heading">
                        <div>
                            <strong>Learning path</strong>
                            <span>Click any step to see its practice plan.</span>
                        </div>

                        <span>{nodesWithActions.length} steps</span>
                    </div>

                    <div className="roadmap-sequence">

                        {nodesWithActions.map((node, index) => {

                            const status =
                                node.data?.status ||
                                'available';

                            const isLocked =
                                status === 'locked';

                            const isInProgress =
                                status === 'in-progress';

                            const hours =
                                Number(
                                    node.data?.estimatedHours ||
                                    0
                                );

                            return (
                                <article
                                    className={
                                        `roadmap-sequence-card ${status}`
                                    }
                                    key={node.id}
                                    onClick={() =>
                                        setSelectedNode(node)
                                    }
                                >

                                    <div className="roadmap-sequence-card-top">
                                        <span>STEP {index + 1}</span>

                                        <span className="roadmap-sequence-status">
                                            {status.replace('-', ' ')}
                                        </span>
                                    </div>

                                    <h3>{node.data?.title}</h3>

                                    <p>
                                        {node.data?.description ||
                                            'Build this capability for your target role.'}
                                    </p>

                                    <div className="roadmap-sequence-card-footer">
                                        <span>
                                            <Clock3 size={13} />
                                            {hours > 0
                                                ? `${hours} hrs`
                                                : 'Learning step'}
                                        </span>

                                        {status === 'completed' ? (
                                            <span className="roadmap-completed-tag">
                                                <CheckCircle2 size={13} />
                                                Completed
                                            </span>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={isLocked}
                                                onClick={(event) => {
                                                    event.stopPropagation();

                                                    if (!isLocked) {
                                                        node.data?.onStart?.();
                                                    }
                                                }}
                                            >
                                                {isLocked ? (
                                                    <Lock size={13} />
                                                ) : (
                                                    <Play size={13} />
                                                )}

                                                {isLocked
                                                    ? 'Locked'
                                                    : isInProgress
                                                        ? 'Continue'
                                                        : 'Start'}
                                            </button>
                                        )}
                                    </div>

                                </article>
                            );

                        })}

                    </div>

                </div>


                {/* =================================================
                    INSIGHT PANEL
                ================================================= */}

                <aside className="roadmap-insight-panel">

                    <div className="insight-header">

                        <div className="ai-badge">
                            ✦ AI
                        </div>

                        <div>

                            <h2>
                                Roadmap insight
                            </h2>

                            <p>
                                Personalized guidance
                            </p>

                        </div>

                    </div>


                    {/* WHERE AM I */}

                    <div className="insight-section">

                        <div className="insight-label">
                            WHERE AM I?
                        </div>

                        <div className="insight-readiness">

                            <div
                                className="readiness-ring"
                                style={{
                                    '--readiness':
                                        `${readiness * 3.6}deg`
                                }}
                            >

                                <span>
                                    {readiness}%
                                </span>

                            </div>


                            <div>

                                <strong>
                                    Career readiness
                                </strong>

                                <p>

                                    {readiness >= 80
                                        ? 'You are approaching strong job readiness.'
                                        : readiness >= 50
                                            ? 'You have a solid foundation. Close the remaining gaps.'
                                            : 'You are building the foundations needed for your target role.'
                                    }

                                </p>

                            </div>

                        </div>

                    </div>


                    {/* =================================================
    WHAT NEXT
    ================================================= */}

                    <div className="insight-section">

                        <div className="insight-label">
                            WHAT NEXT?
                        </div>

                        {recommendationLoading ? (

                            <div className="next-node-card">

                                <span className="next-node-number">
                                    AI
                                </span>

                                <span>

                                    <strong>
                                        Analysing market demand...
                                    </strong>

                                    <small>
                                        Matching your skills with live job data
                                    </small>

                                </span>

                            </div>

                        ) : recommendation ? (

                            <div
                                className="next-node-card"
                                style={{
                                    cursor: 'default',
                                    alignItems: 'flex-start'
                                }}
                            >

                                <span className="next-node-number">
                                    →
                                </span>

                                <span style={{ flex: 1 }}>

                                    <strong>
                                        {recommendation.skillName ||
                                            recommendation.name ||
                                            recommendation.skill ||
                                            'Recommended skill'}
                                    </strong>

                                    <small>
                                        {recommendation.isNewSkill
                                            ? 'New skill'
                                            : `Current ${recommendation.currentLevel || 0}%`
                                        }

                                        {' Â· '}

                                        Target {recommendation.targetLevel || 0}%
                                    </small>

                                    <div
                                        style={{
                                            display: 'flex',
                                            gap: '8px',
                                            flexWrap: 'wrap',
                                            marginTop: '8px'
                                        }}
                                    >

                                        <span className="roadmap-ai-mini-stat">
                                            Gap {recommendation.gap || 0}
                                        </span>

                                        <span className="roadmap-ai-mini-stat">
                                            Market {recommendation.marketDemand || 0}
                                        </span>

                                        <span className="roadmap-ai-mini-stat">
                                            Role {recommendation.roleDemand || 0}
                                        </span>

                                        <span className="roadmap-ai-mini-stat">
                                            Jobs {recommendation.postingCount || 0}
                                        </span>

                                    </div>

                                </span>

                            </div>

                        ) : nextNode ? (

                            <button
                                className="next-node-card"
                                onClick={() =>
                                    setSelectedNode(nextNode)
                                }
                            >

                                <span className="next-node-number">
                                    →
                                </span>

                                <span>

                                    <strong>
                                        {nextNode.data.title}
                                    </strong>

                                    <small>

                                        {nextNode.data.category}

                                        {' Â· '}

                                        {nextNode.data.progress || 0}%

                                    </small>

                                </span>

                            </button>

                        ) : (

                            <div className="insight-complete">
                                ✓ Roadmap complete
                            </div>

                        )}

                    </div>


                    {/* WHY AI */}

                    <div className="insight-section">

                        <div className="insight-label">
                            WHY AI RECOMMENDS IT
                        </div>


                        <div className="reason-card">

                            <div className="reason-icon">
                                ✦
                            </div>

                            <p>

                                {
                                    roadmap
                                        ?.optimization_summary ||
                                    roadmap
                                        ?.ai_reasoning ||
                                    'The roadmap prioritizes prerequisite skills and closes the largest gaps toward your target role.'
                                }

                            </p>

                        </div>

                    </div>


                    {/* TIME */}

                    {analysis && (

                        <div className="insight-section">

                            <div className="insight-label">
                                TIME FEASIBILITY
                            </div>


                            <div
                                className={
                                    analysis.feasible
                                        ? 'feasibility-card feasible'
                                        : 'feasibility-card warning'
                                }
                            >

                                <strong>

                                    {analysis.feasible
                                        ? 'On track'
                                        : 'Timeline needs attention'
                                    }

                                </strong>


                                <p>

                                    Estimated workload:
                                    {' '}
                                    {
                                        analysis.totalHours ||
                                        0
                                    }
                                    {' '}
                                    hours

                                </p>


                                <p>

                                    Approx.
                                    {' '}
                                    {
                                        analysis.requiredWeeks ||
                                        0
                                    }
                                    {' '}
                                    weeks

                                </p>

                            </div>

                        </div>

                    )}

                </aside>


                {/* =================================================
                    LEARNING DRAWER
                ================================================= */}

                {selectedNode && (

                    <RoadmapDrawer
                        node={
                            selectedNode
                        }
                        nodes={
                            nodes
                        }
                        onClose={() =>
                            setSelectedNode(
                                null
                            )
                        }
                        onCompleteStep={
                            handleCompleteStep
                        }
                        onSelectNextStep={
                            handleSelectNext
                        }
                        onUpdateNodeProgress={
                            handleUpdateNodeProgress
                        }
                    />

                )}

            </section>

        </div>

    );

}

