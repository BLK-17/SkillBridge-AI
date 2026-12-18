import { useMemo, useState } from 'react';

import {
    CheckCircle2,
    Circle,
    ExternalLink,
    FileText,
    Star,
    X
} from 'lucide-react';

import { normalizeSkillName } from './roadmapData';


function difficultyClass(difficulty) {

    return `roadmap-problem-${String(
        difficulty || ''
    ).toLowerCase()}`;

}


export default function RoadmapDrawer({
    node,
    nodes = [],
    progress = 0,
    onClose
}) {

    const [problems, setProblems] =
        useState(node?.problems || []);


    const solvedCount =
        problems.filter(
            problem => problem.solved
        ).length;


    const totalCount =
        problems.length;


    const prerequisites = useMemo(() => node?.prerequisites || [], [node?.prerequisites]);


    const prerequisiteNodes =
        useMemo(() => {

            return prerequisites
                .map(name =>
                    nodes.find(
                        item =>
                            normalizeSkillName(
                                item.title
                            ) ===
                            normalizeSkillName(
                                name
                            )
                    )
                )
                .filter(Boolean);

        }, [
            prerequisites,
            nodes
        ]);


    function toggleProblem(problemId) {

        setProblems(previous =>
            previous.map(problem =>
                problem.id === problemId
                    ? {
                        ...problem,
                        solved: !problem.solved
                    }
                    : problem
            )
        );

    }


    if (!node) {
        return null;
    }


    return (

        <aside className="roadmap-drawer">


            {/* ==================================================
                HEADER
            ================================================== */}

            <div className="roadmap-drawer-header">

                <button
                    type="button"
                    className="roadmap-drawer-close"
                    onClick={onClose}
                    aria-label="Close"
                >
                    <X size={20} />
                </button>

            </div>


            {/* ==================================================
                NODE TITLE
            ================================================== */}

            <div className="roadmap-drawer-title">

                <h2>
                    {node.title}
                </h2>

                <div className="roadmap-drawer-count">

                    (
                    {solvedCount}
                    {' / '}
                    {totalCount || 0}
                    )

                </div>


                <div className="roadmap-drawer-progress">

                    <div
                        className="roadmap-drawer-progress-ring"
                        style={{
                            '--node-progress':
                                `${progress * 3.6}deg`
                        }}
                    >

                        <div>
                            {Math.round(progress)}
                        </div>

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

                        <CheckCircle2 size={17} />

                        No prerequisites

                    </div>

                ) : (

                    <div className="roadmap-prerequisite-list">

                        {prerequisiteNodes.map(
                            prerequisite => (

                                <div
                                    className="roadmap-prerequisite-card"
                                    key={
                                        prerequisite.id
                                    }
                                >

                                    <div className="roadmap-prerequisite-check">

                                        <CheckCircle2
                                            size={17}
                                        />

                                    </div>


                                    <div>

                                        <strong>
                                            {prerequisite.title}
                                        </strong>

                                        <span>
                                            {prerequisite.category}
                                        </span>

                                    </div>


                                    <div className="roadmap-prerequisite-progress">

                                        {Math.round(
                                            progress
                                        )}%

                                    </div>

                                </div>

                            )
                        )}

                    </div>

                )}

            </section>


            {/* ==================================================
                PROBLEM TABLE
            ================================================== */}

            <section className="roadmap-problems-section">

                <div className="roadmap-problems-header">

                    <div>

                        <h3>
                            Practice
                        </h3>

                        <span>
                            {solvedCount} / {totalCount} solved
                        </span>

                    </div>

                </div>


                {problems.length === 0 ? (

                    <div className="roadmap-empty-problems">

                        <FileText size={24} />

                        <strong>
                            No practice problems yet
                        </strong>

                        <p>
                            Practice problems will appear
                            here as this skill is developed.
                        </p>

                    </div>

                ) : (

                    <div className="roadmap-problem-table">

                        <div className="roadmap-problem-table-head">

                            <span>
                                STATUS
                            </span>

                            <span>
                                STAR
                            </span>

                            <span>
                                PROBLEM
                            </span>

                            <span>
                                DIFFICULTY
                            </span>

                            <span>
                                SOLUTION
                            </span>

                        </div>


                        {problems.map(
                            problem => (

                                <div
                                    className={
                                        problem.solved
                                            ? 'roadmap-problem-row solved'
                                            : 'roadmap-problem-row'
                                    }
                                    key={
                                        problem.id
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
                                        title={
                                            problem.solved
                                                ? 'Mark unsolved'
                                                : 'Mark solved'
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


                                    {/* STAR */}

                                    <button
                                        type="button"
                                        className="roadmap-problem-star"
                                    >

                                        <Star
                                            size={19}
                                        />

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
                                            `roadmap-problem-difficulty ${
                                                difficultyClass(
                                                    problem.difficulty
                                                )
                                            }`
                                        }
                                    >
                                        {problem.difficulty}
                                    </span>


                                    {/* SOLUTION */}

                                    <button
                                        type="button"
                                        className="roadmap-problem-solution"
                                        title="View solution"
                                    >

                                        <FileText
                                            size={17}
                                        />

                                    </button>

                                </div>

                            )
                        )}

                    </div>

                )}

            </section>


        </aside>

    );
}