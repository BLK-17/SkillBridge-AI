import {
    useEffect,
    useMemo,
    useState
} from 'react';

import {
    AlertTriangle,
    ArrowUpRight,
    BarChart3,
    Bell,
    CheckCircle2,
    Clock3,
    Lightbulb,
    RefreshCw,
    ShieldAlert,
    TrendingUp
} from 'lucide-react';

import { api } from '../../lib/api';
import { Tabs } from '../DesignSystem';
import CohortReadinessPanel from './CohortReadinessPanel';


/* =========================================================
   EARLY WARNING SYSTEM
   Single-file component
   JSX + CSS included
   ========================================================= */

const severityConfig = {
    Critical: {
        color: '#dc2626',
        background: '#fef2f2',
        border: '#fecaca',
        label: 'Critical',
        icon: ShieldAlert
    },

    High: {
        color: '#ea580c',
        background: '#fff7ed',
        border: '#fed7aa',
        label: 'High',
        icon: AlertTriangle
    },

    Watch: {
        color: '#b45309',
        background: '#fffbeb',
        border: '#fde68a',
        label: 'Watch',
        icon: Clock3
    },

    Stable: {
        color: '#2563eb',
        background: '#eff6ff',
        border: '#bfdbfe',
        label: 'Stable',
        icon: CheckCircle2
    }
};


function formatNumber(value) {
    if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) {
        return 'Not available';
    }
    return new Intl.NumberFormat('en-IN').format(Number(value));
}


function formatPercent(value, { signed = false, fallback = 'Not available' } = {}) {
    if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) {
        return fallback;
    }
    const num = Number(value);
    if (signed && num > 0) {
        return `+${num}%`;
    }
    return `${num}%`;
}


function getSeverityConfig(severity) {
    return (
        severityConfig[severity] ||
        severityConfig.Stable
    );
}


function Metric({
    label,
    value,
    positive
}) {
    return (
        <div className="ew-metric">

            <span className="ew-metric-label">
                {label}
            </span>

            <strong
                className={
                    positive
                        ? 'ew-positive'
                        : ''
                }
            >
                {value}
            </strong>

        </div>
    );
}


function WarningCard({
    warning
}) {
    const config =
        getSeverityConfig(
            warning.severity
        );

    const Icon = config.icon;

    return (
        <article
            className="ew-warning-card"
            style={{
                borderLeftColor:
                    config.color
            }}
        >

            {/* CARD HEADER */}

            <div className="ew-warning-header">

                <div className="ew-warning-title">

                    <div
                        className="ew-warning-icon"
                        style={{
                            color: config.color,
                            background:
                                config.background
                        }}
                    >
                        <Icon size={20} />
                    </div>

                    <div>

                        <h3>
                            {warning.skill}
                        </h3>

                        <span
                            className="ew-severity"
                            style={{
                                color: config.color,
                                background:
                                    config.background,
                                borderColor:
                                    config.border
                            }}
                        >
                            {config.label}
                        </span>

                    </div>

                </div>


                <div className="ew-score-number">

                    <strong>
                        {warning.warningScore != null && Number.isFinite(Number(warning.warningScore))
                            ? Number(warning.warningScore)
                            : 'N/A'}
                    </strong>

                    <span>
                        {warning.warningScore != null && Number.isFinite(Number(warning.warningScore))
                            ? '/100'
                            : ''}
                    </span>

                </div>

            </div>


            {/* SCORE */}

            <div className="ew-score-section">

                <div className="ew-score-label-row">

                    <span>
                        Early warning score
                    </span>

                    <span>
                        {formatPercent(warning.warningScore)}
                    </span>

                </div>

                <div className="ew-score-track">

                    <div
                        className="ew-score-fill"
                        style={{
                            width: `${warning.warningScore != null && Number.isFinite(Number(warning.warningScore))
                                ? Math.min(100, Math.max(0, Number(warning.warningScore)))
                                : 0}%`,
                            background:
                                config.color
                        }}
                    />

                </div>

            </div>


            {/* METRICS */}

            <div className="ew-metrics">

                <Metric
                    label="Demand growth"
                    value={formatPercent(warning.demandGrowth, { signed: true })}
                    positive={
                        warning.demandGrowth != null &&
                        Number.isFinite(Number(warning.demandGrowth)) &&
                        Number(warning.demandGrowth) > 0
                    }
                />

                <Metric
                    label="Current postings"
                    value={formatNumber(
                        warning.currentPostings
                    )}
                />

                <Metric
                    label="Openings"
                    value={formatNumber(
                        warning.currentOpenings
                    )}
                />

                <Metric
                    label={
                        warning.shortageSampleCount > 0
                            ? `Shortage (${warning.shortageSampleCount} surveys)`
                            : 'Shortage'
                    }
                    value={formatPercent(warning.shortageLevel, { fallback: 'No survey data' })}
                />

            </div>


            {/* WHY */}

            <div className="ew-information ew-reason">

                <div className="ew-information-icon">
                    <TrendingUp size={16} />
                </div>

                <div>

                    <strong>
                        Why this matters
                    </strong>

                    <p>
                        {warning.reason}
                    </p>

                </div>

            </div>


            {/* ACTION */}

            <div className="ew-information ew-action">

                <div className="ew-information-icon">
                    <Lightbulb size={16} />
                </div>

                <div>

                    <strong>
                        Recommended action
                    </strong>

                    <p>
                        {warning.recommendation}
                    </p>

                </div>

            </div>

        </article>
    );
}


