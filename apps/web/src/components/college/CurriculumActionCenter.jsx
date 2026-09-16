import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';

import {
    AlertTriangle,
    CheckCircle2,
    Clock3,
    GraduationCap,
    Lightbulb,
    Loader2,
    RefreshCw,
    TrendingUp,
    BookOpen,
    FlaskConical,
    Users,
    Award,
    ChevronDown,
    ChevronUp,
    BriefcaseBusiness
} from 'lucide-react';

const ACTION_TYPES = [
    {
        id: 'add-module',
        label: 'Add Module',
        description: 'Introduce the skill as a dedicated curriculum module.',
        icon: BookOpen
    },
    {
        id: 'update-course',
        label: 'Update Course',
        description: 'Integrate the skill into an existing course.',
        icon: GraduationCap
    },
    {
        id: 'practical-project',
        label: 'Practical Project',
        description: 'Add a hands-on project or laboratory component.',
        icon: FlaskConical
    },
    {
        id: 'faculty-upskilling',
        label: 'Faculty Upskilling',
        description: 'Upskill faculty to support the emerging requirement.',
        icon: Users
    },
    {
        id: 'certification',
        label: 'Industry Certification',
        description: 'Recommend an industry-recognized certification.',
        icon: Award
    }
];

function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}

function clamp(value, min = 0, max = 100) {
    return Math.min(max, Math.max(min, num(value)));
}

function formatNumber(value) {
    return new Intl.NumberFormat('en-IN').format(num(value));
}

function normalizeName(value) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
}

function skillName(item) {
    return (
        item?.skillName ||
        item?.skill_name ||
        item?.skill?.name ||
        item?.name ||
        item?.skill ||
        ''
    );
}

function extractArray(response) {
    if (Array.isArray(response)) return response;

    if (!response || typeof response !== 'object') {
        return [];
    }

    const candidates = [
        response.data,
        response.skills,
        response.actions,
        response.gaps,
        response.items,
        response.results,
        response.rows,
        response.alignment,
        response.curriculumSkills,
        response.curriculum_skills
    ];

    for (const candidate of candidates) {
        if (Array.isArray(candidate)) {
            return candidate;
        }
    }

    return [];
}

function getDemand(item) {
    return clamp(
        item?.marketDemand ??
        item?.market_demand ??
        item?.demand ??
        item?.demandScore ??
        item?.demand_score ??
        item?.score ??
        0
    );
}

function getCoverage(item) {
    return clamp(
        item?.curriculumCoverage ??
        item?.curriculum_coverage ??
        item?.coverage ??
        item?.coveragePercentage ??
        item?.coverage_percentage ??
        item?.alignment ??
        item?.alignmentPercentage ??
        item?.alignment_percentage ??
        item?.curriculumAlignment ??
        item?.curriculum_alignment ??
        0
    );
}

function getGap(item, demand, coverage) {
    const explicit =
        item?.skillGap ??
        item?.skill_gap ??
        item?.gap ??
        item?.gapPercentage ??
        item?.gap_percentage;

    if (
        explicit !== undefined &&
        explicit !== null
    ) {
        return clamp(explicit);
    }

    return clamp(demand - coverage);
}

function getPostings(item) {
    return num(
        item?.postingCount ??
        item?.posting_count ??
        item?.postings ??
        item?.jobPostings ??
        item?.job_postings ??
        0
    );
}

function getOpenings(item) {
    return num(
        item?.totalOpenings ??
        item?.total_openings ??
        item?.openings ??
        item?.marketOpenings ??
        item?.market_openings ??
        0
    );
}

function getGrowth(item) {
    return num(
        item?.demandGrowth ??
        item?.demand_growth ??
        item?.growth ??
        item?.growthPercentage ??
        item?.growth_percentage ??
        0
    );
}

function getSeverity(item) {
    const explicit = String(
        item?.severity ||
        item?.priority ||
        item?.status ||
        ''
    ).toLowerCase();

    if (
        explicit.includes('critical') ||
        explicit.includes('urgent')
    ) {
        return 'critical';
    }

    if (explicit.includes('high')) {
        return 'high';
    }

    const demand = getDemand(item);

    const coverage = getCoverage(item);

    const gap = getGap(
        item,
        demand,
        coverage
    );

    const growth = getGrowth(item);

    const score =
        demand * 0.4 +
        gap * 0.4 +
        clamp(growth) * 0.2;

    if (score >= 80) return 'critical';
    if (score >= 60) return 'high';
    if (score >= 40) return 'medium';

    return 'low';
}

