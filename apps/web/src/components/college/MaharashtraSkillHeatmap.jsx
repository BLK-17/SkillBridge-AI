import {
    useEffect,
    useMemo,
    useState
} from 'react';

import {
    Activity,
    BarChart3,
    Building2,
    BriefcaseBusiness,
    ChevronDown,
    Crosshair,
    Database,
    Lightbulb,
    Map as MapIcon,
    MapPin,
    RefreshCw,
    Target,
    Users,
    ZoomIn,
    ZoomOut
} from 'lucide-react';

import { api } from '../../lib/api';

import './maharashtra-heatmap.css';

const GEOJSON_URL =
    '/maharashtra-districts.geojson';

const MAP_WIDTH = 760;
const MAP_HEIGHT = 620;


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

    return (
        LEGACY_DISTRICT_NAMES[value] ||
        value
    );
}

function getDistrictName(feature) {
    const properties =
        feature?.properties || {};

    /*
     * Different Maharashtra GeoJSON files use
     * different district property names.
     */
    const preferredKeys = [
        'NAME_2',
        'name_2',
        'NAME2',
        'Name_2',
        'DISTRICT',
        'District',
        'district',
        'DIST_NAME',
        'dist_name',
        'DISTRICT_NAME',
        'district_name',
        'dtname',
        'DTNAME',
        'districtName',
        'District_Name',
        'name',
        'Name',
        'NAME'
    ];

    for (const key of preferredKeys) {
        const value =
            properties[key];

        if (
            value !== undefined &&
            value !== null &&
            String(value).trim()
        ) {
            return normalizeDistrictName(
                String(value)
            );
        }
    }

    /*
     * Final defensive fallback:
     * look for any property whose key
     * contains district / dist / dtname.
     */
    const dynamicKey =
        Object.keys(properties).find(
            key => {
                const lower =
                    key.toLowerCase();

                return (
                    lower.includes('district') ||
                    lower.includes('dist') ||
                    lower === 'dtname'
                );
            }
        );

    if (dynamicKey) {
        return normalizeDistrictName(
            properties[dynamicKey]
        );
    }

    return 'Unknown District';
}

function isCoordinate(point) {
    return (
        Array.isArray(point) &&
        point.length >= 2 &&
        Number.isFinite(
            Number(point[0])
        ) &&
        Number.isFinite(
            Number(point[1])
        )
    );
}

function getRings(feature) {
    const geometry =
        feature?.geometry;

    if (!geometry) {
        return [];
    }

    if (
        geometry.type ===
        'Polygon'
    ) {
        return Array.isArray(
            geometry.coordinates
        )
            ? geometry.coordinates
            : [];
    }

    if (
        geometry.type ===
        'MultiPolygon'
    ) {
        return Array.isArray(
            geometry.coordinates
        )
            ? geometry.coordinates.flat()
            : [];
    }

    return [];
}

function calculateBounds(features) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    features.forEach(feature => {
        getRings(feature).forEach(
            ring => {
                if (
                    !Array.isArray(
                        ring
                    )
                ) {
                    return;
                }

                ring.forEach(point => {
                    if (
                        !isCoordinate(
                            point
                        )
                    ) {
                        return;
                    }

                    const x =
                        Number(point[0]);

                    const y =
                        Number(point[1]);

                    minX = Math.min(
                        minX,
                        x
                    );

                    minY = Math.min(
                        minY,
                        y
                    );

                    maxX = Math.max(
                        maxX,
                        x
                    );

                    maxY = Math.max(
                        maxY,
                        y
                    );
                });
            }
        );
    });

    if (
        !Number.isFinite(
            minX
        )
    ) {
        return {
            minX: 72,
            minY: 15,
            maxX: 81,
            maxY: 23
        };
    }

    return {
        minX,
        minY,
        maxX,
        maxY
    };
}

function createProjector(
    bounds,
    width,
    height,
    padding = 30
) {
    const xRange =
        Math.max(
            bounds.maxX -
                bounds.minX,
            0.0001
        );

    const yRange =
        Math.max(
            bounds.maxY -
                bounds.minY,
            0.0001
        );

    const scaleX =
        (width -
            padding * 2) /
        xRange;

    const scaleY =
        (height -
            padding * 2) /
        yRange;

    const scale =
        Math.min(
            scaleX,
            scaleY
        );

    const drawnWidth =
        xRange * scale;

    const drawnHeight =
        yRange * scale;

    const offsetX =
        (width -
            drawnWidth) /
        2;

    const offsetY =
        (height -
            drawnHeight) /
        2;

    return point => {
        const longitude =
            Number(point?.[0]);

        const latitude =
            Number(point?.[1]);

        return [
            offsetX +
                (longitude -
                    bounds.minX) *
                    scale,

            height -
                (
                    offsetY +
                    (latitude -
                        bounds.minY) *
                        scale
                )
        ];
    };
}

function ringPath(
    ring,
    project
) {
    if (
        !Array.isArray(ring) ||
        ring.length === 0
    ) {
        return '';
    }

    const points =
        ring.filter(
            isCoordinate
        );

    if (!points.length) {
        return '';
    }

    return (
        points
            .map(
                (
                    point,
                    index
                ) => {
                    const [
                        x,
                        y
                    ] =
                        project(
                            point
                        );

                    return `${
                        index ===
                        0
                            ? 'M'
                            : 'L'
                    } ${x.toFixed(
                        2
                    )} ${y.toFixed(
                        2
                    )}`;
                }
            )
            .join(' ') +
        ' Z'
    );
}

function featurePath(
    feature,
    project
) {
    return getRings(feature)
        .map(ring =>
            ringPath(
                ring,
                project
            )
        )
        .filter(Boolean)
        .join(' ');
}

function getCenter(
    feature,
    project
) {
    const points =
        getRings(feature)
            .flat()
            .filter(
                isCoordinate
            );

    if (!points.length) {
        return null;
    }

    let x = 0;
    let y = 0;

    points.forEach(point => {
        const [
            px,
            py
        ] =
            project(point);

        x += px;
        y += py;
    });

    return [
        x / points.length,
        y / points.length
    ];
}

function clamp(
    value,
    min,
    max
) {
    return Math.min(
        Math.max(
            Number(value) || 0,
            min
        ),
        max
    );
}