export default function EarlyWarningSystem() {

    const [data, setData] =
        useState(null);

    const [loading, setLoading] =
        useState(true);

    const [refreshing, setRefreshing] =
        useState(false);

    const [error, setError] =
        useState('');

    const [filter, setFilter] =
        useState('All');

    const [workspaceMode, setWorkspaceMode] = useState('cohort');


    /* =====================================================
       LOAD REAL BACKEND DATA
       ===================================================== */

    const loadWarnings = async (
        refresh = false
    ) => {

        try {

            if (refresh) {
                setRefreshing(true);
            } else {
                setLoading(true);
            }

            setError('');

            /*
             * IMPORTANT:
             * Your api.js uses api(...)
             * NOT api.get(...)
             */
            const response = await api(
                '/intelligence/early-warning'
            );

            setData(
                response?.data ||
                response
            );

        } catch (err) {

            console.error(
                'Early Warning System:',
                err
            );

            setError(
                err?.message ||
                'Unable to load early warning intelligence.'
            );

        } finally {

            setLoading(false);
            setRefreshing(false);

        }
    };


    useEffect(() => {

        loadWarnings();

    }, []);


    /* =====================================================
       FILTER
       ===================================================== */

    const warnings = useMemo(() => {

        const list =
            Array.isArray(
                data?.warnings
            )
                ? data.warnings
                : [];

        if (filter === 'All') {
            return list;
        }

        return list.filter(
            item =>
                item.severity === filter
        );

    }, [
        data,
        filter
    ]);


    const summary =
        data?.summary || {
            total: 0,
            critical: 0,
            high: 0,
            watch: 0,
            stable: 0
        };


    /* =====================================================
       LOADING
       ===================================================== */

    if (workspaceMode === 'cohort') {
        return (
            <div className="space-y-5 p-4 lg:p-6 max-w-7xl mx-auto">
                <Tabs
                    items={[
                        { key: 'cohort', label: 'Cohort Readiness & Drift' },
                        { key: 'market', label: 'Market Warning Signals' }
                    ]}
                    activeKey={workspaceMode}
                    onChange={setWorkspaceMode}
                    ariaLabel="Early warning intelligence mode"
                />
                <CohortReadinessPanel />
            </div>
        );
    }

    if (loading) {

        return (
            <>
                <style>{styles}</style>

                <div className="ew-state">

                    <div className="ew-spinner" />

                    <h2>
                        Analysing labour-market signals
                    </h2>

                    <p>
                        SkillBridge AI is comparing recent
                        hiring demand with previous market activity.
                    </p>

                </div>
            </>
        );
    }


    /* =====================================================
       ERROR
       ===================================================== */

    if (error) {

        return (
            <>
                <style>{styles}</style>

                <div className="ew-state ew-error">

                    <div className="ew-error-icon">
                        <AlertTriangle size={28} />
                    </div>

                    <h2>
                        Early Warning System unavailable
                    </h2>

                    <p>
                        {error}
                    </p>

                    <button
                        type="button"
                        className="ew-refresh"
                        onClick={() =>
                            loadWarnings()
                        }
                    >
                        <RefreshCw size={15} />
                        Retry
                    </button>

                </div>
            </>
        );
    }


    /* =====================================================
       MAIN UI
       ===================================================== */

    return (
        <>
            <style>{styles}</style>

            <div className="early-warning">
                <div className="mb-4">
                    <Tabs
                        items={[
                            { key: 'cohort', label: 'Cohort Readiness & Drift' },
                            { key: 'market', label: 'Market Warning Signals' }
                        ]}
                        activeKey={workspaceMode}
                        onChange={setWorkspaceMode}
                        ariaLabel="Early warning intelligence mode"
                    />
                </div>

                {/* =========================================
                    PAGE HEADER
                   ========================================= */}

                <header className="ew-header">

                    <div className="ew-heading">

                        <div className="ew-heading-icon">
                            <Bell size={24} />
                        </div>

                        <div>

                            <h1>
                                Early Warning System
                            </h1>

                            <p>
                                Detect emerging labour-market
                                risks before they become
                                curriculum gaps.
                            </p>

                        </div>

                    </div>


                    <button
                        type="button"
                        className="ew-refresh"
                        onClick={() =>
                            loadWarnings(true)
                        }
                        disabled={refreshing}
                    >

                        <RefreshCw
                            size={15}
                            className={
                                refreshing
                                    ? 'ew-spin'
                                    : ''
                            }
                        />

                        {refreshing
                            ? 'Updating...'
                            : 'Refresh intelligence'}

                    </button>

                </header>


                {/* =========================================
                    LIVE STATUS
                   ========================================= */}

                <div className="ew-live-bar">

                    <div className="ew-live">

                        <span className="ew-live-dot" />

                        <strong>
                            Live PostgreSQL Market Intelligence
                        </strong>

                    </div>

                    <div className="ew-period">

                        <span>
                            Current:
                            <strong>
                                Last 30 days
                            </strong>
                        </span>

                        <span>
                            Compared with:
                            <strong>
                                Previous 30 days
                            </strong>
                        </span>

                        <span>
                            Updated:
                            <strong>
                                {data?.generatedAt
                                    ? new Date(
                                        data.generatedAt
                                    ).toLocaleTimeString(
                                        [],
                                        {
                                            hour:
                                                '2-digit',
                                            minute:
                                                '2-digit'
                                        }
                                    )
                                    : 'Now'}
                            </strong>
                        </span>

                    </div>

                </div>


                {/* =========================================
                    SUMMARY CARDS
                   ========================================= */}

                <section className="ew-summary">

                    <div className="ew-summary-card">

                        <div className="ew-summary-icon blue">
                            <BarChart3 size={21} />
                        </div>

                        <div>

                            <span>
                                Signals detected
                            </span>

                            <strong>
                                {summary.total}
                            </strong>

                            <small>
                                skills monitored
                            </small>

                        </div>

                    </div>


                    <div className="ew-summary-card red">

                        <div className="ew-summary-icon red">
                            <ShieldAlert size={21} />
                        </div>

                        <div>

                            <span>
                                Critical
                            </span>

                            <strong>
                                {summary.critical}
                            </strong>

                            <small>
                                immediate attention
                            </small>

                        </div>

                    </div>


                    <div className="ew-summary-card orange">

                        <div className="ew-summary-icon orange">
                            <AlertTriangle size={21} />
                        </div>

                        <div>

                            <span>
                                High priority
                            </span>

                            <strong>
                                {summary.high}
                            </strong>

                            <small>
                                emerging risk
                            </small>

                        </div>

                    </div>


                    <div className="ew-summary-card yellow">

                        <div className="ew-summary-icon yellow">
                            <Clock3 size={21} />
                        </div>

                        <div>

                            <span>
                                Watch
                            </span>

                            <strong>
                                {summary.watch}
                            </strong>

                            <small>
                                monitor closely
                            </small>

                        </div>

                    </div>

                </section>


                {/* =========================================
                    SIGNAL SECTION
                   ========================================= */}

                <section className="ew-section">

                    <div className="ew-section-header">

                        <div>

                            <h2>
                                Market Warning Signals
                            </h2>

                            <p>
                                Skills are prioritised using recorded demand
                                growth, openings and hiring intensity. Shortage
                                reflects employer surveys when available.
                            </p>

                        </div>


                        <div className="ew-filters">

                            {[
                                'All',
                                'Critical',
                                'High',
                                'Watch',
                                'Stable'
                            ].map(item => (

                                <button
                                    key={item}
                                    type="button"
                                    className={
                                        filter === item
                                            ? 'active'
                                            : ''
                                    }
                                    onClick={() =>
                                        setFilter(item)
                                    }
                                >
                                    {item}
                                </button>

                            ))}

                        </div>

                    </div>


                    {/* =====================================
                        WARNING CARDS
                       ===================================== */}

                    {warnings.length > 0 ? (

                        <div className="ew-grid">

                            {warnings.map(
                                warning => (

                                    <WarningCard
                                        key={
                                            warning.skillId ||
                                            warning.skill
                                        }
                                        warning={warning}
                                    />

                                )
                            )}

                        </div>

                    ) : (

                        <div className="ew-empty">

                            <CheckCircle2 size={34} />

                            <h3>
                                No warning signals found
                            </h3>

                            <p>
                                Current PostgreSQL market data
                                does not indicate a significant
                                warning in this category.
                            </p>

                        </div>

                    )}

                </section>


                {/* =========================================
                    METHODOLOGY
                   ========================================= */}

                <section className="ew-methodology">

                    <div className="ew-methodology-icon">
                        <ArrowUpRight size={20} />
                    </div>

                    <div>

                        <h3>
                            How SkillBridge AI detects warnings
                        </h3>

                        <p>
                            The warning score combines recent
                            demand growth, industry-reported
                            skill shortage, future relevance
                            and job-posting importance.
                            The intelligence is calculated from
                            live PostgreSQL data rather than
                            manually entered dashboard values.
                        </p>

                        <div className="ew-formula">

                            <span>
                                Demand Growth
                            </span>

                            <b>40%</b>

                            <span>+</span>

                            <span>
                                Shortage
                            </span>

                            <b>30%</b>

                            <span>+</span>

                            <span>
                                Future Relevance
                            </span>

                            <b>15%</b>

                            <span>+</span>

                            <span>
                                Hiring Importance
                            </span>

                            <b>15%</b>

                        </div>

                    </div>

                </section>

            </div>
        </>
    );
}