function severityLabel(severity) {
    if (severity === 'critical') return 'Critical';
    if (severity === 'high') return 'High Priority';
    if (severity === 'medium') return 'Medium';
    return 'Watch';
}

function recommendedAction(
    demand,
    gap,
    growth,
    coverage
) {
    if (gap >= 70 && demand >= 75) {
        return 'add-module';
    }

    if (
        demand >= 70 &&
        coverage > 0 &&
        coverage < 60
    ) {
        return 'update-course';
    }

    if (gap >= 50) {
        return 'practical-project';
    }

    if (growth >= 15 && demand >= 60) {
        return 'faculty-upskilling';
    }

    if (demand >= 60) {
        return 'certification';
    }

    return 'update-course';
}

function actionScore(
    demand,
    gap,
    growth
) {
    return Math.round(
        demand * 0.4 +
        gap * 0.4 +
        clamp(growth) * 0.2
    );
}

function buildReason({
    name,
    demand,
    coverage,
    gap,
    postings,
    openings,
    growth
}) {
    const reasons = [];

    if (demand >= 70) {
        reasons.push(
            `${name} has strong industry demand`
        );
    } else if (demand >= 50) {
        reasons.push(
            `${name} has meaningful industry demand`
        );
    }

    if (gap >= 60) {
        reasons.push(
            `curriculum coverage is only ${Math.round(
                coverage
            )}%`
        );
    } else if (gap >= 30) {
        reasons.push(
            `curriculum coverage trails market demand`
        );
    }

    if (postings > 0) {
        reasons.push(
            `${formatNumber(postings)} active job postings`
        );
    }

    if (openings > 0) {
        reasons.push(
            `${formatNumber(openings)} market openings`
        );
    }

    if (growth > 0) {
        reasons.push(
            `demand growth is approximately ${Math.round(
                growth
            )}%`
        );
    }

    if (!reasons.length) {
        return `${name} should be reviewed against current industry requirements.`;
    }

    return `${reasons.join('. ')}.`;
}

/*
 * Build curriculum coverage dictionary from whatever
 * shape the existing college endpoints return.
 */
function buildCoverageMap(...responses) {
    const map = new Map();

    responses.forEach(response => {
        const list = extractArray(response);

        list.forEach(item => {
            const name = skillName(item);

            if (!name) return;

            const key = normalizeName(name);

            const coverage = getCoverage(item);

            const existing = map.get(key);

            if (
                !existing ||
                coverage > existing.coverage
            ) {
                map.set(key, {
                    name,
                    coverage
                });
            }
        });
    });

    return map;
}

/*
 * Main intelligence builder.
 *
 * Market demand is taken from:
 * /intelligence/demand/skills
 *
 * Curriculum coverage is taken from:
 * /college/me/alignment
 * /college/me/curriculum-skills
 *
 * Nothing is fabricated.
 */