function demandColor(
    value,
    isIndustry = false
) {
    const demand =
        clamp(
            value,
            0,
            100
        );

    if (isIndustry) {
        if (demand >= 80) return '#15803d';
        if (demand >= 60) return '#16a34a';
        if (demand >= 40) return '#22c55e';
        if (demand >= 20) return '#4ade80';
        if (demand > 0) return '#86efac';
        return '#f1f5f9';
    }

    if (demand >= 80)
        return '#991b1b';

    if (demand >= 60)
        return '#dc2626';

    if (demand >= 40)
        return '#ef4444';

    if (demand >= 20)
        return '#f87171';

    if (demand > 0)
        return '#fca5a5';

    return '#f1f5f9';
}

function normalizeResponse(
    response
) {
    if (
        Array.isArray(
            response
        )
    ) {
        return response;
    }

    if (
        Array.isArray(
            response?.data
        )
    ) {
        return response.data;
    }

    if (
        Array.isArray(
            response?.rows
        )
    ) {
        return response.rows;
    }

    return [];
}

function numberValue(
    value
) {
    const number =
        Number(value);

    return Number.isFinite(
        number
    )
        ? number
        : 0;
}

function formatNumber(
    value
) {
    return numberValue(
        value
    ).toLocaleString(
        'en-IN'
    );
}

function getSkillId(item) {
    return (
        item?.skillId ??
        item?.skill_id ??
        item?.id ??
        item?.skill?.id ??
        null
    );
}

function getSkillName(item) {
    return (
        item?.skillName ||
        item?.skill_name ||
        item?.name ||
        item?.skill?.name ||
        'Unknown Skill'
    );
}

function getSkillDemand(item) {
    return numberValue(
        item?.marketDemand ??
        item?.market_demand ??
        item?.demandScore ??
        item?.demand_score ??
        item?.score
    );
}

function getSkillPostings(item) {
    return numberValue(
        item?.postingCount ??
        item?.posting_count ??
        item?.jobPostingCount
    );
}

function getSkillOpenings(item) {
    return numberValue(
        item?.totalOpenings ??
        item?.total_openings ??
        item?.openings
    );
}

function getDistrictDemand(
    item
) {
    return numberValue(
        item?.marketDemand ??
        item?.market_demand ??
        item?.demandScore ??
        item?.demand_score ??
        item?.score
    );
}

function getDistrictPostings(
    item
) {
    return numberValue(
        item?.postingCount ??
        item?.posting_count ??
        item?.jobPostingCount
    );
}

function getDistrictOpenings(
    item
) {
    return numberValue(
        item?.totalOpenings ??
        item?.total_openings ??
        item?.openings
    );
}

