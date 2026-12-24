import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    ArrowRight,
    BriefcaseBusiness,
    Building2,
    Check,
    Code2,
    Compass,
    Cpu,
    FileCheck2,
    Globe,
    GraduationCap,
    Layers3,
    MapPin,
    Menu,
    Mic,
    ShieldCheck,
    Sparkles,
    Terminal,
    X
} from 'lucide-react';
import { Badge, GlassPanel } from '../components/UI';
import './landing.css';

const PORTAL_PREVIEWS = [
    {
        key: 'student',
        label: 'Student',
        icon: GraduationCap,
        route: 'skillbridge.ai/student/journey',
        eyebrow: 'STUDENT WORKSPACE',
        title: 'Skill Roadmaps, Career Goals & Evidence',
        tag: 'Personalized Learning OS',
        summary: 'Diagnose skill gaps against real role expectations, build reviewed projects, and assemble a verifiable skill passport.',
        modules: [
            {
                title: 'Guided Learning Roadmap',
                detail: 'Stage-by-stage technical milestones, practice tasks, and milestone verification.'
            },
            {
                title: 'Resume & ATS Studio',
                detail: 'Structured resume templates with version history and ATS keyword alignment.'
            },
            {
                title: 'Career Mentor & Recommendations',
                detail: 'Target-role goal tracking with contextual AI guidance grounded in profile evidence.'
            },
            {
                title: 'Job Marketplace & GitHub Sync',
                detail: 'Apply to verified postings with repository signals and skill proof attached.'
            }
        ]
    },
    {
        key: 'college',
        label: 'College',
        icon: Building2,
        route: 'skillbridge.ai/college/curriculum',
        eyebrow: 'COLLEGE & TPO PORTAL',
        title: 'Curriculum Alignment & Placement Drives',
        tag: 'Institutional Planning',
        summary: 'Compare academic syllabi with employer skill demand, manage campus drives, and spot cohort gaps early.',
        modules: [
            {
                title: 'Curriculum What-If Simulator',
                detail: 'Model syllabus updates against regional employer demand before faculty adoption.'
            },
            {
                title: 'Placement Drives & Partners',
                detail: 'Coordinate recruitment drives, company partners, and cohort eligibility workflows.'
            },
            {
                title: 'Early Warning & Rubric Reviews',
                detail: 'Identify learners needing support and review submitted project evidence.'
            },
            {
                title: 'Accreditation & Outcome Exports',
                detail: 'Generate structured PDF, CSV, and Excel reports for institutional records.'
            }
        ]
    },
    {
        key: 'industry',
        label: 'Industry',
        icon: BriefcaseBusiness,
        route: 'skillbridge.ai/industry/talent',
        eyebrow: 'INDUSTRY & RECRUITERS',
        title: 'Verified Talent Discovery & Workforce Signals',
        tag: 'Evidence-First Hiring',
        summary: 'Publish structured roles, evaluate candidates by verified projects and assessments, and share demand feedback.',
        modules: [
            {
                title: 'Recruiter Pipeline & Shortlists',
                detail: 'Filter candidates by verified competencies, GitHub activity, and rubric outcomes.'
            },
            {
                title: 'Role & Demand Publishing',
                detail: 'Specify clear technical requirements and track incoming student applications.'
            },
            {
                title: 'Workforce & District Analytics',
                detail: 'Explore regional skill availability and hiring overlap across Maharashtra districts.'
            },
            {
                title: 'College Connection Bridge',
                detail: 'Coordinate campus drives and provide curriculum feedback directly to institutions.'
            }
        ]
    },
    {
        key: 'coding',
        label: 'Coding',
        icon: Code2,
        route: 'skillbridge.ai/student/coding',
        eyebrow: 'CODING ARENA',
        title: 'Browser Code Execution, Contests & Practice',
        tag: 'Automated Test Evaluation',
        summary: 'Solve curated algorithmic and engineering challenges, run test suites in real time, and climb cohort leaderboards.',
        modules: [
            {
                title: 'Interactive Code Editor',
                detail: 'Multi-language workspace with syntax framing, sample fixtures, and instant runs.'
            },
            {
                title: 'Structured Problem Bank',
                detail: 'Topic-tagged challenges mapped to core software engineering competencies.'
            },
            {
                title: 'Timed Coding Contests',
                detail: 'Campus and practice challenges designed to validate applied problem solving.'
            },
            {
                title: 'Performance Leaderboard',
                detail: 'Transparent scoring based on passed test cases and verified submissions.'
            }
        ]
    },
    {
        key: 'mock-interview',
        label: 'Mock Interview',
        icon: Mic,
        route: 'skillbridge.ai/student/mock-interview',
        eyebrow: 'AI INTERVIEW STUDIO',
        title: 'Voice, Video Practice & Rubric Coaching',
        tag: 'Structured Feedback',
        summary: 'Practise technical and behavioral interviews with adaptive follow-up questions, STAR structure prompts, and playback.',
        modules: [
            {
                title: 'Live Voice & Video Practice',
                detail: 'Record practice sessions locally with pacing and clarity self-review cues.'
            },
            {
                title: 'Adaptive Follow-Up Prompts',
                detail: 'Role-tailored technical questions that probe reasoning and system trade-offs.'
            },
            {
                title: 'Transparent Rubric Scoring',
                detail: 'Practice estimates clearly separating structure, depth, and missing concepts.'
            },
            {
                title: 'Progress & Analytics History',
                detail: 'Track improvement across sessions without mistaking practice scores for guarantees.'
            }
        ]
    }
];