function buildActionItems(
    demandResponse,
    alignmentResponse,
    curriculumSkillsResponse
) {
    const demandList =
        extractArray(demandResponse);

    const coverageMap =
        buildCoverageMap(
            alignmentResponse,
            curriculumSkillsResponse
        );

    const alignmentList =
        extractArray(alignmentResponse);

    /*
     * If demand endpoint contains no skills,
     * try alignment skills so the page still
     * exposes curriculum gaps where available.
     */
    const sourceList =
        demandList.length
            ? demandList
            : alignmentList;

    const merged = new Map();

    sourceList.forEach(item => {
        const name = skillName(item);

        if (!name) return;

        const key = normalizeName(name);

        const demand = getDemand(item);

        const marketCoverage =
            getCoverage(item);

        const mappedCoverage =
            coverageMap.get(key)?.coverage;

        const coverage =
            mappedCoverage !== undefined
                ? mappedCoverage
                : marketCoverage;

        const gap =
            getGap(
                item,
                demand,
                coverage
            );

        const postings =
            getPostings(item);

        const openings =
            getOpenings(item);

        const growth =
            getGrowth(item);

        const score =
            actionScore(
                demand,
                gap,
                growth
            );

        /*
         * Only recommend action where there
         * is meaningful market evidence or
         * a real curriculum gap.
         */
        const shouldInclude =
            demand > 0 ||
            postings > 0 ||
            openings > 0 ||
            gap >= 25;

        if (!shouldInclude) {
            return;
        }

        const normalized = {
            ...item,

            id:
                item?.id ||
                item?.skillId ||
                item?.skill_id ||
                `action-${key}`,

            skillName: name,

            demand,

            coverage,

            gap,

            postingCount: postings,

            totalOpenings: openings,

            growth,

            actionScore: score,

            severity:
                getSeverity({
                    ...item,
                    marketDemand: demand,
                    curriculumCoverage:
                        coverage,
                    skillGap: gap,
                    demandGrowth: growth
                }),

            recommendedAction:
                item?.recommendedAction ||
                item?.recommended_action ||
                recommendedAction(
                    demand,
                    gap,
                    growth,
                    coverage
                ),

            reason: buildReason({
                name,
                demand,
                coverage,
                gap,
                postings,
                openings,
                growth
            })
        };

        const existing =
            merged.get(key);

        /*
         * Keep the record with the strongest
         * market evidence.
         */
        if (
            !existing ||
            normalized.actionScore >
                existing.actionScore
        ) {
            merged.set(
                key,
                normalized
            );
        }
    });

    return Array.from(
        merged.values()
    ).sort(
        (a, b) =>
            b.actionScore -
            a.actionScore
    );
}

function StatCard({
    icon: Icon,
    label,
    value,
    description
}) {
    return (
        <div className="cac-stat-card">
            <div className="cac-stat-icon">
                <Icon size={20} />
            </div>

            <div className="cac-stat-content">
                <div className="cac-stat-value">
                    {value}
                </div>

                <div className="cac-stat-label">
                    {label}
                </div>

                <div className="cac-stat-description">
                    {description}
                </div>
            </div>
        </div>
    );
}

function Metric({
    label,
    value,
    suffix = ''
}) {
    return (
        <div className="cac-metric">
            <span>{label}</span>

            <strong>
                {Math.round(num(value))}
                {suffix}
            </strong>
        </div>
    );
}

function ActionBadge({
    actionId
}) {
    const action =
        ACTION_TYPES.find(
            item =>
                item.id === actionId
        );

    if (!action) {
        return null;
    }

    const Icon = action.icon;

    return (
        <span className="cac-action-badge">
            <Icon size={14} />
            {action.label}
        </span>
    );
}

function SeverityBadge({
    severity
}) {
    return (
        <span
            className={`cac-severity cac-severity-${severity}`}
        >
            <span className="cac-severity-dot" />

            {severityLabel(
                severity
            )}
        </span>
    );
}

