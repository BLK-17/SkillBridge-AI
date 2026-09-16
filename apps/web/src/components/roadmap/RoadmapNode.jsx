import {
    CheckCircle2,
    Lock,
    Play,
    Clock3,
    AlertTriangle,
    Sparkles,
    FolderKanban,
    ClipboardCheck,
    Flag,
    BrainCircuit,
    ChevronDown,
    ChevronUp
} from 'lucide-react';

import { useState } from 'react';

import {
    Handle,
    Position
} from '@xyflow/react';


/* =========================================================
   ROADMAP NODE TYPES
========================================================= */

const TYPE_META = {

    skill: {
        label: 'Skill',
        icon: BrainCircuit
    },

    project: {
        label: 'Project',
        icon: FolderKanban
    },

    assessment: {
        label: 'Assessment',
        icon: ClipboardCheck
    },

    milestone: {
        label: 'Milestone',
        icon: Flag
    },

    ai_recommendation: {
        label: 'AI Recommendation',
        icon: Sparkles
    }

};


/* =========================================================
   ROADMAP NODE STATUS
========================================================= */

const STATUS_META = {

    completed: {
        label: 'Completed'
    },

    'in-progress': {
        label: 'In Progress'
    },

    available: {
        label: 'Ready to Start'
    },

    locked: {
        label: 'Locked'
    }

};


/* =========================================================
   SAFE NUMBER
========================================================= */

function clamp(value) {

    return Math.max(
        0,
        Math.min(
            100,
            Number(value) || 0
        )
    );

}


/* =========================================================
   ROADMAP NODE
========================================================= */

