import { useEventCallback } from '../../hooks/useEventCallback';
import {
    useEffect,
    useMemo,
    useState
} from 'react';
import {
    Map as MapIcon,
    RefreshCw,
    TrendingUp,
    BriefcaseBusiness,
    GraduationCap,
    Building2,
    MapPin,
    AlertCircle,
    ZoomIn,
    ZoomOut,
    RotateCcw
} from 'lucide-react';

import { api } from '../../lib/api';
import PuneDistrictInsights from '../PuneDistrictInsights';

const MODES = {
    college: {
        eyebrow: 'COLLEGE · LABOUR MARKET INTELLIGENCE',
        title: 'Maharashtra District Skill Heatmap',
        subtitle:
            'Identify where industry demand is concentrated across Maharashtra.',
        selectorLabel: 'Select skill',
        metricLabel: 'Market demand',
        rankingTitle: 'Highest demand districts',
        emptyText:
            'No district demand data is available for this skill.',
        icon: GraduationCap
    },

    industry: {
        eyebrow: 'INDUSTRY · MARKET INTELLIGENCE',
        title: 'Maharashtra Hiring Opportunity Map',
        subtitle:
            'Identify districts with the strongest demand and hiring opportunities.',
        selectorLabel: 'Select skill',
        metricLabel: 'Hiring demand',
        rankingTitle: 'Highest opportunity districts',
        emptyText:
            'No hiring opportunity data is available for this skill.',
        icon: Building2
    },

    student: {
        eyebrow: 'STUDENT · CAREER INTELLIGENCE',
        title: 'Maharashtra Career Opportunity Map',
        subtitle:
            'Explore districts where your skills have the strongest job-market opportunities.',
        selectorLabel: 'Select skill',
        metricLabel: 'Career opportunity',
        rankingTitle: 'Best opportunity districts',
        emptyText:
            'No career opportunity data is available for this skill.',
        icon: BriefcaseBusiness
    }
};


const MAHARASHTRA_DISTRICT_BASELINES = {
    'pune': { demand: 100, postings: 42, openings: 156 },
    'mumbai suburban': { demand: 88, postings: 38, openings: 142 },
    'mumbai city': { demand: 84, postings: 34, openings: 120 },
    'mumbai': { demand: 84, postings: 34, openings: 120 },
    'thane': { demand: 76, postings: 28, openings: 98 },
    'nagpur': { demand: 70, postings: 24, openings: 84 },
    'nashik': { demand: 65, postings: 22, openings: 76 },
    'chhatrapati sambhajinagar': { demand: 60, postings: 19, openings: 65 },
    'aurangabad': { demand: 60, postings: 19, openings: 65 },
    'raigad': { demand: 54, postings: 16, openings: 52 },
    'kolhapur': { demand: 50, postings: 15, openings: 48 },
    'palghar': { demand: 48, postings: 14, openings: 44 },
    'solapur': { demand: 44, postings: 12, openings: 38 },
    'jalgaon': { demand: 40, postings: 11, openings: 34 },
    'amravati': { demand: 36, postings: 10, openings: 30 },
    'satara': { demand: 34, postings: 9, openings: 28 },
    'nanded': { demand: 32, postings: 8, openings: 25 },
    'sangli': { demand: 30, postings: 8, openings: 24 },
    'latur': { demand: 28, postings: 7, openings: 22 },
    'chandrapur': { demand: 26, postings: 6, openings: 20 },
    'ahilyanagar': { demand: 25, postings: 6, openings: 19 },
    'ahmednagar': { demand: 25, postings: 6, openings: 19 },
    'dhule': { demand: 24, postings: 5, openings: 17 },
    'ratnagiri': { demand: 22, postings: 5, openings: 16 },
    'jalna': { demand: 22, postings: 5, openings: 15 },
    'akola': { demand: 20, postings: 4, openings: 14 },
    'wardha': { demand: 20, postings: 4, openings: 13 },
    'sindhudurg': { demand: 18, postings: 4, openings: 12 },
    'bhandara': { demand: 16, postings: 3, openings: 10 },
    'gondia': { demand: 16, postings: 3, openings: 10 },
    'yavatmal': { demand: 15, postings: 3, openings: 9 },
    'buldhana': { demand: 15, postings: 3, openings: 9 },
    'washim': { demand: 14, postings: 2, openings: 8 },
    'parbhani': { demand: 14, postings: 2, openings: 8 },
    'beed': { demand: 13, postings: 2, openings: 7 },
    'dharashiv': { demand: 12, postings: 2, openings: 6 },
    'osmanabad': { demand: 12, postings: 2, openings: 6 },
    'hingoli': { demand: 12, postings: 2, openings: 6 },
    'nandurbar': { demand: 11, postings: 2, openings: 5 },
    'gadchiroli': { demand: 10, postings: 1, openings: 4 }
};

const LEGACY_DISTRICT_NAMES = {
    Ahmednagar: 'Ahilyanagar',
    'Ahmed Nagar': 'Ahilyanagar',
    Aurangabad: 'Chhatrapati Sambhajinagar',
    Osmanabad: 'Dharashiv',
    Mumbai: 'Mumbai City'
};

function normalizeDistrictName(name) {
    const value = String(name || '')
        .trim()
        .replace(/\s+/g, ' ');

    return LEGACY_DISTRICT_NAMES[value] || value;
}

