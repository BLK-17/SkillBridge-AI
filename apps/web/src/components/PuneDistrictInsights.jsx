import { useCallback, useEffect, useState } from 'react';
import {
    MapPin,
    BriefcaseBusiness,
    Users,
    TrendingUp,
    Sparkles,
    RefreshCw,
    AlertCircle
} from 'lucide-react';

import { api } from '../lib/api';

function number(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeArray(value) {
    if (Array.isArray(value)) {
        return value;
    }

    return [];
}

function getName(item) {
    return (
        item?.name ||
        item?.skillName ||
        item?.skill_name ||
        item?.roleName ||
        item?.role_name ||
        item?.skill ||
        item?.role ||
        'Unknown'
    );
}

function getPostings(item) {
    return number(
        item?.postingCount ??
        item?.posting_count ??
        item?.postings ??
        item?.recentPostings
    );
}

function getOpenings(item) {
    return number(
        item?.totalOpenings ??
        item?.total_openings ??
        item?.openings
    );
}

function getGrowth(item) {
    return number(
        item?.growth ??
        item?.growthPercent ??
        item?.growth_percent
    );
}

export default function PuneDistrictInsights({
    districtName = 'Pune',
    onClose
}) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');

    const loadInsights = useCallback(async function loadInsights(isRefresh = false) {
        try {
            setError('');

            if (isRefresh) {
                setRefreshing(true);
            } else {
                setLoading(true);
            }

            const response = await api(
                `/intelligence/demand/districts/${encodeURIComponent(
                    districtName
                )}`
            );

            setData(response);
        } catch (err) {
            console.error(
                'Pune district insights error:',
                err
            );

            setError(
                err?.message ||
                'Unable to load district insights.'
            );
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [districtName]);

    useEffect(() => {
        loadInsights();
    }, [loadInsights]);

    if (loading) {
        return (
            <div className="pdi-card">
                <style>{PDI_STYLES}</style>

                <div className="pdi-loading">
                    <RefreshCw
                        size={26}
                        className="pdi-spin"
                    />

                    <strong>
                        Loading {districtName} insights...
                    </strong>

                    <span>
                        Reading live labour-market data.
                    </span>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="pdi-card">
                <style>{PDI_STYLES}</style>

                <div className="pdi-error">
                    <AlertCircle size={22} />

                    <div>
                        <strong>
                            Unable to load district insights
                        </strong>

                        <p>{error}</p>

                        <button
                            type="button"
                            onClick={() => loadInsights(true)}
                        >
                            Try again
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const district =
        data?.district ||
        data?.summary ||
        data ||
        {};

    const topSkills = normalizeArray(
        data?.topSkills ||
        data?.top_skills
    );

    const topRoles = normalizeArray(
        data?.topRoles ||
        data?.top_roles
    );

    const emergingSkills = normalizeArray(
        data?.emergingSkills ||
        data?.emerging_skills
    );

    const jobPostings = number(
        district?.postingCount ??
        district?.posting_count ??
        district?.postings
    );

    const totalOpenings = number(
        district?.totalOpenings ??
        district?.total_openings ??
        district?.openings
    );

    const roleCount = number(
        district?.roleCount ??
        district?.role_count
    );

    const generatedFrom =
        data?.generatedFrom ||
        data?.generated_from ||
        {};

    return (
        <div className="pdi-card">
            <style>{PDI_STYLES}</style>

            {/* HEADER */}
            <div className="pdi-header">
                <div className="pdi-title-area">
                    <div className="pdi-eyebrow">
                        DISTRICT LABOUR MARKET INTELLIGENCE
                    </div>

                    <div className="pdi-title-row">
                        <div className="pdi-location-icon">
                            <MapPin size={21} />
                        </div>

                        <div>
                            <h2>
                                {district?.name ||
                                    districtName}{' '}
                                District Insights
                            </h2>

                            <p>
                                Live hiring intelligence
                                generated from PostgreSQL
                                job-market data.
                            </p>
                        </div>
                    </div>
                </div>

                <div className="pdi-header-actions">
                    <span className="pdi-live">
                        LIVE DATA
                    </span>

                    <button
                        type="button"
                        className="pdi-refresh"
                        onClick={() =>
                            loadInsights(true)
                        }
                        disabled={refreshing}
                        title="Refresh district intelligence"
                    >
                        <RefreshCw
                            size={15}
                            className={
                                refreshing
                                    ? 'pdi-spin'
                                    : ''
                            }
                        />

                        Refresh
                    </button>

                    {onClose && (
                        <button
                            type="button"
                            className="pdi-close"
                            onClick={onClose}
                        >
                            Close
                        </button>
                    )}
                </div>
            </div>

            {/* KPI CARDS */}
            <div className="pdi-kpis">
                <div className="pdi-kpi">
                    <div className="pdi-kpi-icon">
                        <BriefcaseBusiness size={19} />
                    </div>

                    <div>
                        <strong>
                            {jobPostings}
                        </strong>

                        <span>
                            Job Postings
                        </span>
                    </div>
                </div>

                <div className="pdi-kpi">
                    <div className="pdi-kpi-icon">
                        <TrendingUp size={19} />
                    </div>

                    <div>
                        <strong>
                            {totalOpenings}
                        </strong>

                        <span>
                            Total Openings
                        </span>
                    </div>
                </div>

                <div className="pdi-kpi">
                    <div className="pdi-kpi-icon">
                        <Users size={19} />
                    </div>

                    <div>
                        <strong>
                            {roleCount ||
                                topRoles.length}
                        </strong>

                        <span>
                            Hiring Roles
                        </span>
                    </div>
                </div>

                <div className="pdi-kpi">
                    <div className="pdi-kpi-icon">
                        <Sparkles size={19} />
                    </div>

                    <div>
                        <strong>
                            {topSkills.length}
                        </strong>

                        <span>
                            Top Skills Tracked
                        </span>
                    </div>
                </div>
            </div>

            {/* CONTENT */}
            <div className="pdi-content">
                {/* TOP SKILLS */}
                <section className="pdi-section">
                    <div className="pdi-section-header">
                        <div>
                            <span>
                                MARKET DEMAND
                            </span>

                            <h3>
                                Top Skills
                            </h3>

                            <p>
                                Skills appearing most
                                frequently in Pune job
                                postings.
                            </p>
                        </div>

                        <Sparkles size={19} />
                    </div>

                    {topSkills.length > 0 ? (
                        <div className="pdi-list">
                            {topSkills
                                .slice(0, 8)
                                .map(
                                    (
                                        skill,
                                        index
                                    ) => {
                                        const postings =
                                            getPostings(
                                                skill
                                            );

                                        const openings =
                                            getOpenings(
                                                skill
                                            );

                                        return (
                                            <div
                                                className="pdi-list-item"
                                                key={
                                                    skill?.id ||
                                                    `${getName(
                                                        skill
                                                    )}-${index}`
                                                }
                                            >
                                                <div className="pdi-rank">
                                                    {index +
                                                        1}
                                                </div>

                                                <div className="pdi-item-main">
                                                    <strong>
                                                        {getName(
                                                            skill
                                                        )}
                                                    </strong>

                                                    <span>
                                                        {postings}{' '}
                                                        postings
                                                        {openings >
                                                            0 &&
                                                            ` · ${openings} openings`}
                                                    </span>
                                                </div>

                                                <div className="pdi-item-value">
                                                    {postings}
                                                </div>
                                            </div>
                                        );
                                    }
                                )}
                        </div>
                    ) : (
                        <div className="pdi-empty">
                            No skill demand data
                            available.
                        </div>
                    )}
                </section>

                {/* TOP ROLES */}
                <section className="pdi-section">
                    <div className="pdi-section-header">
                        <div>
                            <span>
                                HIRING DEMAND
                            </span>

                            <h3>
                                Top Hiring Roles
                            </h3>

                            <p>
                                Roles currently appearing
                                in Pune hiring activity.
                            </p>
                        </div>

                        <BriefcaseBusiness size={19} />
                    </div>

                    {topRoles.length > 0 ? (
                        <div className="pdi-list">
                            {topRoles
                                .slice(0, 8)
                                .map(
                                    (
                                        role,
                                        index
                                    ) => {
                                        const postings =
                                            getPostings(
                                                role
                                            );

                                        const openings =
                                            getOpenings(
                                                role
                                            );

                                        return (
                                            <div
                                                className="pdi-list-item"
                                                key={
                                                    role?.id ||
                                                    `${getName(
                                                        role
                                                    )}-${index}`
                                                }
                                            >
                                                <div className="pdi-rank">
                                                    {index +
                                                        1}
                                                </div>

                                                <div className="pdi-item-main">
                                                    <strong>
                                                        {getName(
                                                            role
                                                        )}
                                                    </strong>

                                                    <span>
                                                        {postings}{' '}
                                                        postings
                                                        {openings >
                                                            0 &&
                                                            ` · ${openings} openings`}
                                                    </span>
                                                </div>

                                                <div className="pdi-item-value">
                                                    {openings}
                                                </div>
                                            </div>
                                        );
                                    }
                                )}
                        </div>
                    ) : (
                        <div className="pdi-empty">
                            No hiring-role data
                            available.
                        </div>
                    )}
                </section>

                {/* EMERGING SKILLS */}
                <section className="pdi-section pdi-emerging">
                    <div className="pdi-section-header">
                        <div>
                            <span>
                                EARLY SIGNAL
                            </span>

                            <h3>
                                Emerging Skills
                            </h3>

                            <p>
                                Skills showing increasing
                                recent hiring activity.
                            </p>
                        </div>

                        <TrendingUp size={19} />
                    </div>

                    {emergingSkills.length > 0 ? (
                        <div className="pdi-emerging-grid">
                            {emergingSkills
                                .slice(0, 6)
                                .map(
                                    (
                                        skill,
                                        index
                                    ) => {
                                        const growth =
                                            getGrowth(
                                                skill
                                            );

                                        const postings =
                                            getPostings(
                                                skill
                                            );

                                        return (
                                            <div
                                                className="pdi-emerging-item"
                                                key={
                                                    skill?.id ||
                                                    `${getName(
                                                        skill
                                                    )}-${index}`
                                                }
                                            >
                                                <div>
                                                    <strong>
                                                        {getName(
                                                            skill
                                                        )}
                                                    </strong>

                                                    <span>
                                                        {postings}{' '}
                                                        recent
                                                        postings
                                                    </span>
                                                </div>

                                                <b>
                                                    {growth >
                                                    0
                                                        ? `+${Math.round(
                                                            growth
                                                        )}%`
                                                        : growth ===
                                                            0
                                                            ? 'Stable'
                                                            : `${Math.round(
                                                                growth
                                                            )}%`}
                                                </b>
                                            </div>
                                        );
                                    }
                                )}
                        </div>
                    ) : (
                        <div className="pdi-empty">
                            No emerging-skill signal
                            available yet.
                        </div>
                    )}
                </section>
            </div>

            {/* DATA PROVENANCE */}
            <div className="pdi-footer">
                <div>
                    <span className="pdi-footer-dot" />

                    <strong>
                        Dynamic PostgreSQL Intelligence
                    </strong>

                    <span>
                        Data updates when labour-market
                        records change.
                    </span>
                </div>

                <small>
                    {generatedFrom?.source ||
                        'postgresql'}
                </small>
            </div>
        </div>
    );
}

const PDI_STYLES = `
.pdi-card {
    width: 100%;
    border: 1px solid #dce8e5;
    border-radius: 22px;
    background: #ffffff;
    box-shadow:
        0 14px 40px rgba(25, 72, 66, .08);
    overflow: hidden;
    color: #23453f;
}

.pdi-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 20px;
    padding: 24px 25px;
    border-bottom: 1px solid #edf2f1;
    background:
        linear-gradient(
            135deg,
            #ffffff,
            #f7fbfa
        );
}

.pdi-eyebrow {
    margin-bottom: 9px;
    color: #327c74;
    font-size: 11px;
    font-weight: 900;
    letter-spacing: .13em;
}

.pdi-title-row {
    display: flex;
    align-items: center;
    gap: 12px;
}

.pdi-location-icon {
    width: 43px;
    height: 43px;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    border-radius: 13px;
    color: #26766d;
    background: #eaf7f4;
}

.pdi-header h2 {
    margin: 0;
    color: #193f39;
    font-size: 24px;
    line-height: 1.1;
    letter-spacing: -.035em;
}

.pdi-header p {
    margin: 7px 0 0;
    color: #83938f;
    font-size: 11px;
}

.pdi-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
}

.pdi-live {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 7px 10px;
    border: 1px solid #cde5df;
    border-radius: 999px;
    background: #eef9f6;
    color: #23786d;
    font-size: 8px;
    font-weight: 900;
    letter-spacing: .07em;
}

.pdi-live::before {
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #28a68f;
    box-shadow:
        0 0 0 4px rgba(40, 166, 143, .1);
}

.pdi-refresh,
.pdi-close {
    height: 34px;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 0 11px;
    border: 1px solid #d8e6e3;
    border-radius: 9px;
    background: #ffffff;
    color: #39766e;
    font-size: 11px;
    font-weight: 800;
    cursor: pointer;
}

.pdi-refresh:hover,
.pdi-close:hover {
    background: #f2f9f7;
    border-color: #9bc9c1;
}

.pdi-refresh:disabled {
    opacity: .6;
    cursor: wait;
}

.pdi-kpis {
    display: grid;
    grid-template-columns:
        repeat(4, 1fr);
    gap: 12px;
    padding: 17px 20px;
    background: #fbfdfc;
    border-bottom: 1px solid #edf2f1;
}

.pdi-kpi {
    min-height: 78px;
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 13px;
    border: 1px solid #e0ebe8;
    border-radius: 13px;
    background: #ffffff;
}

.pdi-kpi-icon {
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    border-radius: 10px;
    color: #2e7b72;
    background: #edf7f4;
}

.pdi-kpi strong {
    display: block;
    color: #214840;
    font-size: 22px;
    line-height: 1;
    letter-spacing: -.03em;
}

.pdi-kpi span {
    display: block;
    margin-top: 5px;
    color: #879692;
    font-size: 8px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: .05em;
}

.pdi-content {
    display: grid;
    grid-template-columns:
        1fr 1fr;
    gap: 14px;
    padding: 18px 20px 20px;
}

.pdi-section {
    min-width: 0;
    border: 1px solid #e1ebe9;
    border-radius: 15px;
    overflow: hidden;
    background: #ffffff;
}

.pdi-section-header {
    display: flex;
    justify-content: space-between;
    gap: 15px;
    padding: 15px 16px;
    border-bottom: 1px solid #edf2f1;
    background:
        linear-gradient(
            135deg,
            #ffffff,
            #fafdfc
        );
}

.pdi-section-header span {
    color: #6e8983;
    font-size: 8px;
    font-weight: 900;
    letter-spacing: .09em;
}

.pdi-section-header h3 {
    margin: 4px 0 3px;
    color: #294a44;
    font-size: 15px;
}

.pdi-section-header p {
    margin: 0;
    color: #8a9995;
    font-size: 11px;
    line-height: 1.4;
}

.pdi-section-header > svg {
    flex-shrink: 0;
    color: #43877e;
}

.pdi-list {
    padding: 2px 0;
}

.pdi-list-item {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 55px;
    padding: 9px 13px;
    border-bottom: 1px solid #f0f3f2;
}

.pdi-list-item:last-child {
    border-bottom: 0;
}

.pdi-rank {
    width: 25px;
    height: 25px;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    border-radius: 7px;
    color: #32776e;
    background: #edf6f3;
    font-size: 11px;
    font-weight: 900;
}

.pdi-item-main {
    flex: 1;
    min-width: 0;
}

.pdi-item-main strong {
    display: block;
    color: #2d4e48;
    font-size: 11px;
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.pdi-item-main span {
    display: block;
    margin-top: 3px;
    color: #929f9c;
    font-size: 8px;
}

.pdi-item-value {
    min-width: 40px;
    text-align: right;
    color: #28766d;
    font-size: 13px;
    font-weight: 900;
}

.pdi-emerging {
    grid-column: span 2;
}

.pdi-emerging-grid {
    display: grid;
    grid-template-columns:
        repeat(3, 1fr);
    gap: 9px;
    padding: 12px;
}

.pdi-emerging-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    min-height: 62px;
    padding: 11px 12px;
    border: 1px solid #e0ece9;
    border-radius: 11px;
    background: #f9fcfb;
}

.pdi-emerging-item strong {
    display: block;
    color: #31544e;
    font-size: 11px;
}

.pdi-emerging-item span {
    display: block;
    margin-top: 4px;
    color: #8a9995;
    font-size: 8px;
}

.pdi-emerging-item b {
    flex-shrink: 0;
    color: #26816f;
    font-size: 11px;
}

.pdi-empty {
    padding: 25px 15px;
    text-align: center;
    color: #929f9c;
    font-size: 11px;
}

.pdi-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 15px;
    padding: 12px 20px;
    border-top: 1px solid #edf2f1;
    background: #fafcfb;
}

.pdi-footer > div {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-wrap: wrap;
}

.pdi-footer-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #2aa28b;
}

.pdi-footer strong {
    color: #51716b;
    font-size: 8px;
}

.pdi-footer span {
    color: #929f9c;
    font-size: 8px;
}

.pdi-footer small {
    color: #7d8f8b;
    font-size: 8px;
    font-weight: 800;
    text-transform: uppercase;
}

.pdi-loading {
    min-height: 280px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    color: #5f7771;
}

.pdi-loading strong {
    color: #31534d;
    font-size: 14px;
}

.pdi-loading span {
    color: #899995;
    font-size: 11px;
}

.pdi-spin {
    animation: pdi-spin 1s linear infinite;
    color: #327d73;
}

@keyframes pdi-spin {
    to {
        transform: rotate(360deg);
    }
}

.pdi-error {
    min-height: 240px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 30px;
    color: #a34d43;
}

.pdi-error strong {
    color: #873e37;
    font-size: 14px;
}

.pdi-error p {
    margin: 5px 0 12px;
    color: #92736f;
    font-size: 11px;
}

.pdi-error button {
    padding: 8px 12px;
    border: 1px solid #e0c7c2;
    border-radius: 8px;
    background: #fff7f5;
    color: #91463e;
    font-size: 11px;
    font-weight: 800;
    cursor: pointer;
}

@media (max-width: 900px) {
    .pdi-kpis {
        grid-template-columns:
            repeat(2, 1fr);
    }

    .pdi-content {
        grid-template-columns: 1fr;
    }

    .pdi-emerging {
        grid-column: auto;
    }

    .pdi-emerging-grid {
        grid-template-columns:
            repeat(2, 1fr);
    }
}

@media (max-width: 600px) {
    .pdi-header {
        flex-direction: column;
        padding: 18px;
    }

    .pdi-header-actions {
        width: 100%;
        flex-wrap: wrap;
    }

    .pdi-kpis {
        grid-template-columns: 1fr;
        padding: 12px;
    }

    .pdi-content {
        padding: 12px;
    }

    .pdi-emerging-grid {
        grid-template-columns: 1fr;
    }

    .pdi-header h2 {
        font-size: 20px;
    }
}
`;