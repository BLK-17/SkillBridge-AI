import {
    Target,
    TrendingUp,
    BriefcaseBusiness,
    ArrowRight,
    RefreshCw,
    CircleAlert,
    CheckCircle2,
    GraduationCap
} from 'lucide-react';

export default function SkillIntelligence({
    skills = [],
    targetRole = 'Backend Developer',
    onExplore,
    onAdd
}) {

    /*
     * Live student skill intelligence.
     *
     * Expected API-enriched fields:
     *
     * name
     * have / currentLevel / current
     * need / targetLevel / target
     * gap
     * marketDemand
     * postingCount / postings
     * totalOpenings / openings
     * category
     */

    const normalizedSkills = Array.isArray(skills)
        ? skills
            .map((skill) => {

                const have = Number(
                    skill?.have ??
                    skill?.currentLevel ??
                    skill?.current ??
                    0
                );

                const need = Number(
                    skill?.need ??
                    skill?.targetLevel ??
                    skill?.target ??
                    0
                );

                const calculatedGap = Math.max(
                    0,
                    need - have
                );

                const gap = Math.max(
                    0,
                    Number(
                        skill?.gap ??
                        calculatedGap
                    )
                );

                const marketDemand = Math.max(
                    0,
                    Math.min(
                        100,
                        Number(
                            skill?.marketDemand ??
                            skill?.demand ??
                            0
                        )
                    )
                );

                const postingCount = Math.max(
                    0,
                    Number(
                        skill?.postingCount ??
                        skill?.postings ??
                        0
                    )
                );

                const totalOpenings = Math.max(
                    0,
                    Number(
                        skill?.totalOpenings ??
                        skill?.openings ??
                        0
                    )
                );

                /*
                 * Display-only priority.
                 *
                 * This is intentionally not labelled
                 * as the backend recommendation score.
                 */
                const priority =
                    (gap * 0.6) +
                    (marketDemand * 0.4);

                return {
                    ...skill,

                    name:
                        skill?.name ||
                        'Unknown skill',

                    category:
                        skill?.category ||
                        'Technical Skill',

                    have,
                    need,
                    gap,
                    marketDemand,
                    postingCount,
                    totalOpenings,
                    priority
                };
            })
            .filter(
                skill =>
                    skill.name &&
                    skill.gap > 0
            )
            .sort(
                (a, b) => {

                    if (
                        b.priority !==
                        a.priority
                    ) {
                        return (
                            b.priority -
                            a.priority
                        );
                    }

                    if (
                        b.gap !==
                        a.gap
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
            )
        : [];


    const topGaps =
        normalizedSkills.slice(0, 6);


    const totalGap =
        normalizedSkills.reduce(
            (total, skill) =>
                total + skill.gap,
            0
        );


    const highestDemand =
        normalizedSkills.length > 0
            ? Math.max(
                ...normalizedSkills.map(
                    skill =>
                        skill.marketDemand
                )
            )
            : 0;


    const totalPostings =
        normalizedSkills.reduce(
            (total, skill) =>
                total +
                skill.postingCount,
            0
        );


    const totalOpenings =
        normalizedSkills.reduce(
            (total, skill) =>
                total +
                skill.totalOpenings,
            0
        );


    const handleExplore =
        typeof onExplore === 'function'
            ? onExplore
            : typeof onAdd === 'function'
                ? onAdd
                : undefined;


    const getGapLabel = (gap) => {

        if (gap >= 50) {
            return 'High gap';
        }

        if (gap >= 25) {
            return 'Medium gap';
        }

        return 'Low gap';
    };


    const getGapIcon = (gap) => {

        if (gap >= 50) {

            return (
                <CircleAlert
                    size={15}
                />
            );
        }

        return (
            <Target
                size={15}
            />
        );
    };


    const getPriorityText = (gap) => {

        if (gap >= 50) {
            return 'High priority';
        }

        if (gap >= 25) {
            return 'Medium priority';
        }

        return 'Low priority';
    };


    return (

        <section className="sb-project">

            {/* =================================================
                HEADER
            ================================================= */}

            <div className="sb-project-top">

                <div className="sb-project-icon">
                    <GraduationCap
                        size={20}
                    />
                </div>

                <span>
                    SKILL GAP INTELLIGENCE
                </span>

            </div>


            <h3>
                Strengthen the skills that matter
            </h3>


            <p>
                Your current skill levels are compared
                with your target role and enriched with
                live labour-market demand.
            </p>


            {/* =================================================
                TARGET ROLE
            ================================================= */}

            <div
                className="student-skill-target-role"
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    marginTop: '14px',
                    marginBottom: '18px'
                }}
            >

                <Target size={15} />

                <span>
                    Target role:
                </span>

                <strong>
                    {targetRole}
                </strong>

            </div>


            {/* =================================================
                LIVE SUMMARY
            ================================================= */}

            {normalizedSkills.length > 0 && (

                <div
                    className="student-skill-gap-summary"
                    style={{
                        display: 'grid',
                        gridTemplateColumns:
                            'repeat(4, minmax(0, 1fr))',
                        gap: '10px',
                        marginBottom: '20px'
                    }}
                >

                    <div
                        className="student-skill-gap-summary-card"
                    >

                        <span>
                            Total gap
                        </span>

                        <strong>
                            {totalGap}
                        </strong>

                    </div>


                    <div
                        className="student-skill-gap-summary-card"
                    >

                        <span>
                            Highest demand
                        </span>

                        <strong>
                            {Math.round(
                                highestDemand
                            )}
                        </strong>

                    </div>


                    <div
                        className="student-skill-gap-summary-card"
                    >

                        <span>
                            Job postings
                        </span>

                        <strong>
                            {totalPostings}
                        </strong>

                    </div>


                    <div
                        className="student-skill-gap-summary-card"
                    >

                        <span>
                            Openings
                        </span>

                        <strong>
                            {totalOpenings}
                        </strong>

                    </div>

                </div>

            )}


            {/* =================================================
                SKILL GAP LIST
            ================================================= */}

            <div className="sb-project-gaps">

                <b>
                    Highest-priority skill gaps
                </b>


                {topGaps.length > 0 ? (

                    <div
                        className="student-skill-gap-list"
                        style={{
                            display: 'grid',
                            gap: '12px',
                            marginTop: '14px'
                        }}
                    >

                        {topGaps.map(
                            (skill) => {

                                const progress =
                                    skill.need > 0
                                        ? Math.min(
                                            100,
                                            Math.round(
                                                (
                                                    skill.have /
                                                    skill.need
                                                ) * 100
                                            )
                                        )
                                        : 0;


                                return (

                                    <article
                                        key={
                                            skill.id ||
                                            skill.name
                                        }
                                        className="student-skill-gap-item"
                                    >

                                        {/* ---------------------------------
                                            HEADER
                                        ---------------------------------- */}

                                        <div
                                            className="student-skill-gap-item-header"
                                        >

                                            <div
                                                style={{
                                                    minWidth: 0
                                                }}
                                            >

                                                <div
                                                    style={{
                                                        display:
                                                            'flex',
                                                        alignItems:
                                                            'center',
                                                        gap: '7px'
                                                    }}
                                                >

                                                    {getGapIcon(
                                                        skill.gap
                                                    )}

                                                    <strong>
                                                        {skill.name}
                                                    </strong>

                                                </div>


                                                <span
                                                    style={{
                                                        display:
                                                            'block',
                                                        marginTop:
                                                            '3px',
                                                        fontSize:
                                                            '11px',
                                                        opacity:
                                                            0.65
                                                    }}
                                                >
                                                    {skill.category}
                                                </span>

                                            </div>


                                            <span
                                                className="student-skill-gap-priority"
                                            >
                                                {getPriorityText(
                                                    skill.gap
                                                )}
                                            </span>

                                        </div>


                                        {/* ---------------------------------
                                            CURRENT → TARGET → GAP
                                        ---------------------------------- */}

                                        <div
                                            className="student-skill-gap-values"
                                        >

                                            <div>

                                                <span>
                                                    Current
                                                </span>

                                                <strong>
                                                    {skill.have}
                                                </strong>

                                            </div>


                                            <ArrowRight
                                                size={16}
                                            />


                                            <div>

                                                <span>
                                                    Target
                                                </span>

                                                <strong>
                                                    {skill.need}
                                                </strong>

                                            </div>


                                            <div
                                                className="student-skill-gap-number"
                                            >

                                                <span>
                                                    Gap
                                                </span>

                                                <strong>
                                                    {skill.gap}
                                                </strong>

                                            </div>

                                        </div>


                                        {/* ---------------------------------
                                            PROGRESS
                                        ---------------------------------- */}

                                        <div
                                            className="student-skill-gap-progress"
                                        >

                                            <div
                                                className="student-skill-gap-progress-label"
                                            >

                                                <span>
                                                    Target readiness
                                                </span>

                                                <strong>
                                                    {progress}%
                                                </strong>

                                            </div>


                                            <div
                                                className="student-skill-gap-progress-track"
                                            >

                                                <div
                                                    className="student-skill-gap-progress-fill"
                                                    style={{
                                                        width:
                                                            `${progress}%`
                                                    }}
                                                />

                                            </div>

                                        </div>


                                        {/* ---------------------------------
                                            GAP STATUS
                                        ---------------------------------- */}

                                        <div
                                            className="student-skill-gap-status"
                                        >

                                            <span>
                                                {getGapLabel(
                                                    skill.gap
                                                )}
                                            </span>

                                            <span>
                                                •
                                            </span>

                                            <span>
                                                {skill.gap}
                                                {' '}
                                                levels to close
                                            </span>

                                        </div>


                                        {/* ---------------------------------
                                            MARKET DATA
                                        ---------------------------------- */}

                                        <div
                                            className="student-skill-gap-market"
                                        >

                                            <span>

                                                <TrendingUp
                                                    size={13}
                                                />

                                                Demand{' '}

                                                <strong>
                                                    {Math.round(
                                                        skill.marketDemand
                                                    )}
                                                </strong>

                                            </span>


                                            <span>

                                                <BriefcaseBusiness
                                                    size={13}
                                                />

                                                {skill.postingCount}
                                                {' '}
                                                jobs

                                            </span>


                                            <span>

                                                {skill.totalOpenings}
                                                {' '}
                                                openings

                                            </span>

                                        </div>


                                        {/* ---------------------------------
                                            EXPLANATION
                                        ---------------------------------- */}

                                        <div
                                            className="student-skill-gap-explanation"
                                        >

                                            {skill.marketDemand > 0 ? (

                                                <>
                                                    <TrendingUp
                                                        size={14}
                                                    />

                                                    <span>
                                                        {skill.name}
                                                        {' '}
                                                        is below
                                                        your target
                                                        level and has
                                                        measurable
                                                        demand in the
                                                        current industry
                                                        data.
                                                    </span>
                                                </>

                                            ) : (

                                                <>
                                                    <Target
                                                        size={14}
                                                    />

                                                    <span>
                                                        {skill.name}
                                                        {' '}
                                                        is below your
                                                        target level and
                                                        should be
                                                        strengthened.
                                                    </span>
                                                </>

                                            )}

                                        </div>

                                    </article>

                                );
                            }
                        )}

                    </div>

                ) : (

                    /* =================================================
                       NO GAP STATE
                       ================================================= */

                    <div
                        className="student-skill-gap-empty"
                    >

                        <CheckCircle2
                            size={20}
                        />

                        <div>

                            <strong>
                                No current skill gaps detected
                            </strong>

                            <p>
                                Your tracked skills currently
                                meet the available target levels.
                            </p>

                        </div>

                    </div>

                )}

            </div>


            {/* =================================================
                PROJECT / ACTION
            ================================================= */}

            {topGaps.length > 0 && (

                <div
                    className="student-skill-gap-next"
                >

                    <div>

                        <strong>
                            Recommended focus
                        </strong>

                        <p>
                            Start with{' '}
                            <b>
                                {topGaps[0]?.name}
                            </b>
                            {' '}
                            because it combines your
                            current skill gap with measurable
                            market demand.
                        </p>

                    </div>

                </div>

            )}


            {/* =================================================
                ACTION
            ================================================= */}

            <button
                type="button"
                className="sb-ghost-btn"
                onClick={handleExplore}
                disabled={
                    typeof handleExplore !==
                    'function'
                }
            >

                {typeof handleExplore ===
                    'function'
                    ? 'Explore learning path'
                    : 'Add skills to continue'
                }

                <ArrowRight
                    size={16}
                />

            </button>

        </section>
    );
}