function ActionCard({
    item,
    expanded,
    onToggle,
    selectedAction,
    onActionChange
}) {
    return (
        <article
            className={`cac-action-card cac-${item.severity}`}
        >
            <div className="cac-card-top">
                <div>
                    <div className="cac-card-badges">
                        <SeverityBadge
                            severity={
                                item.severity
                            }
                        />

                        <span className="cac-score">
                            Action Score{' '}
                            {item.actionScore}
                        </span>
                    </div>

                    <h3>
                        {item.skillName}
                    </h3>

                    <p className="cac-reason">
                        {item.reason}
                    </p>
                </div>

                <button
                    type="button"
                    className="cac-expand-button"
                    onClick={onToggle}
                >
                    {expanded ? (
                        <ChevronUp size={18} />
                    ) : (
                        <ChevronDown size={18} />
                    )}
                </button>
            </div>

            <div className="cac-metrics">
                <Metric
                    label="Market demand"
                    value={item.demand}
                    suffix="%"
                />

                <Metric
                    label="Curriculum coverage"
                    value={item.coverage}
                    suffix="%"
                />

                <Metric
                    label="Skill gap"
                    value={item.gap}
                    suffix="%"
                />

                <Metric
                    label="Job postings"
                    value={
                        item.postingCount
                    }
                />

                <Metric
                    label="Openings"
                    value={
                        item.totalOpenings
                    }
                />

                <Metric
                    label="Demand growth"
                    value={item.growth}
                    suffix="%"
                />
            </div>

            <div className="cac-progress-area">
                <div className="cac-progress-label">
                    <span>
                        Curriculum coverage
                    </span>

                    <strong>
                        {Math.round(
                            item.coverage
                        )}
                        %
                    </strong>
                </div>

                <div className="cac-progress-track">
                    <div
                        className="cac-progress-fill"
                        style={{
                            width: `${clamp(
                                item.coverage
                            )}%`
                        }}
                    />
                </div>
            </div>

            <div className="cac-recommendation">
                <div className="cac-recommendation-icon">
                    <Lightbulb size={17} />
                </div>

                <div className="cac-recommendation-content">
                    <span>
                        Recommended action
                    </span>

                    <ActionBadge
                        actionId={
                            selectedAction
                        }
                    />
                </div>
            </div>

            {expanded && (
                <div className="cac-expanded">
                    <div className="cac-expanded-title">
                        <span>
                            Select an implementation action
                        </span>

                        <small>
                            Based on current market evidence
                        </small>
                    </div>

                    <div className="cac-action-options">
                        {ACTION_TYPES.map(
                            action => {
                                const Icon =
                                    action.icon;

                                const active =
                                    selectedAction ===
                                    action.id;

                                return (
                                    <button
                                        key={
                                            action.id
                                        }
                                        type="button"
                                        className={`cac-action-option ${
                                            active
                                                ? 'active'
                                                : ''
                                        }`}
                                        onClick={() =>
                                            onActionChange(
                                                item.id,
                                                action.id
                                            )
                                        }
                                    >
                                        <Icon
                                            size={
                                                18
                                            }
                                        />

                                        <span>
                                            <strong>
                                                {
                                                    action.label
                                                }
                                            </strong>

                                            <small>
                                                {
                                                    action.description
                                                }
                                            </small>
                                        </span>

                                        {active && (
                                            <CheckCircle2
                                                size={
                                                    18
                                                }
                                            />
                                        )}
                                    </button>
                                );
                            }
                        )}
                    </div>

                    <div className="cac-action-note">
                        <Clock3 size={15} />

                        <span>
                            Priority combines live market
                            demand, curriculum coverage,
                            skill gap and demand growth.
                        </span>
                    </div>
                </div>
            )}
        </article>
    );
}