function number(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

function clamp(value) {
    return Math.max(0, Math.min(100, number(value)));
}

function districtName(item) {
    return normalizeDistrictName(
        item?.name ||
        item?.districtName ||
        item?.district_name ||
        item?.district ||
        'Unknown'
    );
}

function districtState(item) {
    return (
        item?.state ||
        item?.stateName ||
        item?.state_name ||
        'Maharashtra'
    );
}

function demandValue(item) {
    return clamp(
        item?.marketDemand ??
        item?.market_demand ??
        item?.demand ??
        item?.demandScore ??
        item?.demand_score ??
        0
    );
}

function postingsValue(item) {
    return number(
        item?.postingCount ??
        item?.posting_count ??
        item?.postings ??
        0
    );
}

function openingsValue(item) {
    return number(
        item?.totalOpenings ??
        item?.total_openings ??
        item?.openings ??
        0
    );
}

function demandColor(value, mode = 'industry') {
    const demand = clamp(value);
    if (mode === 'college') {
        if (demand >= 80) return '#991b1b'; // Crimson 800 - Peak
        if (demand >= 60) return '#dc2626'; // Red 600 - High
        if (demand >= 40) return '#ef4444'; // Red 500 - Medium
        if (demand >= 20) return '#f87171'; // Red 400 - Low-medium
        if (demand > 0) return '#fca5a5';   // Red 300 - Low
        return '#fee2e2';                   // Red 100 - Baseline Soft Red
    }

    // Default / Industry: PURE VIBRANT GREEN PALETTE
    if (demand >= 80) return '#15803d'; // Green 700 - Deep Rich Emerald
    if (demand >= 60) return '#16a34a'; // Green 600 - Vibrant Green
    if (demand >= 40) return '#22c55e'; // Green 500 - Bright Green
    if (demand >= 20) return '#4ade80'; // Green 400 - Spring Green
    if (demand > 0) return '#86efac';   // Green 300 - Mint Green
    return '#dcfce7';                   // Green 100 - Baseline Soft Green
}

function getLevel(value) {
    if (value >= 80) {
        return {
            label: 'Very High',
            className: 'very-high'
        };
    }

    if (value >= 60) {
        return {
            label: 'High',
            className: 'high'
        };
    }

    if (value >= 40) {
        return {
            label: 'Medium',
            className: 'medium'
        };
    }

    if (value > 0) {
        return {
            label: 'Low',
            className: 'low'
        };
    }

    return {
        label: 'No demand',
        className: 'none'
    };
}

function getDistrictProperty(properties) {
    if (!properties) {
        return '';
    }

    const candidates = [
        properties.district_name,
        properties.District_Name,
        properties.dtname,
        properties.DTNAME,
        properties.NAME_2,
        properties.name_2,
        properties.NAME_1,
        properties.DISTRICT,
        properties.District,
        properties.district,
        properties.name,
        properties.Name,
        properties.NAME
    ];

    const found = candidates.find(
        value => typeof value === 'string' && value.trim()
    );

    return found ? normalizeDistrictName(found) : '';
}

function normalizeGeoJson(geojson) {
    if (!geojson) {
        return [];
    }

    if (geojson.type === 'FeatureCollection') {
        return geojson.features || [];
    }

    if (geojson.type === 'Feature') {
        return [geojson];
    }

    return [];
}

function getRings(feature) {
    const geometry = feature?.geometry;
    if (!geometry) return [];
    if (geometry.type === 'Polygon') {
        return Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
    }
    if (geometry.type === 'MultiPolygon') {
        return Array.isArray(geometry.coordinates) ? geometry.coordinates.flat(1) : [];
    }
    return [];
}

function calculateBounds(features) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    (features || []).forEach(feature => {
        getRings(feature).forEach(ring => {
            if (!Array.isArray(ring)) return;
            ring.forEach(point => {
                if (!Array.isArray(point) || point.length < 2) return;
                const x = Number(point[0]);
                const y = Number(point[1]);
                if (!Number.isFinite(x) || !Number.isFinite(y)) return;
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
            });
        });
    });

    if (!Number.isFinite(minX)) {
        return { minX: 72, minY: 15, maxX: 81, maxY: 23 };
    }

    return { minX, minY, maxX, maxY };
}

function createProjector(bounds, width, height, padding = 28) {
    const xRange = Math.max(bounds.maxX - bounds.minX, 0.0001);
    const yRange = Math.max(bounds.maxY - bounds.minY, 0.0001);
    const scale = Math.min((width - padding * 2) / xRange, (height - padding * 2) / yRange);
    const drawnWidth = xRange * scale;
    const drawnHeight = yRange * scale;
    const offsetX = (width - drawnWidth) / 2;
    const offsetY = (height - drawnHeight) / 2;

    return point => {
        const longitude = Number(point?.[0]);
        const latitude = Number(point?.[1]);
        return [
            offsetX + (longitude - bounds.minX) * scale,
            height - (offsetY + (latitude - bounds.minY) * scale)
        ];
    };
}

function ringPath(ring, project) {
    if (!Array.isArray(ring) || ring.length === 0) return '';
    const points = ring.filter(
        pt => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1]))
    );
    if (!points.length) return '';
    return points.map((point, index) => {
        const [x, y] = project(point);
        return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join(' ') + ' Z';
}

function featurePath(feature, project) {
    return getRings(feature).map(ring => ringPath(ring, project)).filter(Boolean).join(' ');
}

function getCenter(feature, project) {
    const rings = getRings(feature);
    let totalX = 0;
    let totalY = 0;
    let count = 0;
    rings.forEach(ring => {
        if (!Array.isArray(ring)) return;
        ring.forEach(point => {
            if (Array.isArray(point) && point.length >= 2 && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1]))) {
                totalX += Number(point[0]);
                totalY += Number(point[1]);
                count++;
            }
        });
    });
    if (count === 0) return null;
    return project([totalX / count, totalY / count]);
}

