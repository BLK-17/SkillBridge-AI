import { useEffect, useMemo, useState, useRef, useCallback } from 'react';
import {
    Network,
    Target,
    CheckCircle2,
    Circle,
    BookOpen,
    Layers,
    Code2,
    Database,
    Server,
    Trophy,
    ZoomIn,
    ZoomOut,
    RotateCcw,
    Maximize2,
    ArrowRight,
    Sparkles,
    Check,
    X,
    ExternalLink,
    Zap,
    ChevronRight,
    Compass
} from 'lucide-react';
import { api } from '../../lib/api';
import './dynamic-skill-graph.css';

// -------------------------------------------------------------
// STAGE TAXONOMY DEFINITIONS (5 STAGES)
// -------------------------------------------------------------
const STAGES = [
    { id: 0, title: 'Foundations', subtitle: 'Core CS & Version Control', icon: Layers, color: 'sky' },
    { id: 1, title: 'Core Tech', subtitle: 'Languages & Data Stores', icon: Code2, color: 'teal' },
    { id: 2, title: 'Architecture', subtitle: 'Runtime Environments & Schemas', icon: Database, color: 'amber' },
    { id: 3, title: 'APIs & Services', subtitle: 'Frameworks, APIs & Containers', icon: Server, color: 'violet' },
    { id: 4, title: 'Target Mastery', subtitle: 'Career Capstone Competency', icon: Trophy, color: 'rose' }
];

// -------------------------------------------------------------
// CANONICAL RELATIONSHIPS (All flow strictly Left -> Right)
// -------------------------------------------------------------
const CANONICAL_RELATIONSHIPS = [
    // Stage 0 -> Stage 1
    ['programming fundamentals', 'javascript'],
    ['programming fundamentals', 'python'],
    ['programming fundamentals', 'sql'],
    ['programming fundamentals', 'html & css'],
    
    // Stage 1 -> Stage 2
    ['javascript', 'node.js'],
    ['javascript', 'react'],
    ['javascript', 'typescript'],
    ['python', 'pandas'],
    ['python', 'data analysis (pandas)'],
    ['python', 'machine learning'],
    ['sql', 'database design'],

    // Stage 2 -> Stage 3
    ['node.js', 'express'],
    ['node.js', 'rest apis'],
    ['node.js', 'rest api'],
    ['react', 'state management'],
    ['react', 'next.js'],
    ['typescript', 'react'],
    ['database design', 'express'],
    ['database design', 'rest apis'],

    // Stage 0/3 -> Stage 4 (Capstone Target)
    ['git', 'backend development'],
    ['git', 'backend engineering'],
    ['git', 'frontend development'],
    ['git & version control', 'backend development'],
    ['git & version control', 'backend engineering'],
    ['express', 'backend development'],
    ['express', 'backend engineering'],
    ['express', 'full stack development'],
    ['rest apis', 'backend development'],
    ['rest apis', 'backend engineering'],
    ['rest api', 'backend development'],
    ['rest api', 'backend engineering'],
    ['docker', 'backend development'],
    ['docker', 'backend engineering'],
    ['docker', 'devops & cloud engineering'],
    ['react', 'frontend development'],
    ['next.js', 'frontend development'],
    ['machine learning', 'ai & machine learning'],
    ['pandas', 'data science & ai']
];

