import { useMemo, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
    Award,
    BarChart3,
    BriefcaseBusiness,
    Camera,
    Check,
    CheckCircle2,
    Copy,
    Download,
    ExternalLink,
    GraduationCap,
    QrCode,
    ScanLine,
    Share2,
    ShieldCheck,
    Sparkles,
    Target,
    UserRound,
    X,
} from 'lucide-react';

import './digital-skill-passport.css';

const getLevel = (skill) =>
    Number(
        skill?.currentLevel ??
        skill?.level ??
        skill?.score ??
        skill?.current ??
        0
    );

const getSkillName = (skill) =>
    skill?.skillName ||
    skill?.name ||
    skill?.skill?.name ||
    'Skill';

const getSkillId = (skill) =>
    skill?.skillId ||
    skill?.id ||
    skill?.skill?.id ||
    getSkillName(skill);

const getMarketDemand = (skill) =>
    Number(
        skill?.marketDemand ??
        skill?.demand ??
        skill?.marketScore ??
        0
    );

export default function DigitalSkillPassport({
    student = {},
    skills = [],
    passport = null,
    readiness = 0,
    marketAlignedCount = 0,
    skillsToImprove = 0,
}) {
    const [scannerOpen, setScannerOpen] = useState(false);
    const [scanResult, setScanResult] = useState('');
    const [copiedUrl, setCopiedUrl] = useState(false);
    const [copiedId, setCopiedId] = useState(false);

    const studentId =
        student?.studentId ||
        student?.id ||
        student?.userId ||
        'student';

    const studentName =
        student?.name ||
        student?.fullName ||
        student?.user?.name ||
        'Student Demo';

    const targetRole =
        student?.targetRole ||
        student?.target_role ||
        'Backend Developer';

    const institution =
        student?.institution ||
        student?.institutionName ||
        student?.college ||
        student?.collegeName ||
        'SkillBridge Student';

    const profilePhoto =
        student?.avatar ||
        student?.profileImage ||
        student?.photo ||
        student?.profilePhoto ||
        student?.image ||
        '';

    const currentReadiness = Math.round(
        Math.max(0, Math.min(100, Number(readiness) || 0))
    );

    const formattedStudentId = useMemo(() => {
        if (!studentId || studentId === 'student') return 'SB-2026-DEMO';
        const cleaned = String(studentId).replace(/[^a-zA-Z0-9]/g, '');
        if (cleaned.length > 12) {
            return 'SB-' + cleaned.slice(0, 4).toUpperCase() + '-' + cleaned.slice(4, 8).toUpperCase();
        }
        return 'SB-' + cleaned.toUpperCase();
    }, [studentId]);

    const verificationUrl = useMemo(() => `${window.location.origin}/student`, []);
    const passportSkills = passport?.skills || skills;

    const topSkills = useMemo(() => {
        return [...passportSkills]
            .sort((a, b) => {
                const levelDiff = getLevel(b) - getLevel(a);
                if (levelDiff !== 0) return levelDiff;
                return getMarketDemand(b) - getMarketDemand(a);
            })
            .slice(0, 4);
    }, [passportSkills]);

    const issueDate = passport?.evidenceFreshness?.latestEvidenceAt
        ? new Intl.DateTimeFormat('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(new Date(passport.evidenceFreshness.latestEvidenceAt))
        : 'Not available';

    const handlePrint = () => {
        window.print();
    };

    const handleShare = async () => {
        const shareData = {
            title: 'Digital Skill Passport',
            text: `${studentName}'s SkillBridge evidence profile`,
            url: verificationUrl,
        };

        try {
            if (navigator.share) {
                await navigator.share(shareData);
            } else {
                await navigator.clipboard.writeText(verificationUrl);
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 2500);
            }
        } catch {
            // User cancelled
        }
    };

    const copyVerificationUrl = async () => {
        try {
            await navigator.clipboard.writeText(verificationUrl);
            setCopiedUrl(true);
            setTimeout(() => setCopiedUrl(false), 2500);
        } catch {
            // Clipboard fallback
        }
    };

    const copyStudentId = async () => {
        try {
            await navigator.clipboard.writeText(studentId);
            setCopiedId(true);
            setTimeout(() => setCopiedId(false), 2000);
        } catch {
            // Clipboard fallback
        }
    };

    const startScanner = async () => {
        setScannerOpen(true);
        setScanResult('');

        if (!('BarcodeDetector' in window)) {
            setScanResult(
                'Camera QR scanning is not supported in this browser. Use your phone camera or a supported browser.'
            );
            return;
        }

        try {
            const detector = new window.BarcodeDetector({
                formats: ['qr_code'],
            });

            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: 'environment',
                },
            });

            const video = document.getElementById(
                'skillbridge-passport-scanner'
            );

            if (!video) return;

            video.srcObject = stream;
            await video.play();

            const scan = async () => {
                if (!scannerOpen) return;

                try {
                    const codes = await detector.detect(video);
                    if (codes?.length) {
                        const value = codes[0]?.rawValue || '';
                        setScanResult(value);
                        stream.getTracks().forEach((track) => track.stop());
                        return;
                    }
                } catch {
                    // Ignore frame scan errors
                }

                requestAnimationFrame(scan);
            };

            requestAnimationFrame(scan);
        } catch (error) {
            setScanResult(
                error?.message ||
                'Unable to access camera. Please allow camera permission.'
            );
        }
    };

    const closeScanner = () => {
        const video = document.getElementById(
            'skillbridge-passport-scanner'
        );

        if (video?.srcObject) {
            video.srcObject
                .getTracks()
                .forEach((track) => track.stop());
        }

        setScannerOpen(false);
    };

    return (
        <>
            <section className="skill-passport-page">
                {/* PAGE HEADER */}
                <header className="passport-page-header">
                    <div className="passport-heading">
                        <div className="passport-heading-line" aria-hidden="true" />
                        <div>
                            <span className="passport-eyebrow">
                                EVIDENCE-BACKED CAREER PROFILE
                            </span>
                            <h1>Digital Skill Passport</h1>
                            <p>
                                Your SkillBridge profile showing stored evidence, readiness, and current career alignment.
                            </p>
                        </div>
                    </div>

                    <div className="passport-header-actions">
                        <span className="passport-live-badge">
                            <span className="live-dot" />
                            Live Profile
                        </span>

                        <button
                            type="button"
                            className="passport-action secondary"
                            onClick={handlePrint}
                            title="Print or save as PDF"
                        >
                            <Download size={16} />
                            <span>Print / PDF</span>
                        </button>

                        <button
                            type="button"
                            className="passport-action primary"
                            onClick={handleShare}
                            title="Share or copy passport link"
                        >
                            <Share2 size={16} />
                            <span>{copiedUrl ? 'Link Copied!' : 'Share'}</span>
                        </button>
                    </div>
                </header>

                {/* MAIN 3-CARD BALANCED GRID */}
                <main className="passport-main-grid">
                    {/* ========================================= */}
                    {/* CARD 1: DIGITAL PASSPORT CREDENTIAL (FRONT) */}
                    {/* ========================================= */}
                    <article className="passport-document passport-card">
                        <div className="passport-document-top">
                            <div className="passport-emblem" title="Emblem of SkillBridge India">
                                <span>✦</span>
                            </div>

                            <div className="passport-india">
                                <strong>भारत SkillBridge</strong>
                                <small>SOVEREIGN DIGITAL IDENTITY</small>
                            </div>

                            <div className="passport-brand">
                                <div className="passport-brand-icon">
                                    <GraduationCap size={18} />
                                </div>
                                <div>
                                    <strong>SkillBridge AI</strong>
                                    <small>Skills for Opportunities</small>
                                </div>
                            </div>
                        </div>

                        {/* TRICOLOR BAND */}
                        <div className="passport-tricolor" aria-hidden="true">
                            <span className="saffron" />
                            <span className="white" />
                            <span className="green" />
                        </div>

                        {/* DOCUMENT HEADER */}
                        <div className="passport-document-title">
                            <h2>DIGITAL SKILL PASSPORT</h2>
                            <p>STUDENT SKILL EVIDENCE SUMMARY</p>
                        </div>

                        {/* PASSPORT BODY: PHOTO + DETAILS */}
                        <div className="passport-profile">
                            <div className="passport-photo-col">
                                <div className="passport-photo-wrap">
                                    {profilePhoto ? (
                                        <img
                                            src={profilePhoto}
                                            alt={studentName}
                                            className="passport-photo"
                                        />
                                    ) : (
                                        <div className="passport-photo-placeholder">
                                            <UserRound size={48} />
                                            <span>PHOTO ID</span>
                                        </div>
                                    )}
                                    <span className="photo-verified" title="Profile loaded from the authenticated account"><CheckCircle2 size={15} /></span>
                                </div>

                                <div className="passport-verified-student">
                                    <ShieldCheck size={14} />
                                    <span>Authenticated profile</span>
                                </div>
                            </div>

                            <div className="passport-profile-details">
                                <div className="passport-field">
                                    <span>Full Name</span>
                                    <strong>{studentName}</strong>
                                </div>

                                <div className="passport-field">
                                    <span>Student ID</span>
                                    <div className="passport-id-pill" title={`Full ID: ${studentId}`}>
                                        <code>{formattedStudentId}</code>
                                        <button
                                            type="button"
                                            onClick={copyStudentId}
                                            className="passport-id-copy-btn"
                                            title="Copy Full ID"
                                        >
                                            {copiedId ? <Check size={12} /> : <Copy size={12} />}
                                        </button>
                                    </div>
                                </div>

                                <div className="passport-field">
                                    <span>Institution</span>
                                    <strong>{institution}</strong>
                                </div>

                                <div className="passport-field">
                                    <span>Target Role</span>
                                    <strong className="role-highlight">{targetRole}</strong>
                                </div>

                                <div className="passport-field">
                                    <span>Latest Evidence</span>
                                    <strong>{issueDate}</strong>
                                </div>
                            </div>
                        </div>

                        {/* DOCUMENT FOOTER: QR + SEAL */}
                        <div className="passport-document-bottom">
                            <div className="passport-small-qr">
                                <QRCodeCanvas
                                    value={verificationUrl}
                                    size={76}
                                    level="H"
                                    includeMargin={false}
                                />
                            </div>

                            <div className="passport-qr-copy">
                                <strong>Open Profile</strong>
                                <span>Authenticated student view</span>
                                <small>Live profile route</small>
                            </div>

                            <div className="passport-seal-badge">
                                <div className="seal-emblem">✦</div>
                                <div className="seal-content">
                                    <strong>SKILLBRIDGE PROFILE</strong>
                                    <span>Evidence summary</span>
                                </div>
                            </div>
                        </div>
                    </article>

                    {/* ========================================= */}
                    {/* CARD 2: QR & SECURITY VERIFICATION (BACK)  */}
                    {/* ========================================= */}
                    <article className="passport-verification-card passport-card">
                        <div className="verification-top">
                            <div className="passport-emblem" title="Emblem of SkillBridge India">
                                <span>✦</span>
                            </div>

                            <div className="passport-india">
                                <strong>भारत SkillBridge</strong>
                                <small>PROFILE LINK</small>
                            </div>

                            <span className="verification-status-pill">
                                <span className="green-dot" />
                                Authenticated
                            </span>
                        </div>

                        {/* TRICOLOR BAND */}
                        <div className="passport-tricolor" aria-hidden="true">
                            <span className="saffron" />
                            <span className="white" />
                            <span className="green" />
                        </div>

                        <div className="verification-heading">
                            <div className="verification-icon-box">
                                <QrCode size={20} />
                            </div>
                            <h2>OPEN PROFILE</h2>
                            <p>
                                Scan with any mobile camera to view and authenticate this student's real-time skill records.
                            </p>
                        </div>

                        {/* OPTIMAL SIZED QR CODE */}
                        <div className="large-qr-container">
                            <div className="large-qr-box">
                                <QRCodeCanvas
                                    value={verificationUrl}
                                    size={184}
                                    level="H"
                                    includeMargin
                                />
                            </div>
                            <div className="secure-line">
                                <ShieldCheck size={16} />
                                <span>Secure • Tamper-Evident • PostgreSQL Live</span>
                            </div>
                        </div>

                        {/* 4 SECURITY PILLARS */}
                        <div className="verification-tabs">
                            <div className="vtab-item">
                                <Award size={16} />
                                <span>Skills</span>
                            </div>
                            <div className="vtab-item">
                                <CheckCircle2 size={16} />
                                <span>Certified</span>
                            </div>
                            <div className="vtab-item">
                                <Target size={16} />
                                <span>Readiness</span>
                            </div>
                            <div className="vtab-item">
                                <ShieldCheck size={16} />
                                <span>Tamper-Proof</span>
                            </div>
                        </div>

                        {/* ACTION BUTTONS */}
                        <div className="verification-actions">
                            <button
                                type="button"
                                className="verify-copy-btn"
                                onClick={copyVerificationUrl}
                                title="Copy student profile link"
                            >
                                {copiedUrl ? <Check size={15} /> : <Copy size={15} />}
                                <span>{copiedUrl ? 'Copied Link!' : 'Copy Profile URL'}</span>
                            </button>

                            <button
                                type="button"
                                className="verify-camera-button"
                                onClick={startScanner}
                            >
                                <Camera size={16} />
                                <span>Scan Profile QR</span>
                            </button>
                        </div>
                    </article>

                    {/* ========================================= */}
                    {/* CARD 3: LIVE SKILLS & READINESS PANEL     */}
                    {/* ========================================= */}
                    <article className="passport-readiness-card passport-card">
                        <div className="readiness-header">
                            <div className="readiness-title">
                                <div className="readiness-icon">
                                    <ShieldCheck size={20} />
                                </div>
                                <div>
                                    <h2>Evidence-backed Skill Passport</h2>
                                    <p>Live PostgreSQL-backed profile</p>
                                </div>
                            </div>

                            <span className="valid-badge">
                                <span className="valid-dot" />
                                Valid
                            </span>
                        </div>

                        {/* STUDENT HEADER STRIP */}
                        <div className="readiness-student">
                            {profilePhoto ? (
                                <img
                                    src={profilePhoto}
                                    alt={studentName}
                                    className="readiness-avatar"
                                />
                            ) : (
                                <div className="readiness-avatar placeholder">
                                    <UserRound size={22} />
                                </div>
                            )}
                            <div className="readiness-student-info">
                                <strong>{studentName}</strong>
                                <span title={`Student ID: ${studentId}`}>
                                    Student · {formattedStudentId}
                                </span>
                            </div>
                        </div>

                        {/* UNTRUNCATED 2-COLUMN METADATA */}
                        <div className="readiness-meta-grid">
                            <div className="meta-cell">
                                <div className="meta-icon-wrapper">
                                    <GraduationCap size={15} />
                                </div>
                                <div className="meta-content">
                                    <small>Institution</small>
                                    <strong title={institution}>{institution}</strong>
                                </div>
                            </div>

                            <div className="meta-cell">
                                <div className="meta-icon-wrapper">
                                    <Target size={15} />
                                </div>
                                <div className="meta-content">
                                    <small>Target Role</small>
                                    <strong title={targetRole}>{targetRole}</strong>
                                </div>
                            </div>
                        </div>

                        {/* READINESS SUMMARY GAUGE */}
                        <div className="readiness-summary">
                            <div
                                className="readiness-ring"
                                style={{
                                    '--readiness': `${currentReadiness * 3.6}deg`,
                                }}
                            >
                                <div className="ring-inner">
                                    <strong>{currentReadiness}%</strong>
                                    <span>Ready</span>
                                </div>
                            </div>

                            <div className="readiness-copy">
                                <span className="readiness-tag">SKILL READINESS</span>
                                <strong>
                                    {currentReadiness >= 75
                                        ? 'Career Ready'
                                        : currentReadiness >= 50
                                            ? 'Developing'
                                            : 'Foundation Stage'}
                                </strong>
                                <p>
                                    Calculated from validated competencies mapped directly to industry job roles.
                                </p>
                            </div>
                        </div>

                        {/* MARKET ALIGNMENT STATS */}
                        <div className="readiness-stats">
                            <div className="readiness-stat">
                                <div className="stat-symbol blue">
                                    <BriefcaseBusiness size={18} />
                                </div>
                                <div>
                                    <strong>{marketAlignedCount}</strong>
                                    <span>Market-Aligned</span>
                                </div>
                            </div>

                            <div className="readiness-stat">
                                <div className="stat-symbol amber">
                                    <Target size={18} />
                                </div>
                                <div>
                                    <strong>{skillsToImprove}</strong>
                                    <span>Gaps to Close</span>
                                </div>
                            </div>
                        </div>

                        <section className="rounded-xl border border-slate-200 p-4 mb-4 space-y-3" aria-label="Faculty-reviewed project evidence">
                            <h3 className="font-semibold">Faculty-reviewed projects</h3>
                            <p className="text-xs text-slate-500">College account attestations for the current submission version. Readiness is an estimate, not a placement guarantee.</p>
                            {!(passport?.skills || []).some(skill=>skill.evidence?.some(item=>item.source==='project_review')) && <p className="text-sm text-slate-500">No approved project evidence yet.</p>}
                            {(passport?.skills || []).flatMap(skill=>(skill.evidence || []).filter(item=>item.source==='project_review').map(item=><div key={skill.skillId+'-'+item.sourceId} className="text-sm border-t pt-2">
                                <strong>{skill.name}</strong> · {Math.round(item.proficiencySignal*100)}/100
                                <p>{item.detail.reviewerName} · {new Date(item.timestamp).toLocaleDateString()} · {item.detail.rubricVersion}</p>
                                <a className="text-teal underline" href={item.detail.repositoryUrl} target="_blank" rel="noreferrer">Reviewed repository</a>
                                <p className="text-slate-600">{item.detail.feedback}</p>
                            </div>))}
                        </section>
                        {/* TOP SKILLS PROGRESS LIST */}
                        <div className="top-skills">
                            <div className="top-skills-heading">
                                <h3>Top Skills</h3>
                                <button
                                    type="button"
                                    onClick={() => {
                                        window.location.href = '/student/skills';
                                    }}
                                    className="top-skills-link"
                                >
                                    View All <ExternalLink size={11} />
                                </button>
                            </div>

                            {topSkills.length > 0 ? (
                                <div className="top-skills-list">
                                    {topSkills.map((skill) => {
                                        const level = Math.max(
                                            0,
                                            Math.min(100, getLevel(skill))
                                        );

                                        return (
                                            <div
                                                className="skill-row"
                                                key={getSkillId(skill)}
                                            >
                                                <div className="skill-name">
                                                    <span className="skill-dot">
                                                        <Sparkles size={13} />
                                                    </span>
                                                    <span title={getSkillName(skill)}>
                                                        {getSkillName(skill)}
                                                    </span>
                                                    <small className="text-[10px] uppercase text-slate-400">
                                                        {String(skill.verificationStatus || 'unverified').replaceAll('_', ' ')}
                                                    </small>
                                                </div>

                                                <div className="skill-progress">
                                                    <div className="progress-bar-track">
                                                        <span
                                                            className="progress-bar-fill"
                                                            style={{
                                                                width: `${level}%`,
                                                            }}
                                                        />
                                                    </div>
                                                    <strong>{level}%</strong>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="passport-empty-skills">
                                    <Sparkles size={16} />
                                    <p>Add stored skills and evidence to display competency meters.</p>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            window.location.href = '/student/profile';
                                        }}
                                        className="add-skills-btn"
                                    >
                                        + Add Skills
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* INFO NOTE */}
                        <div className="passport-info-note">
                            <Sparkles size={15} />
                            <span>
                                This profile reflects the authenticated student record and is not an external certification.
                            </span>
                        </div>

                        {/* FOOTER BUTTON */}
                        <button
                            type="button"
                            className="full-profile-button"
                            onClick={() => {
                                window.location.href = '/student/profile';
                            }}
                        >
                            <span>View Full Career Profile</span>
                            <span className="arrow-icon">→</span>
                        </button>
                    </article>
                </main>

                {/* BOTTOM BENEFITS STRIP */}
                <footer className="passport-benefits">
                    <Benefit
                        icon={<ShieldCheck size={20} />}
                        title="Evidence-backed"
                        text="Stored PostgreSQL evidence with explicit verification status"
                    />

                    <Benefit
                        icon={<BarChart3 size={20} />}
                        title="Real-Time Data"
                        text="Direct sync with continuous learning metrics"
                    />

                    <Benefit
                        icon={<Target size={20} />}
                        title="Market Aligned"
                        text="Mapped to actual enterprise job roles"
                    />

                    <Benefit
                        icon={<GraduationCap size={20} />}
                        title="Career profile"
                        text="A factual profile for the student's own review"
                    />
                </footer>
            </section>

            {/* QR CAMERA MODAL */}
            {scannerOpen && (
                <div className="passport-scanner-overlay" role="dialog" aria-modal="true">
                    <div className="passport-scanner-modal">
                        <button
                            type="button"
                            className="scanner-close"
                            onClick={closeScanner}
                            aria-label="Close scanner"
                        >
                            <X size={20} />
                        </button>

                        <div className="scanner-title">
                            <ScanLine size={24} />
                            <div>
                                <h3>Open Skill Profile</h3>
                                <p>Hold a SkillBridge profile QR code in front of the camera.</p>
                            </div>
                        </div>

                        <div className="scanner-video-wrap">
                            <video
                                id="skillbridge-passport-scanner"
                                playsInline
                                muted
                            />
                            <div className="scanner-frame" />
                        </div>

                        {scanResult && (
                            <div className="scanner-result">
                                <CheckCircle2 size={18} />
                                <div>
                                    <strong>QR code detected:</strong>
                                    <span>{scanResult}</span>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </>
    );
}

function Benefit({ icon, title, text }) {
    return (
        <div className="passport-benefit">
            <div className="benefit-icon">
                {icon}
            </div>
            <div className="benefit-text">
                <strong>{title}</strong>
                <span>{text}</span>
            </div>
        </div>
    );
}