export default function MaharashtraSkillHeatmap({ mode = 'college' }) {
    const isIndustry = mode === 'industry';
    const [
        geojson,
        setGeojson
    ] = useState(null);

    const [
        skills,
        setSkills
    ] = useState([]);

    const [
        selectedSkill,
        setSelectedSkill
    ] = useState('');

    const [
        districts,
        setDistricts
    ] = useState([]);

    const [
        selectedDistrict,
        setSelectedDistrict
    ] = useState(null);

    const [
        hoveredDistrict,
        setHoveredDistrict
    ] = useState(null);

    const [
        loadingMap,
        setLoadingMap
    ] = useState(true);

    const [
        loadingData,
        setLoadingData
    ] = useState(true);

    const [
        refreshing,
        setRefreshing
    ] = useState(false);

    const [
        error,
        setError
    ] = useState('');

    const [
        lastUpdated,
        setLastUpdated
    ] = useState(
        new Date()
    );

    const [
        viewMode,
        setViewMode
    ] = useState('map');

    const [
        zoom,
        setZoom
    ] = useState(1);

    /*
     * -----------------------------------------
     * GEOJSON
     * -----------------------------------------
     */

    useEffect(() => {
        let cancelled =
            false;

        async function loadMap() {
            try {
                setLoadingMap(
                    true
                );

                const response =
                    await fetch(
                        GEOJSON_URL
                    );

                if (!response.ok) {
                    throw new Error(
                        `Map loading failed (${response.status})`
                    );
                }

                const data =
                    await response.json();

                if (
                    !cancelled
                ) {
                    setGeojson(
                        data
                    );
                }
            } catch (err) {
                console.error(
                    'Heatmap GeoJSON error:',
                    err
                );

                if (
                    !cancelled
                ) {
                    setError(
                        err?.message ||
                        'Unable to load Maharashtra district map.'
                    );
                }
            } finally {
                if (
                    !cancelled
                ) {
                    setLoadingMap(
                        false
                    );
                }
            }
        }

        loadMap();

        return () => {
            cancelled = true;
        };
    }, []);

    /*
     * -----------------------------------------
     * SKILL DEMAND
     * -----------------------------------------
     */

    async function loadSkills(
        silent = false
    ) {
        try {
            if (!silent) {
                setLoadingData(
                    true
                );
            }

            const response =
                await api(
                    '/intelligence/demand/skills'
                );

            const rows =
                normalizeResponse(
                    response
                );

            const normalized =
                rows
                    .map(item => ({
                        id:
                            getSkillId(
                                item
                            ),

                        name:
                            getSkillName(
                                item
                            ),

                        marketDemand:
                            getSkillDemand(
                                item
                            ),

                        postingCount:
                            getSkillPostings(
                                item
                            ),

                        totalOpenings:
                            getSkillOpenings(
                                item
                            )
                    }))
                    .filter(
                        item =>
                            item.name !==
                            'Unknown Skill'
                    )
                    .sort(
                        (a, b) =>
                            b.marketDemand -
                            a.marketDemand
                    );

            setSkills(
                normalized
            );

            /*
             * Default to the highest-demand
             * actual skill from PostgreSQL.
             */
            if (
                !selectedSkill &&
                normalized.length
            ) {
                setSelectedSkill(
                    String(
                        normalized[0].id ||
                        normalized[0].name
                    )
                );
            }

            return normalized;
        } catch (err) {
            console.error(
                'Skill demand error:',
                err
            );

            throw err;
        }
    }

    /*
     * -----------------------------------------
     * DISTRICT DEMAND
     * -----------------------------------------
     */

    async function loadDistricts(
        skill = selectedSkill
    ) {
        const query =
            skill
                ? `?skillId=${encodeURIComponent(
                    skill
                )}`
                : '';

        const response =
            await api(
                `/intelligence/demand/districts${query}`
            );

        const rows =
            normalizeResponse(
                response
            );

        const normalized =
            rows
                .map(item => ({
                    id:
                        item?.districtId ||
                        item?.district_id ||
                        item?.id ||
                        null,

                    name:
                        normalizeDistrictName(
                            item?.districtName ||
                            item?.district_name ||
                            item?.name ||
                            item?.district ||
                            ''
                        ),

                    state:
                        item?.state ||
                        'Maharashtra',

                    marketDemand:
                        getDistrictDemand(
                            item
                        ),

                    postingCount:
                        getDistrictPostings(
                            item
                        ),

                    totalOpenings:
                        getDistrictOpenings(
                            item
                        )
                }))
                .filter(
                    item =>
                        item.name
                );

        setDistricts(
            normalized
        );

        return normalized;
    }

    /*
     * -----------------------------------------
     * INITIAL DATA
     * -----------------------------------------
     */

    useEffect(() => {
        let cancelled =
            false;

        async function loadInitial() {
            try {
                setLoadingData(
                    true
                );
                setError('');

                const response =
                    await api(
                        '/intelligence/demand/skills'
                    );

                const rows =
                    normalizeResponse(
                        response
                    );

                const normalized =
                    rows
                        .map(item => ({
                            id:
                                getSkillId(
                                    item
                                ),

                            name:
                                getSkillName(
                                    item
                                ),

                            marketDemand:
                                getSkillDemand(
                                    item
                                ),

                            postingCount:
                                getSkillPostings(
                                    item
                                ),

                            totalOpenings:
                                getSkillOpenings(
                                    item
                                )
                        }))
                        .filter(
                            item =>
                                item.name !==
                                'Unknown Skill'
                        )
                        .sort(
                            (a, b) =>
                                b.marketDemand -
                                a.marketDemand
                        );

                if (
                    cancelled
                ) {
                    return;
                }

                setSkills(
                    normalized
                );

                const first =
                    normalized[0];

                const skill =
                    selectedSkill ||
                    String(
                        first?.id ||
                        first?.name ||
                        ''
                    );

                if (skill) {
                    setSelectedSkill(
                        skill
                    );

                    const districtResponse =
                        await api(
                            `/intelligence/demand/districts?skillId=${encodeURIComponent(
                                skill
                            )}`
                        );

                    if (
                        cancelled
                    ) {
                        return;
                    }

                    const districtRows =
                        normalizeResponse(
                            districtResponse
                        );

                    setDistricts(
                        districtRows
                            .map(
                                item => ({
                                    id:
                                        item?.districtId ||
                                        item?.district_id ||
                                        item?.id ||
                                        null,

                                    name:
                                        normalizeDistrictName(
                                            item?.districtName ||
                                            item?.district_name ||
                                            item?.name ||
                                            item?.district ||
                                            ''
                                        ),

                                    state:
                                        item?.state ||
                                        'Maharashtra',

                                    marketDemand:
                                        getDistrictDemand(
                                            item
                                        ),

                                    postingCount:
                                        getDistrictPostings(
                                            item
                                        ),

                                    totalOpenings:
                                        getDistrictOpenings(
                                            item
                                        )
                                })
                            )
                            .filter(
                                item =>
                                    item.name
                            )
                    );
                }

                setLastUpdated(
                    new Date()
                );
            } catch (err) {
                console.error(
                    'Heatmap initial data error:',
                    err
                );

                if (
                    !cancelled
                ) {
                    setError(
                        err?.message ||
                        'Unable to load market intelligence.'
                    );
                }
            } finally {
                if (
                    !cancelled
                ) {
                    setLoadingData(
                        false
                    );
                }
            }
        }

        loadInitial();

        return () => {
            cancelled = true;
        };
    }, []);

    /*
     * -----------------------------------------
     * SKILL CHANGE
     * -----------------------------------------
     */

    useEffect(() => {
        if (!selectedSkill) {
            return;
        }

        let cancelled =
            false;

        async function updateDistricts() {
            try {
                setLoadingData(
                    true
                );
                setError('');

                const response =
                    await api(
                        `/intelligence/demand/districts?skillId=${encodeURIComponent(
                            selectedSkill
                        )}`
                    );

                const rows =
                    normalizeResponse(
                        response
                    );

                if (
                    cancelled
                ) {
                    return;
                }

                const normalized =
                    rows
                        .map(item => ({
                            id:
                                item?.districtId ||
                                item?.district_id ||
                                item?.id ||
                                null,

                            name:
                                normalizeDistrictName(
                                    item?.districtName ||
                                    item?.district_name ||
                                    item?.name ||
                                    item?.district ||
                                    ''
                                ),

                            state:
                                item?.state ||
                                'Maharashtra',

                            marketDemand:
                                getDistrictDemand(
                                    item
                                ),

                            postingCount:
                                getDistrictPostings(
                                    item
                                ),

                            totalOpenings:
                                getDistrictOpenings(
                                    item
                                )
                        }))
                        .filter(
                            item =>
                                item.name
                        );

                setDistricts(
                    normalized
                );

                setSelectedDistrict(
                    current => {
                        if (
                            !current
                        ) {
                            return null;
                        }

                        return (
                            normalized.find(
                                item =>
                                    item.name ===
                                    current.name
                            ) ||
                            null
                        );
                    }
                );

                setLastUpdated(
                    new Date()
                );
            } catch (err) {
                console.error(
                    'District demand error:',
                    err
                );

                if (
                    !cancelled
                ) {
                    setError(
                        err?.message ||
                        'Unable to load district demand.'
                    );
                }
            } finally {
                if (
                    !cancelled
                ) {
                    setLoadingData(
                        false
                    );
                }
            }
        }

        updateDistricts();

        return () => {
            cancelled = true;
        };
    }, [selectedSkill]);

    /*
     * -----------------------------------------
     * REFRESH
     * -----------------------------------------
     */

    async function handleRefresh() {
        try {
            setRefreshing(
                true
            );
            setError('');

            const skillResponse =
                await api(
                    '/intelligence/demand/skills'
                );

            const skillRows =
                normalizeResponse(
                    skillResponse
                );

            const normalizedSkills =
                skillRows
                    .map(item => ({
                        id:
                            getSkillId(
                                item
                            ),

                        name:
                            getSkillName(
                                item
                            ),

                        marketDemand:
                            getSkillDemand(
                                item
                            ),

                        postingCount:
                            getSkillPostings(
                                item
                            ),

                        totalOpenings:
                            getSkillOpenings(
                                item
                            )
                    }))
                    .filter(
                        item =>
                            item.name !==
                            'Unknown Skill'
                    )
                    .sort(
                        (a, b) =>
                            b.marketDemand -
                            a.marketDemand
                    );

            setSkills(
                normalizedSkills
            );

            const skill =
                selectedSkill ||
                String(
                    normalizedSkills[0]?.id ||
                    normalizedSkills[0]?.name ||
                    ''
                );

            if (skill) {
                const response =
                    await api(
                        `/intelligence/demand/districts?skillId=${encodeURIComponent(
                            skill
                        )}`
                    );

                const rows =
                    normalizeResponse(
                        response
                    );

                setDistricts(
                    rows
                        .map(item => ({
                            id:
                                item?.districtId ||
                                item?.district_id ||
                                item?.id ||
                                null,

                            name:
                                normalizeDistrictName(
                                    item?.districtName ||
                                    item?.district_name ||
                                    item?.name ||
                                    item?.district ||
                                    ''
                                ),

                            state:
                                item?.state ||
                                'Maharashtra',

                            marketDemand:
                                getDistrictDemand(
                                    item
                                ),

                            postingCount:
                                getDistrictPostings(
                                    item
                                ),

                            totalOpenings:
                                getDistrictOpenings(
                                    item
                                )
                        }))
                        .filter(
                            item =>
                                item.name
                        )
                );
            }

            setLastUpdated(
                new Date()
            );
        } catch (err) {
            console.error(
                'Heatmap refresh error:',
                err
            );

            setError(
                err?.message ||
                'Refresh failed.'
            );
        } finally {
            setRefreshing(
                false
            );
        }
    }

    /*
     * -----------------------------------------
     * MAP DATA
     * -----------------------------------------
     */

    const features =
        useMemo(() => {
            return (
                geojson?.features ||
                []
            ).filter(
                feature =>
                    feature?.geometry
                        ?.type ===
                        'Polygon' ||
                    feature?.geometry
                        ?.type ===
                        'MultiPolygon'
            );
        }, [geojson]);

    const bounds =
        useMemo(
            () =>
                calculateBounds(
                    features
                ),
            [features]
        );

    const project =
        useMemo(
            () =>
                createProjector(
                    bounds,
                    MAP_WIDTH,
                    MAP_HEIGHT,
                    28
                ),
            [bounds]
        );

    const districtMap =
        useMemo(() => {
            const map =
                new Map();

            districts.forEach(
                district => {
                    map.set(
                        normalizeDistrictName(
                            district.name
                        ),
                        district
                    );
                }
            );

            return map;
        }, [districts]);

    const mapDistricts =
        useMemo(() => {
            return features.map(
                feature => {
                    const name =
                        getDistrictName(
                            feature
                        );

                    return {
                        feature,
                        name,
                        data:
                            districtMap.get(
                                name
                            ) || {
                                name,
                                marketDemand: 0,
                                postingCount: 0,
                                totalOpenings: 0
                            }
                    };
                }
            );
        }, [
            features,
            districtMap
        ]);

    /*
     * -----------------------------------------
     * SELECTED SKILL
     * -----------------------------------------
     */

    const selectedSkillData =
        useMemo(() => {
            return (
                skills.find(
                    skill =>
                        String(
                            skill.id
                        ) ===
                        String(
                            selectedSkill
                        )
                ) ||
                skills.find(
                    skill =>
                        skill.name ===
                        selectedSkill
                ) ||
                null
            );
        }, [
            skills,
            selectedSkill
        ]);

    /*
     * -----------------------------------------
     * SUMMARY
     * -----------------------------------------
     */

    const summary =
        useMemo(() => {
            const active =
                districts.filter(
                    district =>
                        district.marketDemand >
                        0
                );

            const totalPostings =
                districts.reduce(
                    (
                        sum,
                        district
                    ) =>
                        sum +
                        district.postingCount,
                    0
                );

            const totalOpenings =
                districts.reduce(
                    (
                        sum,
                        district
                    ) =>
                        sum +
                        district.totalOpenings,
                    0
                );

            const averageDemand =
                active.length
                    ? active.reduce(
                        (
                            sum,
                            district
                        ) =>
                            sum +
                            district.marketDemand,
                        0
                    ) /
                    active.length
                    : 0;

            const highest =
                [...districts]
                    .sort(
                        (
                            a,
                            b
                        ) =>
                            b.marketDemand -
                            a.marketDemand
                    )[0] ||
                null;

            return {
                totalDistricts:
                    features.length,

                activeDistricts:
                    active.length,

                totalPostings,

                totalOpenings,

                averageDemand,

                highest
            };
        }, [
            districts,
            features.length
        ]);

    const ranking =
        useMemo(() => {
            return [...districts]
                .sort(
                    (
                        a,
                        b
                    ) =>
                        b.marketDemand -
                        a.marketDemand
                )
                .slice(
                    0,
                    8
                );
        }, [
            districts
        ]);

    /*
     * -----------------------------------------
     * INSIGHTS
     * -----------------------------------------
     */

    const coverageText =
        `${summary.activeDistricts} of ${summary.totalDistricts} districts show measurable demand.`;

    const highestDistrict =
        summary.highest?.name ||
        'No district';

    const highestDemand =
        Math.round(
            summary.highest
                ?.marketDemand ||
            0
        );

    /*
     * -----------------------------------------
     * LOADING
     * -----------------------------------------
     */

    if (
        loadingMap &&
        !geojson
    ) {
        return (
            <div className="maha-page-state">
                <div className="maha-state-card">
                    <RefreshCw
                        className="maha-state-spinner"
                        size={30}
                    />

                    <strong>
                        Loading Maharashtra Skill Heatmap
                    </strong>

                    <span>
                        Loading district boundaries and live market intelligence...
                    </span>
                </div>
            </div>
        );
    }

    if (!geojson) {
        return (
            <div className="maha-page-state">
                <div className="maha-state-card error">
                    <MapIcon
                        size={32}
                    />

                    <strong>
                        Heatmap unavailable
                    </strong>

                    <span>
                        {error ||
                            'Maharashtra district GeoJSON could not be loaded.'}
                    </span>

                    <button
                        type="button"
                        onClick={() =>
                            window.location.reload()
                        }
                    >
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className={`maha-dashboard ${isIndustry ? "industry-mode" : ""}`}>
            {/* THEME ACCENTS */}

            {/* -------------------------------- */}
            {/* TOP HEADER */}
            {/* -------------------------------- */}

            <div className="maha-breadcrumb">
                <span>
                    {isIndustry ? 'Industry' : 'College'}
                </span>

                <span>
                    /
                </span>

                <strong>
                    {isIndustry ? 'Hiring Opportunity Heatmap' : 'District Skill Heatmap'}
                </strong>

                <div className="maha-breadcrumb-spacer" />

                <div className="maha-live-status">
                    <span className="maha-live-dot" />
                    Live PostgreSQL Market Intelligence
                </div>
            </div>

            {/* -------------------------------- */}
            {/* HERO */}
            {/* -------------------------------- */}

            <section className="maha-hero">

                <div className="maha-hero-title">

                    <div className="maha-hero-icon">
                        <MapIcon
                            size={30}
                        />
                    </div>

                    <div>
                        <h1>
                            {isIndustry ? 'Maharashtra District Hiring Heatmap' : 'Maharashtra District Skill Heatmap'}
                        </h1>

                        <p>
                            {isIndustry ? 'Live hiring demand and job openings by district based on active employer postings.' : 'Live industry demand by district and skill based on real job postings and market intelligence.'}
                        </p>
                    </div>

                </div>

                <div className="maha-hero-actions">

                    <div className="maha-skill-picker">

                        <label>
                            Select Skill
                        </label>

                        <div className="maha-select-wrap">

                            <Target
                                size={18}
                            />

                            <select
                                value={
                                    selectedSkill
                                }
                                onChange={event =>
                                    setSelectedSkill(
                                        event.target.value
                                    )
                                }
                            >
                                {skills.map(
                                    skill => (
                                        <option
                                            key={
                                                skill.id ||
                                                skill.name
                                            }
                                            value={
                                                skill.id ||
                                                skill.name
                                            }
                                        >
                                            {skill.name}
                                        </option>
                                    )
                                )}
                            </select>

                            <ChevronDown
                                size={17}
                            />

                        </div>

                    </div>

                    <div className="maha-updated">

                        <span>
                            Last updated
                        </span>

                        <strong>
                            {lastUpdated.toLocaleTimeString(
                                [],
                                {
                                    hour:
                                        '2-digit',
                                    minute:
                                        '2-digit'
                                }
                            )}
                        </strong>

                    </div>

                    <button
                        type="button"
                        className="maha-refresh-btn"
                        onClick={
                            handleRefresh
                        }
                        disabled={
                            refreshing
                        }
                    >
                        <RefreshCw
                            size={17}
                            className={
                                refreshing
                                    ? 'spin'
                                    : ''
                            }
                        />

                        Refresh
                    </button>

                </div>

            </section>

            {/* -------------------------------- */}
            {/* ERROR */}
            {/* -------------------------------- */}

            {error && (
                <div className="maha-error-banner">
                    <Activity
                        size={17}
                    />

                    <span>
                        {error}
                    </span>

                    <button
                        type="button"
                        onClick={
                            handleRefresh
                        }
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* -------------------------------- */}
            {/* KPI CARDS */}
            {/* -------------------------------- */}

            <section className="maha-kpi-grid">

                <div className="maha-kpi purple">

                    <div className="maha-kpi-icon">
                        <Building2
                            size={23}
                        />
                    </div>

                    <div>
                        <span>
                            Total Districts
                        </span>

                        <strong>
                            {summary.totalDistricts}
                        </strong>

                        <small>
                            in Maharashtra
                        </small>
                    </div>

                </div>

                <div className="maha-kpi green">

                    <div className="maha-kpi-icon">
                        <BarChart3
                            size={23}
                        />
                    </div>

                    <div>
                        <span>
                            Active Districts
                        </span>

                        <strong>
                            {summary.activeDistricts}
                        </strong>

                        <small>
                            with demand &gt; 0
                        </small>
                    </div>

                </div>

                <div className="maha-kpi blue">

                    <div className="maha-kpi-icon">
                        <BriefcaseBusiness
                            size={23}
                        />
                    </div>

                    <div>
                        <span>
                            Job Postings
                        </span>

                        <strong>
                            {formatNumber(
                                summary.totalPostings
                            )}
                        </strong>

                        <small>
                            across districts
                        </small>
                    </div>

                </div>

                <div className="maha-kpi orange">

                    <div className="maha-kpi-icon">
                        <Users
                            size={23}
                        />
                    </div>

                    <div>
                        <span>
                            Total Openings
                        </span>

                        <strong>
                            {formatNumber(
                                summary.totalOpenings
                            )}
                        </strong>

                        <small>
                            live opportunities
                        </small>
                    </div>

                </div>

                <div className={`maha-kpi ${isIndustry ? "green" : "red"}`}>


                    <div className="maha-kpi-icon">
                        <Activity
                            size={23}
                        />
                    </div>

                    <div>
                        <span>
                            Avg Demand
                        </span>

                        <strong>
                            {Math.round(
                                summary.averageDemand
                            )}%
                        </strong>

                        <small>
                            across active districts
                        </small>
                    </div>

                </div>

            </section>

            {/* -------------------------------- */}
            {/* MAIN GRID */}
            {/* -------------------------------- */}

            <section className="maha-main-grid">

                {/* MAP */}
                <div className="maha-map-card">

                    <div className="maha-card-header">

                        <div className="maha-card-title">

                            <div className="maha-small-icon blue">
                                <MapIcon
                                    size={20}
                                />
                            </div>

                            <div>
                                <h2>
                                    District-level market demand
                                </h2>

                                <p>
                                    Click on a district to view detailed insights
                                </p>
                            </div>

                        </div>

                        <div className="maha-view-toggle">

                            <button
                                type="button"
                                className={
                                    viewMode ===
                                    'map'
                                        ? 'active'
                                        : ''
                                }
                                onClick={() =>
                                    setViewMode(
                                        'map'
                                    )
                                }
                            >
                                <MapIcon
                                    size={15}
                                />
                                Map
                            </button>

                            <button
                                type="button"
                                className={
                                    viewMode ===
                                    'table'
                                        ? 'active'
                                        : ''
                                }
                                onClick={() =>
                                    setViewMode(
                                        'table'
                                    )
                                }
                            >
                                <BarChart3
                                    size={15}
                                />
                                Table
                            </button>

                        </div>

                    </div>

                    {viewMode ===
                    'map' ? (
                        <div className="maha-map-area">

                            <svg
                                className="maha-svg"
                                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                                role="img"
                                aria-label="Maharashtra district skill demand map"
                            >

                                <g
                                    transform={`translate(${MAP_WIDTH / 2} ${MAP_HEIGHT / 2}) scale(${zoom}) translate(${-MAP_WIDTH / 2} ${-MAP_HEIGHT / 2})`}
                                >

                                    {mapDistricts.map(
                                        district => {
                                            const path =
                                                featurePath(
                                                    district.feature,
                                                    project
                                                );

                                            const demand =
                                                district
                                                    .data
                                                    .marketDemand;

                                            const selected =
                                                selectedDistrict?.name ===
                                                district.name;

                                            return (
                                                <g
                                                    key={
                                                        district.name
                                                    }
                                                    className={
                                                        selected
                                                            ? 'maha-map-district selected'
                                                            : 'maha-map-district'
                                                    }
                                                    onClick={() =>
                                                        setSelectedDistrict(
                                                            district.data
                                                        )
                                                    }
                                                    onMouseEnter={() =>
                                                        setHoveredDistrict(
                                                            district.data
                                                        )
                                                    }
                                                    onMouseLeave={() =>
                                                        setHoveredDistrict(
                                                            null
                                                        )
                                                    }
                                                >
                                                    <path
                                                        d={path}
                                                        fill={
                                                            selected
                                                                ? (isIndustry ? '#16a34a' : '#dc2626')
                                                                : demandColor(demand, isIndustry)
                                                        }
                                                        stroke={
                                                            selected
                                                                ? (isIndustry ? '#15803d' : '#dc2626')
                                                                : demand > 0
                                                                    ? '#ffffff'
                                                                    : '#94a3b8'
                                                        }
                                                        strokeWidth={
                                                            selected
                                                                ? 3.2
                                                                : demand > 0
                                                                    ? 1.8
                                                                    : 1.15
                                                        }
                                                        strokeLinejoin="round"
                                                    />
                                                </g>
                                            );
                                        }
                                    )}

                                    {/* REGIONAL LANDMARK LABELS (INACTIVE HUBS) */}
                                    {mapDistricts.map(district => {
                                        const center = getCenter(
                                            district.feature,
                                            project
                                        );
                                        if (!center) return null;
                                        const demand = district.data.marketDemand;
                                        if (demand > 0) return null;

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
                                            'Chandrapur'
                                        ];
                                        if (!MAJOR_HUBS.includes(district.name)) return null;

                                        const displayName =
                                            district.name === 'Chhatrapati Sambhajinagar' || district.name === 'Aurangabad'
                                                ? 'Sambhajinagar'
                                                : district.name;

                                        return (
                                            <text
                                                key={`landmark-${district.name}`}
                                                x={center[0]}
                                                y={center[1] + 3}
                                                textAnchor="middle"
                                                fill="#64748b"
                                                fontSize="9.5"
                                                fontWeight="600"
                                                letterSpacing="0.02em"
                                                opacity="0.8"
                                                pointerEvents="none"
                                                style={{ userSelect: 'none' }}
                                            >
                                                {displayName}
                                            </text>
                                        );
                                    })}

                                    
                                    {/* DYNAMIC CLICKED / SELECTED DISTRICT BADGE */}
                                    {selectedDistrict && (() => {
                                        const selDist = mapDistricts.find(d => normalizeDistrictName(d.name).toLowerCase() === normalizeDistrictName(selectedDistrict.name).toLowerCase());
                                        if (!selDist) return null;
                                        // If it's already got a dedicated callout, skip
                                        if (selDist.name === 'Mumbai Suburban' || selDist.name === 'Mumbai City' || selDist.name === 'Mumbai') return null;
                                        const center = getCenter(selDist.feature, project);
                                        if (!center) return null;
                                        const dVal = Math.round(selDist.data.marketDemand || 0);
                                        const sName = selDist.name.replace('Chhatrapati ', '').replace('Aurangabad', 'Sambhajinagar').split(' ')[0];
                                        return (
                                            <g key="dynamic-selected-badge" transform={`translate(${center[0]}, ${center[1] - 8})`} pointerEvents="none">
                                                <rect x="-38" y="-12" width="76" height="22" rx="11" fill={isIndustry ? "#052e16" : "#450a0a"} fillOpacity="0.95" stroke={isIndustry ? "#16a34a" : "#dc2626"} strokeWidth="2" filter={isIndustry ? "drop-shadow(0 3px 8px rgba(22, 163, 74, 0.5))" : "drop-shadow(0 3px 8px rgba(220, 38, 38, 0.5))"}/>
                                                <circle cx="-26" cy="-1" r="3.5" fill={isIndustry ? "#16a34a" : "#dc2626"}/>
                                                <text x="-18" y="3" fill="#ffffff" fontSize="9.5" fontWeight="700" fontFamily="system-ui, sans-serif">{sName}</text>
                                                <text x="18" y="3" fill={isIndustry ? "#86efac" : "#fca5a5"} fontSize="9.5" fontWeight="800" fontFamily="system-ui, sans-serif">{dVal > 0 ? `${dVal}%` : 'Selected'}</text>
                                            </g>
                                        );
                                    })()}

                                    {/* ACTIVE DISTRICT BADGES & NON-OVERLAPPING CALLOUTS */}
                                    {mapDistricts.map(district => {
                                        const center = getCenter(
                                            district.feature,
                                            project
                                        );
                                        if (!center) return null;
                                        const demand = district.data.marketDemand;
                                        if (demand <= 0) return null;

                                        // Dedicated callout for Mumbai Suburban to completely eliminate collision
                                        if (district.name === 'Mumbai Suburban') {
                                            const bx = 10;
                                            const by = 244;
                                            const bw = 102;
                                            const bh = 24;
                                            return (
                                                <g key="callout-mumbai-suburban" pointerEvents="none">
                                                    <line
                                                        x1={center[0]}
                                                        y1={center[1]}
                                                        x2={bx + bw}
                                                        y2={by + bh / 2}
                                                        stroke={isIndustry ? "#16a34a" : "#dc2626"}
                                                        strokeWidth="1.5"
                                                        strokeDasharray="3 2"
                                                    />
                                                    <circle
                                                        cx={center[0]}
                                                        cy={center[1]}
                                                        r="3.5"
                                                        fill={isIndustry ? "#16a34a" : "#dc2626"}
                                                        stroke="#ffffff"
                                                        strokeWidth="1"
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
                                                        filter="drop-shadow(0 2px 5px rgba(0, 0, 0, 0.12))"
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
                                                        fill={demandColor(demand, isIndustry)}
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
                                        if (district.name === 'Mumbai City' || district.name === 'Mumbai') {
                                            const bx = 10;
                                            const by = 308;
                                            const bw = 96;
                                            const bh = 24;
                                            return (
                                                <g key="callout-mumbai-city" pointerEvents="none">
                                                    <line
                                                        x1={center[0]}
                                                        y1={center[1]}
                                                        x2={bx + bw}
                                                        y2={by + bh / 2}
                                                        stroke={isIndustry ? "#16a34a" : "#dc2626"}
                                                        strokeWidth="1.5"
                                                        strokeDasharray="3 2"
                                                    />
                                                    <circle
                                                        cx={center[0]}
                                                        cy={center[1]}
                                                        r="3.5"
                                                        fill={isIndustry ? "#16a34a" : "#dc2626"}
                                                        stroke="#ffffff"
                                                        strokeWidth="1"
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
                                                        filter="drop-shadow(0 2px 5px rgba(0, 0, 0, 0.12))"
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
                                                        fill={demandColor(demand, isIndustry)}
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

                                        // Active district pill badge (e.g. Pune, Nagpur)
                                        const name = district.name;
                                        const demandVal = Math.round(demand);
                                        const nameWidth = name.length * 6.5 + 14;
                                        const tagWidth = String(demandVal).length * 7 + 16;
                                        const totalWidth = nameWidth + tagWidth + 6;
                                        const bx = center[0] - totalWidth / 2;
                                        const by = center[1] - 13;

                                        return (
                                            <g key={`badge-${district.name}`} pointerEvents="none" className="maha-pill-badge">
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
                                                    fill={demandColor(demand, isIndustry)}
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

                            {/* TOOLTIP HUD (HOVERED OR CLICKED) */}

                            {(hoveredDistrict || selectedDistrict) && (() => {
                                const d = hoveredDistrict || selectedDistrict;
                                return (
                                    <div className="maha-map-tooltip">
                                        <strong>
                                            {d.name}
                                        </strong>

                                        <div>
                                            <span>
                                                Market Demand
                                            </span>
                                            <b>
                                                {Math.round(
                                                    d.marketDemand || 0
                                                )}%
                                            </b>
                                        </div>

                                        <div>
                                            <span>
                                                Job Postings
                                            </span>
                                            <b>
                                                {formatNumber(
                                                    d.postingCount
                                                )}
                                            </b>
                                        </div>

                                        <div>
                                            <span>
                                                Openings
                                            </span>
                                            <b>
                                                {formatNumber(
                                                    d.totalOpenings
                                                )}
                                            </b>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* MAP CONTROLS */}

                            <div className="maha-map-controls">

                                <button
                                    type="button"
                                    title="Zoom in"
                                    onClick={() =>
                                        setZoom(
                                            value =>
                                                Math.min(
                                                    value +
                                                        0.15,
                                                    1.8
                                                )
                                        )
                                    }
                                >
                                    <ZoomIn
                                        size={17}
                                    />
                                </button>

                                <button
                                    type="button"
                                    title="Zoom out"
                                    onClick={() =>
                                        setZoom(
                                            value =>
                                                Math.max(
                                                    value -
                                                        0.15,
                                                    0.75
                                                )
                                        )
                                    }
                                >
                                    <ZoomOut
                                        size={17}
                                    />
                                </button>

                                <button
                                    type="button"
                                    title="Reset zoom"
                                    onClick={() =>
                                        setZoom(
                                            1
                                        )
                                    }
                                >
                                    <Crosshair
                                        size={17}
                                    />
                                </button>

                            </div>

                            {/* LEGEND */}

                            <div className="maha-legend">

                                <strong>
                                    Market Demand (%)
                                </strong>

                                <div className="maha-gradient" style={{ background: isIndustry ? 'linear-gradient(to right, #dcfce7, #86efac, #4ade80, #22c55e, #16a34a, #15803d)' : 'linear-gradient(to right, #fee2e2, #fca5a5, #f87171, #ef4444, #dc2626, #991b1b)' }} />

                                <div className="maha-legend-values">
                                    <span>
                                        0
                                    </span>

                                    <span>
                                        20
                                    </span>

                                    <span>
                                        40
                                    </span>

                                    <span>
                                        60
                                    </span>

                                    <span>
                                        80
                                    </span>

                                    <span>
                                        100
                                    </span>
                                </div>

                            </div>

                        </div>
                    ) : (
                        <div className="maha-table-wrap">

                            <table className="maha-table">

                                <thead>
                                    <tr>
                                        <th>
                                            District
                                        </th>

                                        <th>
                                            Demand
                                        </th>

                                        <th>
                                            Job Postings
                                        </th>

                                        <th>
                                            Openings
                                        </th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {[
                                        ...districts
                                    ]
                                        .sort(
                                            (
                                                a,
                                                b
                                            ) =>
                                                b.marketDemand -
                                                a.marketDemand
                                        )
                                        .map(
                                            district => (
                                                <tr
                                                    key={
                                                        district.name
                                                    }
                                                    onClick={() =>
                                                        setSelectedDistrict(
                                                            district
                                                        )
                                                    }
                                                >
                                                    <td>
                                                        <strong>
                                                            {
                                                                district.name
                                                            }
                                                        </strong>
                                                    </td>

                                                    <td>
                                                        <span
                                                            className="maha-demand-pill"
                                                            style={{
                                                                background:
                                                                    demandColor(
                                                                        district.marketDemand,
                                                                        isIndustry
                                                                    )
                                                            }}
                                                        >
                                                            {Math.round(
                                                                district.marketDemand
                                                            )}%
                                                        </span>
                                                    </td>

                                                    <td>
                                                        {formatNumber(
                                                            district.postingCount
                                                        )}
                                                    </td>

                                                    <td>
                                                        {formatNumber(
                                                            district.totalOpenings
                                                        )}
                                                    </td>
                                                </tr>
                                            )
                                        )}
                                </tbody>

                            </table>

                        </div>
                    )}

                </div>

                {/* RIGHT COLUMN */}

                <div className="maha-right-column">

                    {/* SELECTED DISTRICT */}

                    <div className="maha-side-card">

                        <div className="maha-side-heading">

                            <div className="maha-small-icon blue">
                                <MapPin
                                    size={19}
                                />
                            </div>

                            <h2>
                                Selected District
                            </h2>

                        </div>

                        {selectedDistrict ? (
                            <>
                                <div className="maha-selected-name">

                                    <div className="maha-location-icon">
                                        <MapPin
                                            size={20}
                                        />
                                    </div>

                                    <strong>
                                        {
                                            selectedDistrict.name
                                        }
                                    </strong>

                                    <span>
                                        {
                                            ranking[0]
                                                ?.name ===
                                            selectedDistrict.name
                                                ? '#1 in Maharashtra'
                                                : 'Market Insight'
                                        }
                                    </span>

                                </div>

                                <div className="maha-metric-list">

                                    <div>
                                        <span>
                                            <Activity
                                                size={16}
                                            />
                                            Market Demand
                                        </span>

                                        <strong className={isIndustry ? "green-text" : "red-text"}>
                                            {Math.round(
                                                selectedDistrict.marketDemand
                                            )}%
                                        </strong>
                                    </div>

                                    <div>
                                        <span>
                                            <BriefcaseBusiness
                                                size={16}
                                            />
                                            Job Postings
                                        </span>

                                        <strong>
                                            {formatNumber(
                                                selectedDistrict.postingCount
                                            )}
                                        </strong>
                                    </div>

                                    <div>
                                        <span>
                                            <Users
                                                size={16}
                                            />
                                            Openings
                                        </span>

                                        <strong>
                                            {formatNumber(
                                                selectedDistrict.totalOpenings
                                            )}
                                        </strong>
                                    </div>

                                </div>

                                <div className="maha-key-insight">

                                    <div>
                                        <Lightbulb
                                            size={18}
                                        />
                                        <strong>
                                            Key Insight
                                        </strong>
                                    </div>

                                    <p>
                                        {
                                            selectedDistrict.name
                                        }{' '}
                                        shows{' '}
                                        {Math.round(
                                            selectedDistrict.marketDemand ||
                                            0
                                        )}
                                        % demand for{' '}
                                        {
                                            selectedSkillData?.name ||
                                            'the selected skill'
                                        }
                                        , based on the current industry posting data.
                                    </p>

                                </div>
                            </>
                        ) : (
                            <div className="maha-empty-selected">
                                <MapPin
                                    size={28}
                                />

                                <strong>
                                    Select a district
                                </strong>

                                <span>
                                    Click any district on the map to inspect its live market demand.
                                </span>
                            </div>
                        )}

                    </div>

                    {/* TOP DISTRICTS */}

                    <div className="maha-side-card">

                        <div className="maha-side-heading">

                            <div className="maha-small-icon blue">
                                <BarChart3
                                    size={19}
                                />
                            </div>

                            <h2>
                                Top 8 Districts by Demand
                            </h2>

                        </div>

                        <div className="maha-ranking-list">

                            {ranking.map(
                                (
                                    district,
                                    index
                                ) => (
                                    <button
                                        key={
                                            district.name
                                        }
                                        type="button"
                                        className="maha-ranking-row"
                                        onClick={() =>
                                            setSelectedDistrict(
                                                district
                                            )
                                        }
                                    >

                                        <span className="maha-rank-number">
                                            {index +
                                                1}
                                        </span>

                                        <div className="maha-ranking-content">

                                            <div className="maha-ranking-top">

                                                <span>
                                                    {
                                                        district.name
                                                    }
                                                </span>

                                                <strong>
                                                    {Math.round(
                                                        district.marketDemand
                                                    )}%
                                                </strong>

                                            </div>

                                            <div className="maha-ranking-bar">
                                                <span
                                                    style={{
                                                        width: `${clamp(
                                                            district.marketDemand,
                                                            0,
                                                            100
                                                        )}%`,
                                                        background:
                                                            demandColor(
                                                                district.marketDemand,
                                                                isIndustry
                                                            )
                                                    }}
                                                />
                                            </div>

                                        </div>

                                    </button>
                                )
                            )}

                            {!ranking.length && (
                                <div className="maha-no-data">
                                    No district demand data available.
                                </div>
                            )}

                        </div>

                    </div>

                </div>

            </section>

            {/* -------------------------------- */}
            {/* BOTTOM GRID */}
            {/* -------------------------------- */}

            <section className="maha-bottom-grid">

                {/* INSIGHTS */}

                <div className="maha-insights-card">

                    <div className="maha-side-heading">

                        <div className="maha-small-icon blue">
                            <Lightbulb
                                size={19}
                            />
                        </div>

                        <h2>
                            Insights
                        </h2>

                    </div>

                    <div className="maha-insight-grid">

                        <div className="maha-insight green">

                            <div>
                                <Building2
                                    size={19}
                                />
                            </div>

                            <div>
                                <strong>
                                    Highest Demand
                                </strong>

                                <p>
                                    {highestDistrict}{' '}
                                    shows the strongest demand at{' '}
                                    <b>
                                        {highestDemand}%
                                    </b>.
                                </p>
                            </div>

                        </div>

                        <div className="maha-insight blue">

                            <div>
                                <MapPin
                                    size={19}
                                />
                            </div>

                            <div>
                                <strong>
                                    Opportunities
                                </strong>

                                <p>
                                    <b>
                                        {formatNumber(
                                            summary.totalOpenings
                                        )}
                                    </b>{' '}
                                    total openings across Maharashtra.
                                </p>
                            </div>

                        </div>

                        <div className="maha-insight purple">

                            <div>
                                <Database
                                    size={19}
                                />
                            </div>

                            <div>
                                <strong>
                                    Coverage
                                </strong>

                                <p>
                                    {coverageText}
                                </p>
                            </div>

                        </div>

                    </div>

                </div>

                {/* SELECTED SKILL */}

                <div className="maha-side-card maha-skill-card">

                    <div className="maha-side-heading">

                        <div className="maha-small-icon blue">
                            <Target
                                size={19}
                            />
                        </div>

                        <h2>
                            Selected Skill:{' '}
                            {
                                selectedSkillData?.name ||
                                '—'
                            }
                        </h2>

                    </div>

                    <div className="maha-skill-metrics">

                        <div>
                            <span>
                                Overall Demand
                            </span>

                            <strong className={isIndustry ? "green-text" : "red-text"}>
                                {Math.round(
                                    selectedSkillData
                                        ?.marketDemand ||
                                    0
                                )}%
                            </strong>
                        </div>

                        <div>
                            <span>
                                Total Postings
                            </span>

                            <strong>
                                {formatNumber(
                                    selectedSkillData
                                        ?.postingCount ||
                                    0
                                )}
                            </strong>
                        </div>

                        <div>
                            <span>
                                Total Openings
                            </span>

                            <strong>
                                {formatNumber(
                                    selectedSkillData
                                        ?.totalOpenings ||
                                    0
                                )}
                            </strong>
                        </div>

                    </div>

                </div>

            </section>

        </div>
    );
}