export default function RoadmapNode({

    id,
    data = {},
    selected

}) {

    /*
     * React Flow provides node information
     * through the `data` object.
     *
     * Keep this defensive because roadmap
     * data can come from either the API
     * or the predefined roadmap.
     */

    const safeData = data || {};


    /* =====================================================
       EXPAND / COLLAPSE
    ===================================================== */

    const [expanded, setExpanded] =
        useState(
            safeData.status === 'in-progress' ||
            safeData.status === 'available'
        );


    /* =====================================================
       NODE TYPE
    ===================================================== */

    const nodeType =
        safeData.type ||
        safeData.nodeType ||
        'skill';


    const type =
        TYPE_META[nodeType] ||
        TYPE_META.skill;


    const Icon =
        type.icon;


    /* =====================================================
       STATUS
    ===================================================== */

    const statusKey =
        safeData.status ||
        'available';


    const status =
        STATUS_META[statusKey] ||
        STATUS_META.available;


    /* =====================================================
       PROGRESS
    ===================================================== */

    const progress =
        clamp(
            safeData.progress ??
            safeData.current ??
            safeData.level ??
            0
        );


    /* =====================================================
       PRIORITY
    ===================================================== */

    const priority =
        safeData.priority ||
        'medium';


    /* =====================================================
       STATUS FLAGS
    ===================================================== */

    const isLocked =
        statusKey === 'locked';


    const isCompleted =
        statusKey === 'completed';


    const isActive =
        statusKey === 'in-progress';


    /* =====================================================
       ESTIMATED HOURS
    ===================================================== */

    const estimatedHours =
        Number(
            safeData.estimatedHours ??
            safeData.estimated_hours ??
            0
        );


    /* =====================================================
       CURRENT / TARGET / GAP
    ===================================================== */

    const current =
        clamp(
            safeData.current ??
            safeData.level ??
            0
        );


    const target =
        clamp(
            safeData.target ??
            0
        );


    const gap =
        Math.max(
            0,
            Number(
                safeData.gap
            ) || 0
        );


    /* =====================================================
       PREREQUISITES
    ===================================================== */

    const prerequisites =
        Array.isArray(
            safeData.prerequisites
        )
            ? safeData.prerequisites
            : [];


    /* =====================================================
       START HANDLER
    ===================================================== */

    const handleStart = (event) => {

        event.stopPropagation();

        if (
            typeof safeData.onStart === 'function'
        ) {

            safeData.onStart();

        }

    };


    /* =====================================================
       NODE
    ===================================================== */

    return (

        <article

            id={id}

            className={[
                'roadmap-node',

                `roadmap-${statusKey}`,

                `roadmap-node-${statusKey}`,

                `roadmap-node-${nodeType}`,

                priority === 'critical'
                    ? 'roadmap-node-critical'
                    : '',

                selected
                    ? 'roadmap-node-selected'
                    : ''

            ]
                .filter(Boolean)
                .join(' ')}

        >

            {/* =================================================
                REACT FLOW CONNECTION HANDLES
            ================================================= */}

            <Handle
                type="target"
                position={Position.Left}
                className="roadmap-node-handle"
            />

            <Handle
                type="source"
                position={Position.Right}
                className="roadmap-node-handle"
            />


            {/* =================================================
                NODE MARKER
            ================================================= */}

            <div className="roadmap-node-marker">

                {isCompleted ? (

                    <CheckCircle2
                        size={18}
                    />

                ) : isLocked ? (

                    <Lock
                        size={16}
                    />

                ) : isActive ? (

                    <Play
                        size={16}
                    />

                ) : (

                    <Icon
                        size={17}
                    />

                )}

            </div>


            {/* =================================================
                NODE BODY
            ================================================= */}

            <div className="roadmap-node-body">


                {/* =================================================
                    TOP ROW
                ================================================= */}

                <div className="roadmap-node-top">

                    <div className="roadmap-node-index">

                        STEP

                    </div>


                    <div className="roadmap-node-type">

                        <Icon size={13} />

                        {type.label}

                    </div>


                    {safeData.aiRecommended && (

                        <div className="roadmap-node-ai">

                            <Sparkles size={12} />

                            AI

                        </div>

                    )}

                </div>


                {/* =================================================
                    TITLE / EXPAND BUTTON
                ================================================= */}

                <button

                    type="button"

                    className="roadmap-node-title-button"

                    onClick={() =>

                        setExpanded(
                            currentExpanded =>
                                !currentExpanded
                        )

                    }

                >

                    <div>

                        <h3>

                            {safeData.title ||
                                'Untitled Skill'}

                        </h3>


                        <p>

                            {safeData.description ||

                                'Continue this learning step to progress toward your target role.'}

                        </p>

                    </div>


                    {expanded ? (

                        <ChevronUp
                            size={18}
                        />

                    ) : (

                        <ChevronDown
                            size={18}
                        />

                    )}

                </button>


                {/* =================================================
                    NODE META
                ================================================= */}

                <div className="roadmap-node-meta">

                    <span>

                        <Clock3
                            size={14}
                        />

                        {estimatedHours > 0
                            ? `${estimatedHours} hrs`
                            : 'Learning step'}

                    </span>


                    <span>

                        {status.label}

                    </span>


                    {priority && (

                        <span
                            className={
                                `roadmap-priority-${priority}`
                            }
                        >

                            {priority}

                        </span>

                    )}

                </div>


                {/* =================================================
                    SKILL READINESS
                ================================================= */}

                {nodeType === 'skill' && (

                    <div className="roadmap-node-progress">

                        <div className="roadmap-progress-label">

                            <span>
                                Skill readiness
                            </span>

                            <strong>
                                {Math.round(progress)}%
                            </strong>

                        </div>


                        <div className="roadmap-progress-track">

                            <span

                                className="roadmap-progress-bar"

                                style={{
                                    width:
                                        `${progress}%`
                                }}

                            />

                        </div>

                    </div>

                )}


                {/* =================================================
                    SKILL GAP
                ================================================= */}

                {nodeType === 'skill' &&
                    gap > 0 && (

                        <div className="roadmap-gap">

                            <AlertTriangle
                                size={14}
                            />

                            <span>

                                {current}% current

                            </span>


                            <span>

                                →

                            </span>


                            <strong>

                                {target}% target

                            </strong>


                            <span>

                                · {gap}% gap

                            </span>

                        </div>

                    )}


                {/* =================================================
                    EXPANDED CONTENT
                ================================================= */}

                {expanded && (

                    <div className="roadmap-node-expanded">


                        {/* =================================================
                            WHY THIS STEP
                        ================================================= */}

                        {safeData.reason && (

                            <div className="roadmap-node-reason">

                                <strong>
                                    Why this is here
                                </strong>

                                <p>

                                    {safeData.reason}

                                </p>

                            </div>

                        )}


                        {/* =================================================
                            PREREQUISITES
                        ================================================= */}

                        {prerequisites.length > 0 && (

                            <div className="roadmap-prerequisites">

                                <strong>
                                    Prerequisites
                                </strong>


                                <div>

                                    {prerequisites.map(
                                        (prerequisite) => (

                                            <span
                                                key={
                                                    prerequisite
                                                }
                                            >

                                                {prerequisite}

                                            </span>

                                        )
                                    )}

                                </div>

                            </div>

                        )}


                        {/* =================================================
                            ACTION AREA
                        ================================================= */}

                        <div className="roadmap-node-actions">


                            {/* COMPLETED */}

                            {isCompleted ? (

                                <div className="roadmap-complete-label">

                                    <CheckCircle2
                                        size={15}
                                    />

                                    Milestone completed

                                </div>


                            ) : isLocked ? (


                                /* LOCKED */

                                <div className="roadmap-locked-label">

                                    <Lock
                                        size={14}
                                    />

                                    Complete prerequisites first

                                </div>


                            ) : (


                                /* AVAILABLE / IN PROGRESS */

                                <button

                                    type="button"

                                    onClick={
                                        handleStart
                                    }

                                >

                                    <Play size={16} />

                                    {isActive
                                        ? 'Continue'
                                        : 'Start this step'}

                                </button>

                            )}

                        </div>


                    </div>

                )}


                {/* =================================================
                    COMPACT STATUS WHEN COLLAPSED
                ================================================= */}

                {!expanded && isCompleted && (

                    <div className="roadmap-complete-label">

                        <CheckCircle2
                            size={12}
                        />

                        Completed

                    </div>

                )}


                {!expanded && isLocked && (

                    <div className="roadmap-locked-label">

                        <Lock
                            size={12}
                        />

                        Locked

                    </div>

                )}


            </div>

        </article>

    );

}