// Fallback Blueprint by Role
function getBlueprintForRole(targetRole) {
    const role = String(targetRole || '').toLowerCase();
    if (role.includes('front')) {
        return [
            { name: 'Programming Fundamentals', stage: 0, category: 'Foundations', defaultScore: 40 },
            { name: 'Git & Version Control', stage: 0, category: 'Tools', defaultScore: 35 },
            { name: 'HTML & CSS', stage: 1, category: 'Core Tech', defaultScore: 50 },
            { name: 'JavaScript', stage: 1, category: 'Core Tech', defaultScore: 45 },
            { name: 'TypeScript', stage: 2, category: 'Languages', defaultScore: 20 },
            { name: 'React', stage: 2, category: 'Architecture', defaultScore: 25 },
            { name: 'State Management', stage: 3, category: 'Advanced', defaultScore: 10 },
            { name: 'Next.js & Performance', stage: 3, category: 'Production', defaultScore: 10 },
            { name: 'Frontend Engineering', stage: 4, category: 'Target Milestone', isTarget: true, defaultScore: 20 }
        ];
    }
    if (role.includes('data') || role.includes('ai') || role.includes('machine')) {
        return [
            { name: 'Programming Fundamentals', stage: 0, category: 'Foundations', defaultScore: 45 },
            { name: 'Git & Version Control', stage: 0, category: 'Tools', defaultScore: 30 },
            { name: 'Python', stage: 1, category: 'Core Tech', defaultScore: 50 },
            { name: 'SQL', stage: 1, category: 'Core Tech', defaultScore: 40 },
            { name: 'Data Analysis (Pandas)', stage: 2, category: 'Data Analysis', defaultScore: 25 },
            { name: 'Database Design', stage: 2, category: 'Architecture', defaultScore: 20 },
            { name: 'Machine Learning', stage: 3, category: 'Modeling', defaultScore: 15 },
            { name: 'Deep Learning & APIs', stage: 3, category: 'Production', defaultScore: 10 },
            { name: 'AI & Data Science', stage: 4, category: 'Target Milestone', isTarget: true, defaultScore: 20 }
        ];
    }
    return [
        { name: 'Programming Fundamentals', stage: 0, category: 'Foundations', defaultScore: 50 },
        { name: 'Git & Version Control', stage: 0, category: 'Tools', defaultScore: 40 },
        { name: 'JavaScript', stage: 1, category: 'Core Tech', defaultScore: 45 },
        { name: 'SQL', stage: 1, category: 'Core Tech', defaultScore: 35 },
        { name: 'Node.js', stage: 2, category: 'Architecture', defaultScore: 30 },
        { name: 'Database Design', stage: 2, category: 'Architecture', defaultScore: 25 },
        { name: 'Express', stage: 3, category: 'APIs & Services', defaultScore: 20 },
        { name: 'REST APIs', stage: 3, category: 'APIs & Services', defaultScore: 25 },
        { name: 'Docker', stage: 3, category: 'DevOps & Containers', defaultScore: 15 },
        { name: 'Backend Development', stage: 4, category: 'Target Milestone', isTarget: true, defaultScore: 20 }
    ];
}

function normalize(v) {
    return String(v || '').trim().toLowerCase();
}

function scoreOf(skill) {
    const val = Number(
        skill?.currentLevel ??
        skill?.current_level ??
        skill?.score ??
        skill?.have ??
        skill?.level ??
        0
    );
    return Math.max(0, Math.min(100, Math.round(val)));
}

function assignStage(skillName, isTarget, defaultStage) {
    if (isTarget) return 4;
    if (defaultStage !== undefined) return defaultStage;

    const n = normalize(skillName);
    if (n.includes('fundamental') || n.includes('basic') || n === 'git' || n.includes('version control')) return 0;
    if (n === 'javascript' || n === 'python' || n === 'sql' || n.includes('html') || n === 'java' || n === 'c++') return 1;
    if (n === 'node.js' || n === 'node' || n === 'react' || n === 'database design' || n === 'pandas' || n === 'typescript') return 2;
    if (n === 'express' || n.includes('rest') || n === 'docker' || n.includes('next') || n.includes('cloud') || n.includes('machine learning')) return 3;
    if (n.includes('development') || n.includes('developer') || n.includes('engineer') || n.includes('capstone')) return 4;
    return 1;
}