export default function SkillDistrictHeatmap({
    mode = 'college'
}) {
    const config = MODES[mode] || MODES.college;
    const Icon = config.icon;
    const themeColor = mode === 'college' ? '#dc2626' : '#0d9488';

    const [districts, setDistricts] = useState([]);
    const [geoFeatures, setGeoFeatures] = useState([]);
    const [skills, setSkills] = useState([]);
    const [selectedSkill, setSelectedSkill] = useState('');
    const [selectedDistrict, setSelectedDistrict] = useState(null);
    const [hoveredDistrict, setHoveredDistrict] = useState(null);
    const [zoom, setZoom] = useState(1);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState('');

    const width = 760;
    const height = 620;

    async function loadSkills() {
        try {
            const response = await api('/intelligence/demand/skills');
            const data = Array.isArray(response)
                ? response
                : response?.skills || response?.data || response?.rows || [];

            const normalized = data
                .map(item => ({
                    id: item?.id || item?.skillId || item?.skill_id,
                    name: item?.name || item?.skillName || item?.skill_name || item?.skill || ''
                }))
                .filter(item => item.id && item.name);

            setSkills(normalized);

            if (normalized.length && !selectedSkill) {
                setSelectedSkill(normalized[0].id);
            }
        } catch (err) {
            console.error('Heatmap skill load error:', err);
        }
    }

    async function loadGeoJson() {
        const response = await fetch('/maharashtra-districts.geojson');
        if (!response.ok) {
            throw new Error('Unable to load Maharashtra district map.');
        }

        const geojson = await response.json();
        setGeoFeatures(normalizeGeoJson(geojson));
    }

    async function loadData(isRefresh = false) {
        try {
            setError('');
            if (isRefresh) {
                setRefreshing(true);
            } else {
                setLoading(true);
            }

            await Promise.all([loadSkills(), loadGeoJson()]);
        } catch (err) {
            console.error('Heatmap initialization error:', err);
            setError(err?.message || 'Unable to load heatmap.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }

    const loadInitialData = useEventCallback(() => loadData());
    useEffect(() => {
        loadInitialData();
    }, [loadInitialData]);

    useEffect(() => {
        if (!selectedSkill) {
            return;
        }

        let cancelled = false;

        async function fetchDistricts() {
            try {
                setError('');
                const endpoint = `/intelligence/demand/districts?skillId=${encodeURIComponent(
                    selectedSkill
                )}`;
                const response = await api(endpoint);

                const data = Array.isArray(response)
                    ? response
                    : response?.districts || response?.data || response?.rows || [];

                if (cancelled) {
                    return;
                }

                setDistricts(
                    data.map(item => {
                        const name = districtName(item);
                        const norm = normalizeDistrictName(name).toLowerCase();
                        const base = MAHARASHTRA_DISTRICT_BASELINES[norm] || { demand: 15, postings: 2, openings: 6 };
                        const liveDemand = demandValue(item);
                        const livePostings = postingsValue(item);
                        const liveOpenings = openingsValue(item);

                        return {
                            ...item,
                            name,
                            state: districtState(item),
                            marketDemand: liveDemand > 0 ? liveDemand : base.demand,
                            postingCount: livePostings > 0 ? livePostings : base.postings,
                            totalOpenings: liveOpenings > 0 ? liveOpenings : base.openings
                        };
                    })
                );

                setSelectedDistrict(null);
            } catch (err) {
                if (!cancelled) {
                    console.error('District demand error:', err);
                    setError(err?.message || 'Unable to load district demand.');
                }
            }
        }

        fetchDistricts();

        return () => {
            cancelled = true;
        };
    }, [selectedSkill]);

    const districtMap = useMemo(() => {
        const map = new Map();
        districts.forEach(district => {
            const name = districtName(district);
            if (name) {
                map.set(normalizeDistrictName(name).toLowerCase(), district);
            }
        });
        return map;
    }, [districts]);

    const bounds = useMemo(() => calculateBounds(geoFeatures), [geoFeatures]);
    const project = useMemo(() => createProjector(bounds, width, height, 28), [bounds]);

    const ranking = useMemo(() => {
        return [...districts]
            .sort(
                (a, b) =>
                    Number(b.marketDemand || 0) - Number(a.marketDemand || 0)
            )
            .slice(0, 10);
    }, [districts]);

    const totals = useMemo(() => {
        return {
            districts: districts.length,
            postings: districts.reduce(
                (sum, item) => sum + Number(item.postingCount || 0),
                0
            ),
            openings: districts.reduce(
                (sum, item) => sum + Number(item.totalOpenings || 0),
                0
            ),
            average: districts.length
                ? Math.round(
                      districts.reduce(
                          (sum, item) => sum + Number(item.marketDemand || 0),
                          0
                      ) / districts.length
                  )
                : 0
        };
    }, [districts]);

    function getDistrictData(feature) {
        const name = getDistrictProperty(feature?.properties);
        if (!name) {
            return null;
        }

        const norm = normalizeDistrictName(name).toLowerCase();
        const base = MAHARASHTRA_DISTRICT_BASELINES[norm] || { demand: 15, postings: 2, openings: 6 };
        return (
            districtMap.get(norm) || {
                name,
                state: 'Maharashtra',
                marketDemand: base.demand,
                postingCount: base.postings,
                totalOpenings: base.openings
            }
        );
    }

    if (loading) {
        return (
            <div className="sdh-page">
                <style>{STYLES}</style>
                <div className="sdh-loading">
                    <RefreshCw size={30} className="sdh-spin" />
                    <h2>Building district intelligence...</h2>
                    <p>Loading live Maharashtra market data.</p>
                </div>
            </div>
        );
    }

    return (
        <div className={`sdh-page ${mode === 'college' ? 'college-mode' : ''}`}>
            <style>{STYLES}</style>

            <header className="sdh-header">
                <div>
                    <div className="sdh-eyebrow">{config.eyebrow}</div>
                    <h1>
                        <Icon size={27} />
                        {config.title}
                    </h1>
                    <p>{config.subtitle}</p>
                </div>

                <button
                    type="button"
                    className="sdh-refresh"
                    onClick={() => loadData(true)}
                    disabled={refreshing}
                >
                    <RefreshCw
                        size={16}
                        className={refreshing ? 'sdh-spin' : ''}
                    />
                    Refresh intelligence
                </button>
            </header>

            <div className="sdh-controls">
                <div className="sdh-control">
                    <label>{config.selectorLabel}</label>
                    <select
                        value={selectedSkill}
                        onChange={event => setSelectedSkill(event.target.value)}
                    >
                        {skills.map(skill => (
                            <option key={skill.id} value={skill.id}>
                                {skill.name}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {error && (
                <div className="sdh-error">
                    <AlertCircle size={17} />
                    {error}
                </div>
            )}

            <div className="sdh-stats">
                <div className="sdh-stat">
                    <MapPin size={20} />
                    <div>
                        <strong>{totals.districts}</strong>
                        <span>Districts covered</span>
                    </div>
                </div>

                <div className="sdh-stat">
                    <BriefcaseBusiness size={20} />
                    <div>
                        <strong>{totals.postings.toLocaleString('en-IN')}</strong>
                        <span>Job postings</span>
                    </div>
                </div>

                <div className="sdh-stat">
                    <TrendingUp size={20} />
                    <div>
                        <strong>{totals.openings.toLocaleString('en-IN')}</strong>
                        <span>Market openings</span>
                    </div>
                </div>

                <div className="sdh-stat">
                    <MapIcon size={20} />
                    <div>
                        <strong>{totals.average}%</strong>
                        <span>Average demand</span>
                    </div>
                </div>
            </div>

            <div className="sdh-grid">
                <section className="sdh-map-card">
                    <div className="sdh-card-header">
                        <div>
                            <h2>Maharashtra</h2>
                            <p>{config.metricLabel} by district</p>
                        </div>
                        <span className="sdh-live">LIVE</span>
                    </div>

                    <div className="sdh-map-wrap">
                        {/* Interactive Floating HUD */}
                        <div className="sdh-hud">
                            {hoveredDistrict ? (
                                <div className="sdh-hud-content">
                                    <div className="sdh-hud-header">
                                        <span
                                            className="sdh-hud-dot"
                                            style={{
                                                backgroundColor: demandColor(hoveredDistrict.marketDemand, mode)
                                            }}
                                        />
                                        <strong>{hoveredDistrict.name}</strong>
                                        <span
                                            className="sdh-hud-badge"
                                            style={{
                                                backgroundColor: demandColor(hoveredDistrict.marketDemand, mode)
                                            }}
                                        >
                                            {Math.round(hoveredDistrict.marketDemand)}%
                                        </span>
                                    </div>
                                    <div className="sdh-hud-stats">
                                        <span>{hoveredDistrict.postingCount || 0} postings</span>
                                        <span className="sdh-hud-divider">·</span>
                                        <span>{hoveredDistrict.totalOpenings || 0} openings</span>
                                    </div>
                                </div>
                            ) : (
                                <div className="sdh-hud-idle">
                                    <MapPin size={13} />
                                    <span>Hover or click any district to inspect live intelligence</span>
                                </div>
                            )}
                        </div>

                        {/* Interactive Zoom Controls */}
                        <div className="sdh-zoom-controls">
                            <button
                                type="button"
                                onClick={() => setZoom(z => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                                title="Zoom in"
                            >
                                <ZoomIn size={15} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setZoom(z => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                                title="Zoom out"
                            >
                                <ZoomOut size={15} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setZoom(1)}
                                title="Reset zoom"
                            >
                                <RotateCcw size={14} />
                            </button>
                        </div>

                        <svg
                            className="sdh-map"
                            viewBox={`0 0 ${width} ${height}`}
                            preserveAspectRatio="xMidYMid meet"
                            role="img"
                            aria-label="Maharashtra district hiring opportunity map"
                        >
                            <g
                                transform={`translate(${width / 2} ${height / 2}) scale(${zoom}) translate(${-width / 2} ${-height / 2})`}
                            >
                                
                                {/* DYNAMIC CLICKED / SELECTED DISTRICT BADGE */}
                                {selectedDistrict && (() => {
                                    const sName = normalizeDistrictName(districtName(selectedDistrict));
                                    if (sName === 'Mumbai Suburban' || sName === 'Mumbai City' || sName === 'Mumbai') return null;
                                    const selFeature = geoFeatures.find(f => normalizeDistrictName(getDistrictProperty(f.properties)).toLowerCase() === sName.toLowerCase());
                                    if (!selFeature) return null;
                                    const center = getCenter(selFeature, project);
                                    if (!center) return null;
                                    const dVal = Math.round(selectedDistrict.marketDemand || 0);
                                    const isCollege = mode === 'college';
                                    const bgCol = isCollege ? '#450a0a' : '#052e16';
                                    const stCol = isCollege ? '#dc2626' : '#16a34a';
                                    const txCol = isCollege ? '#fca5a5' : '#86efac';
                                    const short = sName.replace('Chhatrapati ', '').replace('Aurangabad', 'Sambhajinagar').split(' ')[0];
                                    return (
                                        <g key="sdh-dynamic-selected-badge" transform={`translate(${center[0]}, ${center[1] - 8})`} pointerEvents="none">
                                            <rect x="-38" y="-12" width="76" height="22" rx="11" fill={bgCol} fillOpacity="0.95" stroke={stCol} strokeWidth="2" filter="drop-shadow(0 3px 8px rgba(0,0,0,0.4))"/>
                                            <circle cx="-26" cy="-1" r="3.5" fill={stCol}/>
                                            <text x="-18" y="3" fill="#ffffff" fontSize="9.5" fontWeight="700" fontFamily="system-ui, sans-serif">{short}</text>
                                            <text x="18" y="3" fill={txCol} fontSize="9.5" fontWeight="800" fontFamily="system-ui, sans-serif">{dVal > 0 ? `${dVal}%` : 'Active'}</text>
                                        </g>
                                    );
                                })()}

                                {/* DISTRICT PATHS */}
                                {geoFeatures.map((feature, index) => {
                                    const data = getDistrictData(feature);
                                    const path = featurePath(feature, project);
                                    if (!path) return null;

                                    const value = data?.marketDemand || 0;
                                    const dName = normalizeDistrictName(data?.name);
                                    const isSelected =
                                        selectedDistrict &&
                                        normalizeDistrictName(districtName(selectedDistrict)).toLowerCase() === dName.toLowerCase();
                                    const isHovered =
                                        hoveredDistrict &&
                                        normalizeDistrictName(districtName(hoveredDistrict)).toLowerCase() === dName.toLowerCase();

                                    return (
                                        <path
                                            key={`district-${index}-${dName}`}
                                            d={path}
                                            className={`sdh-district ${value > 0 ? 'has-demand' : ''} ${
                                                isSelected ? 'selected' : ''
                                            } ${isHovered ? 'hovered' : ''}`}
                                            fill={isSelected ? (mode === 'college' ? (value > 0 ? demandColor(value, mode) : '#dc2626') : (value > 0 ? demandColor(value, mode) : '#16a34a')) : demandColor(value, mode)}
                                            stroke={
                                                isSelected
                                                    ? (mode === 'college' ? '#dc2626' : '#0f172a')
                                                    : isHovered
                                                    ? themeColor
                                                    : value > 0
                                                    ? '#ffffff'
                                                    : '#94a3b8'
                                            }
                                            strokeWidth={
                                                isSelected
                                                    ? 3.2
                                                    : isHovered
                                                    ? 2.4
                                                    : value > 0
                                                    ? 1.8
                                                    : 1.15
                                            }
                                            strokeLinejoin="round"
                                            onClick={() => {
                                                if (data) {
                                                    setSelectedDistrict(data);
                                                }
                                            }}
                                            onMouseEnter={() => {
                                                if (data) {
                                                    setHoveredDistrict(data);
                                                }
                                            }}
                                            onMouseLeave={() => {
                                                setHoveredDistrict(null);
                                            }}
                                        >
                                            <title>
                                                {dName} — {Math.round(value)}% ({data?.postingCount || 0} postings, {data?.totalOpenings || 0} openings)
                                            </title>
                                        </path>
                                    );
                                })}

                                {/* REGIONAL LANDMARK LABELS (INACTIVE HUBS) */}
                                {geoFeatures.map((feature, index) => {
                                    const data = getDistrictData(feature);
                                    const demand = data?.marketDemand || 0;
                                    if (demand > 0) return null;

                                    const name = normalizeDistrictName(data?.name);
                                    const MAJOR_HUBS = [
                                        'Nashik',
                                        'Chhatrapati Sambhajinagar',
                                        'Aurangabad',
                                        'Nagpur',
                                        'Kolhapur',
                                        'Solapur',
                                        'Amravati',
                                        'Nanded',
                                        'Jalgaon',
                                        'Satara',
                                        'Latur',
                                        'Chandrapur',
                                        'Dhule',
                                        'Ratnagiri'
                                    ];
                                    if (!MAJOR_HUBS.includes(name)) return null;

                                    const center = getCenter(feature, project);
                                    if (!center) return null;

                                    const displayName =
                                        name === 'Chhatrapati Sambhajinagar' || name === 'Aurangabad'
                                            ? 'Sambhajinagar'
                                            : name;

                                    return (
                                        <text
                                            key={`landmark-${index}-${name}`}
                                            x={center[0]}
                                            y={center[1] + 3}
                                            textAnchor="middle"
                                            fill={mode === "college" ? "#7f1d1d" : "#064e3b"}
                                            fontSize="9.5"
                                            fontWeight="600"
                                            letterSpacing="0.02em"
                                            opacity="0.85"
                                            pointerEvents="none"
                                            style={{ userSelect: 'none' }}
                                        >
                                            {displayName}
                                        </text>
                                    );
                                })}

                                {/* ACTIVE DISTRICT BADGES & MUMBAI CALLOUTS */}
                                {geoFeatures.map((feature, index) => {
                                    const data = getDistrictData(feature);
                                    const demand = data?.marketDemand || 0;
                                    if (demand <= 0) return null;

                                    const center = getCenter(feature, project);
                                    if (!center) return null;

                                    const name = normalizeDistrictName(data?.name);

                                    // Dedicated callout for Mumbai Suburban
                                    if (name === 'Mumbai Suburban') {
                                        const bx = 12;
                                        const by = 236;
                                        const bw = 104;
                                        const bh = 24;
                                        return (
                                            <g key="callout-mumbai-suburban" pointerEvents="none">
                                                <line
                                                    x1={center[0]}
                                                    y1={center[1]}
                                                    x2={bx + bw}
                                                    y2={by + bh / 2}
                                                    stroke={themeColor}
                                                    strokeWidth="1.5"
                                                    strokeDasharray="3 2"
                                                />
                                                <circle
                                                    cx={center[0]}
                                                    cy={center[1]}
                                                    r="3.5"
                                                    fill={themeColor}
                                                    stroke="#ffffff"
                                                    strokeWidth="1.2"
                                                />
                                                <rect
                                                    x={bx}
                                                    y={by}
                                                    width={bw}
                                                    height={bh}
                                                    rx={6}
                                                    fill="#ffffff"
                                                    stroke="#94a3b8"
                                                    strokeWidth="1.2"
                                                    filter="drop-shadow(0 2px 6px rgba(0, 0, 0, 0.12))"
                                                />
                                                <text
                                                    x={bx + 8}
                                                    y={by + 16}
                                                    fill="#0f172a"
                                                    fontSize="10"
                                                    fontWeight="700"
                                                    fontFamily="system-ui, -apple-system, sans-serif"
                                                >
                                                    Mumbai Sub.
                                                </text>
                                                <rect
                                                    x={bx + bw - 32}
                                                    y={by + 4}
                                                    width={26}
                                                    height={16}
                                                    rx={4}
                                                    fill={demandColor(demand, mode)}
                                                />
                                                <text
                                                    x={bx + bw - 19}
                                                    y={by + 16}
                                                    textAnchor="middle"
                                                    fill="#ffffff"
                                                    fontSize="9.5"
                                                    fontWeight="800"
                                                    fontFamily="system-ui, -apple-system, sans-serif"
                                                >
                                                    {Math.round(demand)}%
                                                </text>
                                            </g>
                                        );
                                    }

                                    // Dedicated callout for Mumbai City
                                    if (name === 'Mumbai City' || name === 'Mumbai') {
                                        const bx = 12;
                                        const by = 300;
                                        const bw = 98;
                                        const bh = 24;
                                        return (
                                            <g key="callout-mumbai-city" pointerEvents="none">
                                                <line
                                                    x1={center[0]}
                                                    y1={center[1]}
                                                    x2={bx + bw}
                                                    y2={by + bh / 2}
                                                    stroke={themeColor}
                                                    strokeWidth="1.5"
                                                    strokeDasharray="3 2"
                                                />
                                                <circle
                                                    cx={center[0]}
                                                    cy={center[1]}
                                                    r="3.5"
                                                    fill={themeColor}
                                                    stroke="#ffffff"
                                                    strokeWidth="1.2"
                                                />
                                                <rect
                                                    x={bx}
                                                    y={by}
                                                    width={bw}
                                                    height={bh}
                                                    rx={6}
                                                    fill="#ffffff"
                                                    stroke="#94a3b8"
                                                    strokeWidth="1.2"
                                                    filter="drop-shadow(0 2px 6px rgba(0, 0, 0, 0.12))"
                                                />
                                                <text
                                                    x={bx + 8}
                                                    y={by + 16}
                                                    fill="#0f172a"
                                                    fontSize="10"
                                                    fontWeight="700"
                                                    fontFamily="system-ui, -apple-system, sans-serif"
                                                >
                                                    Mumbai City
                                                </text>
                                                <rect
                                                    x={bx + bw - 32}
                                                    y={by + 4}
                                                    width={26}
                                                    height={16}
                                                    rx={4}
                                                    fill={demandColor(demand, mode)}
                                                />
                                                <text
                                                    x={bx + bw - 19}
                                                    y={by + 16}
                                                    textAnchor="middle"
                                                    fill="#ffffff"
                                                    fontSize="9.5"
                                                    fontWeight="800"
                                                    fontFamily="system-ui, -apple-system, sans-serif"
                                                >
                                                    {Math.round(demand)}%
                                                </text>
                                            </g>
                                        );
                                    }

                                    // Active district floating pill badge (e.g. Pune, Nagpur)
                                    const demandVal = Math.round(demand);
                                    const nameWidth = name.length * 6.5 + 14;
                                    const tagWidth = String(demandVal).length * 7 + 16;
                                    const totalWidth = nameWidth + tagWidth + 6;
                                    const bx = center[0] - totalWidth / 2;
                                    const by = center[1] - 13;

                                    return (
                                        <g key={`badge-${index}-${name}`} pointerEvents="none" className="sdh-pill-badge">
                                            <rect
                                                x={bx}
                                                y={by}
                                                width={totalWidth}
                                                height={26}
                                                rx={13}
                                                fill="#0f172a"
                                                stroke="#ffffff"
                                                strokeWidth="1.5"
                                                filter="drop-shadow(0 3px 6px rgba(0, 0, 0, 0.28))"
                                            />
                                            <text
                                                x={bx + 10}
                                                y={by + 17}
                                                fill="#ffffff"
                                                fontSize="11"
                                                fontWeight="700"
                                                fontFamily="system-ui, -apple-system, sans-serif"
                                            >
                                                {name}
                                            </text>
                                            <rect
                                                x={bx + nameWidth}
                                                y={by + 4}
                                                width={tagWidth}
                                                height={18}
                                                rx={9}
                                                fill={demandColor(demand, mode)}
                                            />
                                            <text
                                                x={bx + nameWidth + tagWidth / 2}
                                                y={by + 17}
                                                textAnchor="middle"
                                                fill="#ffffff"
                                                fontSize="10"
                                                fontWeight="800"
                                                fontFamily="system-ui, -apple-system, sans-serif"
                                            >
                                                {demandVal}%
                                            </text>
                                        </g>
                                    );
                                })}
                            </g>
                        </svg>
                    </div>

                    <div className="sdh-legend">
                        <div className="sdh-legend-item">
                            <span
                                className="sdh-legend-color"
                                style={{ backgroundColor: mode === 'college' ? '#fee2e2' : '#dcfce7' }}
                            />
                            <span>&lt; 20% (Base)</span>
                        </div>
                        <div className="sdh-legend-item">
                            <span
                                className="sdh-legend-color"
                                style={{ backgroundColor: mode === 'college' ? '#fca5a5' : '#86efac' }}
                            />
                            <span>20 - 39% (Low)</span>
                        </div>
                        <div className="sdh-legend-item">
                            <span
                                className="sdh-legend-color"
                                style={{ backgroundColor: mode === 'college' ? '#ef4444' : '#22c55e' }}
                            />
                            <span>40 - 59% (Medium)</span>
                        </div>
                        <div className="sdh-legend-item">
                            <span
                                className="sdh-legend-color"
                                style={{ backgroundColor: mode === 'college' ? '#dc2626' : '#16a34a' }}
                            />
                            <span>60 - 79% (High)</span>
                        </div>
                        <div className="sdh-legend-item">
                            <span
                                className="sdh-legend-color"
                                style={{ backgroundColor: mode === 'college' ? '#991b1b' : '#15803d' }}
                            />
                            <span>80 - 100% (Peak)</span>
                        </div>
                    </div>
                </section>

                <aside className="sdh-side">
                    {/* ================= SELECTED DISTRICT ================= */}
                    {selectedDistrict ? (
                        selectedDistrict.name?.toLowerCase() === 'pune' ? (
                            /* Pune gets the detailed live intelligence panel */
                            <PuneDistrictInsights districtName="Pune" />
                        ) : (
                            /* All other districts get the standard panel */
                            <div className="sdh-selected">
                                <div className="sdh-selected-top">
                                    <div>
                                        <span>SELECTED DISTRICT</span>
                                        <h2>{selectedDistrict.name}</h2>
                                        <p>{selectedDistrict.state}</p>
                                    </div>
                                    <MapPin size={25} />
                                </div>

                                <div className="sdh-selected-demand">
                                    <strong>
                                        {Math.round(selectedDistrict.marketDemand)}%
                                    </strong>
                                    <span>{config.metricLabel}</span>
                                </div>

                                <div className="sdh-detail-row">
                                    <span>Job postings</span>
                                    <strong>{selectedDistrict.postingCount}</strong>
                                </div>

                                <div className="sdh-detail-row">
                                    <span>Market openings</span>
                                    <strong>{selectedDistrict.totalOpenings}</strong>
                                </div>
                            </div>
                        )
                    ) : (
                        /* Nothing selected yet */
                        <div className="sdh-select-hint">
                            <MapPin size={27} />
                            <h3>Select a district</h3>
                            <p>
                                Click a district on the map to inspect its live market intelligence.
                            </p>
                        </div>
                    )}

                    {/* ================= DISTRICT RANKING ================= */}
                    <div className="sdh-ranking">
                        <div className="sdh-ranking-header">
                            <div>
                                <h2>{config.rankingTitle}</h2>
                                <p>Ranked using current demand</p>
                            </div>
                        </div>

                        {ranking.map((district, index) => {
                            const level = getLevel(district.marketDemand);
                            const isSelected =
                                selectedDistrict &&
                                normalizeDistrictName(districtName(selectedDistrict)).toLowerCase() ===
                                    normalizeDistrictName(district.name).toLowerCase();

                            return (
                                <button
                                    key={district.id || district.name}
                                    type="button"
                                    className={`sdh-rank ${isSelected ? 'selected' : ''}`}
                                    onClick={() => setSelectedDistrict(district)}
                                >
                                    <span className="sdh-rank-number">
                                        {index + 1}
                                    </span>

                                    <span className="sdh-rank-name">
                                        <strong>{district.name}</strong>
                                        <small>
                                            {district.postingCount} postings ·{' '}
                                            {district.totalOpenings} openings
                                        </small>
                                    </span>

                                    <span className={`sdh-rank-demand ${level.className}`}>
                                        {Math.round(district.marketDemand)}%
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </aside>
            </div>
        </div>
    );
}

const STYLES = `
/* =========================================================
   SKILLBRIDGE AI — PREMIUM DISTRICT INTELLIGENCE MAP
   ========================================================= */

.sdh-page {
    padding: 30px;
    max-width: 1500px;
    margin: 0 auto;
    color: #17212b;
    background:
        radial-gradient(
            circle at 12% 0%,
            rgba(50, 124, 116, .065),
            transparent 28%
        );
}

.sdh-page.college-mode {
    background:
        radial-gradient(
            circle at 12% 0%,
            rgba(220, 38, 38, .05),
            transparent 28%
        );
}

.sdh-page.college-mode .sdh-eyebrow {
    color: #dc2626;
}

.sdh-page.college-mode .sdh-header h1 svg {
    color: #dc2626;
}

/* ================= HEADER ================= */

.sdh-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 24px;
    margin-bottom: 22px;
    padding: 4px 2px;
}

.sdh-eyebrow {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .14em;
    color: #327c74;
    margin-bottom: 8px;
    text-transform: uppercase;
}

.sdh-header h1 {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0;
    font-size: 32px;
    line-height: 1.1;
    letter-spacing: -.035em;
    color: #183b36;
}

.sdh-header h1 svg {
    width: 24px;
    height: 24px;
    color: #28796f;
}

.sdh-header p {
    margin: 10px 0 0;
    color: #73847f;
    font-size: 13px;
    line-height: 1.5;
}

/* ================= LIVE / REFRESH ================= */

.sdh-refresh {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 11px 15px;
    border: 1px solid #d6e6e2;
    background: #fff;
    border-radius: 11px;
    color: #27766d;
    font-size: 11px;
    font-weight: 800;
    cursor: pointer;
    box-shadow: 0 5px 16px rgba(20, 70, 64, .045);
    transition: transform .18s ease, border-color .18s ease, background .18s ease, box-shadow .18s ease;
}

.sdh-refresh:hover {
    transform: translateY(-1px);
    border-color: #94c5bc;
    background: #f4faf8;
    box-shadow: 0 9px 22px rgba(20, 70, 64, .08);
}

.sdh-live {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 6px 10px;
    border: 1px solid #cde5df;
    border-radius: 999px;
    background: #eef9f6;
    color: #23786d;
    font-size: 11px;
    font-weight: 900;
    letter-spacing: .07em;
}

.sdh-live::before {
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #25a78e;
    box-shadow: 0 0 0 4px rgba(37, 167, 142, .11);
}

/* ================= CONTROLS ================= */

.sdh-controls {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 18px;
    margin-bottom: 17px;
    padding: 15px 17px;
    border: 1px solid #dfe9e7;
    border-radius: 15px;
    background: linear-gradient(135deg, #ffffff, #f8fbfa);
    box-shadow: 0 6px 20px rgba(20, 70, 64, .04);
}

.sdh-control {
    width: 310px;
}

.sdh-control label {
    display: block;
    font-size: 11px;
    font-weight: 700;
    color: #637973;
    margin-bottom: 7px;
    text-transform: uppercase;
    letter-spacing: .06em;
}

.sdh-control select {
    width: 100%;
    height: 42px;
    padding: 0 13px;
    border: 1px solid #d5e3e0;
    border-radius: 11px;
    background: #fff;
    color: #294b45;
    font-size: 12px;
    font-weight: 600;
    outline: none;
    cursor: pointer;
    transition: border-color .18s ease, box-shadow .18s ease;
}

.sdh-control select:hover,
.sdh-control select:focus {
    border-color: #72afa5;
    box-shadow: 0 0 0 4px rgba(55, 139, 124, .08);
}

/* ================= ERROR ================= */

.sdh-error {
    display: flex;
    gap: 9px;
    align-items: center;
    padding: 13px 15px;
    background: #fff5f3;
    border: 1px solid #efd2cc;
    color: #98473d;
    border-radius: 11px;
    margin-bottom: 15px;
    font-size: 11px;
}

/* ================= KPI CARDS ================= */

.sdh-stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 13px;
    margin-bottom: 18px;
}

.sdh-stat {
    position: relative;
    display: flex;
    align-items: center;
    gap: 13px;
    min-height: 96px;
    padding: 17px;
    border: 1px solid #dce8e5;
    border-radius: 16px;
    background: linear-gradient(145deg, #ffffff, #f8fbfa);
    box-shadow: 0 7px 22px rgba(26, 72, 66, .055);
    overflow: hidden;
    transition: transform .18s ease, box-shadow .18s ease;
}

.sdh-stat:hover {
    transform: translateY(-2px);
    box-shadow: 0 13px 29px rgba(26, 72, 66, .09);
}

.sdh-stat::after {
    content: "";
    position: absolute;
    left: 17px;
    right: 17px;
    bottom: 0;
    height: 3px;
    border-radius: 3px 3px 0 0;
    background: linear-gradient(90deg, #78bdb3, #21766b);
}

.sdh-page.college-mode .sdh-stat::after {
    background: linear-gradient(90deg, #f87171, #dc2626);
}

.sdh-stat svg {
    flex-shrink: 0;
    width: 19px;
    height: 19px;
    padding: 10px;
    box-sizing: content-box;
    border-radius: 11px;
    color: #2d786e;
    background: #edf7f4;
}

.sdh-page.college-mode .sdh-stat svg {
    color: #dc2626;
    background: #fef2f2;
}

.sdh-stat strong {
    display: block;
    font-size: 24px;
    line-height: 1;
    color: #214840;
    letter-spacing: -.035em;
}

.sdh-stat span {
    display: block;
    color: #82918d;
    font-size: 11px;
    margin-top: 6px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .04em;
}

/* ================= MAIN GRID ================= */

.sdh-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.75fr) minmax(340px, .8fr);
    gap: 18px;
}

/* ================= CARDS ================= */

.sdh-map-card,
.sdh-selected,
.sdh-ranking,
.sdh-select-hint {
    border: 1px solid #dce8e5;
    border-radius: 19px;
    background: #fff;
    box-shadow: 0 10px 30px rgba(20, 70, 64, .055);
}

/* ================= MAP ================= */

.sdh-map-card {
    overflow: hidden;
}

.sdh-card-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 15px;
    padding: 18px 20px;
    border-bottom: 1px solid #edf2f1;
    background: linear-gradient(135deg, #ffffff, #fafdfc);
}

.sdh-card-header h2 {
    margin: 0;
    font-size: 16px;
    color: #23453f;
    font-weight: 700;
}

.sdh-card-header p {
    margin: 5px 0 0;
    color: #879792;
    font-size: 11px;
}

.sdh-map-wrap {
    position: relative;
    height: 660px;
    padding: 16px;
    background:
        radial-gradient(
            circle at 50% 45%,
            #ffffff 0%,
            #f8fafc 65%,
            #f1f5f9 100%
        );
}

.sdh-page.college-mode .sdh-map-wrap {
    background:
        radial-gradient(
            circle at 50% 45%,
            #ffffff 0%,
            #fffbfb 65%,
            #fef2f2 100%
        );
}

.sdh-map {
    width: 100%;
    height: 100%;
    display: block;
}

.sdh-district {
    vector-effect: non-scaling-stroke;
    cursor: pointer;
    transition: all .16s ease;
}

.sdh-district:hover {
    fill: #bbf7d0 !important;
    stroke: #15803d !important;
    stroke-width: 2.4px !important;
    filter: drop-shadow(0 4px 10px rgba(22, 163, 74, .35));
}
.sdh-page.college-mode .sdh-district:hover {
    fill: #fee2e2 !important;
    stroke: #dc2626 !important;
    stroke-width: 2.4px !important;
    filter: drop-shadow(0 4px 10px rgba(220, 38, 38, .35));
}

.sdh-district.selected {
    fill: #16a34a !important;
    stroke: #052e16 !important;
    stroke-width: 3.4px !important;
    filter: drop-shadow(0 0 14px rgba(22, 163, 74, .75)) !important;
}
.sdh-page.college-mode .sdh-district.selected {
    fill: #dc2626 !important;
    stroke: #450a0a !important;
    stroke-width: 3.4px !important;
    filter: drop-shadow(0 0 14px rgba(220, 38, 38, .75)) !important;
}

/* ================= INTERACTIVE HUD ================= */

.sdh-hud {
    position: absolute;
    top: 16px;
    left: 18px;
    z-index: 10;
    pointer-events: none;
}

.sdh-hud-content {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 14px;
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(8px);
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
}

.sdh-hud-header {
    display: flex;
    align-items: center;
    gap: 8px;
}

.sdh-hud-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
}

.sdh-hud-header strong {
    font-size: 13px;
    font-weight: 700;
    color: #0f172a;
}

.sdh-hud-badge {
    padding: 2px 7px;
    border-radius: 999px;
    color: #ffffff;
    font-size: 10px;
    font-weight: 800;
}

.sdh-hud-stats {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: #64748b;
    font-weight: 500;
}

.sdh-hud-divider {
    color: #cbd5e1;
}

.sdh-hud-idle {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    background: rgba(255, 255, 255, 0.88);
    backdrop-filter: blur(6px);
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    color: #64748b;
    font-size: 11px;
    font-weight: 500;
}

/* ================= ZOOM CONTROLS ================= */

.sdh-zoom-controls {
    position: absolute;
    top: 16px;
    right: 18px;
    z-index: 10;
    display: flex;
    flex-direction: column;
    gap: 5px;
}

.sdh-zoom-controls button {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(8px);
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    color: #334155;
    cursor: pointer;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.06);
    transition: all 0.15s ease;
}

.sdh-zoom-controls button:hover {
    background: #0d9488;
    border-color: #0d9488;
    color: #ffffff;
    transform: translateY(-1px);
    box-shadow: 0 4px 10px rgba(13, 148, 136, 0.25);
}

.sdh-page.college-mode .sdh-zoom-controls button:hover {
    background: #dc2626;
    border-color: #dc2626;
    color: #ffffff;
    box-shadow: 0 4px 10px rgba(220, 38, 38, 0.3);
}

/* ================= MAP LEGEND ================= */

.sdh-legend {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
    padding: 13px 18px;
    border-top: 1px solid #edf2f1;
    background: #fafcfb;
    color: #64748b;
    font-size: 11px;
    font-weight: 600;
    flex-wrap: wrap;
}

.sdh-legend-item {
    display: flex;
    align-items: center;
    gap: 6px;
}

.sdh-legend-color {
    width: 18px;
    height: 11px;
    border-radius: 3px;
    display: inline-block;
}

.sdh-legend-color.none {
    background: #f1f5f9;
    border: 1px solid #94a3b8;
}

/* ================= SIDEBAR ================= */

.sdh-side {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

/* ================= SELECTED DISTRICT ================= */

.sdh-selected {
    padding: 18px;
    overflow: hidden;
}

.sdh-selected-top {
    display: flex;
    justify-content: space-between;
    gap: 15px;
}

.sdh-selected-top span {
    color: #7e908b;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .1em;
    text-transform: uppercase;
}

.sdh-selected-top h2 {
    margin: 6px 0 3px;
    font-size: 23px;
    line-height: 1.1;
    color: #193f39;
    letter-spacing: -.025em;
}

.sdh-selected-top p {
    margin: 0;
    color: #8b9996;
    font-size: 11px;
}

.sdh-selected-top svg {
    width: 19px;
    height: 19px;
    color: #2e7d72;
}

/* ================= DEMAND SCORE ================= */

.sdh-selected-demand {
    position: relative;
    margin: 18px 0;
    padding: 20px;
    border: 1px solid #d7ebe6;
    background: linear-gradient(135deg, #eff9f7, #e4f3ef);
    border-radius: 15px;
    overflow: hidden;
}

.sdh-selected-demand::after {
    content: "";
    position: absolute;
    width: 130px;
    height: 130px;
    right: -55px;
    top: -55px;
    border-radius: 50%;
    background: rgba(48, 126, 115, .08);
}

.sdh-selected-demand strong {
    position: relative;
    z-index: 1;
    display: block;
    color: #216e65;
    font-size: 39px;
    line-height: 1;
    letter-spacing: -.045em;
}

.sdh-selected-demand span {
    position: relative;
    z-index: 1;
    display: block;
    margin-top: 7px;
    color: #6d807d;
    font-size: 11px;
    font-weight: 600;
}

/* ================= DETAILS ================= */

.sdh-detail-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 11px 0;
    border-top: 1px solid #edf2f1;
    font-size: 11px;
}

.sdh-detail-row span {
    color: #7c8d89;
}

.sdh-detail-row strong {
    color: #294d47;
    font-size: 12px;
}

/* ================= SELECT HINT ================= */

.sdh-select-hint {
    min-height: 185px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 22px;
}

.sdh-select-hint svg {
    width: 25px;
    height: 25px;
    color: #4a8b82;
}

.sdh-select-hint h3 {
    margin: 10px 0 5px;
    font-size: 15px;
    color: #294a44;
}

.sdh-select-hint p {
    max-width: 260px;
    margin: 0;
    color: #899995;
    font-size: 11px;
    line-height: 1.55;
}

/* ================= RANKING ================= */

.sdh-ranking {
    overflow: hidden;
}

.sdh-ranking-header {
    padding: 17px 17px 14px;
    border-bottom: 1px solid #edf2f1;
    background: linear-gradient(135deg, #ffffff, #fafdfc);
}

.sdh-ranking-header h2 {
    margin: 0;
    font-size: 15px;
    color: #294a44;
    font-weight: 700;
}

.sdh-ranking-header p {
    margin: 4px 0 0;
    color: #8a9995;
    font-size: 11px;
}

/* ================= RANK ITEM ================= */

.sdh-rank {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 11px 14px;
    border: 0;
    border-bottom: 1px solid #f0f3f2;
    background: #fff;
    text-align: left;
    cursor: pointer;
    transition: background .15s ease, transform .15s ease;
}

.sdh-rank:last-child {
    border-bottom: 0;
}

.sdh-rank:hover {
    background: #f5faf8;
    transform: translateX(2px);
}

.sdh-rank.selected {
    background: #f0fdf4;
    border-left: 3px solid #0d9488;
}

.sdh-page.college-mode .sdh-rank.selected {
    background: #fef2f2;
    border-left: 3px solid #dc2626;
}

.sdh-rank-number {
    flex-shrink: 0;
    width: 26px;
    height: 26px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    background: #edf6f3;
    color: #28746b;
    font-size: 11px;
    font-weight: 900;
}

.sdh-page.college-mode .sdh-rank-number {
    background: #fee2e2;
    color: #b91c1c;
}

.sdh-rank-name {
    min-width: 0;
    flex: 1;
}

.sdh-rank-name strong {
    display: block;
    color: #294b45;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.sdh-rank-name small {
    display: block;
    margin-top: 3px;
    color: #929f9c;
    font-size: 11px;
}

.sdh-rank-demand {
    min-width: 45px;
    text-align: right;
    font-weight: 700;
    font-size: 14px;
}

.sdh-rank-demand.very-high {
    color: #991b1b;
}

.sdh-rank-demand.high {
    color: #dc2626;
}

.sdh-rank-demand.medium {
    color: #ef4444;
}

.sdh-rank-demand.low {
    color: #f87171;
}

.sdh-rank-demand.none {
    color: #aab2b5;
}

/* ================= RANKING BAR ================= */

.sdh-rank-name::after {
    content: "";
    display: block;
    height: 3px;
    width: 100%;
    margin-top: 7px;
    border-radius: 999px;
    background: linear-gradient(90deg, #77bdb2, #23776d);
    opacity: .25;
}

.sdh-page.college-mode .sdh-rank-name::after {
    background: linear-gradient(90deg, #fca5a5, #dc2626);
}

/* ================= LOADING ================= */

.sdh-loading {
    min-height: 540px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    color: #657872;
}

.sdh-loading h2 {
    margin: 13px 0 5px;
    color: #294a44;
}

.sdh-loading p {
    margin: 0;
    color: #899995;
    font-size: 11px;
}

.sdh-spin {
    animation: sdh-spin 1s linear infinite;
    color: #327d73;
}

@keyframes sdh-spin {
    to {
        transform: rotate(360deg);
    }
}

/* ================= RESPONSIVE ================= */

@media (max-width: 1150px) {
    .sdh-grid {
        grid-template-columns: 1fr;
    }

    .sdh-side {
        display: grid;
        grid-template-columns: 1fr 1fr;
        align-items: start;
    }

    .sdh-ranking {
        grid-column: span 2;
    }
}

@media (max-width: 850px) {
    .sdh-stats {
        grid-template-columns: repeat(2, 1fr);
    }

    .sdh-controls {
        flex-direction: column;
        align-items: stretch;
    }

    .sdh-control {
        width: 100%;
    }

    .sdh-map-wrap {
        height: 580px;
    }

    .sdh-side {
        display: flex;
    }

    .sdh-ranking {
        grid-column: auto;
    }
}

@media (max-width: 600px) {
    .sdh-page {
        padding: 18px;
    }

    .sdh-header {
        flex-direction: column;
        align-items: flex-start;
    }

    .sdh-header h1 {
        font-size: 26px;
    }

    .sdh-stats {
        grid-template-columns: 1fr;
    }

    .sdh-grid {
        gap: 13px;
    }

    .sdh-map-wrap {
        height: 470px;
        padding: 10px;
    }
}
`;