export default function CurriculumActionCenter() {
    const [items, setItems] =
        useState([]);

    const [loading, setLoading] =
        useState(true);

    const [refreshing, setRefreshing] =
        useState(false);

    const [error, setError] =
        useState('');

    const [filter, setFilter] =
        useState('all');

    const [expandedId, setExpandedId] =
        useState(null);

    const [selectedActions, setSelectedActions] =
        useState({});

    async function loadData(
        isRefresh = false
    ) {
        try {
            if (isRefresh) {
                setRefreshing(true);
            } else {
                setLoading(true);
            }

            setError('');

            /*
             * Fetch all existing sources in parallel.
             *
             * We intentionally do NOT depend on
             * /college/me/curriculum-actions.
             */
            const [
                demandResponse,
                alignmentResponse,
                curriculumSkillsResponse
            ] = await Promise.all([
                api(
                    '/intelligence/demand/skills'
                ),
                api(
                    '/college/me/alignment'
                ),
                api(
                    '/college/me/curriculum-skills'
                )
            ]);

            console.log(
                'CAC demand intelligence:',
                demandResponse
            );

            console.log(
                'CAC alignment intelligence:',
                alignmentResponse
            );

            console.log(
                'CAC curriculum skills:',
                curriculumSkillsResponse
            );

            const normalized =
                buildActionItems(
                    demandResponse,
                    alignmentResponse,
                    curriculumSkillsResponse
                );

            setItems(
                normalized
            );

            if (
                !normalized.length
            ) {
                setError(
                    'No actionable curriculum gaps were returned by the current market and curriculum data.'
                );
            }
        } catch (requestError) {
            console.error(
                'Curriculum Action Center error:',
                requestError
            );

            setError(
                requestError?.message ||
                'Unable to load curriculum action intelligence.'
            );
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }

    useEffect(() => {
        loadData();
    }, []);

    const summary =
        useMemo(() => {
            const critical =
                items.filter(
                    item =>
                        item.severity ===
                        'critical'
                ).length;

            const high =
                items.filter(
                    item =>
                        item.severity ===
                        'high'
                ).length;

            const strongDemand =
                items.filter(
                    item =>
                        item.demand >= 70
                ).length;

            const totalOpenings =
                items.reduce(
                    (sum, item) =>
                        sum +
                        item.totalOpenings,
                    0
                );

            return {
                total:
                    items.length,

                critical,

                high,

                strongDemand,

                totalOpenings
            };
        }, [items]);

    const filteredItems =
        useMemo(() => {
            if (
                filter === 'all'
            ) {
                return items;
            }

            return items.filter(
                item =>
                    item.severity ===
                    filter
            );
        }, [
            items,
            filter
        ]);

    function handleActionChange(
        itemId,
        actionId
    ) {
        setSelectedActions(
            current => ({
                ...current,
                [itemId]:
                    actionId
            })
        );
    }

    if (loading) {
        return (
            <div className="cac-page">
                <style>
                    {STYLES}
                </style>

                <div className="cac-state">
                    <Loader2
                        className="cac-spinner"
                        size={28}
                    />

                    <h2>
                        Building curriculum
                        recommendations...
                    </h2>

                    <p>
                        Reading live industry demand
                        and curriculum intelligence.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="cac-page">
            <style>
                {STYLES}
            </style>

            <header className="cac-header">
                <div>
                    <div className="cac-eyebrow">
                        COLLEGE · DECISION INTELLIGENCE
                    </div>

                    <h1>
                        Curriculum Action Center
                    </h1>

                    <p>
                        Turn industry skill gaps into
                        evidence-based curriculum actions.
                    </p>
                </div>

                <button
                    type="button"
                    className="cac-refresh"
                    onClick={() =>
                        loadData(true)
                    }
                    disabled={
                        refreshing
                    }
                >
                    <RefreshCw
                        size={16}
                        className={
                            refreshing
                                ? 'cac-spin'
                                : ''
                        }
                    />

                    {refreshing
                        ? 'Refreshing...'
                        : 'Refresh intelligence'}
                </button>
            </header>

            <div className="cac-live-bar">
                <span className="cac-live-dot" />

                <strong>
                    LIVE MARKET INTELLIGENCE
                </strong>

                <span>
                    Recommendations are calculated
                    from current PostgreSQL demand
                    and curriculum data.
                </span>
            </div>

            {error && (
                <div className="cac-error">
                    <AlertTriangle
                        size={18}
                    />

                    <span>
                        {error}
                    </span>

                    <button
                        type="button"
                        onClick={() =>
                            loadData(
                                true
                            )
                        }
                    >
                        Retry
                    </button>
                </div>
            )}

            <section className="cac-stats">
                <StatCard
                    icon={Lightbulb}
                    label="Skills requiring action"
                    value={
                        summary.total
                    }
                    description="Identified from current intelligence"
                />

                <StatCard
                    icon={
                        AlertTriangle
                    }
                    label="High-priority actions"
                    value={
                        summary.critical +
                        summary.high
                    }
                    description="Skills with significant gaps"
                />

                <StatCard
                    icon={
                        TrendingUp
                    }
                    label="Strong-demand skills"
                    value={
                        summary.strongDemand
                    }
                    description="Market demand ≥ 70%"
                />

                <StatCard
                    icon={
                        BriefcaseBusiness
                    }
                    label="Market openings"
                    value={formatNumber(
                        summary.totalOpenings
                    )}
                    description="Across identified skill gaps"
                />
            </section>

            <section className="cac-control-row">
                <div>
                    <h2>
                        Recommended curriculum actions
                    </h2>

                    <p>
                        Prioritized using demand,
                        curriculum gap and market growth.
                    </p>
                </div>

                <div className="cac-filters">
                    {[
                        [
                            'all',
                            'All'
                        ],
                        [
                            'critical',
                            'Critical'
                        ],
                        [
                            'high',
                            'High'
                        ],
                        [
                            'medium',
                            'Medium'
                        ],
                        [
                            'low',
                            'Watch'
                        ]
                    ].map(
                        ([
                            value,
                            label
                        ]) => (
                            <button
                                key={
                                    value
                                }
                                type="button"
                                className={
                                    filter ===
                                    value
                                        ? 'active'
                                        : ''
                                }
                                onClick={() =>
                                    setFilter(
                                        value
                                    )
                                }
                            >
                                {label}
                            </button>
                        )
                    )}
                </div>
            </section>

            {filteredItems.length ===
            0 ? (
                <div className="cac-empty">
                    <CheckCircle2
                        size={34}
                    />

                    <h3>
                        No actions in this filter
                    </h3>

                    <p>
                        Try another priority level or
                        refresh the intelligence.
                    </p>
                </div>
            ) : (
                <section className="cac-list">
                    {filteredItems.map(
                        item => (
                            <ActionCard
                                key={
                                    item.id
                                }
                                item={
                                    item
                                }
                                expanded={
                                    expandedId ===
                                    item.id
                                }
                                onToggle={() =>
                                    setExpandedId(
                                        current =>
                                            current ===
                                            item.id
                                                ? null
                                                : item.id
                                    )
                                }
                                selectedAction={
                                    selectedActions[
                                        item.id
                                    ] ||
                                    item.recommendedAction
                                }
                                onActionChange={
                                    handleActionChange
                                }
                            />
                        )
                    )}
                </section>
            )}

            <section className="cac-methodology">
                <div className="cac-methodology-icon">
                    <Lightbulb
                        size={22}
                    />
                </div>

                <div>
                    <h3>
                        How recommendations are prioritized
                    </h3>

                    <p>
                        Skill demand contributes 40%,
                        curriculum gap contributes 40%,
                        and demand growth contributes
                        20% to the action score.
                        Recommendations are calculated
                        from the live PostgreSQL intelligence
                        already used by SkillBridge.
                    </p>
                </div>
            </section>
        </div>
    );
}

const STYLES = `
.cac-page {
    padding: 28px;
    max-width: 1400px;
    margin: 0 auto;
    color: #17212b;
}

.cac-header {
    display: flex;
    justify-content: space-between;
    gap: 24px;
    align-items: flex-start;
    margin-bottom: 20px;
}

.cac-eyebrow {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: .14em;
    color: #64748b;
    margin-bottom: 7px;
}

.cac-header h1 {
    margin: 0;
    font-size: 34px;
    line-height: 1.1;
    letter-spacing: -.03em;
}

.cac-header p {
    margin: 10px 0 0;
    color: #64748b;
    font-size: 15px;
}

.cac-refresh {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    border: 1px solid #d8e1e8;
    background: #fff;
    color: #245f58;
    border-radius: 10px;
    padding: 11px 15px;
    font-weight: 700;
    cursor: pointer;
}

.cac-refresh:hover {
    background: #f5faf9;
}

.cac-refresh:disabled {
    opacity: .65;
    cursor: default;
}

.cac-live-bar {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 12px 15px;
    border: 1px solid #cfe3df;
    background: #f2faf8;
    border-radius: 12px;
    color: #3f625d;
    font-size: 12px;
    margin-bottom: 20px;
}

.cac-live-bar strong {
    color: #23665e;
    font-size: 11px;
    letter-spacing: .06em;
}

.cac-live-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #2d8b7e;
    box-shadow: 0 0 0 4px rgba(45,139,126,.1);
}

.cac-error {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 13px 15px;
    margin-bottom: 18px;
    border-radius: 10px;
    background: #fff6f5;
    border: 1px solid #f1d1cc;
    color: #9f4036;
}

.cac-error button {
    margin-left: auto;
    border: 0;
    background: transparent;
    color: inherit;
    font-weight: 800;
    cursor: pointer;
}

.cac-stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 15px;
    margin-bottom: 30px;
}

.cac-stat-card {
    background: #fff;
    border: 1px solid #dfe6e9;
    border-radius: 14px;
    padding: 17px;
    display: flex;
    gap: 13px;
    min-height: 94px;
}

.cac-stat-icon {
    width: 40px;
    height: 40px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    background: #e7f2ef;
    color: #286f66;
    flex: 0 0 auto;
}

.cac-stat-value {
    font-size: 25px;
    font-weight: 800;
    line-height: 1;
}

.cac-stat-label {
    margin-top: 7px;
    font-size: 12px;
    font-weight: 700;
    color: #334155;
}

.cac-stat-description {
    margin-top: 4px;
    color: #8a98a5;
    font-size: 11px;
}

.cac-control-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 20px;
    margin-bottom: 15px;
}

.cac-control-row h2 {
    margin: 0;
    font-size: 20px;
}

.cac-control-row p {
    margin: 5px 0 0;
    color: #7b8794;
    font-size: 13px;
}

.cac-filters {
    display: flex;
    gap: 7px;
    flex-wrap: wrap;
}

.cac-filters button {
    border: 1px solid #dce3e7;
    background: #fff;
    border-radius: 8px;
    padding: 8px 12px;
    font-size: 12px;
    font-weight: 700;
    color: #687582;
    cursor: pointer;
}

.cac-filters button.active {
    background: #285f59;
    border-color: #285f59;
    color: #fff;
}

.cac-list {
    display: grid;
    gap: 14px;
}

.cac-action-card {
    background: #fff;
    border: 1px solid #dfe6e9;
    border-left: 4px solid #94a3b8;
    border-radius: 13px;
    overflow: hidden;
}

.cac-action-card.cac-critical {
    border-left-color: #b84940;
}

.cac-action-card.cac-high {
    border-left-color: #c47a32;
}

.cac-action-card.cac-medium {
    border-left-color: #4e8a83;
}

.cac-action-card.cac-low {
    border-left-color: #8da39f;
}

.cac-card-top {
    display: flex;
    justify-content: space-between;
    gap: 20px;
    padding: 19px 20px 13px;
}

.cac-card-top h3 {
    margin: 9px 0 5px;
    font-size: 19px;
}

.cac-card-badges {
    display: flex;
    align-items: center;
    gap: 8px;
}

.cac-severity,
.cac-score {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border-radius: 999px;
    padding: 5px 8px;
    font-size: 11px;
    font-weight: 800;
}

.cac-severity-critical {
    color: #9c3932;
    background: #fff0ee;
}

.cac-severity-high {
    color: #9a6026;
    background: #fff5e8;
}

.cac-severity-medium {
    color: #3e746e;
    background: #eef7f5;
}

.cac-severity-low {
    color: #657873;
    background: #f1f5f4;
}

.cac-severity-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
}

.cac-score {
    background: #f4f6f7;
    color: #687582;
}

.cac-reason {
    color: #6b7783;
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
}

.cac-expand-button {
    width: 34px;
    height: 34px;
    display: grid;
    place-items: center;
    border: 1px solid #e0e5e8;
    background: #fff;
    color: #687582;
    border-radius: 8px;
    cursor: pointer;
    flex: 0 0 auto;
}

.cac-metrics {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    border-top: 1px solid #edf0f2;
    border-bottom: 1px solid #edf0f2;
}

.cac-metric {
    padding: 12px 15px;
    border-right: 1px solid #edf0f2;
}

.cac-metric:last-child {
    border-right: 0;
}

.cac-metric span {
    display: block;
    color: #8a96a0;
    font-size: 11px;
    margin-bottom: 4px;
}

.cac-metric strong {
    font-size: 15px;
}

.cac-progress-area {
    padding: 14px 20px;
}

.cac-progress-label {
    display: flex;
    justify-content: space-between;
    color: #687582;
    font-size: 11px;
    margin-bottom: 6px;
}

.cac-progress-label strong {
    color: #334155;
}

.cac-progress-track {
    height: 7px;
    background: #edf1f2;
    border-radius: 99px;
    overflow: hidden;
}

.cac-progress-fill {
    height: 100%;
    background: #4c9188;
    border-radius: inherit;
    transition: width .3s ease;
}

.cac-recommendation {
    margin: 0 20px 18px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 11px 13px;
    background: #f6faf9;
    border: 1px solid #e2efec;
    border-radius: 9px;
}

.cac-recommendation-icon {
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    background: #e2f0ed;
    color: #36766e;
}

.cac-recommendation-content {
    display: flex;
    align-items: center;
    gap: 10px;
}

.cac-recommendation-content > span {
    color: #71808a;
    font-size: 11px;
    font-weight: 700;
}

.cac-action-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: #27655e;
    background: #e7f2ef;
    padding: 5px 8px;
    border-radius: 7px;
    font-size: 11px;
    font-weight: 800;
}

.cac-expanded {
    border-top: 1px solid #e9edef;
    background: #fafcfc;
    padding: 17px 20px 20px;
}

.cac-expanded-title {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
}

.cac-expanded-title span {
    font-weight: 800;
    font-size: 13px;
}

.cac-expanded-title small {
    color: #8a969e;
}

.cac-action-options {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 9px;
}

.cac-action-option {
    text-align: left;
    display: flex;
    align-items: flex-start;
    gap: 9px;
    border: 1px solid #dce4e5;
    background: #fff;
    border-radius: 9px;
    padding: 11px;
    color: #65727d;
    cursor: pointer;
}

.cac-action-option:hover {
    border-color: #9fc1bb;
}

.cac-action-option.active {
    border-color: #4b8b83;
    background: #f1f8f6;
    color: #27655e;
}

.cac-action-option > span {
    flex: 1;
}

.cac-action-option strong {
    display: block;
    font-size: 11px;
    color: #334155;
}

.cac-action-option.active strong {
    color: #27655e;
}

.cac-action-option small {
    display: block;
    margin-top: 4px;
    color: #89949c;
    font-size: 11px;
    line-height: 1.35;
}

.cac-action-note {
    margin-top: 13px;
    display: flex;
    gap: 7px;
    align-items: flex-start;
    color: #87929a;
    font-size: 11px;
}

.cac-methodology {
    margin-top: 20px;
    padding: 17px;
    display: flex;
    gap: 13px;
    border: 1px solid #dce7e5;
    background: #f6faf9;
    border-radius: 12px;
}

.cac-methodology-icon {
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    border-radius: 9px;
    background: #e1efec;
    color: #37776f;
    flex: 0 0 auto;
}

.cac-methodology h3 {
    margin: 0;
    font-size: 14px;
}

.cac-methodology p {
    margin: 5px 0 0;
    color: #71808a;
    font-size: 11px;
    line-height: 1.55;
}

.cac-empty,
.cac-state {
    min-height: 300px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    color: #6f7d87;
    border: 1px dashed #d7e0e3;
    border-radius: 14px;
    background: #fff;
}

.cac-empty svg {
    color: #4b8b83;
}

.cac-empty h3,
.cac-state h2 {
    margin: 13px 0 5px;
    color: #334155;
}

.cac-empty p,
.cac-state p {
    margin: 0;
    font-size: 13px;
}

.cac-spinner {
    animation: cac-spin 1s linear infinite;
    color: #37776f;
}

.cac-spin {
    animation: cac-spin 1s linear infinite;
}

@keyframes cac-spin {
    to {
        transform: rotate(360deg);
    }
}

@media (max-width: 1050px) {
    .cac-stats {
        grid-template-columns: repeat(2, 1fr);
    }

    .cac-metrics {
        grid-template-columns: repeat(3, 1fr);
    }

    .cac-metric:nth-child(3) {
        border-right: 0;
    }

    .cac-action-options {
        grid-template-columns: repeat(2, 1fr);
    }
}

@media (max-width: 720px) {
    .cac-page {
        padding: 18px;
    }

    .cac-header,
    .cac-control-row {
        flex-direction: column;
        align-items: flex-start;
    }

    .cac-stats {
        grid-template-columns: 1fr;
    }

    .cac-metrics {
        grid-template-columns: repeat(2, 1fr);
    }

    .cac-action-options {
        grid-template-columns: 1fr;
    }

    .cac-live-bar {
        align-items: flex-start;
        flex-wrap: wrap;
    }
}
`;