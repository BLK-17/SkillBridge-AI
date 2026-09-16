import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import './pune-district-insights.css';

const API_BASE =
    import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

const safeArray = value => {
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.data)) return value.data;
    if (Array.isArray(value?.rows)) return value.rows;
    return [];
};

const numberValue = value => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
};

const demandValue = item =>
    numberValue(
        item?.marketDemand ??
        item?.demand ??
        item?.score ??
        item?.demandScore
    );

const skillName = item =>
    item?.skillName ??
    item?.skill_name ??
    item?.name ??
    item?.skill ??
    'Unknown skill';

const roleName = item =>
    item?.roleName ??
    item?.role_name ??
    item?.title ??
    item?.role ??
    'Unknown role';

export default function PuneDistrictInsights() {
    const [district, setDistrict] = useState(null);
    const [skills, setSkills] = useState([]);
    const [roles, setRoles] = useState([]);
    const [emerging, setEmerging] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;

        async function load() {
            try {
                setLoading(true);
                setError('');

                const [
                    districtResponse,
                    skillsResponse,
                    rolesResponse,
                    emergingResponse
                ] = await Promise.all([
                    api.get(
                        '/intelligence/demand/districts/Pune'
                    ),
                    api.get(
                        '/intelligence/demand/skills?district=Pune'
                    ),
                    api.get(
                        '/intelligence/demand/roles?district=Pune'
                    ),
                    api.get(
                        '/intelligence/emerging?district=Pune'
                    )
                ]);

                if (cancelled) return;

                setDistrict(
                    districtResponse?.data ??
                    districtResponse ??
                    null
                );

                setSkills(
                    safeArray(skillsResponse)
                        .sort(
                            (a, b) =>
                                demandValue(b) -
                                demandValue(a)
                        )
                        .slice(0, 8)
                );

                setRoles(
                    safeArray(rolesResponse)
                        .sort(
                            (a, b) =>
                                demandValue(b) -
                                demandValue(a)
                        )
                        .slice(0, 6)
                );

                setEmerging(
                    safeArray(emergingResponse)
                        .sort(
                            (a, b) =>
                                demandValue(b) -
                                demandValue(a)
                        )
                        .slice(0, 6)
                );
            } catch (err) {
                console.error(
                    'Pune district insights error:',
                    err
                );

                if (!cancelled) {
                    setError(
                        err?.message ||
                        'Unable to load Pune district intelligence.'
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        load();

        return () => {
            cancelled = true;
        };
    }, []);

    const summary = useMemo(() => {
        const source = district || {};

        return {
            postings: numberValue(
                source.postingCount ??
                source.posting_count ??
                source.totalPostings
            ),
            openings: numberValue(
                source.totalOpenings ??
                source.total_openings ??
                source.openings
            ),
            demand: demandValue(source)
        };
    }, [district]);

    if (loading) {
        return (
            <div className="pune-insights-state">
                <div className="pune-spinner" />
                <h3>Loading Pune intelligence...</h3>
                <p>
                    Calculating live district-level market
                    signals from PostgreSQL.
                </p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="pune-insights-state error">
                <h3>Unable to load Pune insights</h3>
                <p>{error}</p>
                <small>
                    Check that the intelligence API is running.
                </small>
            </div>
        );
    }

    return (
        <div className="pune-insights">

            <div className="pune-header">
                <div>
                    <span className="pune-eyebrow">
                        DISTRICT INTELLIGENCE
                    </span>

                    <h1>Pune District Insights</h1>

                    <p>
                        Live labour-market intelligence for
                        Pune based on current job-posting and
                        skill-demand data.
                    </p>
                </div>

                <div className="live-badge">
                    <span />
                    LIVE DATA
                </div>
            </div>

            <div className="pune-summary-grid">

                <SummaryCard
                    label="Job Postings"
                    value={summary.postings}
                />

                <SummaryCard
                    label="Total Openings"
                    value={summary.openings}
                />

                <SummaryCard
                    label="Market Demand"
                    value={`${summary.demand}%`}
                />

                <SummaryCard
                    label="Skills Tracked"
                    value={skills.length}
                />

            </div>

            <div className="pune-grid">

                <section className="pune-card skills-card">
                    <div className="card-heading">
                        <div>
                            <h2>Top Demanded Skills</h2>
                            <p>
                                Skills appearing in Pune's
                                current market demand.
                            </p>
                        </div>
                    </div>

                    {skills.length === 0 ? (
                        <Empty text="No Pune skill-demand data available." />
                    ) : (
                        <div className="skill-list">
                            {skills.map((skill, index) => {
                                const demand = Math.max(
                                    0,
                                    Math.min(
                                        100,
                                        demandValue(skill)
                                    )
                                );

                                return (
                                    <div
                                        className="skill-row"
                                        key={
                                            skill.id ||
                                            skill.skillId ||
                                            `${skillName(skill)}-${index}`
                                        }
                                    >
                                        <div className="skill-row-top">
                                            <strong>
                                                {skillName(skill)}
                                            </strong>

                                            <span>
                                                {Math.round(demand)}%
                                            </span>
                                        </div>

                                        <div className="demand-bar">
                                            <div
                                                style={{
                                                    width: `${demand}%`
                                                }}
                                            />
                                        </div>

                                        <div className="skill-meta">
                                            <span>
                                                {numberValue(
                                                    skill.postingCount ??
                                                    skill.posting_count
                                                )}{' '}
                                                postings
                                            </span>

                                            <span>
                                                {numberValue(
                                                    skill.totalOpenings ??
                                                    skill.total_openings
                                                )}{' '}
                                                openings
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>

                <section className="pune-card">
                    <div className="card-heading">
                        <div>
                            <h2>Top Job Roles</h2>
                            <p>
                                Roles driving demand in Pune.
                            </p>
                        </div>
                    </div>

                    {roles.length === 0 ? (
                        <Empty text="No Pune role-demand data available." />
                    ) : (
                        <div className="role-list">
                            {roles.map((role, index) => (
                                <div
                                    className="role-item"
                                    key={
                                        role.id ||
                                        role.roleId ||
                                        `${roleName(role)}-${index}`
                                    }
                                >
                                    <div className="role-rank">
                                        {index + 1}
                                    </div>

                                    <div className="role-content">
                                        <strong>
                                            {roleName(role)}
                                        </strong>

                                        <span>
                                            {numberValue(
                                                role.postingCount ??
                                                role.posting_count
                                            )}{' '}
                                            postings ·{' '}
                                            {numberValue(
                                                role.totalOpenings ??
                                                role.total_openings
                                            )}{' '}
                                            openings
                                        </span>
                                    </div>

                                    <div className="role-demand">
                                        {Math.round(
                                            demandValue(role)
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>

            </div>

            <section className="pune-card emerging-card">

                <div className="card-heading">
                    <div>
                        <h2>Emerging Skill Signals</h2>
                        <p>
                            Skills showing stronger recent
                            market activity.
                        </p>
                    </div>

                    <div className="signal-label">
                        MARKET SIGNAL
                    </div>
                </div>

                {emerging.length === 0 ? (
                    <Empty text="No emerging-skill signal is currently available for Pune." />
                ) : (
                    <div className="emerging-grid">
                        {emerging.map((item, index) => (
                            <div
                                className="emerging-item"
                                key={
                                    item.id ||
                                    item.skillId ||
                                    `${skillName(item)}-${index}`
                                }
                            >
                                <div className="emerging-icon">
                                    ↗
                                </div>

                                <div>
                                    <strong>
                                        {skillName(item)}
                                    </strong>

                                    <span>
                                        Demand signal{' '}
                                        {Math.round(
                                            demandValue(item)
                                        )}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

            </section>

            <section className="pune-recommendation">

                <div className="recommendation-icon">
                    AI
                </div>

                <div>
                    <span>
                        INTELLIGENCE RECOMMENDATION
                    </span>

                    <h2>
                        Align curriculum with Pune market demand
                    </h2>

                    <p>
                        Prioritize practical coverage of the
                        highest-demand skills above, especially
                        where student readiness and curriculum
                        coverage remain below current industry
                        requirements.
                    </p>
                </div>

            </section>

        </div>
    );
}

function SummaryCard({ label, value }) {
    return (
        <div className="pune-summary-card">
            <span>{label}</span>
            <strong>{value}</strong>
        </div>
    );
}

function Empty({ text }) {
    return (
        <div className="pune-empty">
            {text}
        </div>
    );
}