export default function DynamicSkillGraph({
    skills: incomingSkills = [],
    targetRole: incomingTargetRole = ''
}) {
    const [data, setData] = useState({
        skills: [],
        targetRole: 'Backend Developer'
    });

    const [selected, setSelected] = useState(null);
    const [hovered, setHovered] = useState(null);
    const [scale, setScale] = useState(1);
    const [isFit, setIsFit] = useState(true);
    const [criticalPathOnly, setCriticalPathOnly] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const workspaceRef = useRef(null);

    // Load skills, roadmap and saved localStorage progress
    useEffect(() => {
        let mounted = true;

        async function loadGraph() {
            try {
                setLoading(true);
                setError('');

                let roadmap = null;
                try {
                    roadmap = await api('/roadmap/me');
                } catch (e) {
                    console.warn('Roadmap API unavailable, using blueprint:', e);
                }

                if (!mounted) return;

                const role = incomingTargetRole || roadmap?.targetRole || 'Backend Developer';
                const blueprint = getBlueprintForRole(role);

                // Collect roadmap progress from localStorage
                const completedFromStorage = new Set();
                const inProgressFromStorage = new Map();

                if (typeof window !== 'undefined' && window.localStorage) {
                    try {
                        for (let i = 0; i < window.localStorage.length; i++) {
                            const k = window.localStorage.key(i);
                            if (k && k.startsWith('skillbridge_roadmap_progress_')) {
                                const parsed = JSON.parse(window.localStorage.getItem(k) || '{}');
                                Object.entries(parsed).forEach(([nodeId, info]) => {
                                    if (info?.status === 'completed' || info?.progress === 100) {
                                        completedFromStorage.add(normalize(nodeId));
                                    } else if (info?.progress > 0) {
                                        inProgressFromStorage.set(normalize(nodeId), info.progress);
                                    }
                                });
                            }
                        }
                    } catch (err) {
                        console.warn('Error reading localStorage roadmap progress:', err);
                    }
                }

                const skillMap = new Map();

                // 1. Seed blueprint nodes for guaranteed structural integrity
                blueprint.forEach((bp) => {
                    const key = normalize(bp.name);
                    skillMap.set(key, {
                        id: 'bp-' + key,
                        name: bp.name,
                        category: bp.category,
                        stage: bp.stage,
                        isTarget: !!bp.isTarget,
                        score: bp.defaultScore || 0,
                        targetLevel: 85
                    });
                });

                // 2. Overlay live profile skills
                if (Array.isArray(incomingSkills)) {
                    incomingSkills.forEach((s) => {
                        const name = String(s?.name || s?.skillName || s?.skill || '').trim();
                        if (!name) return;
                        const key = normalize(name);

                        const existing = skillMap.get(key);
                        const isTargetRole = normalize(name) === normalize(role) || key.includes(normalize(role));

                        let rawScore = scoreOf(s);
                        if (rawScore === 0 && existing?.score) {
                            rawScore = existing.score;
                        }

                        skillMap.set(key, {
                            id: s.id || existing?.id || 'live-' + key,
                            name: existing?.name || name,
                            category: s.category || existing?.category || 'Specialized Skill',
                            stage: assignStage(name, isTargetRole, existing?.stage),
                            isTarget: isTargetRole || existing?.isTarget || false,
                            score: rawScore,
                            targetLevel: Number(s.targetLevel || s.need || 80)
                        });
                    });
                }

                // 3. Overlay localStorage roadmap completions
                skillMap.forEach((val, key) => {
                    if (completedFromStorage.has(key)) {
                        val.score = Math.max(val.score, 100);
                        val.isCompleted = true;
                    } else if (inProgressFromStorage.has(key)) {
                        val.score = Math.max(val.score, inProgressFromStorage.get(key));
                    }
                });

                setData({
                    skills: Array.from(skillMap.values()),
                    targetRole: role
                });

            } catch (err) {
                if (!mounted) return;
                console.error('Dynamic skill graph load error:', err);
                setError('Unable to load graph data.');
            } finally {
                if (mounted) setLoading(false);
            }
        }

        loadGraph();

        return () => {
            mounted = false;
        };
    }, [incomingSkills, incomingTargetRole]);

    // Position nodes using Left-to-Right 5-Stage Topological Layout
    const { positionedNodes, edges, stageSummary, canvasHeight } = useMemo(() => {
        const rawSkills = data.skills || [];
        if (rawSkills.length === 0) {
            return { positionedNodes: [], edges: [], stageSummary: [], canvasHeight: 560 };
        }

        // 1. Group nodes by stage (0 to 4)
        const stageGroups = { 0: [], 1: [], 2: [], 3: [], 4: [] };

        rawSkills.forEach((skill) => {
            const st = Math.max(0, Math.min(4, skill.stage ?? assignStage(skill.name, skill.isTarget)));
            stageGroups[st].push(skill);
        });

        // Ensure target role is in stage 4
        if (stageGroups[4].length === 0) {
            stageGroups[4].push({
                id: 'target-milestone',
                name: data.targetRole || 'Backend Development',
                category: 'Target Competency',
                stage: 4,
                isTarget: true,
                score: 25,
                targetLevel: 85
            });
        }

        // Layout parameters
        const cardWidth = 230;
        const cardHeight = 80;
        const stageGapX = 56;
        const stageStartX = 40;
        const stageHeaderHeight = 90;
        const nodeGapY = 24;

        // Find max nodes in any column to balance height
        const maxNodesInStage = Math.max(1, ...Object.values(stageGroups).map(g => g.length));
        const totalHeight = Math.max(540, stageHeaderHeight + maxNodesInStage * (cardHeight + nodeGapY) + 60);

        const positioned = [];
        const nodeMap = new Map();

        // Position nodes inside their stage column
        [0, 1, 2, 3, 4].forEach((stageId) => {
            const list = stageGroups[stageId];
            const colX = stageStartX + stageId * (cardWidth + stageGapX);
            const totalColHeight = list.length * cardHeight + (list.length - 1) * nodeGapY;
            const topOffset = stageHeaderHeight + Math.max(20, (totalHeight - stageHeaderHeight - totalColHeight) / 2);

            list.forEach((skill, idx) => {
                const posX = colX;
                const posY = Math.round(topOffset + idx * (cardHeight + nodeGapY));
                const nodeObj = {
                    ...skill,
                    x: posX,
                    y: posY,
                    width: cardWidth,
                    height: cardHeight,
                    stageId,
                    state: skill.score >= 80 ? 'mastered' : skill.score >= 40 ? 'developing' : 'to_learn'
                };
                positioned.push(nodeObj);
                nodeMap.set(normalize(skill.name), nodeObj);
            });
        });

        // Build edges strictly from Left to Right
        const constructedEdges = [];
        CANONICAL_RELATIONSHIPS.forEach(([fromName, toName]) => {
            const from = nodeMap.get(normalize(fromName));
            const to = nodeMap.get(normalize(toName));

            if (!from || !to) return;

            if (from.stageId < to.stageId) {
                const isCritical = (
                    (from.name === 'Programming Fundamentals' && to.name === 'JavaScript') ||
                    (from.name === 'JavaScript' && to.name === 'Node.js') ||
                    (from.name === 'Node.js' && to.name === 'Express') ||
                    (from.name === 'Express' && to.isTarget)
                );

                constructedEdges.push({
                    id: `${from.name}->${to.name}`,
                    from,
                    to,
                    isCritical
                });
            }
        });

        // Stage completion summary
        const summary = [0, 1, 2, 3, 4].map(stageId => {
            const list = stageGroups[stageId];
            const masteredCount = list.filter(s => (s.score || 0) >= 80).length;
            return {
                stageId,
                total: list.length,
                mastered: masteredCount,
                percent: list.length ? Math.round((masteredCount / list.length) * 100) : 0
            };
        });

        return {
            positionedNodes: positioned,
            edges: constructedEdges,
            stageSummary: summary,
            canvasHeight: totalHeight
        };
    }, [data]);

    // Active focus (hovered or selected)
    const activeSkillName = hovered || selected;

    const { prerequisites, unlocks } = useMemo(() => {
        if (!activeSkillName) {
            return { prerequisites: new Set(), unlocks: new Set() };
        }

        const prereqs = new Set();
        const nextSkills = new Set();
        const normActive = normalize(activeSkillName);

        edges.forEach(edge => {
            if (normalize(edge.to.name) === normActive) {
                prereqs.add(normalize(edge.from.name));
            }
            if (normalize(edge.from.name) === normActive) {
                nextSkills.add(normalize(edge.to.name));
            }
        });

        return { prerequisites: prereqs, unlocks: nextSkills };
    }, [activeSkillName, edges]);

    const selectedNode = positionedNodes.find(
        (node) => normalize(node.name) === normalize(selected)
    );

    const selectedPrereqList = useMemo(() => {
        if (!selectedNode) return [];
        const list = [];
        edges.forEach(e => {
            if (normalize(e.to.name) === normalize(selectedNode.name)) {
                list.push(e.from);
            }
        });
        return list;
    }, [selectedNode, edges]);

    const selectedUnlocksList = useMemo(() => {
        if (!selectedNode) return [];
        const list = [];
        edges.forEach(e => {
            if (normalize(e.from.name) === normalize(selectedNode.name)) {
                list.push(e.to);
            }
        });
        return list;
    }, [selectedNode, edges]);

    // Overall metrics
    const stats = useMemo(() => {
        const total = positionedNodes.length;
        if (total === 0) return { mastered: 0, developing: 0, toLearn: 0, readiness: 0 };
        const mastered = positionedNodes.filter(n => n.score >= 80).length;
        const developing = positionedNodes.filter(n => n.score >= 40 && n.score < 80).length;
        const toLearn = positionedNodes.filter(n => n.score < 40).length;
        const readiness = Math.round(
            positionedNodes.reduce((acc, n) => acc + (n.score || 0), 0) / total
        );
        return { mastered, developing, toLearn, readiness };
    }, [positionedNodes]);

    // Intelligent Fit to Screen calculation
    const fitToScreen = useCallback(() => {
        if (!workspaceRef.current) return;
        const availableWidth = workspaceRef.current.clientWidth - 48;
        const contentWidth = 1460;
        const calculatedScale = Math.min(1.0, Math.max(0.5, Number((availableWidth / contentWidth).toFixed(2))));
        setScale(calculatedScale);
        setIsFit(true);
    }, []);

    // Initial auto-fit after data is loaded
    useEffect(() => {
        if (!loading && positionedNodes.length > 0) {
            fitToScreen();
        }
    }, [loading, positionedNodes.length, fitToScreen]);

    // Auto-fit on window resize if fit mode is active
    useEffect(() => {
        const handleResize = () => {
            if (isFit) {
                fitToScreen();
            }
        };
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [isFit, fitToScreen]);

    function handleZoomIn() {
        setIsFit(false);
        setScale((v) => Math.min(1.3, Number((v + 0.1).toFixed(2))));
    }

    function handleZoomOut() {
        setIsFit(false);
        setScale((v) => Math.max(0.5, Number((v - 0.1).toFixed(2))));
    }

    function resetView() {
        setScale(1.0);
        setIsFit(false);
        setSelected(null);
        setHovered(null);
        setCriticalPathOnly(false);
    }

    if (loading) {
        return (
            <section className="dynamic-skill-graph">
                <div className="dsg-loading">
                    <div className="dsg-spinner">
                        <Network size={28} className="animate-spin text-teal" />
                    </div>
                    <strong>Generating Career Competency Pipeline...</strong>
                    <span>Organizing 5-stage prerequisite hierarchy for {data.targetRole}.</span>
                </div>
            </section>
        );
    }

    return (
        <section className="dynamic-skill-graph">
            {/* Graph Header */}
            <header className="dsg-header">
                <div className="dsg-title">
                    <div className="dsg-title-icon">
                        <Compass size={22} />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h2>Career Dependency Pipeline</h2>
                            <span className="dsg-badge-live">Live Sync</span>
                        </div>
                        <p>
                            Structured 5-stage prerequisite flow. Skills unlock progressively from Foundations to Target Role.
                        </p>
                    </div>
                </div>

                <div className="dsg-header-right">
                    {/* Readiness Meter */}
                    <div className="dsg-readiness-meter">
                        <div className="dsg-readiness-label">
                            <span>ROLE READINESS</span>
                            <strong>{stats.readiness}%</strong>
                        </div>
                        <div className="dsg-meter-track">
                            <div
                                className="dsg-meter-bar"
                                style={{ width: `${stats.readiness}%` }}
                            />
                        </div>
                    </div>

                    {/* Target Role Tag */}
                    <div className="dsg-target">
                        <Target size={18} className="text-teal" />
                        <div>
                            <span>TARGET ROLE</span>
                            <strong>{data.targetRole}</strong>
                        </div>
                    </div>
                </div>
            </header>

            {/* Toolbar */}
            <div className="dsg-toolbar">
                {/* Legend */}
                <div className="dsg-legend">
                    <span className="dsg-legend-item">
                        <i className="legend-dot mastered" />
                        Mastered (80%+)
                    </span>
                    <span className="dsg-legend-item">
                        <i className="legend-dot developing" />
                        In Progress (40-79%)
                    </span>
                    <span className="dsg-legend-item">
                        <i className="legend-dot to-learn" />
                        To Learn (0-39%)
                    </span>
                    <span className="dsg-legend-item">
                        <i className="legend-dot milestone" />
                        Career Milestone
                    </span>
                </div>

                {/* Controls */}
                <div className="dsg-controls">
                    {/* Fast Track Toggle */}
                    <button
                        type="button"
                        onClick={() => setCriticalPathOnly(prev => !prev)}
                        className={`dsg-btn-toggle ${criticalPathOnly ? 'active' : ''}`}
                        title="Highlight the fastest path to achieve this role"
                    >
                        <Zap size={14} />
                        <span>Fast-Track</span>
                    </button>

                    {/* Fit to Screen Symbol Button (Icon only) */}
                    <button
                        type="button"
                        onClick={fitToScreen}
                        className={`dsg-icon-btn ${isFit ? 'active' : ''}`}
                        title="Fit to Screen"
                        aria-label="Fit to Screen"
                    >
                        <Maximize2 size={15} />
                    </button>

                    <div className="dsg-divider" />

                    {/* Zoom Segmented Control */}
                    <div className="dsg-zoom-group">
                        <button
                            type="button"
                            onClick={handleZoomOut}
                            title="Zoom out (-10%)"
                            className="dsg-zoom-step-btn"
                        >
                            <ZoomOut size={14} />
                        </button>

                        <span className="dsg-zoom-level" title="Current zoom level">
                            {Math.round(scale * 100)}%
                        </span>

                        <button
                            type="button"
                            onClick={handleZoomIn}
                            title="Zoom in (+10%)"
                            className="dsg-zoom-step-btn"
                        >
                            <ZoomIn size={14} />
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={resetView}
                        title="Reset to 100% 1:1 view"
                        className="dsg-icon-btn"
                    >
                        <RotateCcw size={14} />
                    </button>
                </div>
            </div>

            {error && <div className="dsg-error">{error}</div>}

            {/* Interactive Canvas Workspace */}
            <div
                ref={workspaceRef}
                className="dsg-workspace"
                onClick={(e) => {
                    if (e.target.classList.contains('dsg-workspace') || e.target.classList.contains('dsg-canvas')) {
                        setSelected(null);
                    }
                }}
            >
                <div
                    className="dsg-canvas"
                    style={{
                        transform: `scale(${scale})`,
                        transformOrigin: 'top left',
                        width: '1460px',
                        height: `${canvasHeight}px`
                    }}
                >
                    {/* 5-Stage Swimlane Headers */}
                    <div className="dsg-stage-headers">
                        {STAGES.map((st, idx) => {
                            const summary = stageSummary[idx] || { mastered: 0, total: 0 };
                            const IconComponent = st.icon;
                            return (
                                <div
                                    key={st.id}
                                    className={`dsg-stage-col-header stage-${st.color}`}
                                    style={{ left: `${40 + idx * 286}px`, width: '230px' }}
                                >
                                    <div className="dsg-stage-title-wrap">
                                        <div className="dsg-stage-num">
                                            <IconComponent size={14} />
                                            <span>STAGE {idx + 1}</span>
                                        </div>
                                        <span className="dsg-stage-name">{st.title}</span>
                                    </div>
                                    <div className="dsg-stage-meta">
                                        <span className="dsg-stage-sub">{st.subtitle}</span>
                                        <span className="dsg-stage-badge">
                                            {summary.mastered}/{summary.total} Ready
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* SVG Flow Edges */}
                    <svg
                        className="dsg-lines"
                        width="1460"
                        height={canvasHeight}
                    >
                        <defs>
                            <marker
                                id="dsg-arrow-default"
                                markerWidth="7"
                                markerHeight="7"
                                refX="6"
                                refY="3.5"
                                orient="auto"
                            >
                                <polygon points="0 0, 7 3.5, 0 7" fill="#94a3b8" />
                            </marker>

                            <marker
                                id="dsg-arrow-prereq"
                                markerWidth="8"
                                markerHeight="8"
                                refX="7"
                                refY="4"
                                orient="auto"
                            >
                                <polygon points="0 0, 8 4, 0 8" fill="#0d9488" />
                            </marker>

                            <marker
                                id="dsg-arrow-unlock"
                                markerWidth="8"
                                markerHeight="8"
                                refX="7"
                                refY="4"
                                orient="auto"
                            >
                                <polygon points="0 0, 8 4, 0 8" fill="#8b5cf6" />
                            </marker>

                            <marker
                                id="dsg-arrow-critical"
                                markerWidth="8"
                                markerHeight="8"
                                refX="7"
                                refY="4"
                                orient="auto"
                            >
                                <polygon points="0 0, 8 4, 0 8" fill="#f59e0b" />
                            </marker>
                        </defs>

                        {/* Background Swimlane Guides */}
                        {[0, 1, 2, 3, 4].map(idx => (
                            <rect
                                key={`col-bg-${idx}`}
                                x={40 + idx * 286 - 12}
                                y={80}
                                width={254}
                                height={canvasHeight - 100}
                                rx={16}
                                fill={idx % 2 === 0 ? 'rgba(248, 250, 252, 0.65)' : 'rgba(241, 245, 249, 0.4)'}
                                stroke="rgba(226, 232, 240, 0.6)"
                                strokeWidth="1"
                                strokeDasharray="4 4"
                            />
                        ))}

                        {/* Render All Edges */}
                        {edges.map((edge) => {
                            const { from, to, isCritical } = edge;
                            const x1 = from.x + from.width;
                            const y1 = from.y + from.height / 2;
                            const x2 = to.x;
                            const y2 = to.y + to.height / 2;
                            const dx = Math.max(36, (x2 - x1) * 0.45);

                            const normActive = activeSkillName ? normalize(activeSkillName) : null;
                            const isPrereqEdge = normActive && normalize(to.name) === normActive;
                            const isUnlockEdge = normActive && normalize(from.name) === normActive;
                            const isHighlighted = isPrereqEdge || isUnlockEdge;

                            let edgeClass = 'dsg-edge';
                            let marker = 'url(#dsg-arrow-default)';

                            if (isPrereqEdge) {
                                edgeClass = 'dsg-edge dsg-edge-prereq';
                                marker = 'url(#dsg-arrow-prereq)';
                            } else if (isUnlockEdge) {
                                edgeClass = 'dsg-edge dsg-edge-unlock';
                                marker = 'url(#dsg-arrow-unlock)';
                            } else if (criticalPathOnly && isCritical) {
                                edgeClass = 'dsg-edge dsg-edge-critical';
                                marker = 'url(#dsg-arrow-critical)';
                            } else if (criticalPathOnly || (activeSkillName && !isHighlighted)) {
                                edgeClass = 'dsg-edge dsg-edge-dimmed';
                            }

                            const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

                            return (
                                <path
                                    key={edge.id}
                                    d={pathD}
                                    className={edgeClass}
                                    markerEnd={marker}
                                />
                            );
                        })}
                    </svg>

                    {/* Render Stage Nodes */}
                    {positionedNodes.map((node) => {
                        const normName = normalize(node.name);
                        const isSelected = selected && normalize(selected) === normName;
                        const isHovered = hovered && normalize(hovered) === normName;
                        const isPrereq = prerequisites.has(normName);
                        const isUnlock = unlocks.has(normName);
                        const isActive = isSelected || isHovered;

                        let dimClass = '';
                        if (criticalPathOnly) {
                            const isCritNode = (
                                node.name === 'Programming Fundamentals' ||
                                node.name === 'JavaScript' ||
                                node.name === 'Node.js' ||
                                node.name === 'Express' ||
                                node.isTarget
                            );
                            if (!isCritNode) dimClass = 'dimmed';
                        } else if (activeSkillName && !isActive && !isPrereq && !isUnlock) {
                            dimClass = 'dimmed';
                        }

                        return (
                            <div
                                key={node.id || node.name}
                                className={[
                                    'dsg-node',
                                    `dsg-node-${node.state}`,
                                    node.isTarget ? 'dsg-node-target' : '',
                                    isActive ? 'active' : '',
                                    isPrereq ? 'is-prereq' : '',
                                    isUnlock ? 'is-unlock' : '',
                                    dimClass
                                ].filter(Boolean).join(' ')}
                                style={{
                                    left: `${node.x}px`,
                                    top: `${node.y}px`,
                                    width: `${node.width}px`,
                                    height: `${node.height}px`
                                }}
                                onMouseEnter={() => setHovered(node.name)}
                                onMouseLeave={() => setHovered(null)}
                                onClick={() => setSelected(node.name)}
                            >
                                {isPrereq && (
                                    <span className="dsg-relation-badge prereq">
                                        Prerequisite
                                    </span>
                                )}
                                {isUnlock && (
                                    <span className="dsg-relation-badge unlock">
                                        Unlocks Next
                                    </span>
                                )}

                                <div className="dsg-node-icon-box">
                                    {node.isTarget ? (
                                        <Trophy size={16} className="text-teal" />
                                    ) : node.state === 'mastered' ? (
                                        <CheckCircle2 size={16} className="text-emerald-600" />
                                    ) : node.state === 'developing' ? (
                                        <Circle size={15} className="text-amber-500 fill-amber-100" />
                                    ) : (
                                        <BookOpen size={15} className="text-slate-400" />
                                    )}
                                </div>

                                <div className="dsg-node-content">
                                    <div className="dsg-node-header">
                                        <strong className="dsg-node-name" title={node.name}>
                                            {node.name}
                                        </strong>
                                    </div>

                                    <div className="dsg-node-meta">
                                        <span className="dsg-node-category">{node.category}</span>
                                        <span className={`dsg-node-pill ${node.state}`}>
                                            {node.isTarget
                                                ? 'Milestone'
                                                : node.state === 'mastered'
                                                ? 'Mastered'
                                                : node.state === 'developing'
                                                ? `${node.score}%`
                                                : 'Ready'}
                                        </span>
                                    </div>

                                    <div className="dsg-node-track">
                                        <div
                                            className={`dsg-node-bar ${node.state}`}
                                            style={{ width: `${Math.max(8, node.score || 0)}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Slide-In Skill Intelligence Panel */}
            {selectedNode && (
                <aside className="dsg-drawer">
                    <div className="dsg-drawer-header">
                        <div className="dsg-drawer-title-wrap">
                            <span className="dsg-drawer-stage-tag">
                                Stage {selectedNode.stageId + 1} · {STAGES[selectedNode.stageId]?.title}
                            </span>
                            <h3>{selectedNode.name}</h3>
                        </div>
                        <button
                            type="button"
                            onClick={() => setSelected(null)}
                            className="dsg-drawer-close"
                            title="Close skill panel"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    <div className="dsg-drawer-body">
                        {/* Status Card */}
                        <div className="dsg-drawer-stat-card">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                    Proficiency Status
                                </span>
                                <span className={`dsg-status-badge ${selectedNode.state}`}>
                                    {selectedNode.state === 'mastered'
                                        ? '✓ Mastered'
                                        : selectedNode.state === 'developing'
                                        ? '● In Progress'
                                        : '○ Ready to Learn'}
                                </span>
                            </div>

                            <div className="dsg-drawer-progress-wrap mt-3">
                                <div className="flex justify-between text-xs mb-1.5">
                                    <span className="font-semibold text-slate-700">Skill Score</span>
                                    <strong className="text-slate-900">{selectedNode.score}% / 100%</strong>
                                </div>
                                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                                    <div
                                        className={`h-full rounded-full transition-all duration-500 ${
                                            selectedNode.state === 'mastered'
                                                ? 'bg-emerald-500'
                                                : selectedNode.state === 'developing'
                                                ? 'bg-amber-500'
                                                : 'bg-teal'
                                        }`}
                                        style={{ width: `${Math.max(6, selectedNode.score)}%` }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Prerequisites Checklist */}
                        <div className="dsg-drawer-section">
                            <h4 className="flex items-center justify-between text-xs font-bold text-slate-800 uppercase tracking-wider">
                                <span>Prerequisites Checklist</span>
                                <span className="text-[11px] font-normal text-slate-500">
                                    {selectedPrereqList.length === 0
                                        ? 'None (Foundational)'
                                        : `${selectedPrereqList.filter(p => p.score >= 80).length}/${selectedPrereqList.length} Met`}
                                </span>
                            </h4>

                            {selectedPrereqList.length === 0 ? (
                                <p className="dsg-empty-note">
                                    This is a foundational skill. You can start practicing it immediately without prior requirements.
                                </p>
                            ) : (
                                <div className="dsg-prereq-list">
                                    {selectedPrereqList.map((prereq) => {
                                        const isMet = prereq.score >= 80;
                                        return (
                                            <div
                                                key={prereq.name}
                                                className={`dsg-prereq-item ${isMet ? 'met' : 'pending'}`}
                                                onClick={() => setSelected(prereq.name)}
                                            >
                                                <div className="flex items-center gap-2">
                                                    {isMet ? (
                                                        <div className="dsg-prereq-check met">
                                                            <Check size={12} />
                                                        </div>
                                                    ) : (
                                                        <div className="dsg-prereq-check pending">
                                                            <Circle size={10} />
                                                        </div>
                                                    )}
                                                    <span className="font-semibold text-slate-800 text-xs">
                                                        {prereq.name}
                                                    </span>
                                                </div>
                                                <span className={`text-[11px] font-semibold ${isMet ? 'text-emerald-700' : 'text-amber-700'}`}>
                                                    {isMet ? 'Mastered' : `${prereq.score}% `}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Unlocks Next */}
                        <div className="dsg-drawer-section">
                            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                Unlocks in Your Roadmap
                            </h4>
                            {selectedUnlocksList.length === 0 ? (
                                <p className="dsg-empty-note">
                                    This skill directly crowns your target career competency milestone.
                                </p>
                            ) : (
                                <div className="dsg-unlock-chips">
                                    {selectedUnlocksList.map(un => (
                                        <button
                                            key={un.name}
                                            type="button"
                                            className="dsg-unlock-chip"
                                            onClick={() => setSelected(un.name)}
                                        >
                                            <span>{un.name}</span>
                                            <ChevronRight size={13} className="text-slate-400" />
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Action Footer */}
                    <div className="dsg-drawer-footer">
                        <button
                            type="button"
                            onClick={() => window.location.href = '/student/learn'}
                            className="dsg-btn-primary"
                        >
                            <span>Open Learning Modules</span>
                            <ArrowRight size={15} />
                        </button>

                        <button
                            type="button"
                            onClick={() => window.location.href = '/student/assessments'}
                            className="dsg-btn-secondary"
                        >
                            <span>Take Skill Assessment</span>
                            <ExternalLink size={14} />
                        </button>
                    </div>
                </aside>
            )}
        </section>
    );
}
