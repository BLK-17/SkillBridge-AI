import { useMemo, useState } from 'react';
import {
    Network,
    Target,
    CheckCircle2,
    AlertTriangle,
    Circle,
    ZoomIn,
    ZoomOut,
    RotateCcw
} from 'lucide-react';

import './SkillGraph.css';


/* =========================================================
   SKILL DEPENDENCY MODEL
   ========================================================= */

const SKILL_GRAPH = {
    'Programming Fundamentals': {
        category: 'Foundation',
        prerequisites: []
    },

    Python: {
        category: 'Programming',
        prerequisites: ['Programming Fundamentals']
    },

    JavaScript: {
        category: 'Programming',
        prerequisites: ['Programming Fundamentals']
    },

    SQL: {
        category: 'Database',
        prerequisites: ['Programming Fundamentals']
    },

    Git: {
        category: 'Tools',
        prerequisites: ['Programming Fundamentals']
    },

    'Data Structures': {
        category: 'Core CS',
        prerequisites: [
            'Programming Fundamentals',
            'Python'
        ]
    },

    'REST APIs': {
        category: 'Backend',
        prerequisites: [
            'Python',
            'SQL'
        ]
    },

    FastAPI: {
        category: 'Backend',
        prerequisites: [
            'Python',
            'REST APIs'
        ]
    },

    'Database Design': {
        category: 'Database',
        prerequisites: [
            'SQL'
        ]
    },

    Docker: {
        category: 'DevOps',
        prerequisites: [
            'Git',
            'REST APIs'
        ]
    },

    Testing: {
        category: 'Engineering',
        prerequisites: [
            'Python',
            'REST APIs'
        ]
    },

    'Backend Development': {
        category: 'Target Role',
        prerequisites: [
            'Data Structures',
            'FastAPI',
            'Database Design',
            'Docker',
            'Testing'
        ]
    }
};


/* =========================================================
   GRAPH POSITIONS
   ========================================================= */

const DEFAULT_POSITIONS = {

    'Programming Fundamentals': {
        x: 40,
        y: 300
    },

    Python: {
        x: 270,
        y: 100
    },

    JavaScript: {
        x: 270,
        y: 300
    },

    SQL: {
        x: 270,
        y: 500
    },

    Git: {
        x: 500,
        y: 430
    },

    'Data Structures': {
        x: 500,
        y: 70
    },

    'REST APIs': {
        x: 500,
        y: 250
    },

    FastAPI: {
        x: 730,
        y: 80
    },

    Docker: {
        x: 730,
        y: 290
    },

    'Database Design': {
        x: 730,
        y: 500
    },

    Testing: {
        x: 730,
        y: 650
    },

    'Backend Development': {
        x: 970,
        y: 300
    }
};


/* =========================================================
   HELPERS
   ========================================================= */

function normalizeSkillName(name) {
    return String(name || '')
        .trim()
        .toLowerCase();
}


function getSkillScore(skill) {
    const value = Number(
        skill?.have ??
        skill?.currentLevel ??
        skill?.current_level ??
        skill?.confidence ??
        0
    );

    return Math.max(
        0,
        Math.min(100, value)
    );
}


function getSkillState(skill) {
    const score = getSkillScore(skill);

    if (score >= 80) {
        return 'mastered';
    }

    if (score >= 50) {
        return 'developing';
    }

    return 'gap';
}


/* =========================================================
   COMPONENT
   ========================================================= */