const FEATURE_CARDS = [
    {
        id: 'students',
        icon: GraduationCap,
        tone: 'teal',
        wide: true,
        title: 'Students: From Skill Diagnosis to Career Proof',
        description:
            'Every learner gets a unified workspace combining skill assessments, personalized learning roadmaps, ATS resume tooling, browser coding arenas, mock interviews, and verified job matching.',
        points: [
            'Target-role skill gap breakdown & personalized roadmap',
            'ATS resume builder with live preview & version snapshots',
            'Coding Arena, Mock Interview video practice & GitHub portfolio'
        ]
    },
    {
        id: 'colleges',
        icon: Building2,
        tone: 'amber',
        wide: false,
        title: 'Colleges & TPOs: Curriculum-to-Industry Alignment',
        description:
            'Equip placement cells and faculty with real syllabus coverage analysis, placement drive coordination, early-warning signals, and clean institutional exports.',
        points: [
            'What-if syllabus impact simulations',
            'Campus placement drives & employer partners',
            'NAAC/NEP-ready PDF, CSV & XLSX exports'
        ]
    },
    {
        id: 'industry',
        icon: BriefcaseBusiness,
        tone: 'coral',
        wide: false,
        title: 'Industry: Evidence-Backed Talent Discovery',
        description:
            'Move beyond keyword resumes. Inspect verified project rubrics, coding performance, and regional supply signals before scheduling interviews.',
        points: [
            'Structured job postings & candidate shortlisting',
            'Verified project & GitHub portfolio inspection',
            'Direct college partnership & feedback channels'
        ]
    },
    {
        id: 'certificates',
        icon: ShieldCheck,
        tone: 'teal',
        wide: false,
        title: 'Verified Certificates & Skill Passport',
        description:
            'Issue tamper-evident skill credentials with unique verification codes and scannable QR proofs that anyone can validate publicly without logging in.',
        points: [
            'Sanitized public verification ledger at /verify',
            'Issued strictly from completed projects & assessments',
            'Zero private PII exposed on public verification pages'
        ]
    },
    {
        id: 'ai-engine-card',
        icon: Cpu,
        tone: 'teal',
        wide: false,
        title: 'Resilient Multi-Provider AI Engine',
        description:
            'Task-based model routing, streaming guidance, context-budget trimming, and automatic provider failover keep mentoring and interview tools responsive.',
        points: [
            'Task-aware routing across configured LLM providers',
            'Quality evaluation & deterministic fallback responses',
            'Human-in-the-loop framing across academic & hiring flows'
        ]
    }
];

const MAHARASHTRA_CLUSTERS = [
    {
        district: 'Pune & Pimpri-Chinchwad',
        focus: 'Cloud engineering, automotive embedded systems, SaaS & full-stack product teams.'
    },
    {
        district: 'Mumbai & Navi Mumbai',
        focus: 'FinTech systems, enterprise data platforms, cybersecurity & logistics engineering.'
    },
    {
        district: 'Thane & Palghar',
        focus: 'Industrial automation, digital commerce infrastructure & QA engineering.'
    },
    {
        district: 'Nagpur & Vidarbha',
        focus: 'Enterprise IT delivery hubs, aerospace tooling & regional engineering talent.'
    },
    {
        district: 'Nashik & Chhatrapati Sambhajinagar',
        focus: 'Smart manufacturing, EV components, IoT telemetry & mechanical-software hybrids.'
    },
    {
        district: 'Kolhapur & Western Maharashtra',
        focus: 'Agri-tech analytics, foundry digitization & emerging regional software studios.'
    }
];