/* =========================================================
   SINGLE-FILE CSS
   ========================================================= */

const styles = `

.early-warning {
    width: 100%;
    max-width: 1400px;
    margin: 0 auto;
    padding-bottom: 30px;
    color: #172033;
    box-sizing: border-box;
}

.early-warning *,
.early-warning *::before,
.early-warning *::after {
    box-sizing: border-box;
}


/* =========================================================
   HEADER
   ========================================================= */

.ew-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    margin-bottom: 16px;
}

.ew-heading {
    display: flex;
    align-items: center;
    gap: 14px;
}

.ew-heading-icon {
    width: 50px;
    height: 50px;

    display: flex;
    align-items: center;
    justify-content: center;

    color: #2563eb;
    background: #eff6ff;

    border: 1px solid #dbeafe;
    border-radius: 14px;
}

.ew-heading h1 {
    margin: 0;

    color: #0f2a4a;

    font-size: 27px;
    line-height: 1.2;
    font-weight: 700;
}

.ew-heading p {
    margin: 5px 0 0;

    color: #64748b;

    font-size: 13px;
    line-height: 1.5;
}


/* =========================================================
   REFRESH
   ========================================================= */

.ew-refresh {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;

    min-height: 40px;
    padding: 0 15px;

    color: #2563eb;
    background: #ffffff;

    border: 1px solid #dbe3ef;
    border-radius: 10px;

    font-size: 12px;
    font-weight: 700;

    cursor: pointer;

    transition:
        background .2s ease,
        border-color .2s ease,
        transform .2s ease;
}

.ew-refresh:hover {
    background: #eff6ff;
    border-color: #bfdbfe;
}

.ew-refresh:active {
    transform: translateY(1px);
}

.ew-refresh:disabled {
    opacity: .6;
    cursor: wait;
}

.ew-spin {
    animation: ew-spin 0.8s linear infinite;
}

@keyframes ew-spin {
    from {
        transform: rotate(0deg);
    }

    to {
        transform: rotate(360deg);
    }
}


/* =========================================================
   LIVE BAR
   ========================================================= */

.ew-live-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;

    padding: 11px 15px;
    margin-bottom: 18px;

    background: #ffffff;

    border: 1px solid #e2e8f0;
    border-radius: 11px;
}

.ew-live {
    display: flex;
    align-items: center;
    gap: 8px;

    color: #166534;

    font-size: 11px;
}

.ew-live-dot {
    width: 8px;
    height: 8px;

    background: #22c55e;

    border-radius: 50%;

    box-shadow:
        0 0 0 4px #dcfce7;
}

.ew-period {
    display: flex;
    align-items: center;
    gap: 18px;

    color: #64748b;

    font-size: 11px;
}

.ew-period span {
    white-space: nowrap;
}

.ew-period strong {
    margin-left: 4px;
    color: #334155;
}


/* =========================================================
   SUMMARY
   ========================================================= */

.ew-summary {
    display: grid;
    grid-template-columns:
        repeat(4, minmax(0, 1fr));

    gap: 14px;

    margin-bottom: 23px;
}

.ew-summary-card {
    display: flex;
    align-items: center;
    gap: 13px;

    min-height: 105px;
    padding: 17px;

    background: #ffffff;

    border: 1px solid #e5eaf2;
    border-radius: 14px;

    box-shadow:
        0 3px 12px rgba(
            15,
            42,
            74,
            .045
        );
}

.ew-summary-card.red {
    border-top: 3px solid #dc2626;
}

.ew-summary-card.orange {
    border-top: 3px solid #ea580c;
}

.ew-summary-card.yellow {
    border-top: 3px solid #f59e0b;
}

.ew-summary-icon {
    width: 44px;
    height: 44px;

    flex: 0 0 44px;

    display: flex;
    align-items: center;
    justify-content: center;

    border-radius: 12px;
}

.ew-summary-icon.blue {
    color: #2563eb;
    background: #eff6ff;
}

.ew-summary-icon.red {
    color: #dc2626;
    background: #fef2f2;
}

.ew-summary-icon.orange {
    color: #ea580c;
    background: #fff7ed;
}

.ew-summary-icon.yellow {
    color: #b45309;
    background: #fffbeb;
}

.ew-summary-card span {
    display: block;

    color: #64748b;

    font-size: 11px;
    font-weight: 600;
}

.ew-summary-card strong {
    display: block;

    margin-top: 4px;

    color: #0f2a4a;

    font-size: 27px;
    line-height: 1;
}

.ew-summary-card small {
    display: block;

    margin-top: 5px;

    color: #94a3b8;

    font-size: 11px;
}


/* =========================================================
   SECTION
   ========================================================= */

.ew-section {
    margin-top: 5px;
}

.ew-section-header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 20px;

    margin-bottom: 14px;
}

.ew-section-header h2 {
    margin: 0;

    color: #0f2a4a;

    font-size: 18px;
    font-weight: 700;
}

.ew-section-header p {
    margin: 5px 0 0;

    color: #64748b;

    font-size: 11px;
}


/* =========================================================
   FILTERS
   ========================================================= */

.ew-filters {
    display: flex;
    gap: 4px;

    padding: 4px;

    background: #f1f5f9;

    border: 1px solid #e2e8f0;
    border-radius: 10px;
}

.ew-filters button {
    min-height: 30px;

    padding: 0 10px;

    color: #64748b;
    background: transparent;

    border: none;
    border-radius: 7px;

    font-size: 11px;
    font-weight: 700;

    cursor: pointer;
}

.ew-filters button:hover {
    color: #2563eb;
}

.ew-filters button.active {
    color: #ffffff;
    background: #2563eb;

    box-shadow:
        0 2px 6px rgba(
            37,
            99,
            235,
            .2
        );
}


/* =========================================================
   WARNING GRID
   ========================================================= */

.ew-grid {
    display: grid;

    grid-template-columns:
        repeat(2, minmax(0, 1fr));

    gap: 15px;
}


/* =========================================================
   WARNING CARD
   ========================================================= */

.ew-warning-card {
    padding: 18px;

    background: #ffffff;

    border: 1px solid #e2e8f0;
    border-left: 4px solid #2563eb;

    border-radius: 14px;

    box-shadow:
        0 3px 12px rgba(
            15,
            42,
            74,
            .05
        );

    transition:
        transform .2s ease,
        box-shadow .2s ease;
}

.ew-warning-card:hover {
    transform: translateY(-2px);

    box-shadow:
        0 7px 22px rgba(
            15,
            42,
            74,
            .09
        );
}


/* =========================================================
   CARD HEADER
   ========================================================= */

.ew-warning-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;

    gap: 15px;
}

.ew-warning-title {
    display: flex;
    align-items: center;
    gap: 11px;
}

.ew-warning-icon {
    width: 41px;
    height: 41px;

    flex: 0 0 41px;

    display: flex;
    align-items: center;
    justify-content: center;

    border-radius: 10px;
}

.ew-warning-title h3 {
    margin: 0 0 5px;

    color: #172033;

    font-size: 16px;
    font-weight: 700;
}

.ew-severity {
    display: inline-flex;
    align-items: center;

    padding: 3px 8px;

    border: 1px solid transparent;
    border-radius: 999px;

    font-size: 11px;
    font-weight: 700;
}

.ew-score-number {
    display: flex;
    align-items: baseline;
    gap: 2px;
}

.ew-score-number strong {
    color: #0f2a4a;

    font-size: 25px;
    line-height: 1;

    font-weight: 800;
}

.ew-score-number span {
    color: #94a3b8;

    font-size: 11px;
}


/* =========================================================
   SCORE
   ========================================================= */

.ew-score-section {
    margin-top: 15px;
}

.ew-score-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;

    margin-bottom: 6px;

    color: #94a3b8;

    font-size: 11px;
    font-weight: 600;
}

.ew-score-label-row span:last-child {
    color: #475569;
    font-weight: 700;
}

.ew-score-track {
    width: 100%;
    height: 6px;

    overflow: hidden;

    background: #e8edf3;

    border-radius: 999px;
}

.ew-score-fill {
    height: 100%;

    border-radius: inherit;

    transition:
        width .5s ease;
}


/* =========================================================
   METRICS
   ========================================================= */

.ew-metrics {
    display: grid;

    grid-template-columns:
        repeat(4, minmax(0, 1fr));

    gap: 7px;

    margin-top: 14px;
    padding: 11px;

    background: #f8fafc;

    border: 1px solid #edf2f7;
    border-radius: 10px;
}

.ew-metric {
    min-width: 0;
}

.ew-metric-label {
    display: block;

    color: #94a3b8;

    font-size: 11px;

    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.ew-metric strong {
    display: block;

    margin-top: 4px;

    color: #172033;

    font-size: 13px;
}

.ew-positive {
    color: #16a34a !important;
}


/* =========================================================
   INFORMATION
   ========================================================= */

.ew-information {
    display: flex;
    align-items: flex-start;
    gap: 9px;

    margin-top: 11px;
    padding: 10px;

    border-radius: 9px;
}

.ew-reason {
    background: #f8fbff;
}

.ew-action {
    background: #f8fafc;
}

.ew-information-icon {
    width: 28px;
    height: 28px;

    flex: 0 0 28px;

    display: flex;
    align-items: center;
    justify-content: center;

    color: #2563eb;
    background: #eff6ff;

    border-radius: 8px;
}

.ew-information strong {
    display: block;

    margin-bottom: 3px;

    color: #334155;

    font-size: 11px;
    font-weight: 700;
}

.ew-information p {
    margin: 0;

    color: #64748b;

    font-size: 11px;
    line-height: 1.5;
}


/* =========================================================
   METHODOLOGY
   ========================================================= */

.ew-methodology {
    display: flex;
    align-items: flex-start;
    gap: 12px;

    margin-top: 19px;
    padding: 16px;

    background: #eff6ff;

    border: 1px solid #dbeafe;
    border-radius: 13px;
}

.ew-methodology-icon {
    width: 36px;
    height: 36px;

    flex: 0 0 36px;

    display: flex;
    align-items: center;
    justify-content: center;

    color: #2563eb;
    background: #ffffff;

    border-radius: 9px;
}

.ew-methodology h3 {
    margin: 0;

    color: #1e40af;

    font-size: 12px;
}

.ew-methodology p {
    max-width: 950px;

    margin: 5px 0 10px;

    color: #475569;

    font-size: 11px;
    line-height: 1.55;
}

.ew-formula {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;

    color: #475569;

    font-size: 11px;
}

.ew-formula b {
    padding: 3px 6px;

    color: #1d4ed8;
    background: #ffffff;

    border-radius: 5px;
}


/* =========================================================
   EMPTY / LOADING / ERROR
   ========================================================= */

.ew-state,
.ew-empty {
    min-height: 360px;

    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;

    padding: 30px;

    text-align: center;

    background: #ffffff;

    border: 1px solid #e2e8f0;
    border-radius: 15px;
}

.ew-state h2,
.ew-empty h3 {
    margin: 14px 0 6px;

    color: #0f2a4a;

    font-size: 17px;
}

.ew-state p,
.ew-empty p {
    max-width: 500px;

    margin: 0;

    color: #64748b;

    font-size: 12px;
    line-height: 1.55;
}

.ew-spinner {
    width: 35px;
    height: 35px;

    border: 3px solid #dbeafe;
    border-top-color: #2563eb;

    border-radius: 50%;

    animation:
        ew-spin .8s linear infinite;
}

.ew-error-icon {
    width: 52px;
    height: 52px;

    display: flex;
    align-items: center;
    justify-content: center;

    color: #dc2626;
    background: #fef2f2;

    border-radius: 13px;
}

.ew-empty {
    min-height: 260px;

    color: #2563eb;
}


/* =========================================================
   RESPONSIVE
   ========================================================= */

@media (max-width: 1150px) {

    .ew-summary {
        grid-template-columns:
            repeat(2, minmax(0, 1fr));
    }

    .ew-grid {
        grid-template-columns: 1fr;
    }

}

@media (max-width: 800px) {

    .ew-header,
    .ew-section-header,
    .ew-live-bar {
        flex-direction: column;
        align-items: flex-start;
    }

    .ew-period {
        flex-wrap: wrap;
        gap: 8px 15px;
    }

    .ew-summary {
        grid-template-columns: 1fr;
    }

    .ew-filters {
        width: 100%;
        overflow-x: auto;
    }

}

@media (max-width: 550px) {

    .ew-heading h1 {
        font-size: 22px;
    }

    .ew-metrics {
        grid-template-columns:
            repeat(2, 1fr);
    }

}
`;