export default function SkillGraph({
    skills = [],
    targetRole = 'Software Engineer'
}) {

    const [selectedSkill, setSelectedSkill] =
        useState(null);

    const [scale, setScale] =
        useState(1);


    /* =====================================================
       USER SKILLS
       ===================================================== */

    const userSkills = useMemo(() => {

        const map = new Map();

        (
            Array.isArray(skills)
                ? skills
                : []
        ).forEach((skill) => {

            const name = String(
                skill?.name || ''
            ).trim();

            if (!name) {
                return;
            }

            map.set(
                normalizeSkillName(name),
                {
                    ...skill,
                    name,
                    score: getSkillScore(skill),
                    state: getSkillState(skill)
                }
            );
        });

        return map;

    }, [skills]);


    /* =====================================================
       GRAPH NODES
       ===================================================== */

    const graphNodes = useMemo(() => {

        return Object.entries(
            SKILL_GRAPH
        ).map(
            ([name, definition]) => {

                const userSkill =
                    userSkills.get(
                        normalizeSkillName(name)
                    );

                const isTarget =
                    definition.category ===
                    'Target Role';

                return {
                    name,

                    category:
                        definition.category,

                    prerequisites:
                        definition.prerequisites,

                    score:
                        userSkill?.score ?? 0,

                    state:
                        userSkill?.state ?? 'gap',

                    tracked:
                        Boolean(userSkill),

                    isTarget,

                    position:
                        DEFAULT_POSITIONS[name] || {
                            x: 0,
                            y: 0
                        }
                };
            }
        );

    }, [userSkills]);


    /* =====================================================
       EDGES
       ===================================================== */

    const edges = useMemo(() => {

        return graphNodes.flatMap(
            (node) => {

                return node.prerequisites
                    .map((prerequisite) => {

                        const from =
                            graphNodes.find(
                                (candidate) =>
                                    candidate.name ===
                                    prerequisite
                            );

                        if (!from) {
                            return null;
                        }

                        return {
                            from,
                            to: node
                        };
                    })
                    .filter(Boolean);
            }
        );

    }, [graphNodes]);


    /* =====================================================
       SELECTED NODE
       ===================================================== */

    const selectedNode =
        graphNodes.find(
            (node) =>
                node.name === selectedSkill
        );


    /* =====================================================
       RESET
       ===================================================== */

    function resetView() {

        setScale(1);

        setSelectedSkill(null);
    }


    /* =====================================================
       RENDER
       ===================================================== */

    return (
        <div className="skill-graph">

            {/* =================================================
                HEADER
            ================================================= */}

            <div className="skill-graph-header">

                <div className="skill-graph-heading">

                    <div className="skill-graph-heading-icon">
                        <Network size={20} />
                    </div>

                    <div>

                        <h2>
                            Skill Dependency Graph
                        </h2>

                        <p>
                            See how your current skills
                            connect to your target career.
                        </p>

                    </div>

                </div>


                <div className="skill-graph-target">

                    <Target size={16} />

                    <div>

                        <span>
                            TARGET CAREER
                        </span>

                        <strong>
                            {targetRole?.trim() ||
                                'Backend Developer'}
                        </strong>

                    </div>

                </div>

            </div>


            {/* =================================================
                TOOLBAR
            ================================================= */}

            <div className="skill-graph-toolbar">

                <div className="skill-graph-legend">

                    <div className="skill-graph-legend-item">

                        <span className="skill-dot mastered" />

                        <span>
                            Mastered
                        </span>

                    </div>


                    <div className="skill-graph-legend-item">

                        <span className="skill-dot developing" />

                        <span>
                            Developing
                        </span>

                    </div>


                    <div className="skill-graph-legend-item">

                        <span className="skill-dot gap" />

                        <span>
                            Skill gap
                        </span>

                    </div>

                </div>


                <div className="skill-graph-controls">

                    <span className="skill-graph-zoom-value">
                        {Math.round(scale * 100)}%
                    </span>


                    <button
                        type="button"
                        onClick={() =>
                            setScale(
                                (value) =>
                                    Math.min(
                                        1.25,
                                        value + 0.1
                                    )
                            )
                        }
                        aria-label="Zoom in"
                        title="Zoom in"
                    >
                        <ZoomIn size={16} />
                    </button>


                    <button
                        type="button"
                        onClick={() =>
                            setScale(
                                (value) =>
                                    Math.max(
                                        0.75,
                                        value - 0.1
                                    )
                            )
                        }
                        aria-label="Zoom out"
                        title="Zoom out"
                    >
                        <ZoomOut size={16} />
                    </button>


                    <button
                        type="button"
                        onClick={resetView}
                        aria-label="Reset graph"
                        title="Reset graph"
                    >
                        <RotateCcw size={16} />
                    </button>

                </div>

            </div>


            {/* =================================================
                GRAPH WORKSPACE
            ================================================= */}

            <div className="skill-graph-workspace">

                <div
                    className="skill-graph-canvas"
                    style={{
                        transform:
                            `scale(${scale})`
                    }}
                >

                    {/* =========================================
                        CONNECTION LINES
                    ========================================= */}

                    <svg
                        className="skill-graph-lines"
                        width="1220"
                        height="800"
                        viewBox="0 0 1220 800"
                        preserveAspectRatio="xMinYMin meet"
                    >

                        <defs>

                            <marker
                                id="skill-arrow"
                                markerWidth="8"
                                markerHeight="8"
                                refX="7"
                                refY="3"
                                orient="auto"
                                markerUnits="strokeWidth"
                            >

                                <path
                                    d="M0,0 L0,6 L7,3 z"
                                    fill="#94a3b8"
                                />

                            </marker>

                        </defs>


                        {edges.map(
                            ({ from, to }) => {

                                const fromX =
                                    from.position.x +
                                    178;

                                const fromY =
                                    from.position.y +
                                    44;

                                const toX =
                                    to.position.x;

                                const toY =
                                    to.position.y +
                                    44;

                                const midX =
                                    (fromX + toX) / 2;

                                return (
                                    <path
                                        key={`${from.name}-${to.name}`}
                                        d={`
                                            M ${fromX} ${fromY}
                                            C ${midX} ${fromY},
                                              ${midX} ${toY},
                                              ${toX} ${toY}
                                        `}
                                        className="skill-graph-edge"
                                        markerEnd="url(#skill-arrow)"
                                    />
                                );
                            }
                        )}

                    </svg>


                    {/* =========================================
                        NODES
                    ========================================= */}

                    {graphNodes.map(
                        (node) => {

                            const isSelected =
                                node.name ===
                                selectedSkill;

                            return (
                                <button
                                    key={node.name}
                                    type="button"

                                    className={[
                                        'skill-graph-node',

                                        `skill-graph-node-${node.state}`,

                                        node.isTarget
                                            ? 'skill-graph-node-target'
                                            : '',

                                        isSelected
                                            ? 'selected'
                                            : ''
                                    ]
                                        .filter(Boolean)
                                        .join(' ')}

                                    style={{
                                        left:
                                            `${node.position.x}px`,

                                        top:
                                            `${node.position.y}px`
                                    }}

                                    onClick={() =>
                                        setSelectedSkill(
                                            node.name
                                        )
                                    }
                                >

                                    {/* NODE ICON */}

                                    <div className="skill-graph-node-icon">

                                        {node.isTarget ? (
                                            <Target size={17} />
                                        ) : node.state ===
                                          'mastered' ? (
                                            <CheckCircle2
                                                size={17}
                                            />
                                        ) : node.state ===
                                          'developing' ? (
                                            <Circle
                                                size={17}
                                            />
                                        ) : (
                                            <AlertTriangle
                                                size={17}
                                            />
                                        )}

                                    </div>


                                    {/* NODE CONTENT */}

                                    <div className="skill-graph-node-content">

                                        {node.isTarget && (
                                            <span className="skill-graph-target-label">
                                                TARGET ROLE
                                            </span>
                                        )}

                                        <strong>
                                            {node.name}
                                        </strong>

                                        <small>
                                            {node.category}
                                        </small>


                                        {node.tracked && (
                                            <span className="skill-graph-score">
                                                {node.score}% current
                                            </span>
                                        )}

                                    </div>

                                </button>
                            );
                        }
                    )}

                </div>


                {/* EMPTY STATE */}

                {(!Array.isArray(skills) ||
                    skills.length === 0) && (

                    <div className="skill-graph-empty">

                        <div className="skill-graph-empty-icon">
                            <Network size={25} />
                        </div>

                        <h3>
                            No skills tracked yet
                        </h3>

                        <p>
                            Add your skills from the
                            My Skills section to
                            personalize this graph.
                        </p>

                    </div>
                )}

            </div>


            {/* =================================================
                SELECTED SKILL DETAILS
            ================================================= */}

            {selectedNode && (

                <div className="skill-graph-details">

                    <div className="skill-graph-details-main">

                        <span className="skill-graph-details-label">
                            SELECTED SKILL
                        </span>

                        <h3>
                            {selectedNode.name}
                        </h3>

                        <p>

                            {selectedNode.tracked
                                ? `Your current level is ${selectedNode.score}%.`
                                : 'This skill is not currently tracked in your profile.'}

                        </p>

                    </div>


                    <div className="skill-graph-prerequisites">

                        <span>
                            PREREQUISITES
                        </span>


                        {selectedNode.prerequisites.length ? (

                            <div>

                                {selectedNode.prerequisites.map(
                                    (item) => (

                                        <button
                                            key={item}
                                            type="button"
                                            onClick={() =>
                                                setSelectedSkill(
                                                    item
                                                )
                                            }
                                        >
                                            {item}
                                        </button>

                                    )
                                )}

                            </div>

                        ) : (

                            <p>
                                Foundation skill —
                                no prerequisites.
                            </p>

                        )}

                    </div>

                </div>
            )}

        </div>
    );
}