export default function Landing() {
    const navigate = useNavigate();
    const previewTabsId = useId();
    const verifyInputId = useId();
    const [activePortalKey, setActivePortalKey] = useState('student');
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [verifyCode, setVerifyCode] = useState('');

    const activePreview =
        PORTAL_PREVIEWS.find((item) => item.key === activePortalKey) || PORTAL_PREVIEWS[0];

    const handleTabKeyDown = (event, index) => {
        let nextIndex = null;
        if (event.key === 'ArrowRight') {
            nextIndex = (index + 1) % PORTAL_PREVIEWS.length;
        } else if (event.key === 'ArrowLeft') {
            nextIndex = (index - 1 + PORTAL_PREVIEWS.length) % PORTAL_PREVIEWS.length;
        } else if (event.key === 'Home') {
            nextIndex = 0;
        } else if (event.key === 'End') {
            nextIndex = PORTAL_PREVIEWS.length - 1;
        }
        if (nextIndex !== null) {
            event.preventDefault();
            setActivePortalKey(PORTAL_PREVIEWS[nextIndex].key);
        }
    };

    const handleVerifySubmit = (event) => {
        event.preventDefault();
        const trimmed = verifyCode.trim();
        if (trimmed) {
            navigate(`/verify/${encodeURIComponent(trimmed)}`);
        } else {
            navigate('/verify');
        }
    };

    return (
        <div className="landing-page">
            <a className="landing-skip" href="#main-content">
                Skip to main content
            </a>

            {/* Sticky Glassmorphism Top Navigation */}
            <header
                className="landing-nav"
                onKeyDown={(event) => {
                    if (event.key === 'Escape' && mobileMenuOpen) {
                        setMobileMenuOpen(false);
                    }
                }}
            >
                <div className="landing-container">
                    <div className="landing-nav-inner">
                        <Link to="/" className="landing-brand" aria-label="SkillBridge AI Home">
                            <span className="landing-brand-mark" aria-hidden="true">
                                <Layers3 size={19} strokeWidth={2.1} />
                            </span>
                            <span>SkillBridge</span>
                            <span className="landing-brand-dot" aria-hidden="true">.</span>
                        </Link>

                        <nav className="landing-nav-links" aria-label="Primary navigation">
                            <a className="landing-nav-link" href="#platform">Platform</a>
                            <a className="landing-nav-link" href="#portals">Portals</a>
                            <a className="landing-nav-link" href="#ai-engine">AI Engine</a>
                            <Link className="landing-nav-link" to="/verify">Verify Certificate</Link>
                        </nav>

                        <div className="landing-nav-actions">
                            <Link className="landing-btn-ghost" to="/login">Sign In</Link>
                            <Link className="landing-btn-primary" to="/register">
                                Get Started
                                <ArrowRight size={16} aria-hidden="true" />
                            </Link>
                        </div>

                        <button
                            type="button"
                            className="landing-mobile-toggle"
                            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                            aria-expanded={mobileMenuOpen}
                            aria-controls="landing-mobile-menu"
                            onClick={() => setMobileMenuOpen((prev) => !prev)}
                        >
                            {mobileMenuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
                        </button>
                    </div>

                    {mobileMenuOpen && (
                        <nav
                            id="landing-mobile-menu"
                            aria-label="Mobile navigation"
                            className="landing-mobile-drawer"
                        >
                            <a href="#platform" onClick={() => setMobileMenuOpen(false)}>Platform</a>
                            <a href="#portals" onClick={() => setMobileMenuOpen(false)}>Portals</a>
                            <a href="#ai-engine" onClick={() => setMobileMenuOpen(false)}>AI Engine</a>
                            <Link to="/verify" onClick={() => setMobileMenuOpen(false)}>Verify Certificate</Link>
                            <Link to="/login" onClick={() => setMobileMenuOpen(false)}>Sign In</Link>
                            <Link
                                to="/register"
                                className="landing-btn-primary mt-1"
                                onClick={() => setMobileMenuOpen(false)}
                            >
                                Get Started
                                <ArrowRight size={16} aria-hidden="true" />
                            </Link>
                        </nav>
                    )}
                </div>
            </header>

            <main id="main-content" tabIndex={-1}>
                {/* Editorial Hero + Interactive Portal Preview Switcher */}
                <section id="platform" className="landing-hero">
                    <div className="landing-container">
                        <div className="landing-hero-grid">
                            <div className="sb-fade-up">
                                <span className="landing-eyebrow">
                                    <Sparkles size={13} aria-hidden="true" />
                                    SkillBridge AI · Campus-to-Industry Platform
                                </span>

                                <h1 className="landing-hero-title">
                                    Turn verified skills into measurable <em>career proof.</em>
                                </h1>

                                <p className="landing-hero-subtitle">
                                    One connected light-weight operating system uniting Students, Colleges, and Industry
                                    across personalized roadmaps, coding assessments, AI interview coaching, syllabus
                                    alignment, and publicly verifiable skill certificates.
                                </p>

                                <div className="landing-hero-cta">
                                    <Link to="/register" className="landing-btn-primary">
                                        Get Started
                                        <ArrowRight size={17} aria-hidden="true" />
                                    </Link>
                                    <Link to="/login" className="landing-btn-ghost">
                                        Sign In
                                    </Link>
                                    <Link
                                        to="/verify"
                                        className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-semibold text-tealDark hover:underline"
                                    >
                                        <FileCheck2 size={16} aria-hidden="true" />
                                        Verify Certificate
                                    </Link>
                                </div>

                                <div className="landing-capability-strip" aria-label="Platform capabilities overview">
                                    <div className="landing-capability-item">
                                        <strong>3 Dedicated Portals</strong>
                                        <span>Student, College & Industry workspaces</span>
                                    </div>
                                    <div className="landing-capability-item">
                                        <strong>4 Regional Languages</strong>
                                        <span>English, मराठी, हिन्दी & తెలుగు support</span>
                                    </div>
                                    <div className="landing-capability-item">
                                        <strong>QR Credential Proof</strong>
                                        <span>Public verification without PII exposure</span>
                                    </div>
                                    <div className="landing-capability-item">
                                        <strong>36 District Contexts</strong>
                                        <span>Maharashtra regional demand mapping</span>
                                    </div>
                                </div>
                            </div>

                            {/* Interactive Portal Preview Switcher */}
                            <div className="landing-preview-shell sb-fade-up" aria-label="Interactive portal preview">
                                <div className="landing-preview-chrome">
                                    <div className="landing-chrome-dots" aria-hidden="true">
                                        <span />
                                        <span />
                                        <span />
                                    </div>
                                    <span className="landing-chrome-route">{activePreview.route}</span>
                                </div>

                                <div
                                    role="tablist"
                                    aria-label="Portal preview switcher"
                                    className="landing-preview-tabs"
                                >
                                    {PORTAL_PREVIEWS.map((portal, index) => {
                                        const Icon = portal.icon;
                                        const isActive = portal.key === activePreview.key;
                                        return (
                                            <button
                                                key={portal.key}
                                                id={`${previewTabsId}-tab-${portal.key}`}
                                                type="button"
                                                role="tab"
                                                aria-selected={isActive}
                                                aria-controls={`${previewTabsId}-panel-${portal.key}`}
                                                tabIndex={isActive ? 0 : -1}
                                                onClick={() => setActivePortalKey(portal.key)}
                                                onKeyDown={(event) => handleTabKeyDown(event, index)}
                                                className={`landing-preview-tab ${isActive ? 'is-active' : ''}`}
                                            >
                                                <Icon size={15} aria-hidden="true" />
                                                <span>{portal.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div
                                    role="tabpanel"
                                    id={`${previewTabsId}-panel-${activePreview.key}`}
                                    aria-labelledby={`${previewTabsId}-tab-${activePreview.key}`}
                                    className="landing-preview-body"
                                >
                                    <div className="landing-preview-header">
                                        <div>
                                            <p className="workspace-eyebrow">{activePreview.eyebrow}</p>
                                            <h2>{activePreview.title}</h2>
                                        </div>
                                        <span className="landing-preview-tag">{activePreview.tag}</span>
                                    </div>

                                    <p className="mb-4 text-body-sm leading-relaxed text-ink-soft">
                                        {activePreview.summary}
                                    </p>

                                    <div className="landing-preview-modules">
                                        {activePreview.modules.map((mod) => (
                                            <div key={mod.title} className="landing-preview-module">
                                                <strong>{mod.title}</strong>
                                                <p>{mod.detail}</p>
                                            </div>
                                        ))}
                                    </div>

                                    <p className="landing-preview-note">
                                        Interactive capability preview — illustrates available workspace modules, not live user metrics.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Feature Architecture Showcase */}
                <section id="portals" className="landing-section">
                    <div className="landing-container">
                        <div className="landing-section-head">
                            <p className="workspace-eyebrow">SYSTEM ARCHITECTURE</p>
                            <h2>Built around verifiable evidence for every stakeholder.</h2>
                            <p>
                                Instead of disconnected career blogs or opaque scores, SkillBridge AI links student practice,
                                academic curriculum planning, and industry hiring through transparent records.
                            </p>
                        </div>

                        <div className="landing-architecture-grid">
                            {FEATURE_CARDS.map((card) => {
                                const Icon = card.icon;
                                const iconToneClass =
                                    card.tone === 'coral'
                                        ? 'landing-feature-icon landing-feature-icon--coral'
                                        : card.tone === 'amber'
                                        ? 'landing-feature-icon landing-feature-icon--amber'
                                        : 'landing-feature-icon';

                                return (
                                    <article
                                        key={card.id}
                                        className={`landing-feature-card ${card.wide ? 'landing-feature-card--wide' : ''}`}
                                    >
                                        <div className={iconToneClass} aria-hidden="true">
                                            <Icon size={20} strokeWidth={2} />
                                        </div>
                                        <h3>{card.title}</h3>
                                        <p>{card.description}</p>
                                        <ul className="landing-feature-list">
                                            {card.points.map((point) => (
                                                <li key={point}>
                                                    <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                                                    <span>{point}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </article>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* AI Engine & Public Certificate Verification */}
                <section id="ai-engine" className="landing-section">
                    <div className="landing-container">
                        <div className="landing-split-grid">
                            <GlassPanel variant="elevated" padding="lg" as="article">
                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                    <span className="workspace-eyebrow">AI ENGINE ARCHITECTURE</span>
                                    <Badge variant="default">Multi-Provider Failover</Badge>
                                </div>
                                <h2 className="display text-display-md font-semibold text-ink">
                                    Task-routed AI guidance with deterministic guardrails.
                                </h2>
                                <p className="mt-2.5 text-body leading-relaxed text-ink-soft">
                                    The SkillBridge AI engine routes requests by task complexity, trims conversation context
                                    within strict token budgets, streams responses cleanly, and falls back deterministically
                                    when external LLM providers are unavailable.
                                </p>

                                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <div className="rounded-xl border border-borderSoft bg-paper/80 p-3.5">
                                        <div className="flex items-center gap-2 text-body-sm font-semibold text-ink">
                                            <Compass size={16} className="text-teal" aria-hidden="true" />
                                            <span>Model Router</span>
                                        </div>
                                        <p className="mt-1 text-caption text-muted">
                                            Matches career mentoring, interview rubrics, and code feedback to appropriate models.
                                        </p>
                                    </div>
                                    <div className="rounded-xl border border-borderSoft bg-paper/80 p-3.5">
                                        <div className="flex items-center gap-2 text-body-sm font-semibold text-ink">
                                            <Terminal size={16} className="text-teal" aria-hidden="true" />
                                            <span>Quality Evaluator</span>
                                        </div>
                                        <p className="mt-1 text-caption text-muted">
                                            Validates structured JSON outputs and prevents ungrounded claims in learner feedback.
                                        </p>
                                    </div>
                                </div>

                                <p className="mt-4 text-caption text-muted">
                                    Governance principle: AI outputs assist practice and planning; faculty approvals and hiring
                                    selections remain human-reviewed.
                                </p>
                            </GlassPanel>

                            <GlassPanel id="verify-certificate" variant="elevated" padding="lg" as="article">
                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                    <span className="workspace-eyebrow">PUBLIC CREDENTIAL LEDGER</span>
                                    <Badge variant="amber">Public Verification</Badge>
                                </div>
                                <h2 className="display text-display-md font-semibold text-ink">
                                    Verify a SkillBridge Certificate
                                </h2>
                                <p className="mt-2.5 text-body leading-relaxed text-ink-soft">
                                    Employers and academic reviewers can confirm certificate authenticity using a public
                                    verification code. Only sanitized credential metadata is shown—never private emails or PII.
                                </p>

                                <form onSubmit={handleVerifySubmit} className="landing-verify-form">
                                    <label htmlFor={verifyInputId} className="sb-sr-only">
                                        Certificate verification code
                                    </label>
                                    <input
                                        id={verifyInputId}
                                        type="text"
                                        value={verifyCode}
                                        onChange={(event) => setVerifyCode(event.target.value)}
                                        placeholder="Enter certificate code (e.g. SB-CERT-2026)"
                                        className="landing-verify-input"
                                    />
                                    <button type="submit" className="landing-btn-primary">
                                        Verify Credential
                                        <ArrowRight size={16} aria-hidden="true" />
                                    </button>
                                </form>

                                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-borderSoft pt-4 text-caption text-muted">
                                    <span className="inline-flex items-center gap-1.5">
                                        <ShieldCheck size={15} className="text-teal" aria-hidden="true" />
                                        Backed by GET /api/certificates/verify/:code
                                    </span>
                                    <Link to="/verify" className="font-semibold text-tealDark hover:underline">
                                        Open verification portal →
                                    </Link>
                                </div>
                            </GlassPanel>
                        </div>
                    </div>
                </section>

                {/* Maharashtra Regional Alignment Highlight */}
                <section id="maharashtra" className="landing-section">
                    <div className="landing-container">
                        <div className="landing-maharashtra-panel">
                            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                                <div className="max-w-2xl">
                                    <span className="workspace-eyebrow">REGIONAL ALIGNMENT · MAHARASHTRA</span>
                                    <h2 className="display mt-1.5 text-display-lg font-semibold text-ink">
                                        Designed for Maharashtra’s campus & industrial corridors.
                                    </h2>
                                    <p className="mt-2 text-body leading-relaxed text-ink-soft">
                                        District skill heatmaps and hiring opportunity views help colleges and employers align
                                        technical training with local demand across metropolitan and tier-2/tier-3 clusters,
                                        with multilingual UI support in English, Marathi, Hindi, and Telugu.
                                    </p>
                                </div>
                                <div className="inline-flex items-center gap-2 rounded-full border border-teal/20 bg-white/85 px-4 py-2 text-body-sm font-semibold text-tealDark">
                                    <Globe size={16} aria-hidden="true" />
                                    <span>EN · मराठी · हिन्दी · తెలుగు</span>
                                </div>
                            </div>

                            <div className="landing-district-grid">
                                {MAHARASHTRA_CLUSTERS.map((cluster) => (
                                    <div key={cluster.district} className="landing-district-card">
                                        <strong>
                                            <MapPin size={15} className="text-coral" aria-hidden="true" />
                                            <span>{cluster.district}</span>
                                        </strong>
                                        <span>{cluster.focus}</span>
                                    </div>
                                ))}
                            </div>

                            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border/70 pt-5">
                                <p className="text-caption text-muted">
                                    Regional views compare recorded institutional and employer inputs as planning signals rather than placement guarantees.
                                </p>
                                <div className="flex flex-wrap gap-3">
                                    <Link to="/login" className="landing-btn-ghost">Sign In</Link>
                                    <Link to="/register" className="landing-btn-primary">
                                        Create Workspace
                                        <ArrowRight size={16} aria-hidden="true" />
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="landing-footer">
                <div className="landing-container">
                    <div className="landing-footer-inner">
                        <div className="flex items-center gap-3">
                            <span className="landing-brand-mark" aria-hidden="true">
                                <Layers3 size={17} />
                            </span>
                            <div>
                                <strong className="display text-base font-semibold text-ink">SkillBridge AI</strong>
                                <p className="text-caption text-muted">Skills. Practice. Evidence.</p>
                            </div>
                        </div>

                        <nav className="landing-footer-links" aria-label="Footer navigation">
                            <a href="#platform">Platform</a>
                            <a href="#portals">Portals</a>
                            <a href="#ai-engine">AI Engine</a>
                            <Link to="/verify">Verify Certificate</Link>
                            <Link to="/login">Sign In</Link>
                            <Link to="/register">Get Started</Link>
                        </nav>
                    </div>
                </div>
            </footer>
        </div>
    );
}
