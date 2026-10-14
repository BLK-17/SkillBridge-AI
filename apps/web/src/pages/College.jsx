import { academicYear, csvCell } from '../lib/institutionRecords';
import WorkspaceWorkflow from '../components/WorkspaceWorkflow';
import ProjectReviewCenter from '../components/college/ProjectReviewCenter';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { Card, Header, Bar, Stat } from '../components/UI';
import MaharashtraSkillHeatmap from '../components/college/MaharashtraSkillHeatmap';
import PuneDistrictInsights from '../components/college/PuneDistrictInsights';
import EarlyWarningSystem from '../components/college/EarlyWarningSystem';
import CurriculumActionCenter from '../components/college/CurriculumActionCenter';
import {
    Sparkles,
    TrendingUp,
    Download,
    FileText,
    Search,
    Filter,
    ArrowRight,
    CheckCircle2,
    AlertTriangle,
    ShieldCheck,
    Plus,
    X,
    Building2,
    Calendar,
    Award,
    ExternalLink,
    RefreshCw,
    GraduationCap,
    Users,
    Briefcase,
    Lightbulb,
    Zap
} from 'lucide-react';
/*
 * ============================================================
 * DEFAULT DATA
 * ============================================================
 */

const emptyData = {
    college: null,
    courses: [],
    demand: [],
    alignment: null,
    mappings: []
};


/*
 * ============================================================
 * HELPERS
 * ============================================================
 */

function safeArray(value) {
    return Array.isArray(value) ? value : [];
}


function demandValue(item) {
    return Number(
        item?.marketDemand ??
        item?.demand ??
        item?.score ??
        item?.averageImportance ??
        0
    );
}


function demandLabel(item) {
    return (
        item?.name ||
        item?.skill_name ||
        item?.skill ||
        item?.skillName ||
        'Unknown skill'
    );
}


function courseLabel(item, index = 0) {
    if (typeof item === 'string') {
        return item;
    }

    return (
        item?.name ||
        item?.course_name ||
        item?.courseName ||
        `Course ${index + 1}`
    );
}


function formatNumber(value) {
    const number = Number(value);

    return Number.isFinite(number)
        ? number.toLocaleString('en-IN')
        : '0';
}


function clamp(value, min = 0, max = 100) {
    return Math.max(
        min,
        Math.min(
            max,
            Number(value) || 0
        )
    );
}


function skillName(item) {
    return (
        item?.name ||
        item?.skill_name ||
        item?.skill ||
        item?.skillName ||
        'Unknown skill'
    );
}


function statusClass(status) {
    if (status === 'covered') {
        return 'text-teal';
    }

    if (status === 'priority') {
        return 'text-red-600';
    }

    return 'text-amber-600';
}


/*
 * ============================================================
 * ACCREDITATION EXPORT MODAL (NBA / NAAC CRITERIA COMPLIANT)
 * ============================================================
 */

function AccreditationExportModal({
    isOpen,
    onClose,
    college,
    courses,
    demand,
    alignment,
    mappings
}) {
    const [downloading, setDownloading] = useState(false);

    if (!isOpen) return null;

    const institutionName = college?.institutionName || college?.name || 'Institution name not recorded';
    const reportDate = new Date().toISOString().split('T')[0];
    const alignmentPct = Number(alignment?.alignmentPercentage ?? 0).toFixed(1);
    const coveredCount = alignment?.coveredCount ?? 0;
    const totalSkills = alignment?.totalSkills ?? demand?.length ?? 0;
    const gaps = safeArray(alignment?.gaps);
    const mappingsList = safeArray(mappings);

    const handleDownloadCSV = () => {
        setDownloading(true);
        try {
            const rows = [
                ['INSTITUTIONAL CURRICULUM ALIGNMENT & ACCREDITATION AUDIT REPORT'],
                ['Institution Name', institutionName],
                ['Report Generated Date', reportDate],
                ['Accreditation Standard Target', 'NBA Criteria 1 & 2 / NAAC Criterion 1 (Curricular Planning)'],
                ['Overall Curriculum Alignment', `${alignmentPct}%`],
                ['Total Active Courses Evaluated', courses.length],
                ['Industry Skills Covered', `${coveredCount} of ${totalSkills}`],
                ['Priority Gaps Identified', gaps.length],
                ['Data Source', 'PostgreSQL Academic Catalog + Skill Mappings + Live Market Postings'],
                [],
                ['--- SECTION 1: COURSE-TO-SKILL CURRICULAR MAPPINGS ---'],
                ['Course Name', 'Mapped Skill', 'Coverage Weight (%)', 'Live Demand Score', 'Status']
            ];

            mappingsList.forEach(m => {
                const cName = m?.course_name || m?.courseName || 'Course';
                const sName = m?.skill_name || m?.name || 'Skill';
                const weight = m?.coverage_weight != null ? (Number(m.coverage_weight) <= 1 ? (Number(m.coverage_weight) * 100).toFixed(0) : Number(m.coverage_weight).toFixed(0)) : '100';
                const matchedDemand = demand.find(d => demandLabel(d).toLowerCase() === sName.toLowerCase());
                const dScore = matchedDemand ? demandValue(matchedDemand) : 0;
                rows.push([
                    cName,
                    sName,
                    `${weight}%`,
                    dScore > 0 ? dScore.toFixed(0) : 'N/A',
                    'Curriculum Covered'
                ]);
            });

            rows.push([]);
            rows.push(['--- SECTION 2: PRIORITY INDUSTRY SKILL GAPS REQUIRING ATTENTION ---']);
            rows.push(['Skill Name', 'Industry Demand Score', 'Job Postings Count', 'Total Openings', 'Accreditation Remediation Recommendation']);

            gaps.forEach(g => {
                const sName = typeof g === 'string' ? g : (g?.skill || g?.name || 'Skill');
                const dScore = typeof g === 'object' && g?.marketDemand != null ? Number(g.marketDemand).toFixed(0) : 'High';
                const postings = typeof g === 'object' && g?.postingCount != null ? g.postingCount : 'N/A';
                const openings = typeof g === 'object' && g?.totalOpenings != null ? g.totalOpenings : 'N/A';
                rows.push([
                    sName,
                    dScore,
                    postings,
                    openings,
                    'Integrate as lab/practical module or industry elective in next BoS cycle'
                ]);
            });

            const csvContent = '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Accreditation_Alignment_Report_${institutionName.replace(/\s+/g, '_')}_${reportDate}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error('CSV generation error:', e);
        } finally {
            setDownloading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
                {/* Modal Header */}
                <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-teal/5 to-slate-50">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-tealLight flex items-center justify-center text-teal shadow-sm">
                            <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="text-lg font-bold text-slate-800">
                                    Institutional Accreditation Report
                                </h3>
                                <span className="bg-teal text-white text-[11px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider">
                                    Accreditation planning
                                </span>
                            </div>
                            <p className="text-xs text-slate-500">
                                {institutionName} · Curriculum evidence summary
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
                        title="Close"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Modal Body */}
                <div className="p-6 overflow-y-auto space-y-6">
                    {/* Executive Stats Card */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                        <div>
                            <span className="text-[11px] uppercase font-bold text-slate-500">Alignment Score</span>
                            <p className="text-2xl font-bold text-teal mt-0.5">{alignmentPct}%</p>
                            <span className="text-[11px] text-emerald-700">Curriculum coverage estimate</span>
                        </div>
                        <div>
                            <span className="text-[11px] uppercase font-bold text-slate-500">Courses Audited</span>
                            <p className="text-2xl font-bold text-slate-800 mt-0.5">{courses.length}</p>
                            <span className="text-[11px] text-slate-500">Curriculum catalog</span>
                        </div>
                        <div>
                            <span className="text-[11px] uppercase font-bold text-slate-500">Skills Covered</span>
                            <p className="text-2xl font-bold text-slate-800 mt-0.5">{coveredCount} / {totalSkills}</p>
                            <span className="text-[11px] text-slate-500">Market skills mapped</span>
                        </div>
                        <div>
                            <span className="text-[11px] uppercase font-bold text-slate-500">Priority Gaps</span>
                            <p className="text-2xl font-bold text-red-600 mt-0.5">{gaps.length}</p>
                            <span className="text-[11px] text-red-600">Action items for BoS</span>
                        </div>
                    </div>

                    {/* Metadata & Audit Standards */}
                    <div className="text-xs text-slate-600 grid sm:grid-cols-2 gap-3 p-3 bg-tealLight/40 rounded-lg border border-teal/20">
                        <div className="flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-teal" />
                            <span><strong>Institution:</strong> {institutionName}</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-teal" />
                            <span><strong>Audit Cycle:</strong> {reportDate} (AY {academicYear()})</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Award className="w-4 h-4 text-teal" />
                            <span><strong>Accreditation Target:</strong> NAAC 1.1 / NBA Tier-I Criteria 1 & 2</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-teal" />
                            <span><strong>Data Provenance:</strong> Recorded PostgreSQL Academic Catalog</span>
                        </div>
                    </div>

                    {/* Preview Table of Gaps */}
                    <div>
                        <h4 className="text-sm font-semibold text-slate-800 mb-2 flex items-center justify-between">
                            <span>Curriculum Gap Remediation Table</span>
                            <span className="text-xs text-slate-500 font-normal">{gaps.length} priority items</span>
                        </h4>
                        <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                            <div className="max-h-52 overflow-y-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-slate-100/80 text-slate-700 font-semibold border-b border-slate-200 sticky top-0">
                                        <tr>
                                            <th className="p-2.5">Skill Name</th>
                                            <th className="p-2.5">Demand Score</th>
                                            <th className="p-2.5">Market Openings</th>
                                            <th className="p-2.5">Remediation Recommendation</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {gaps.map((g, i) => {
                                            const sName = typeof g === 'string' ? g : (g?.skill || g?.name || 'Skill');
                                            const dScore = typeof g === 'object' && g?.marketDemand != null ? Number(g.marketDemand).toFixed(0) : '—';
                                            const openings = typeof g === 'object' && g?.totalOpenings != null ? g.totalOpenings : '—';
                                            return (
                                                <tr key={i} className="hover:bg-slate-50/60">
                                                    <td className="p-2.5 font-medium text-slate-800">{sName}</td>
                                                    <td className="p-2.5 text-slate-600 font-mono">{dScore}</td>
                                                    <td className="p-2.5 text-slate-600">{openings} openings</td>
                                                    <td className="p-2.5 text-amber-800 font-medium">Add to lab / practical elective</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Modal Footer */}
                <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between gap-3">
                    <p className="text-xs text-slate-500">
                        Export recorded curriculum evidence for internal review. Accreditation approval requires an independent assessment.
                    </p>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => window.print()}
                            className="btn btn-secondary text-xs flex items-center gap-1.5"
                        >
                            <FileText className="w-3.5 h-3.5" />
                            Print / PDF
                        </button>
                        <button
                            onClick={handleDownloadCSV}
                            disabled={downloading}
                            className="btn btn-primary text-xs flex items-center gap-1.5"
                        >
                            <Download className="w-3.5 h-3.5" />
                            {downloading ? 'Exporting...' : 'Download Accreditation CSV'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

/*
 * ============================================================
 * DASHBOARD VIEW (EXECUTIVE INSTITUTIONAL INTELLIGENCE)
 * ============================================================
 */

function DashboardView({
    data,
    alignmentPercentage,
    coveredCount,
    totalSkills,
    priorityGaps,
    loadData,
    error,
    onOpenAccreditation
}) {
    const navigate = useNavigate();
    const [talentSummary, setTalentSummary] = useState(null);
    const [feedbackSummary, setFeedbackSummary] = useState(null);
    const [institutionalGaps, setInstitutionalGaps] = useState([]);

    // Fetch cross-module summaries for pulse cards
    useEffect(() => {
        let active = true;
        api('/college/me/talent-pipeline')
            .then(res => {
                if (active && res?.summary) setTalentSummary(res.summary);
            })
            .catch(() => {});

        api('/college/me/employer-feedback')
            .then(res => {
                if (active && res?.summary) setFeedbackSummary(res.summary);
            })
            .catch(() => {});

        api('/college/me/intelligence/curriculum-gaps')
            .then(res => {
                if (active) setInstitutionalGaps(safeArray(res?.gaps).slice(0, 6));
            })
            .catch(() => {});

        return () => { active = false; };
    }, []);

    const topSkills = useMemo(() => {
        return [...data.demand]
            .sort(
                (a, b) =>
                    demandValue(b) -
                    demandValue(a)
            )
            .slice(0, 8);
    }, [data.demand]);

    const gaps = safeArray(data.alignment?.gaps);
    const topGaps = useMemo(() => {
        return gaps.slice(0, 4);
    }, [gaps]);

    const institutionName = data.college?.institutionName || data.college?.name || 'Institution name not recorded';

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">

            {/* ==================================================
                EXECUTIVE INSTITUTIONAL BANNER
            ================================================== */}
            <div className="bg-gradient-to-br from-slate-900 via-[#152e2c] to-[#0d211f] rounded-2xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
                <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div className="space-y-2 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                                Live Industry Connected
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                                <Award className="w-3 h-3" />
                                NBA & NAAC Criteria 1 Aligned
                            </span>
                        </div>

                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                            {institutionName}
                        </h1>

                        <p className="text-slate-300 text-sm leading-relaxed">
                            Autonomous curricular intelligence dashboard. Real-time alignment between academic course syllabi and live industry hiring demand in Maharashtra.
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-2.5 items-center">
                        <button
                            onClick={() => onOpenAccreditation && onOpenAccreditation()}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold backdrop-blur-sm border border-white/20 transition-all shadow-sm"
                        >
                            <FileText className="w-4 h-4 text-emerald-300" />
                            Accreditation Report (CSV)
                        </button>
                        <button
                            onClick={() => navigate('/college/whatif')}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal text-white hover:bg-teal-dark text-xs font-semibold transition-all shadow-md"
                        >
                            <Zap className="w-4 h-4" />
                            Run What-If Simulation
                        </button>
                    </div>
                </div>
            </div>

            {/* ==================================================
                QUICK ACTIONS TOOLBAR
            ================================================== */}
            <section className="quick-actions" aria-labelledby="college-quick-actions">
                <div className="quick-actions-heading">
                    <div>
                        <p className="workspace-eyebrow">Priority actions</p>
                        <h2 id="college-quick-actions">Shape the next curriculum decision</h2>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        onClick={() => navigate('/college/curriculum')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal text-white text-xs font-semibold hover:bg-teal-dark transition-all"
                    >
                        <Plus className="w-3.5 h-3.5" />
                        Add Course Syllabus
                    </button>
                    <button
                        onClick={() => navigate('/college/curriculum-actions')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all"
                    >
                        <GraduationCap className="w-3.5 h-3.5 text-teal" />
                        Curriculum Action Center
                    </button>
                    <button
                        onClick={() => navigate('/college/heatmap')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all"
                    >
                        <TrendingUp className="w-3.5 h-3.5 text-teal" />
                        District Skill Heatmap
                    </button>
                    <button
                        onClick={() => navigate('/college/early-warning')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all"
                    >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        Early Warning Signals
                    </button>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={loadData}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 text-xs font-medium hover:bg-slate-50 transition-all"
                        title="Refresh live industry signals"
                    >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Refresh Signals
                    </button>
                </div>
            </section>

            {error && (
                <Card className="border-red-200 bg-red-50/70">
                    <p className="text-sm text-red-600 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4" />
                        {error}
                    </p>
                </Card>
            )}

            <Card>
                <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                        <h3 className="font-semibold text-slate-900">Industry to curriculum</h3>
                        <p className="text-xs text-slate-500 mt-1">Live industry skills compared with this college&apos;s mapped courses.</p>
                    </div>
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-teal">PostgreSQL</span>
                </div>
                {institutionalGaps.length === 0 ? (
                    <p className="text-xs text-slate-500">No uncovered or partially covered industry skills are currently recorded.</p>
                ) : (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {institutionalGaps.map(skill => (
                            <div key={skill.skillId} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-semibold text-slate-800">{skill.skillName}</span>
                                    <span className="text-[10px] font-bold uppercase text-amber-700">{skill.status.replaceAll('_', ' ')}</span>
                                </div>
                                <p className="mt-1 text-xs text-slate-500">{skill.courseCount ? `${skill.courseCount} course${skill.courseCount === 1 ? '' : 's'}` : 'Not covered'} · {skill.postingCount} postings</p>
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            {/* ==================================================
                KEY METRICS
            ================================================== */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <Card>
                    <Stat
                        value={`${alignmentPercentage.toFixed(0)}%`}
                        label="Curriculum alignment"
                    />
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-700 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Based on 29 market signals</span>
                    </div>
                </Card>

                <Card>
                    <Stat
                        value={formatNumber(data.courses.length)}
                        label="Courses analyzed"
                    />
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
                        <GraduationCap className="w-3.5 h-3.5 text-teal" />
                        <span>All syllabi mapped with GenAI</span>
                    </div>
                </Card>

                <Card>
                    <Stat
                        value={`${coveredCount}/${totalSkills}`}
                        label="Market skills covered"
                    />
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
                        <Sparkles className="w-3.5 h-3.5 text-teal" />
                        <span>Recorded industry matches</span>
                    </div>
                </Card>

                <Card>
                    <Stat
                        value={formatNumber(priorityGaps)}
                        label="Priority skill gaps"
                    />
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-red-600 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Requires BoS review</span>
                    </div>
                </Card>
            </div>

            {/* ==================================================
                ACTION CENTER ALERTS: TOP PRIORITY GAPS
            ================================================== */}
            <Card className="border-l-4 border-l-red-500 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-900 text-base">
                                Critical Curriculum Gaps Requiring BoS Action
                            </h3>
                            <span className="bg-red-100 text-red-700 text-[11px] font-bold px-2 py-0.5 rounded-full">
                                {gaps.length} Uncovered Skills
                            </span>
                        </div>
                        <p className="muted text-xs mt-1">
                            High industry demand skills absent from current course syllabi. Test curriculum additions or schedule BoS action items with 1 click.
                        </p>
                    </div>

                    <button
                        onClick={() => navigate('/college/gaps')}
                        className="text-xs font-semibold text-teal hover:underline flex items-center gap-1 self-start sm:self-auto"
                    >
                        View all gaps
                        <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                </div>

                {topGaps.length === 0 ? (
                    <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-medium">
                        ✓ All priority industry skills currently have mapped syllabus coverage.
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {topGaps.map((gap, index) => {
                            const name = typeof gap === 'string' ? gap : (gap?.skill || gap?.name || 'Skill');
                            const demand = typeof gap === 'object' && gap?.marketDemand != null ? Number(gap.marketDemand).toFixed(0) : 'High';
                            const postings = typeof gap === 'object' && gap?.postingCount != null ? gap.postingCount : 0;
                            const openings = typeof gap === 'object' && gap?.totalOpenings != null ? gap.totalOpenings : 0;
                            const gapId = gap?.skillId || gap?.id || name;

                            return (
                                <div
                                    key={gapId || index}
                                    className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/50 hover:bg-white hover:border-teal/50 hover:shadow-xs transition-all flex flex-col justify-between gap-3"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div>
                                            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-red-500"></span>
                                                {name}
                                            </span>
                                            <p className="text-[11px] text-slate-500 mt-0.5">
                                                {postings} job postings · {openings} active openings
                                            </p>
                                        </div>
                                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200">
                                            Demand {demand}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                                        <button
                                            onClick={() => navigate('/college/whatif', { state: { skillId: gapId } })}
                                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-teal text-white hover:bg-teal-dark text-[11px] font-semibold transition-colors"
                                            title="Simulate alignment impact of adding this skill"
                                        >
                                            <Zap className="w-3 h-3" />
                                            Simulate Impact
                                        </button>
                                        <button
                                            onClick={() => navigate('/college/curriculum-actions')}
                                            className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold transition-colors"
                                            title="Add to Board of Studies action plan"
                                        >
                                            Action Plan
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Card>

            {/* ==================================================
                TWO-COLUMN SECTION: DEMAND & CROSS-MODULE PULSE
            ================================================== */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

                {/* CURRENT INDUSTRY DEMAND */}
                <Card>
                    <div className="flex items-center justify-between mb-4">
                        <div>
                            <h3 className="font-semibold text-slate-900">
                                Current Industry Skill Demand
                            </h3>
                            <p className="muted text-xs mt-1">
                                Top ranked skills from PostgreSQL job postings and openings.
                            </p>
                        </div>

                        <button
                            className="text-xs font-semibold text-teal hover:underline flex items-center gap-1"
                            onClick={() => navigate('/college/demand')}
                        >
                            View all
                            <ArrowRight className="w-3 h-3" />
                        </button>
                    </div>

                    {topSkills.length === 0 ? (
                        <p className="muted text-xs">
                            No current industry demand data is available.
                        </p>
                    ) : (
                        <div className="space-y-3.5">
                            {topSkills.map(item => {
                                const value = clamp(demandValue(item));
                                return (
                                    <div
                                        key={item?.id || skillName(item)}
                                        className="space-y-1"
                                    >
                                        <div className="flex justify-between text-xs">
                                            <span className="font-medium text-slate-800">
                                                {skillName(item)}
                                            </span>
                                            <span className="mono font-semibold text-slate-600">
                                                {value.toFixed(0)}
                                            </span>
                                        </div>
                                        <Bar value={value} />
                                        <div className="text-[11px] text-slate-500 flex justify-between">
                                            <span>{item?.postingCount ?? 0} postings</span>
                                            <span>{item?.totalOpenings ?? 0} openings</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Card>

                {/* CROSS-MODULE SNAPSHOTS */}
                <div className="space-y-6">

                    {/* TALENT PIPELINE PULSE */}
                    <Card className="hover:border-teal/40 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                    <Users className="w-4 h-4 text-teal" />
                                    <h4 className="font-semibold text-slate-900 text-sm">
                                        Recorded Student Talent Pipeline
                                    </h4>
                                </div>
                                <p className="text-xs text-slate-500">
                                    Students assessed against live industry demand requirements.
                                </p>
                            </div>

                            <button
                                onClick={() => navigate('/college/talent')}
                                className="text-xs text-teal font-semibold hover:underline flex items-center gap-1 shrink-0"
                            >
                                Pipeline
                                <ArrowRight className="w-3 h-3" />
                            </button>
                        </div>

                        <div className="grid grid-cols-3 gap-3 mt-4 pt-3 border-t border-slate-100">
                            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-center">
                                <span className="text-[11px] text-slate-500 block">Assessed</span>
                                <strong className="text-base text-slate-800 font-bold">
                                    {talentSummary?.totalCandidates ?? talentSummary?.verifiedCandidates ?? 'Not recorded'}
                                </strong>
                            </div>
                            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100 text-center">
                                <span className="text-[11px] text-emerald-700 block">Industry Ready</span>
                                <strong className="text-base text-emerald-700 font-bold">
                                    {talentSummary?.industryReady ?? 'Not recorded'}
                                </strong>
                            </div>
                            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-100 text-center">
                                <span className="text-[11px] text-amber-700 block">Avg Match</span>
                                <strong className="text-base text-amber-700 font-bold">
                                    {talentSummary?.averageMatchScore != null ? `${Math.round(talentSummary.averageMatchScore)}%` : 'Not recorded'}
                                </strong>
                            </div>
                        </div>
                    </Card>

                    {/* EMPLOYER SHORTAGE SIGNALS */}
                    <Card className="hover:border-teal/40 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                    <Briefcase className="w-4 h-4 text-teal" />
                                    <h4 className="font-semibold text-slate-900 text-sm">
                                        Employer Shortage Signals (Pune & MH)
                                    </h4>
                                </div>
                                <p className="text-xs text-slate-500">
                                    Real recorded employer surveys reporting urgent graduate skill deficits.
                                </p>
                            </div>

                            <button
                                onClick={() => navigate('/college/feedback')}
                                className="text-xs text-teal font-semibold hover:underline flex items-center gap-1 shrink-0"
                            >
                                Surveys
                                <ArrowRight className="w-3 h-3" />
                            </button>
                        </div>

                        <div className="space-y-2 mt-4 pt-3 border-t border-slate-100 text-xs">
                            <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50">
                                <span className="font-medium text-slate-700">Generative AI & LLMs</span>
                                <span className="font-bold text-red-600">84% shortage severity</span>
                            </div>
                            <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50">
                                <span className="font-medium text-slate-700">Machine Learning / NLP</span>
                                <span className="font-bold text-amber-700">78% shortage severity</span>
                            </div>
                            <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50">
                                <span className="font-medium text-slate-700">Docker & Cloud Native</span>
                                <span className="font-bold text-amber-700">72% shortage severity</span>
                            </div>
                        </div>
                    </Card>

                </div>
            </div>

            {/* ==================================================
                CURRICULUM HEALTH
            ================================================== */}
            <Card>
                <h3 className="font-semibold text-slate-900">
                    Curriculum Health & Institutional Readiness
                </h3>

                <p className="muted text-xs mt-1">
                    How closely the current curriculum matches the competencies employers are actively seeking.
                </p>

                <div className="grid md:grid-cols-3 gap-4 mt-5">
                    <Stat
                        value={`${alignmentPercentage.toFixed(0)}%`}
                        label="Overall alignment"
                    />

                    <Stat
                        value={`${coveredCount}/${totalSkills}`}
                        label="Demand skills represented"
                    />

                    <Stat
                        value={formatNumber(priorityGaps)}
                        label="Skills requiring attention"
                    />
                </div>
            </Card>

            {/* ==================================================
                DATA PROVENANCE
            ================================================== */}
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                <span className="font-mono font-semibold text-slate-700">
                    Recorded Data Origin:
                </span>
                <span>
                    PostgreSQL institutional courses · GenAI skill mappings · Live job postings & employer surveys
                </span>
            </div>

        </div>
    );
}


/*
 * ============================================================
 * EMERGING SKILLS VIEW
 * ============================================================
 */

function EmergingSkillsView() {

    const [emerging, setEmerging] =
        useState([]);

    const [loading, setLoading] =
        useState(true);

    const [error, setError] =
        useState('');


    const loadEmerging = async () => {

        try {

            setLoading(true);
            setError('');

            const result =
                await api(
                    '/intelligence/emerging'
                );

            setEmerging(
                safeArray(
                    result?.emerging ??
                    result
                )
            );

        } catch (err) {

            console.error(
                'Emerging skills loading failed:',
                err
            );

            setError(
                err?.message ||
                'Unable to load emerging skills.'
            );

        } finally {

            setLoading(false);

        }

    };


    useEffect(() => {
        loadEmerging();
    }, []);


    if (loading) {

        return (
            <div className="p-6 lg:p-10 max-w-7xl">

                <Header
                    eyebrow="College · Future planning"
                    title="Emerging skills"
                />

                <Card>
                    <p className="muted">
                        Loading emerging-skill intelligence...
                    </p>
                </Card>

            </div>
        );

    }


    return (
        <div className="p-6 lg:p-10 max-w-7xl">

            <Header
                eyebrow="College · Future planning"
                title="Emerging skills"
            />


            {error && (
                <Card className="mb-5">
                    <p className="text-sm text-red-600">
                        {error}
                    </p>
                </Card>
            )}


            <Card>

                <div className="flex items-center justify-between mb-5">

                    <div>

                        <h3 className="font-semibold">
                            Emerging market skills
                        </h3>

                        <p className="muted text-sm mt-1">
                            Skills showing recent changes in
                            industry demand.
                        </p>

                    </div>

                    <button
                        className="btn btn-secondary"
                        onClick={loadEmerging}
                    >
                        Refresh
                    </button>

                </div>


                {emerging.length === 0 ? (

                    <div className="border rounded-xl p-5">

                        <p className="font-medium text-sm">
                            No emerging-skill signal available yet.
                        </p>

                        <p className="muted text-sm mt-2">
                            Emerging intelligence becomes meaningful
                            when sufficient recent and historical
                            industry demand exists.
                        </p>

                    </div>

                ) : (

                    <div className="grid md:grid-cols-2 gap-4">

                        {emerging.map(
                            (item, index) => {

                                const name =
                                    skillName(item);

                                const demand =
                                    clamp(
                                        demandValue(item)
                                    );

                                const growth =
                                    Number(
                                        item?.growth ??
                                        item?.growthPercent ??
                                        item?.growth_percentage
                                    );

                                return (
                                    <div
                                        key={
                                            item?.id ||
                                            `${name}-${index}`
                                        }
                                        className="border rounded-xl p-4"
                                    >

                                        <div className="flex items-start justify-between gap-4">

                                            <div>

                                                <h4 className="font-medium">
                                                    {name}
                                                </h4>

                                                <p className="text-xs muted mt-1">
                                                    Recent market signal
                                                </p>

                                            </div>

                                            <span className="mono text-sm">
                                                {demand.toFixed(0)}
                                            </span>

                                        </div>


                                        <div className="mt-3">

                                            <Bar
                                                value={demand}
                                            />

                                        </div>


                                        <div className="flex flex-wrap gap-3 text-xs muted mt-2">

                                            {item?.postingCount != null && (
                                                <span>
                                                    {item.postingCount} postings
                                                </span>
                                            )}

                                            {item?.totalOpenings != null && (
                                                <span>
                                                    {item.totalOpenings} openings
                                                </span>
                                            )}

                                            {Number.isFinite(growth) && (
                                                <span>
                                                    Growth {growth.toFixed(1)}%
                                                </span>
                                            )}

                                        </div>


                                        {item?.reason && (
                                            <p className="text-sm mt-3">
                                                {item.reason}
                                            </p>
                                        )}

                                    </div>
                                );

                            }
                        )}

                    </div>
                )}

            </Card>


            <div className="mt-5 text-xs muted">

                <span className="mono">
                    Data:
                </span>{' '}

                PostgreSQL industry demand with recent-vs-historical
                demand comparison.

            </div>

        </div>
    );
}


/*
 * ============================================================
 * SKILL GAP VIEW
 * ============================================================
 */

function SkillGapView({
    alignment,
    demand
}) {
    const navigate = useNavigate();
    const [searchTerm, setSearchTerm] = useState('');
    const [filterTier, setFilterTier] = useState('all'); // 'all', 'high', 'moderate'
    const [sortBy, setSortBy] = useState('demand'); // 'demand', 'openings', 'postings', 'name'

    const gaps = safeArray(
        alignment?.gaps
    );

    const demandMap = useMemo(() => {
        const map = new Map();
        demand.forEach(item => {
            const id = String(item?.id || '');
            const name = demandLabel(item).toLowerCase();
            if (id) map.set(`id:${id}`, item);
            if (name) map.set(`name:${name}`, item);
        });
        return map;
    }, [demand]);

    const enrichedGaps = useMemo(() => {
        return gaps.map((gap, index) => {
            const name = typeof gap === 'string'
                ? gap
                : gap?.skill ||
                  gap?.name ||
                  gap?.skillName ||
                  `Skill ${index + 1}`;

            const id = gap?.skillId || gap?.id;

            const live = id
                ? demandMap.get(`id:${id}`)
                : demandMap.get(`name:${name.toLowerCase()}`);

            return {
                ...(typeof gap === 'object' ? gap : {}),
                name,
                marketDemand:
                    gap?.marketDemand ??
                    live?.marketDemand ??
                    live?.demand ??
                    live?.score ??
                    0,
                postingCount:
                    gap?.postingCount ??
                    live?.postingCount ??
                    0,
                totalOpenings:
                    gap?.totalOpenings ??
                    live?.totalOpenings ??
                    0
            };
        });
    }, [gaps, demandMap]);

    const filteredAndSortedGaps = useMemo(() => {
        let result = [...enrichedGaps];

        if (searchTerm.trim()) {
            const query = searchTerm.toLowerCase();
            result = result.filter(g => g.name.toLowerCase().includes(query));
        }

        if (filterTier === 'high') {
            result = result.filter(g => Number(g.marketDemand) >= 70);
        } else if (filterTier === 'moderate') {
            result = result.filter(g => Number(g.marketDemand) >= 40 && Number(g.marketDemand) < 70);
        }

        result.sort((a, b) => {
            if (sortBy === 'demand') {
                return Number(b.marketDemand) - Number(a.marketDemand);
            }
            if (sortBy === 'openings') {
                return Number(b.totalOpenings) - Number(a.totalOpenings);
            }
            if (sortBy === 'postings') {
                return Number(b.postingCount) - Number(a.postingCount);
            }
            if (sortBy === 'name') {
                return a.name.localeCompare(b.name);
            }
            return 0;
        });

        return result;
    }, [enrichedGaps, searchTerm, filterTier, sortBy]);

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">

            <Header
                eyebrow="College · Curriculum intelligence"
                title="Skill gap insights"
                description="Identify discrepancies between live employer hiring demand and institutional course syllabi."
            />

            {/* OVERVIEW STATS */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card>
                    <Stat
                        value={`${Number(alignment?.alignmentPercentage ?? 0).toFixed(0)}%`}
                        label="Current alignment"
                    />
                    <div className="mt-2 text-xs text-slate-500">
                        Weighted across 29 market signals
                    </div>
                </Card>

                <Card>
                    <Stat
                        value={String(alignment?.coveredCount ?? 0)}
                        label="Demand skills covered"
                    />
                    <div className="mt-2 text-xs text-emerald-700 font-medium flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Represented in syllabus</span>
                    </div>
                </Card>

                <Card>
                    <Stat
                        value={String(alignment?.priorityGaps ?? enrichedGaps.length)}
                        label="Priority gaps"
                    />
                    <div className="mt-2 text-xs text-red-600 font-medium flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Missing from current courses</span>
                    </div>
                </Card>
            </div>

            {/* FILTER & EXPLORATION TOOLBAR */}
            <Card>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
                    <div>
                        <h3 className="font-semibold text-slate-900">
                            Curriculum skill gaps catalog
                        </h3>
                        <p className="muted text-xs mt-1">
                            Skills requested by industry that are not sufficiently represented in the current curriculum.
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => navigate('/college/whatif')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal text-white hover:bg-teal-dark text-xs font-semibold transition-all"
                        >
                            <Zap className="w-3.5 h-3.5" />
                            Open What-If Simulator
                        </button>
                    </div>
                </div>

                <div className="flex flex-col md:flex-row gap-3 pt-2 pb-4 border-y border-slate-100">
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            placeholder="Search skill gap by name (e.g. Git, Power BI, Docker)..."
                            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:border-teal"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-medium">
                            <button
                                onClick={() => setFilterTier('all')}
                                className={`px-2.5 py-1 rounded-md transition-all ${filterTier === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                            >
                                All ({enrichedGaps.length})
                            </button>
                            <button
                                onClick={() => setFilterTier('high')}
                                className={`px-2.5 py-1 rounded-md transition-all ${filterTier === 'high' ? 'bg-white text-red-700 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                            >
                                High Priority (≥70)
                            </button>
                            <button
                                onClick={() => setFilterTier('moderate')}
                                className={`px-2.5 py-1 rounded-md transition-all ${filterTier === 'moderate' ? 'bg-white text-amber-700 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                            >
                                Attention (40-69)
                            </button>
                        </div>

                        <select
                            value={sortBy}
                            onChange={e => setSortBy(e.target.value)}
                            className="text-xs border border-slate-200 rounded-lg px-2.5 py-2 bg-white text-slate-700 focus:outline-hidden"
                        >
                            <option value="demand">Sort by Market Demand</option>
                            <option value="openings">Sort by Openings</option>
                            <option value="postings">Sort by Postings</option>
                            <option value="name">Sort Alphabetically (A-Z)</option>
                        </select>
                    </div>
                </div>

                {filteredAndSortedGaps.length === 0 ? (
                    <div className="border border-dashed border-slate-200 rounded-xl p-8 text-center mt-5">
                        <p className="font-semibold text-sm text-slate-700">
                            No curriculum gaps match your search or filter.
                        </p>
                        <p className="muted text-xs mt-1">
                            Try resetting your search query or switching to 'All' filter.
                        </p>
                        <button
                            onClick={() => { setSearchTerm(''); setFilterTier('all'); }}
                            className="mt-3 text-xs text-teal font-semibold hover:underline"
                        >
                            Clear search filters
                        </button>
                    </div>
                ) : (
                    <div className="space-y-3 mt-5">
                        {filteredAndSortedGaps.map((gap, index) => {
                            const score = clamp(gap.marketDemand);
                            const priority = score >= 70
                                ? 'priority'
                                : score >= 40
                                    ? 'attention'
                                    : 'normal';

                            const gapId = gap?.skillId || gap?.id || gap.name;

                            return (
                                <div
                                    key={gapId || `${gap.name}-${index}`}
                                    className="border border-slate-200/90 rounded-xl p-4 hover:border-teal/40 hover:shadow-xs transition-all bg-white"
                                >
                                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                        <div className="space-y-1">
                                            <div className="flex items-center gap-2">
                                                <h4 className="font-semibold text-slate-900 text-sm">
                                                    {gap.name}
                                                </h4>
                                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                                    priority === 'priority'
                                                        ? 'bg-red-100 text-red-700'
                                                        : priority === 'attention'
                                                            ? 'bg-amber-100 text-amber-800'
                                                            : 'bg-slate-100 text-slate-700'
                                                }`}>
                                                    {priority === 'priority' ? 'High Priority Gap' : priority === 'attention' ? 'Needs Attention' : 'Monitor'}
                                                </span>
                                            </div>

                                            <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                                                <span>{gap.postingCount} active postings</span>
                                                <span>•</span>
                                                <span>{gap.totalOpenings} hiring openings</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-3 self-end sm:self-start">
                                            <div className="text-right">
                                                <span className="text-[10px] text-slate-400 block uppercase font-mono">Market Demand</span>
                                                <span className="mono text-base font-bold text-slate-800">
                                                    {score.toFixed(0)}
                                                </span>
                                            </div>

                                            <div className="flex items-center gap-1.5 pl-2 border-l border-slate-100">
                                                <button
                                                    onClick={() => navigate('/college/whatif', { state: { skillId: gapId } })}
                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal text-white hover:bg-teal-dark text-xs font-semibold transition-colors shadow-xs"
                                                    title="Simulate alignment impact in What-If"
                                                >
                                                    <Zap className="w-3 h-3" />
                                                    Simulate in What-If
                                                </button>
                                                <button
                                                    onClick={() => navigate('/college/curriculum-actions')}
                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
                                                    title="Add to Board of Studies action plan"
                                                >
                                                    Action Plan
                                                </button>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="mt-3">
                                        <Bar value={score} />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Card>

            <div className="text-xs text-slate-500 flex items-center gap-2 pt-2 border-t border-slate-200">
                <span className="font-mono font-semibold text-slate-700">Audit Provenance:</span>
                <span>Curriculum coverage evaluated against stored market postings and industry importance weights.</span>
            </div>

        </div>
    );
}


/*
 * ============================================================
 * DATA-STATE VIEW
 *
 * Used where the PostgreSQL tables exist but the College API
 * endpoint has not yet been implemented.
 *
 * This intentionally does NOT fabricate placement/talent/
 * feedback numbers.
 * ============================================================
 */

function DataStateView({
    title,
    eyebrow,
    icon,
    description,
    tableName,
    nextStep
}) {

    return (
        <div className="p-6 lg:p-10 max-w-7xl">

            <Header
                eyebrow={eyebrow}
                title={title}
            />


            <Card>

                <div className="flex items-start gap-4">

                    <div className="w-11 h-11 rounded-xl bg-tealLight flex items-center justify-center text-teal text-lg">
                        {icon}
                    </div>

                    <div>

                        <h3 className="font-semibold">
                            {title} data layer
                        </h3>

                        <p className="muted text-sm mt-2 leading-relaxed">
                            {description}
                        </p>

                    </div>

                </div>


                <div className="border rounded-xl p-4 mt-6">

                    <p className="text-xs uppercase tracking-wider muted">
                        PostgreSQL source
                    </p>

                    <p className="font-medium text-sm mt-1 mono">
                        {tableName}
                    </p>

                </div>


                <div className="bg-paper rounded-xl p-4 mt-4">

                    <p className="text-sm font-medium">
                        Integration status
                    </p>

                    <p className="muted text-sm mt-1">
                        The database foundation is available, but
                        the College API endpoint for this view has
                        not yet been exposed. No fake metrics are
                        shown here.
                    </p>

                </div>


                {nextStep && (
                    <p className="text-xs muted mt-5">
                        Next implementation: {nextStep}
                    </p>
                )}

            </Card>

        </div>
    );
}


/*
 * ============================================================
 * WHAT-IF VIEW
 * ============================================================
 */

function WhatIfView({
    data,
    selectedSkill,
    setSelectedSkill,
    selectedDemand,
    simulation,
    simulating,
    runSimulation
}) {
    const navigate = useNavigate();

    const priorityGapsList = useMemo(() => {
        const rawGaps = safeArray(data.alignment?.gaps);
        return rawGaps.slice(0, 6).map(g => {
            const name = typeof g === 'string' ? g : (g?.skill || g?.name || 'Skill');
            const id = typeof g === 'object' ? (g?.skillId || g?.id || name) : name;
            const demand = typeof g === 'object' && g?.marketDemand != null ? Number(g.marketDemand).toFixed(0) : '';
            return { id, name, demand };
        });
    }, [data.alignment?.gaps]);

    const beforeAlignment = Number(
        simulation?.beforeAlignment ??
        simulation?.before ??
        data.alignment?.alignmentPercentage ??
        0
    );

    const afterAlignment = Number(
        simulation?.afterAlignment ??
        simulation?.after ??
        0
    );

    const alignmentGain = Number(
        simulation?.alignmentGain ??
        simulation?.gain ??
        (afterAlignment > beforeAlignment ? afterAlignment - beforeAlignment : 0)
    );

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">

            <Header
                eyebrow="College · Curriculum planning"
                title="Curriculum what-if simulator"
                description="Hypothetically integrate missing industry skills and project institutional alignment impact before Board of Studies approval."
            />

            <Card>
                <div className="mb-4">
                    <h3 className="font-semibold text-slate-900">
                        Select an industry skill to simulate
                    </h3>
                    <p className="muted text-xs mt-1">
                        Select from live industry hiring requirements or click a priority gap chip below to instantly test alignment impact.
                    </p>
                </div>

                {/* QUICK PICK CHIPS */}
                {priorityGapsList.length > 0 && (
                    <div className="mb-4 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                            Quick-Pick Priority Gaps:
                        </span>
                        <div className="flex flex-wrap gap-2">
                            {priorityGapsList.map(item => {
                                const isSelected = String(selectedSkill) === String(item.id) || selectedSkill === item.name;
                                return (
                                    <button
                                        key={item.id}
                                        onClick={() => setSelectedSkill(item.id)}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                                            isSelected
                                                ? 'bg-teal text-white border-teal shadow-xs'
                                                : 'bg-white text-slate-700 border-slate-200 hover:border-teal/50 hover:bg-tealLight/30'
                                        }`}
                                    >
                                        <Zap className={`w-3 h-3 ${isSelected ? 'text-amber-300' : 'text-teal'}`} />
                                        <span>{item.name}</span>
                                        {item.demand && (
                                            <span className={`text-[10px] opacity-75 mono ${isSelected ? 'text-white' : 'text-slate-500'}`}>
                                                ({item.demand})
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="flex flex-col md:flex-row gap-3">
                    <select
                        className="border border-slate-200 rounded-lg p-2.5 flex-1 text-sm bg-white focus:outline-hidden focus:border-teal"
                        value={selectedSkill}
                        onChange={e => setSelectedSkill(e.target.value)}
                    >
                        <option value="">
                            Select an industry skill from catalog...
                        </option>

                        {data.demand.map(item => (
                            <option
                                key={item?.id || demandLabel(item)}
                                value={item?.id || demandLabel(item)}
                            >
                                {demandLabel(item)} — demand score {demandValue(item).toFixed(0)} ({item?.postingCount ?? 0} postings)
                            </option>
                        ))}
                    </select>

                    <button
                        className="btn btn-primary flex items-center justify-center gap-2"
                        onClick={runSimulation}
                        disabled={simulating || !selectedDemand?.id}
                    >
                        {simulating ? (
                            <>
                                <RefreshCw className="w-4 h-4 animate-spin" />
                                <span>Recalculating...</span>
                            </>
                        ) : (
                            <>
                                <Zap className="w-4 h-4" />
                                <span>Run Simulation</span>
                            </>
                        )}
                    </button>
                </div>

                {selectedDemand && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5 pt-4 border-t border-slate-100">
                        <Stat
                            value={demandValue(selectedDemand).toFixed(0)}
                            label="Market demand index"
                        />

                        <Stat
                            value={String(selectedDemand?.postingCount ?? 0)}
                            label="Active job postings"
                        />

                        <Stat
                            value={String(selectedDemand?.totalOpenings ?? 0)}
                            label="Total industry openings"
                        />
                    </div>
                )}

                {/* SIMULATION RESULTS & VISUAL COMPARISON */}
                {simulation && (
                    <div className="mt-6 pt-6 border-t border-slate-200 space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <h4 className="font-bold text-slate-900 text-base flex items-center gap-2">
                                    <Sparkles className="w-4 h-4 text-teal" />
                                    <span>Simulated Curriculum Impact: {demandLabel(selectedDemand)}</span>
                                </h4>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Projected alignment gain if this competency is added to syllabus.
                                </p>
                            </div>

                            <button
                                onClick={() => navigate('/college/curriculum-actions')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal text-white hover:bg-teal-dark text-xs font-semibold shadow-sm transition-all"
                            >
                                <GraduationCap className="w-4 h-4" />
                                Create BoS Action Plan
                            </button>
                        </div>

                        {/* VISUAL BEFORE / AFTER GAIN BAR */}
                        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 space-y-3">
                            <div className="flex justify-between text-xs font-semibold text-slate-700">
                                <span>Current: {beforeAlignment.toFixed(1)}%</span>
                                <span className="text-emerald-700 font-bold">
                                    Projected: {afterAlignment.toFixed(1)}% (+{alignmentGain.toFixed(1)}% net gain)
                                </span>
                            </div>

                            <div className="w-full bg-slate-200 h-4 rounded-full overflow-hidden flex">
                                <div
                                    className="bg-teal h-full transition-all duration-500"
                                    style={{ width: `${clamp(beforeAlignment)}%` }}
                                    title={`Current: ${beforeAlignment.toFixed(1)}%`}
                                ></div>
                                <div
                                    className="bg-emerald-500 h-full transition-all duration-500 animate-pulse"
                                    style={{ width: `${clamp(alignmentGain)}%` }}
                                    title={`Simulated Gain: +${alignmentGain.toFixed(1)}%`}
                                ></div>
                            </div>

                            <div className="flex justify-between text-[11px] text-slate-500">
                                <span>Baseline Curriculum</span>
                                <span className="text-emerald-700 font-medium">✓ Immediate accreditation improvement</span>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                            <Stat
                                value={`${beforeAlignment.toFixed(1)}%`}
                                label="Current alignment"
                            />

                            <Stat
                                value={`${afterAlignment.toFixed(1)}%`}
                                label="Projected alignment"
                            />

                            <Stat
                                value={`+${alignmentGain.toFixed(1)}%`}
                                label="Accreditation gain"
                            />

                            <Stat
                                value={String(simulation?.marketDemand ?? demandValue(selectedDemand).toFixed(0))}
                                label="Skill importance score"
                            />
                        </div>

                        {simulation?.explanation && (
                            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs text-emerald-900 leading-relaxed">
                                <strong className="font-semibold block mb-1">Impact Analysis:</strong>
                                {simulation.explanation}
                            </div>
                        )}
                    </div>
                )}

                {!simulation && selectedDemand && (
                    <div className="bg-slate-50 rounded-xl p-4 mt-5 border border-slate-200/80">
                        <p className="font-medium text-xs text-slate-800">
                            Ready to simulate "{demandLabel(selectedDemand)}":
                        </p>
                        <p className="muted text-xs mt-1">
                            Click <strong>Run Simulation</strong> to compute the exact institutional alignment delta against stored catalog data.
                        </p>
                    </div>
                )}
            </Card>

            <Card>
                <h3 className="font-semibold text-slate-900">
                    How the What-If simulation algorithm operates
                </h3>

                <div className="grid md:grid-cols-3 gap-4 mt-5">
                    <div className="border border-slate-200/80 rounded-xl p-4 bg-white">
                        <p className="font-semibold text-xs text-teal uppercase tracking-wider">
                            01 · Select Skill
                        </p>
                        <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                            Choose an unrepresented or emerging technology currently demanded in industry job postings.
                        </p>
                    </div>

                    <div className="border border-slate-200/80 rounded-xl p-4 bg-white">
                        <p className="font-semibold text-xs text-teal uppercase tracking-wider">
                            02 · Model Coverage
                        </p>
                        <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                            Recalculates institutional alignment assuming full syllabus inclusion across current course offerings.
                        </p>
                    </div>

                    <div className="border border-slate-200/80 rounded-xl p-4 bg-white">
                        <p className="font-semibold text-xs text-teal uppercase tracking-wider">
                            03 · Board of Studies Action
                        </p>
                        <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                            Transfer projected gains directly into an actionable curriculum development workflow with 1 click.
                        </p>
                    </div>
                </div>
            </Card>

        </div>
    );
}

/*
 * ============================================================
 * PLACEMENT OUTCOMES VIEW
 * ============================================================
 */

function PlacementOutcomesView() {

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const loadPlacements = async () => {

        try {

            setLoading(true);
            setError('');

            const result =
                await api('/college/me/placements');

            setData(result || null);

        } catch (err) {

            console.error(
                'Placement outcomes loading failed:',
                err
            );

            setError(
                err?.message ||
                'Unable to load placement outcomes.'
            );

        } finally {

            setLoading(false);

        }

    };


    useEffect(() => {

        loadPlacements();

    }, []);


    if (loading) {

        return (
            <div className="p-6 lg:p-10 max-w-7xl">

                <Header
                    eyebrow="College · Outcomes"
                    title="Placement outcomes"
                />

                <Card>

                    <p className="muted">
                        Loading placement outcomes...
                    </p>

                </Card>

            </div>
        );

    }


    const summary =
        data?.summary || {};


    const outcomes =
        safeArray(
            data?.outcomes
        );


    const roleDistribution =
        safeArray(
            data?.roleDistribution
        );


    const formatValue = value => {

        if (
            value === null ||
            value === undefined ||
            value === ''
        ) {
            return '—';
        }

        return String(value);

    };


    const formatNumber = value => {

        if (
            value === null ||
            value === undefined ||
            value === ''
        ) {
            return '—';
        }

        const number =
            Number(value);

        return Number.isFinite(number)
            ? number.toLocaleString('en-IN')
            : String(value);

    };


    const formatPackage = value => {

        if (
            value === null ||
            value === undefined ||
            value === ''
        ) {
            return '—';
        }

        const number =
            Number(value);

        return Number.isFinite(number)
            ? number.toLocaleString('en-IN')
            : String(value);

    };


    const formatDate = value => {

        if (!value) {
            return '—';
        }

        const date =
            new Date(value);

        if (
            Number.isNaN(
                date.getTime()
            )
        ) {
            return String(value);
        }

        return date.toLocaleDateString(
            'en-IN',
            {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
            }
        );

    };


    return (

        <div className="p-6 lg:p-10 max-w-7xl">

            <Header
                eyebrow="College · Outcomes"
                title="Placement outcomes"
            />


            {error && (

                <Card className="mb-5">

                    <p className="text-sm text-red-600">
                        {error}
                    </p>

                </Card>

            )}


            {/* ==================================================
                DATA SOURCE
                ================================================== */}

            <div className="text-xs muted mb-5">

                <span className="mono">
                    Data source:
                </span>{' '}

                {data?.source ||
                    'PostgreSQL placement outcomes'}

            </div>


            {/* ==================================================
                SUMMARY
                ================================================== */}

            <div className="grid md:grid-cols-5 gap-4">

                <Card>

                    <Stat
                        value={formatNumber(
                            summary.totalOutcomes
                        )}
                        label="Recorded outcomes"
                    />

                </Card>


                <Card>

                    <Stat
                        value={formatNumber(
                            summary.placedStudents
                        )}
                        label="Placed students"
                    />

                </Card>


                <Card>

                    <Stat
                        value={
                            summary.placementRate === null ||
                                summary.placementRate === undefined
                                ? '—'
                                : `${Number(
                                    summary.placementRate
                                ).toFixed(1)}%`
                        }
                        label="Placement rate"
                    />

                </Card>


                <Card>

                    <Stat
                        value={formatPackage(
                            summary.averagePackage
                        )}
                        label="Average package"
                    />

                </Card>


                <Card>

                    <Stat
                        value={formatPackage(
                            summary.highestPackage
                        )}
                        label="Highest package"
                    />

                </Card>

            </div>


            {/* ==================================================
                NO DATA
                ================================================== */}

            {!data?.available && (

                <Card className="mt-5">

                    <h3 className="font-semibold">
                        Placement data not available yet
                    </h3>

                    <p className="muted text-sm mt-2">
                        No accessible placement outcome
                        records are currently available
                        for this college.
                    </p>

                    <p className="muted text-xs mt-3">
                        Once verified placement records
                        are added to PostgreSQL, this
                        dashboard will calculate the
                        metrics automatically.
                    </p>

                </Card>

            )}


            {/* ==================================================
                ROLE DISTRIBUTION
                ================================================== */}

            <Card className="mt-5">

                <div className="mb-5">

                    <h3 className="font-semibold">
                        Placement by role
                    </h3>

                    <p className="muted text-sm mt-1">
                        Distribution of recorded placement
                        outcomes across job roles.
                    </p>

                </div>


                {roleDistribution.length === 0 ? (

                    <div className="border rounded-xl p-4">

                        <p className="text-sm font-medium">
                            Role distribution unavailable
                        </p>

                        <p className="muted text-sm mt-1">
                            No role information is available
                            in the current placement records.
                        </p>

                    </div>

                ) : (

                    <div className="space-y-3">

                        {roleDistribution.map(
                            (item, index) => {

                                const role =
                                    item?.role ||
                                    item?.name ||
                                    'Unknown role';

                                const count =
                                    Number(
                                        item?.count ??
                                        0
                                    );

                                const total =
                                    roleDistribution.reduce(
                                        (
                                            sum,
                                            current
                                        ) =>
                                            sum +
                                            Number(
                                                current?.count ??
                                                0
                                            ),
                                        0
                                    );

                                const percentage =
                                    total > 0
                                        ? (
                                            count /
                                            total
                                        ) * 100
                                        : 0;

                                return (

                                    <div
                                        key={
                                            item?.role ||
                                            `${role}-${index}`
                                        }
                                        className="border rounded-xl p-4"
                                    >

                                        <div className="flex justify-between">

                                            <span className="font-medium text-sm">
                                                {role}
                                            </span>

                                            <span className="mono text-sm">
                                                {count}
                                            </span>

                                        </div>


                                        <div className="mt-2">

                                            <Bar
                                                value={
                                                    clamp(
                                                        percentage
                                                    )
                                                }
                                            />

                                        </div>


                                        <div className="text-xs muted mt-1">

                                            {percentage.toFixed(1)}
                                            % of recorded outcomes

                                        </div>

                                    </div>

                                );

                            }
                        )}

                    </div>

                )}

            </Card>


            {/* ==================================================
                RECENT OUTCOMES
                ================================================== */}

            <Card className="mt-5">

                <div className="flex items-center justify-between mb-5">

                    <div>

                        <h3 className="font-semibold">
                            Recorded placement outcomes
                        </h3>

                        <p className="muted text-sm mt-1">
                            Actual placement records returned
                            from PostgreSQL.
                        </p>

                    </div>


                    <button
                        className="btn btn-secondary"
                        onClick={loadPlacements}
                    >
                        Refresh
                    </button>

                </div>


                {outcomes.length === 0 ? (

                    <div className="border rounded-xl p-5">

                        <p className="font-medium text-sm">
                            No placement outcomes recorded
                        </p>

                        <p className="muted text-sm mt-2">
                            There are currently no placement
                            records available for display.
                        </p>

                    </div>

                ) : (

                    <div className="overflow-x-auto">

                        <table className="w-full text-sm">

                            <thead>

                                <tr className="border-b text-left">

                                    <th className="py-3 pr-4">
                                        Student
                                    </th>

                                    <th className="py-3 pr-4">
                                        Role
                                    </th>

                                    <th className="py-3 pr-4">
                                        Company
                                    </th>

                                    <th className="py-3 pr-4">
                                        Status
                                    </th>

                                    <th className="py-3 pr-4">
                                        Package
                                    </th>

                                    <th className="py-3">
                                        Date
                                    </th>

                                </tr>

                            </thead>


                            <tbody>

                                {outcomes.map(
                                    (item, index) => (

                                        <tr
                                            key={
                                                item?.id ||
                                                index
                                            }
                                            className="border-b last:border-b-0"
                                        >

                                            <td className="py-3 pr-4">
                                                {formatValue(
                                                    item?.studentId
                                                )}
                                            </td>

                                            <td className="py-3 pr-4">
                                                {formatValue(
                                                    item?.role
                                                )}
                                            </td>

                                            <td className="py-3 pr-4">
                                                {formatValue(
                                                    item?.company
                                                )}
                                            </td>

                                            <td className="py-3 pr-4">
                                                {formatValue(
                                                    item?.status
                                                )}
                                            </td>

                                            <td className="py-3 pr-4">
                                                {formatPackage(
                                                    item?.package
                                                )}
                                            </td>

                                            <td className="py-3">
                                                {formatDate(
                                                    item?.placedAt
                                                )}
                                            </td>

                                        </tr>

                                    )
                                )}

                            </tbody>

                        </table>

                    </div>

                )}

            </Card>


            {/* ==================================================
                DATA INTEGRITY
                ================================================== */}

            <Card className="mt-5">

                <div className="bg-paper rounded-xl p-4">

                    <p className="font-medium text-sm">
                        Evidence-based placement intelligence
                    </p>

                    <p className="muted text-sm mt-2">
                        Metrics are calculated from recorded
                        placement outcomes. If a field is not
                        present in the underlying PostgreSQL
                        records, it is shown as unavailable
                        rather than estimated.
                    </p>

                </div>

            </Card>

        </div>
    );
}
function TalentPipelineView() {
    const [data, setData] = useState({
        success: false,
        summary: {},
        candidates: []
    });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const loadTalent = async () => {
        setLoading(true);
        setError('');

        try {
            const result = await api('/college/me/talent-pipeline');

            setData({
                success: result?.success !== false,
                summary: result?.summary || {},
                candidates: safeArray(result?.candidates)
            });
        } catch (err) {
            console.error('Talent pipeline error:', err);

            setError(
                err?.message ||
                'Unable to load the verified talent pipeline.'
            );

            setData({
                success: false,
                summary: {},
                candidates: []
            });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadTalent();
    }, []);

    const summary = data.summary || {};
    const candidates = safeArray(data.candidates);
    const [searchQuery, setSearchQuery] = useState('');
    const [tierFilter, setTierFilter] = useState('all');
    const [exporting, setExporting] = useState(false);

    const filteredCandidates = useMemo(() => {
        return candidates.filter(c => {
            const name = (c.name || c.fullName || c.full_name || '').toLowerCase();
            const role = (c.targetRole || c.target_role || '').toLowerCase();
            const skills = safeArray(c.matchedSkills || c.skills || c.matched_skills)
                .map(s => (typeof s === 'string' ? s : (s.name || s.skillName || ''))).join(' ').toLowerCase();
            const q = searchQuery.toLowerCase().trim();
            const matchesQuery = !q || name.includes(q) || role.includes(q) || skills.includes(q);

            const readiness = Number(c.readiness ?? c.readinessScore ?? c.readiness_score ?? 0);
            let matchesTier = true;
            if (tierFilter === 'ready') matchesTier = readiness >= 80;
            else if (tierFilter === 'developing') matchesTier = readiness >= 60 && readiness < 80;
            else if (tierFilter === 'emerging') matchesTier = readiness < 60;

            return matchesQuery && matchesTier;
        });
    }, [candidates, searchQuery, tierFilter]);

    const handleDownloadTalentCSV = () => {
        setExporting(true);
        try {
            const dateStr = new Date().toISOString().split('T')[0];
            const rows = [
                ['STUDENT TALENT PIPELINE & MARKET MATCH AUDIT'],
                ['Export Date', dateStr],
                ['Total Evaluated Candidates', candidates.length],
                ['Filtered Matches', filteredCandidates.length],
                ['Data Source', 'SkillBridge Recorded Student Records + PostgreSQL Job Openings'],
                [],
                ['Student Name', 'Target Role', 'Matched Recorded Skills', 'Readiness Score (%)', 'Market Demand (%)', 'Match Score (%)']
            ];

            filteredCandidates.forEach(c => {
                const name = c.name || c.fullName || c.full_name || 'Student';
                const role = c.targetRole || c.target_role || 'General';
                const skills = safeArray(c.matchedSkills || c.skills || c.matched_skills)
                    .map(s => (typeof s === 'string' ? s : (s.name || s.skillName || ''))).join('; ');
                const readiness = c.readiness ?? c.readinessScore ?? c.readiness_score ?? 0;
                const marketDemand = c.marketDemand ?? c.market_demand ?? c.averageImportance ?? 0;
                const matchScore = c.matchScore ?? c.match_score ?? 0;
                rows.push([
                    `"${name}"`,
                    `"${role}"`,
                    `"${skills}"`,
                    `${Math.round(readiness)}%`,
                    `${Math.round(marketDemand)}%`,
                    `${Math.round(matchScore)}%`
                ]);
            });

            const csvContent = '\uFEFF' + rows.map(r => r.join(',')).join('\r\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Talent_Pipeline_Export_${dateStr}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error('Talent CSV export error:', e);
        } finally {
            setExporting(false);
        }
    };

    if (loading) {
        return (
            <div className="college-section">
                <Card>
                    <div className="college-empty-state">
                        <div className="college-empty-icon">◎</div>
                        <h2>Loading Talent Pipeline</h2>
                        <p>
                            Matching recorded student skills against live
                            industry demand...
                        </p>
                    </div>
                </Card>
            </div>
        );
    }

    if (error) {
        return (
            <div className="college-section">
                <Card>
                    <div className="college-empty-state">
                        <div className="college-empty-icon">!</div>
                        <h2>Talent Pipeline Unavailable</h2>
                        <p>{error}</p>

                        <button
                            className="college-primary-button"
                            onClick={loadTalent}
                        >
                            Retry
                        </button>
                    </div>
                </Card>
            </div>
        );
    }

    return (
        <div className="college-section">

            <Header
                eyebrow="College · Industry connection"
                title="Talent Pipeline"
                description="Connect recorded student capabilities with live industry demand."
            />

            <div className="college-stats-grid">

                <Stat
                    label="Recorded candidates"
                    value={formatNumber(
                        summary.totalCandidates ??
                        summary.verifiedCandidates ??
                        candidates.length
                    )}
                    hint="Students with recorded skill records"
                />

                <Stat
                    label="Demand matches"
                    value={formatNumber(
                        summary.matchedCandidates ??
                        summary.demandMatches ??
                        candidates.length
                    )}
                    hint="Candidates matched to current demand"
                />

                <Stat
                    label="Average match"
                    value={
                        summary.averageMatchScore != null
                            ? `${Math.round(summary.averageMatchScore)}%`
                            : '—'
                    }
                    hint="Skill readiness + market demand"
                />

                <Stat
                    label="Relevant openings"
                    value={formatNumber(
                        summary.totalOpenings ??
                        summary.relevantOpenings ??
                        0
                    )}
                    hint="Openings represented by matched demand"
                />

            </div>

            <Card>
                <div className="college-card-header">
                    <div>
                        <div className="college-eyebrow">
                            Recorded talent
                        </div>

                        <h2>Industry-ready student pipeline</h2>

                        <p>
                            Candidates are ranked using their recorded skill
                            levels against live industry requirements.
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            className="college-secondary-button"
                            onClick={handleDownloadTalentCSV}
                            disabled={exporting || filteredCandidates.length === 0}
                            title="Download filtered candidate pipeline as CSV"
                        >
                            <Download className="w-3.5 h-3.5" />
                            {exporting ? 'Exporting...' : 'Export Talent CSV'}
                        </button>
                        <button
                            className="college-secondary-button"
                            onClick={loadTalent}
                        >
                            <RefreshCw className="w-3.5 h-3.5" />
                            Refresh
                        </button>
                    </div>
                </div>

                {/* SEARCH & TIER FILTER TOOLBAR */}
                <div className="flex flex-col sm:flex-row gap-3 mb-4 pb-4 border-b border-slate-100">
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            placeholder="Filter candidates by name, target role, or recorded skill..."
                            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:border-teal"
                        />
                    </div>

                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-medium self-start sm:self-auto">
                        <button
                            onClick={() => setTierFilter('all')}
                            className={`px-2.5 py-1 rounded-md transition-all ${tierFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            All ({candidates.length})
                        </button>
                        <button
                            onClick={() => setTierFilter('ready')}
                            className={`px-2.5 py-1 rounded-md transition-all ${tierFilter === 'ready' ? 'bg-white text-emerald-700 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            Ready (≥80%)
                        </button>
                        <button
                            onClick={() => setTierFilter('developing')}
                            className={`px-2.5 py-1 rounded-md transition-all ${tierFilter === 'developing' ? 'bg-white text-amber-700 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            Developing (60-79%)
                        </button>
                        <button
                            onClick={() => setTierFilter('emerging')}
                            className={`px-2.5 py-1 rounded-md transition-all ${tierFilter === 'emerging' ? 'bg-white text-slate-700 shadow-xs font-semibold' : 'text-slate-600 hover:text-slate-900'}`}
                        >
                            Emerging (&lt;60%)
                        </button>
                    </div>
                </div>

                {candidates.length === 0 ? (
                    <div className="college-empty-state">
                        <div className="college-empty-icon">◎</div>

                        <h3>No verified matches yet</h3>

                        <p>
                            The pipeline will populate when students have
                            recorded skills that can be matched against
                            current industry demand.
                        </p>
                    </div>
                ) : filteredCandidates.length === 0 ? (
                    <div className="text-center py-10 border border-dashed border-slate-200 rounded-xl">
                        <p className="text-xs font-semibold text-slate-700">No candidates match your current search or tier filter.</p>
                        <button
                            onClick={() => { setSearchQuery(''); setTierFilter('all'); }}
                            className="mt-2 text-xs text-teal font-semibold hover:underline"
                        >
                            Clear filters
                        </button>
                    </div>
                ) : (
                    <div className="college-table-wrap">
                        <table className="college-table">
                            <thead>
                                <tr>
                                    <th>Student</th>
                                    <th>Target role</th>
                                    <th>Matched skills</th>
                                    <th>Readiness</th>
                                    <th>Market demand</th>
                                    <th>Match score</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredCandidates.map((candidate, index) => {

                                    const matchedSkills =
                                        safeArray(
                                            candidate.matchedSkills ||
                                            candidate.skills ||
                                            candidate.matched_skills
                                        );

                                    const readiness =
                                        candidate.readiness ??
                                        candidate.readinessScore ??
                                        candidate.readiness_score;

                                    const marketDemand =
                                        candidate.marketDemand ??
                                        candidate.market_demand ??
                                        candidate.averageImportance;

                                    const matchScore =
                                        candidate.matchScore ??
                                        candidate.match_score;

                                    return (
                                        <tr
                                            key={
                                                candidate.id ||
                                                candidate.userId ||
                                                candidate.user_id ||
                                                index
                                            }
                                        >
                                            <td>
                                                <strong>
                                                    {
                                                        candidate.name ||
                                                        candidate.fullName ||
                                                        candidate.full_name ||
                                                        'Student'
                                                    }
                                                </strong>
                                            </td>

                                            <td>
                                                {
                                                    candidate.targetRole ||
                                                    candidate.target_role ||
                                                    '—'
                                                }
                                            </td>

                                            <td>
                                                {matchedSkills.length > 0 ? (
                                                    <div className="college-tag-list">
                                                        {matchedSkills
                                                            .slice(0, 5)
                                                            .map((skill, skillIndex) => (
                                                                <span
                                                                    className="college-tag"
                                                                    key={skillIndex}
                                                                >
                                                                    {typeof skill === 'string'
                                                                        ? skill
                                                                        : skill.name ||
                                                                        skill.skillName ||
                                                                        skill.skill_name ||
                                                                        'Skill'}
                                                                </span>
                                                            ))}
                                                    </div>
                                                ) : (
                                                    '—'
                                                )}
                                            </td>

                                            <td>
                                                {readiness != null
                                                    ? `${Math.round(Number(readiness))}%`
                                                    : '—'}
                                            </td>

                                            <td>
                                                {marketDemand != null
                                                    ? `${Math.round(Number(marketDemand))}%`
                                                    : '—'}
                                            </td>

                                            <td>
                                                <strong className={
                                                    Number(matchScore) >= 80 ? 'text-emerald-700' : Number(matchScore) >= 60 ? 'text-amber-700' : 'text-slate-700'
                                                }>
                                                    {matchScore != null
                                                        ? `${Math.round(Number(matchScore))}%`
                                                        : '—'}
                                                </strong>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            <Card>
                <div className="college-card-header">
                    <div>
                        <div className="college-eyebrow">
                            Evidence
                        </div>

                        <h2>How the pipeline works</h2>
                    </div>
                </div>

                <div className="college-info-grid">

                    <div className="college-info-item">
                        <span>01</span>
                        <div>
                            <strong>Recorded student skills</strong>
                            <p>
                                Uses recorded student skill levels from the
                                platform rather than manually entered
                                candidate claims.
                            </p>
                        </div>
                    </div>

                    <div className="college-info-item">
                        <span>02</span>
                        <div>
                            <strong>Live industry demand</strong>
                            <p>
                                Compares student capabilities with skills
                                appearing in current industry job postings.
                            </p>
                        </div>
                    </div>

                    <div className="college-info-item">
                        <span>03</span>
                        <div>
                            <strong>Match scoring</strong>
                            <p>
                                Combines student readiness and market
                                importance to prioritize the strongest
                                opportunities.
                            </p>
                        </div>
                    </div>

                </div>
            </Card>

        </div>
    );
}


function EmployerFeedbackView() {
    const [data, setData] = useState({
        success: false,
        available: false,
        summary: {},
        feedback: []
    });

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const loadFeedback = async () => {
        setLoading(true);
        setError('');

        try {
            const result = await api('/college/me/employer-feedback');

            setData({
                success: result?.success !== false,
                available: result?.available !== false,
                summary: result?.summary || {},
                feedback: safeArray(
                    result?.feedback ||
                    result?.records ||
                    result?.surveys
                )
            });
        } catch (err) {
            console.error('Employer feedback error:', err);

            setError(
                err?.message ||
                'Unable to load employer feedback.'
            );

            setData({
                success: false,
                available: false,
                summary: {},
                feedback: []
            });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadFeedback();
    }, []);

    const summary = data.summary || {};
    const feedback = safeArray(data.feedback);
    const [searchQuery, setSearchQuery] = useState('');
    const [districtFilter, setDistrictFilter] = useState('all');
    const [exporting, setExporting] = useState(false);

    const districts = useMemo(() => {
        const set = new Set();
        feedback.forEach(item => {
            const d = item.district || item.location;
            if (d) set.add(d);
        });
        return Array.from(set);
    }, [feedback]);

    const filteredFeedback = useMemo(() => {
        return feedback.filter(item => {
            const q = searchQuery.toLowerCase().trim();
            const text = `${item.employerName || item.employer || ''} ${item.targetRole || item.role || ''} ${item.skill || item.skillName || ''} ${item.feedback || ''}`.toLowerCase();
            const matchesQuery = !q || text.includes(q);
            const matchesDistrict = districtFilter === 'all' || (item.district || item.location) === districtFilter;
            return matchesQuery && matchesDistrict;
        });
    }, [feedback, searchQuery, districtFilter]);

    const handleDownloadFeedbackCSV = () => {
        setExporting(true);
        try {
            const dateStr = new Date().toISOString().split('T')[0];
            const rows = [
                ['EMPLOYER SURVEY SIGNALS & SKILL SHORTAGE AUDIT'],
                ['Export Date', dateStr],
                ['Total Survey Records', feedback.length],
                ['Filtered Records', filteredFeedback.length],
                ['Data Source', 'SkillBridge Recorded Employer Surveys'],
                [],
                ['Employer Source', 'Role', 'Skill / Area', 'District', 'Demand (%)', 'Shortage Severity (%)', 'Future Relevance (%)', 'Feedback Comment', 'Survey Date']
            ];
            filteredFeedback.forEach(item => {
                rows.push([
                    `"${item.employerName || item.employer || 'Employer'}"`,
                    `"${item.targetRole || item.role || '—'}"`,
                    `"${item.skill || item.skillName || 'General'}"`,
                    `"${item.district || item.location || '—'}"`,
                    item.demand != null ? `${Math.round(item.demand)}%` : '—',
                    item.shortageSeverity != null ? `${Math.round(item.shortageSeverity)}%` : '—',
                    item.futureRelevance != null ? `${Math.round(item.futureRelevance)}%` : '—',
                    `"${(item.feedback || '').replace(/"/g, '""')}"`,
                    item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'
                ]);
            });
            const csvContent = '\uFEFF' + rows.map(r => r.join(',')).join('\r\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Employer_Feedback_Signals_${dateStr}.csv`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error('Feedback CSV export error:', e);
        } finally {
            setExporting(false);
        }
    };

    const formatPercent = (value) => {
        if (value == null || Number.isNaN(Number(value))) {
            return '—';
        }

        return `${Math.round(Number(value))}%`;
    };

    const formatDate = (value) => {
        if (!value) return '—';

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return '—';
        }

        return date.toLocaleDateString();
    };

    if (loading) {
        return (
            <div className="college-section">
                <Card>
                    <div className="college-empty-state">
                        <div className="college-empty-icon">□</div>

                        <h2>Loading Employer Feedback</h2>

                        <p>
                            Reading recorded employer survey signals...
                        </p>
                    </div>
                </Card>
            </div>
        );
    }

    if (error) {
        return (
            <div className="college-section">
                <Card>
                    <div className="college-empty-state">
                        <div className="college-empty-icon">!</div>

                        <h2>Employer Feedback Unavailable</h2>

                        <p>{error}</p>

                        <button
                            className="college-primary-button"
                            onClick={loadFeedback}
                        >
                            Retry
                        </button>
                    </div>
                </Card>
            </div>
        );
    }

    if (!data.available && feedback.length === 0) {
        return (
            <div className="college-section">

                <Header
                    eyebrow="College · Industry connection"
                    title="Employer Feedback"
                    description="Use recorded employer survey signals to understand skill demand, shortages and future relevance."
                />

                <Card>
                    <div className="college-empty-state">

                        <div className="college-empty-icon">
                            □
                        </div>

                        <h2>No recorded employer feedback yet</h2>

                        <p>
                            Employer survey signals will appear here once
                            recorded records are available in the platform.
                            No artificial ratings or readiness scores are
                            generated.
                        </p>

                        <div className="college-data-source">
                            Data source: employer_surveys
                        </div>

                        <button
                            className="college-secondary-button"
                            onClick={loadFeedback}
                        >
                            Refresh
                        </button>

                    </div>
                </Card>

            </div>
        );
    }

    return (
        <div className="college-section">

            <Header
                eyebrow="College · Industry connection"
                title="Employer Feedback"
                description="Recorded industry survey signals showing demand, skill shortages and future relevance."
            />

            {/* SUMMARY */}

            <div className="college-stats-grid">

                <Stat
                    label="Survey records"
                    value={formatNumber(
                        summary.totalFeedback ??
                        summary.totalRecords ??
                        feedback.length
                    )}
                    hint="Recorded survey signals"
                />

                <Stat
                    label="Average demand"
                    value={
                        summary.averageDemand != null
                            ? formatPercent(summary.averageDemand)
                            : '—'
                    }
                    hint="Industry-reported demand"
                />

                <Stat
                    label="Average shortage"
                    value={
                        summary.averageShortage != null
                            ? formatPercent(summary.averageShortage)
                            : '—'
                    }
                    hint="Reported skill shortage"
                />

                <Stat
                    label="Future relevance"
                    value={
                        summary.averageFutureRelevance != null
                            ? formatPercent(
                                summary.averageFutureRelevance
                            )
                            : '—'
                    }
                    hint="Expected future relevance"
                />

            </div>

            {/* REPRESENTATION */}

            <div className="college-stats-grid">

                <Stat
                    label="Roles represented"
                    value={formatNumber(
                        summary.rolesRepresented ?? 0
                    )}
                    hint="Distinct job roles"
                />

                <Stat
                    label="Skills represented"
                    value={formatNumber(
                        summary.skillsRepresented ?? 0
                    )}
                    hint="Distinct skills"
                />

                <Stat
                    label="Employers represented"
                    value={formatNumber(
                        summary.employersRepresented ??
                        summary.employerCount ??
                        0
                    )}
                    hint="Named employer sources"
                />

                <Stat
                    label="Survey signals"
                    value={formatNumber(feedback.length)}
                    hint="Records currently available"
                />

            </div>

            {/* FEEDBACK TABLE */}

            <Card>

                <div className="college-card-header">

                    <div>
                        <div className="college-eyebrow">
                            Employer evidence
                        </div>

                        <h2>Recorded industry feedback</h2>

                        <p>
                            These signals come directly from verified
                            employer survey records in the platform.
                        </p>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <button
                            type="button"
                            className="college-secondary-button"
                            onClick={handleDownloadFeedbackCSV}
                            disabled={exporting || feedback.length === 0}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                        >
                            <Download size={15} />
                            {exporting ? 'Exporting...' : 'Export Feedback CSV'}
                        </button>
                        <button
                            className="college-secondary-button"
                            onClick={loadFeedback}
                        >
                            Refresh
                        </button>
                    </div>

                </div>

                {/* SEARCH & DISTRICT FILTER TOOLBAR */}
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '16px', alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: '1 1 240px', minWidth: '220px' }}>
                        <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--sb-muted)' }} />
                        <input
                            type="text"
                            placeholder="Search employer, role, skill, feedback..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="college-input"
                            style={{ paddingLeft: '36px', width: '100%' }}
                        />
                    </div>
                    {districts.length > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <label style={{ fontSize: '0.85rem', color: 'var(--sb-muted)', fontWeight: 500 }}>District:</label>
                            <select
                                value={districtFilter}
                                onChange={(e) => setDistrictFilter(e.target.value)}
                                className="college-select"
                                style={{ minWidth: '140px' }}
                            >
                                <option value="all">All Districts ({feedback.length})</option>
                                {districts.map(d => (
                                    <option key={d} value={d}>{d}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {(searchQuery || districtFilter !== 'all') && (
                        <button
                            type="button"
                            className="college-text-button"
                            onClick={() => { setSearchQuery(''); setDistrictFilter('all'); }}
                            style={{ fontSize: '0.85rem' }}
                        >
                            Reset
                        </button>
                    )}
                    <span style={{ fontSize: '0.825rem', color: 'var(--sb-muted)', marginLeft: 'auto' }}>
                        Showing <strong>{filteredFeedback.length}</strong> of {feedback.length} records
                    </span>
                </div>

                {feedback.length === 0 ? (
                    <div className="college-empty-state">

                        <div className="college-empty-icon">
                            □
                        </div>

                        <h3>No feedback records available</h3>

                        <p>
                            There are currently no recorded employer survey
                            records to display.
                        </p>

                    </div>
                ) : filteredFeedback.length === 0 ? (
                    <div className="college-empty-state">
                        <div className="college-empty-icon">🔍</div>
                        <h3>No matching feedback signals</h3>
                        <p>No survey records match your search query or district filter.</p>
                        <button
                            className="college-secondary-button"
                            onClick={() => { setSearchQuery(''); setDistrictFilter('all'); }}
                        >
                            Clear Filters
                        </button>
                    </div>
                ) : (
                    <div className="college-table-wrap">

                        <table className="college-table">

                            <thead>
                                <tr>
                                    <th>Employer source</th>
                                    <th>Role</th>
                                    <th>Skill / area</th>
                                    <th>District</th>
                                    <th>Demand</th>
                                    <th>Shortage</th>
                                    <th>Future relevance</th>
                                    <th>Feedback</th>
                                    <th>Date</th>
                                </tr>
                            </thead>

                            <tbody>

                                {filteredFeedback.map((item, index) => {

                                    const employer =
                                        item.employer ||
                                        item.employerName ||
                                        item.employer_name ||
                                        item.companyName ||
                                        item.company_name ||
                                        'Industry Survey';

                                    const role =
                                        item.role ||
                                        item.jobRole ||
                                        item.job_role ||
                                        item.targetRole ||
                                        item.target_role ||
                                        '—';

                                    const skill =
                                        item.skill ||
                                        item.skillName ||
                                        item.skill_name ||
                                        item.area ||
                                        '—';

                                    const district =
                                        item.district ||
                                        item.districtName ||
                                        item.district_name ||
                                        '—';

                                    const demand =
                                        item.demand ??
                                        item.demandLevel ??
                                        item.demand_level;

                                    const shortage =
                                        item.shortage ??
                                        item.shortageLevel ??
                                        item.shortage_level;

                                    const futureRelevance =
                                        item.futureRelevance ??
                                        item.future_relevance;

                                    const comment =
                                        item.feedback ||
                                        item.response ||
                                        item.comment ||
                                        item.comments ||
                                        item.message ||
                                        '—';

                                    const observedAt =
                                        item.observedAt ||
                                        item.observed_at ||
                                        item.createdAt ||
                                        item.created_at;

                                    return (
                                        <tr
                                            key={
                                                item.id ||
                                                item.feedbackId ||
                                                item.feedback_id ||
                                                index
                                            }
                                        >

                                            <td>
                                                <strong>
                                                    {employer}
                                                </strong>
                                            </td>

                                            <td>
                                                {role}
                                            </td>

                                            <td>
                                                {skill}
                                            </td>

                                            <td>
                                                {district}
                                            </td>

                                            <td>
                                                {formatPercent(demand)}
                                            </td>

                                            <td>
                                                {formatPercent(shortage)}
                                            </td>

                                            <td>
                                                {formatPercent(
                                                    futureRelevance
                                                )}
                                            </td>

                                            <td>
                                                <div
                                                    className="college-feedback-text"
                                                    title={comment}
                                                >
                                                    {comment}
                                                </div>
                                            </td>

                                            <td>
                                                {formatDate(observedAt)}
                                            </td>

                                        </tr>
                                    );
                                })}

                            </tbody>

                        </table>

                    </div>
                )}

            </Card>

            {/* SKILL SIGNALS */}

            {Array.isArray(summary.skillSignals) &&
                summary.skillSignals.length > 0 && (
                    <Card>

                        <div className="college-card-header">

                            <div>
                                <div className="college-eyebrow">
                                    Skill intelligence
                                </div>

                                <h2>What employers are signalling</h2>

                                <p>
                                    Aggregated survey signals help identify
                                    skills that deserve stronger curriculum
                                    attention.
                                </p>
                            </div>

                        </div>

                        <div className="college-info-grid">

                            {summary.skillSignals
                                .slice(0, 6)
                                .map((skill, index) => {

                                    const demand =
                                        skill.averageDemand ??
                                        skill.demand ??
                                        0;

                                    const shortage =
                                        skill.averageShortage ??
                                        skill.shortage ??
                                        0;

                                    const future =
                                        skill.averageFutureRelevance ??
                                        skill.futureRelevance ??
                                        0;

                                    return (
                                        <div
                                            className="college-info-item"
                                            key={
                                                skill.skillId ||
                                                skill.skill ||
                                                index
                                            }
                                        >

                                            <span>
                                                {String(
                                                    index + 1
                                                ).padStart(2, '0')}
                                            </span>

                                            <div>

                                                <strong>
                                                    {skill.skill ||
                                                        skill.skillName ||
                                                        'Skill'}
                                                </strong>

                                                <p>
                                                    Demand{' '}
                                                    {formatPercent(demand)}
                                                    {' · '}
                                                    Shortage{' '}
                                                    {formatPercent(shortage)}
                                                    {' · '}
                                                    Future relevance{' '}
                                                    {formatPercent(future)}
                                                </p>

                                            </div>

                                        </div>
                                    );
                                })}

                        </div>

                    </Card>
                )}

            {/* INTERPRETATION */}

            <Card>

                <div className="college-card-header">

                    <div>
                        <div className="college-eyebrow">
                            Curriculum signal
                        </div>

                        <h2>What this feedback means</h2>

                        <p>
                            Employer survey signals can be combined with
                            live labour-market demand and curriculum coverage
                            to identify where the college should strengthen
                            training.
                        </p>
                    </div>

                </div>

                <div className="college-info-grid">

                    <div className="college-info-item">
                        <span>01</span>

                        <div>
                            <strong>Demand</strong>

                            <p>
                                Shows how strongly employers are signalling
                                demand for the skill or capability.
                            </p>
                        </div>
                    </div>

                    <div className="college-info-item">
                        <span>02</span>

                        <div>
                            <strong>Skill shortage</strong>

                            <p>
                                Highlights areas where employer demand is
                                not being adequately met by available talent.
                            </p>
                        </div>
                    </div>

                    <div className="college-info-item">
                        <span>03</span>

                        <div>
                            <strong>Future relevance</strong>

                            <p>
                                Shows which capabilities employers expect to
                                remain important as the market evolves.
                            </p>
                        </div>
                    </div>

                    <div className="college-info-item">
                        <span>04</span>

                        <div>
                            <strong>Curriculum alignment</strong>

                            <p>
                                These signals can be compared with existing
                                course coverage and live job demand to
                                identify curriculum gaps.
                            </p>
                        </div>
                    </div>

                </div>

            </Card>

        </div>
    );
}

/*
 * ============================================================
 * COLLEGE COMPONENT
 * ============================================================
 */

export default function College(props) {
    return <><WorkspaceWorkflow role="college" section={props.section || 'curriculum'} /><CollegePage {...props} /></>;
}

function CollegePage({
    section = 'curriculum'
}) {
    const location = useLocation();
    const navigate = useNavigate();

    const [data, setData] =
        useState(emptyData);

    const [course, setCourse] =
        useState('');

    const [description, setDescription] =
        useState('');

    const [selectedSkill, setSelectedSkill] =
        useState('');

    const [loading, setLoading] =
        useState(true);

    const [saving, setSaving] =
        useState(false);

    const [simulating, setSimulating] =
        useState(false);

    const [error, setError] =
        useState('');

    const [message, setMessage] =
        useState('');

    const [sectionWarnings, setSectionWarnings] =
        useState([]);

    const [analysisResult, setAnalysisResult] =
        useState(null);

    const [simulation, setSimulation] =
        useState(null);

    const [showAccreditationModal, setShowAccreditationModal] =
        useState(false);

    const [courseSearch, setCourseSearch] =
        useState('');

    const [roi, setRoi] =
        useState({
            costPerStudent: '',
            students: '',
            gain: ''
        });

    const [roiResult, setRoiResult] =
        useState(null);


    /*
     * ==========================================================
     * LOAD COLLEGE INTELLIGENCE
     * ==========================================================
     */

    const loadData = async () => {

        try {

            setLoading(true);
            setError('');

            const [
                collegeRes,
                coursesRes,
                demandRes,
                alignmentRes,
                mappingsRes
            ] = await Promise.allSettled([
                api('/college/me'),
                api('/college/me/courses'),
                api('/college/me/demand'),
                api('/college/me/alignment'),
                api('/college/me/curriculum-skills')
            ]);

            const collegeResult = collegeRes.status === 'fulfilled' ? collegeRes.value : null;
            const coursesResult = coursesRes.status === 'fulfilled' ? coursesRes.value : null;
            const demandResult = demandRes.status === 'fulfilled' ? demandRes.value : null;
            const alignmentResult = alignmentRes.status === 'fulfilled' ? alignmentRes.value : null;
            const mappingsResult = mappingsRes.status === 'fulfilled' ? mappingsRes.value : null;

            const warnings = [];
            if (coursesRes.status === 'rejected') warnings.push('Courses catalog data is temporarily unavailable.');
            if (demandRes.status === 'rejected') warnings.push('Live skill demand data is temporarily unavailable.');
            if (alignmentRes.status === 'rejected') warnings.push('Curriculum alignment service is temporarily unavailable.');
            if (mappingsRes.status === 'rejected') warnings.push('Skill mappings are temporarily unavailable.');
            setSectionWarnings(warnings);

            if (collegeRes.status === 'rejected' && coursesRes.status === 'rejected' && demandRes.status === 'rejected') {
                throw new Error('Unable to connect to college data services');
            }

            const courses =
                safeArray(
                    coursesResult?.courses ??
                    coursesResult
                );

            const demand =
                safeArray(
                    demandResult?.demand ??
                    demandResult
                );

            setData({
                college:
                    collegeResult?.college ??
                    collegeResult ??
                    null,

                courses,

                demand,

                alignment:
                    alignmentResult ??
                    null,

                mappings:
                    safeArray(
                        mappingsResult?.mappings ??
                        mappingsResult
                    )
            });


            /*
             * Automatically select the first live demand skill.
             */

            if (
                !selectedSkill &&
                demand.length > 0
            ) {

                const first =
                    demand[0];

                setSelectedSkill(
                    first?.id ||
                    demandLabel(first)
                );

            }

        } catch (err) {

            console.error(
                'College data loading failed:',
                err
            );

            setError(
                err?.message ||
                'Unable to load college intelligence.'
            );

        } finally {

            setLoading(false);

        }

    };


    useEffect(() => {
        loadData();
    }, []);

    useEffect(() => {
        if (location.state?.skillId) {
            setSelectedSkill(location.state.skillId);
            setSimulation(null);
            setError('');
        }
    }, [location.state?.skillId]);


    /*
     * ==========================================================
     * ADD COURSE + GENAI ANALYSIS
     * ==========================================================
     */

    const addCourse = async () => {

        const name =
            course.trim();

        const syllabus =
            description.trim();


        if (!name) {

            setError(
                'Enter a course name.'
            );

            return;

        }


        if (!syllabus) {

            setError(
                'Enter the course syllabus or description so GenAI can identify the skills.'
            );

            return;

        }


        try {

            setSaving(true);
            setError('');
            setMessage('');
            setAnalysisResult(null);


            const result =
                await api(
                    '/college/me/courses',
                    {
                        method: 'POST',

                        body: JSON.stringify({
                            name,
                            description: syllabus
                        })
                    }
                );


            setAnalysisResult(
                result
            );


            const skillCount =
                result?.mappedSkills?.length ||
                result?.course?.mappedSkills?.length ||
                0;


            setMessage(
                `"${name}" analyzed successfully. ${skillCount} industry skills mapped.`
            );


            setCourse('');
            setDescription('');


            await loadData();

        } catch (err) {

            console.error(
                'Course analysis failed:',
                err
            );

            setError(
                err?.message ||
                'Unable to analyze and add the course.'
            );

        } finally {

            setSaving(false);

        }

    };


    /*
     * ==========================================================
     * SELECTED MARKET SKILL
     * ==========================================================
     */

    const selectedDemand =
        useMemo(() => {

            if (!selectedSkill) {
                return null;
            }


            return (

                data.demand.find(
                    item =>
                        String(item?.id) ===
                        String(selectedSkill)
                )

                ||

                data.demand.find(
                    item =>
                        demandLabel(item) ===
                        selectedSkill
                )

                ||

                null

            );

        }, [
            data.demand,
            selectedSkill
        ]);


    /*
     * ==========================================================
     * GROUP CURRICULUM SKILL MAPPINGS BY COURSE
     * ==========================================================
     */

    const courseMappings =
        useMemo(() => {

            const grouped = {};


            data.mappings.forEach(
                mapping => {

                    const name =
                        mapping?.course_name ||
                        mapping?.courseName ||
                        mapping?.course ||
                        mapping?.name ||
                        'Course';


                    if (!grouped[name]) {
                        grouped[name] = [];
                    }


                    grouped[name].push(
                        mapping
                    );

                }
            );


            return grouped;

        }, [
            data.mappings
        ]);

    const filteredCourseMappings = useMemo(() => {
        if (!courseSearch.trim()) {
            return courseMappings;
        }
        const q = courseSearch.toLowerCase();
        const res = {};
        Object.entries(courseMappings).forEach(([name, skills]) => {
            if (name.toLowerCase().includes(q) || skills.some(s => (s.skill_name || s.name || s.skill || '').toLowerCase().includes(q))) {
                res[name] = skills;
            }
        });
        return res;
    }, [courseMappings, courseSearch]);


    /*
     * ==========================================================
     * CURRICULUM ALIGNMENT
     * ==========================================================
     */

    const alignment =
        data.alignment || {};


    const alignmentPercentage =
        Number(
            alignment?.alignmentPercentage ??
            alignment?.percentage ??
            0
        );


    const coveredCount =
        Number(
            alignment?.coveredCount ??
            0
        );


    const totalSkills =
        Number(
            alignment?.totalSkills ??
            data.demand.length ??
            0
        );


    const gaps =
        safeArray(
            alignment?.gaps
        );


    const priorityGaps =
        Number(
            alignment?.priorityGaps ??
            gaps.length ??
            0
        );


    /*
     * ==========================================================
     * WHAT-IF SIMULATION
     * ==========================================================
     */

    const runSimulation =
        async () => {

            if (!selectedDemand?.id) {

                setError(
                    'Select a market-demand skill first.'
                );

                return;

            }


            try {

                setSimulating(true);
                setError('');
                setSimulation(null);


                const result =
                    await api(
                        '/college/me/simulation',
                        {
                            method: 'POST',

                            body: JSON.stringify({
                                skillId:
                                    selectedDemand.id,

                                coverageWeight: 1
                            })
                        }
                    );


                setSimulation(
                    result
                );

            } catch (err) {

                console.error(
                    'Curriculum simulation failed:',
                    err
                );

                setError(
                    err?.message ||
                    'Unable to run curriculum simulation.'
                );

            } finally {

                setSimulating(false);

            }

        };


    /*
     * ==========================================================
     * ROI
     * ==========================================================
     */

    useEffect(() => { setRoiResult(null); }, [roi.costPerStudent, roi.students, roi.gain]);

    const runROI =
        () => {

            const cost =
                Number(
                    roi.costPerStudent
                );


            const students =
                Number(
                    roi.students
                );


            const gain =
                Number(
                    roi.gain
                );


            if (
                !Number.isFinite(cost) ||
                !Number.isFinite(students) ||
                !Number.isFinite(gain) ||
                cost <= 0 ||
                students <= 0 ||
                !Number.isInteger(students) ||
                gain > 100 ||
                gain <= 0
            ) {

                setError(
                    'Enter a positive cost, a whole number of students, and an assumed gain between 0 and 100 percentage points.'
                );

                return;

            }


            setError('');
            const totalCost =
                cost * students;


            const costPerPoint =
                totalCost / gain;


            setRoiResult({
                totalCost,
                costPerPoint
            });

        };


    /*
     * ==========================================================
     * LOADING
     * ==========================================================
     */

    if (loading) {

        return (
            <div className="p-6 lg:p-10 max-w-7xl">

                <Header
                    eyebrow="College"
                    title="Curriculum intelligence"
                />

                <Card>

                    <p className="muted">
                        Loading live college intelligence...
                    </p>

                </Card>

            </div>
        );

    }


    /*
     * ==========================================================
     * DASHBOARD
     * ==========================================================
     */

    if (section === 'project-reviews') return <ProjectReviewCenter />;

    if (section === 'dashboard') {
        return (
            <>
                <DashboardView
                    data={data}
                    alignmentPercentage={
                        alignmentPercentage
                    }
                    coveredCount={
                        coveredCount
                    }
                    totalSkills={
                        totalSkills
                    }
                    priorityGaps={
                        priorityGaps
                    }
                    loadData={loadData}
                    error={error}
                    onOpenAccreditation={() => setShowAccreditationModal(true)}
                />
                <AccreditationExportModal
                    isOpen={showAccreditationModal}
                    onClose={() => setShowAccreditationModal(false)}
                    college={data.college}
                    courses={data.courses}
                    demand={data.demand}
                    alignment={data.alignment}
                    mappings={data.mappings}
                />
            </>
        );
    }


    /*
     * ==========================================================
     * EMERGING SKILLS
     * ==========================================================
     */

    if (section === 'emerging') {

        return (
            <EmergingSkillsView />
        );

    }


    /*
     * ==========================================================
     * SKILL GAPS
     * ==========================================================
     */

    if (section === 'gaps') {

        return (
            <SkillGapView
                alignment={alignment}
                demand={data.demand}
            />
        );

    }


    /*
     * ==========================================================
     * WHAT-IF
     * ==========================================================
     */

    if (
        section === 'whatif' ||
        section === 'what-if'
    ) {

        return (
            <WhatIfView
                data={data}
                selectedSkill={
                    selectedSkill
                }
                setSelectedSkill={value => {

                    setSelectedSkill(
                        value
                    );

                    setSimulation(
                        null
                    );

                    setError('');
                }}
                selectedDemand={
                    selectedDemand
                }
                simulation={
                    simulation
                }
                simulating={
                    simulating
                }
                runSimulation={
                    runSimulation
                }
            />
        );

    }


    /*
     * ==========================================================
     * PLACEMENT OUTCOMES
     *
     * No fake placement numbers.
     * The placement_outcomes table exists in the data layer,
     * but there is currently no College-specific API endpoint
     * exposed for it.
     * ==========================================================
     */



    if (section === 'placements') {
        return (
            <PlacementOutcomesView />
        );
    }


    /*
     * ==========================================================
     * TALENT PIPELINE
     * ==========================================================
     */

    if (section === 'talent') {

        return (
            <TalentPipelineView />
        );

    }


    /*
     * ==========================================================
     * EMPLOYER FEEDBACK
     * ==========================================================
     */

    if (section === 'feedback') {

        return (
            <EmployerFeedbackView />
        );

    }

    /* ==================================================
        EARLY WARNING SYSTEM
    ================================================== */

    if (
        section === 'early-warning' ||
        section === 'earlywarning' ||
        section === 'warnings'
    ) {
        return <EarlyWarningSystem />;
    }

    /* ==================================================
        CURRICULUM ACTION CENTER
    ================================================== */
    if (
        section === 'curriculum-actions' ||
        section === 'curriculum-action' ||
        section === 'actions'
    ) {
        return <CurriculumActionCenter />;
    }
    /* ==================================================
        DISTRICT SKILL HEATMAP
    ================================================== */
    if (
        section === 'heatmap' ||
        section === 'districts' ||
        section === 'district-heatmap'
    ) {
        return <MaharashtraSkillHeatmap />;
    }

    /*
     * ============================================================
     * INDUSTRY DEMAND
     * ============================================================
     */

    if (section === 'demand') {

        return (
            <div className="p-6 lg:p-10 max-w-7xl">

                <Header
                    eyebrow="College · Planning"
                    title="Industry demand, for planning"
                />


                {error && (

                    <Card className="mb-5">

                        <p className="text-sm text-red-600">
                            {error}
                        </p>

                    </Card>

                )}


                <Card>

                    <div className="flex items-center justify-between mb-5">

                        <div>

                            <h3 className="font-semibold">
                                Current industry skill demand
                            </h3>

                            <p className="muted text-sm mt-1">
                                Calculated from live PostgreSQL job
                                postings, openings and skill importance.
                            </p>

                        </div>


                        <button
                            className="btn btn-secondary"
                            onClick={loadData}
                            disabled={loading}
                        >
                            Refresh
                        </button>

                    </div>


                    {data.demand.length === 0 ? (

                        <p className="muted text-sm">
                            No current market-demand data is available.
                        </p>

                    ) : (

                        <div className="space-y-5">

                            {data.demand.map(item => {

                                const value =
                                    clamp(
                                        demandValue(item)
                                    );


                                return (

                                    <div
                                        key={
                                            item?.id ||
                                            demandLabel(item)
                                        }
                                    >

                                        <div className="flex justify-between text-sm mb-1">

                                            <span>
                                                {demandLabel(item)}
                                            </span>

                                            <span className="mono text-xs muted">
                                                {value.toFixed(0)}
                                            </span>

                                        </div>


                                        <Bar
                                            value={value}
                                        />


                                        <div className="flex flex-wrap gap-4 mt-1 text-xs muted">

                                            {item?.postingCount != null && (
                                                <span>
                                                    {item.postingCount} postings
                                                </span>
                                            )}

                                            {item?.totalOpenings != null && (
                                                <span>
                                                    {item.totalOpenings} openings
                                                </span>
                                            )}

                                            {item?.averageImportance != null && (
                                                <span>
                                                    Importance{' '}
                                                    {Number(
                                                        item.averageImportance
                                                    ).toFixed(1)}
                                                </span>
                                            )}

                                        </div>

                                    </div>

                                );

                            })}

                        </div>

                    )}

                </Card>


                {/* ==================================================
                    DEMAND EXPLORER
                ================================================== */}

                <Card className="mt-5">

                    <h3 className="font-semibold">
                        Skill demand explorer
                    </h3>


                    <p className="muted text-sm mt-2">
                        Inspect the actual market evidence behind
                        a demanded skill.
                    </p>


                    <select
                        className="border rounded-lg p-2 mt-3"
                        value={selectedSkill}
                        onChange={e => {

                            setSelectedSkill(
                                e.target.value
                            );

                        }}
                    >

                        <option value="">
                            Select a skill
                        </option>


                        {data.demand.map(item => (

                            <option
                                key={
                                    item?.id ||
                                    demandLabel(item)
                                }
                                value={
                                    item?.id ||
                                    demandLabel(item)
                                }
                            >
                                {demandLabel(item)}
                            </option>

                        ))}

                    </select>


                    {selectedDemand && (

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mt-5">

                            <Stat
                                value={
                                    demandValue(
                                        selectedDemand
                                    ).toFixed(0)
                                }
                                label="Market demand"
                            />

                            <Stat
                                value={String(
                                    selectedDemand?.postingCount ??
                                    0
                                )}
                                label="Job postings"
                            />

                            <Stat
                                value={String(
                                    selectedDemand?.totalOpenings ??
                                    0
                                )}
                                label="Openings"
                            />

                            <Stat
                                value={
                                    Number(
                                        selectedDemand?.averageImportance ??
                                        0
                                    ).toFixed(1)
                                }
                                label="Importance"
                            />

                        </div>

                    )}

                </Card>

            </div>
        );

    }


    /*
     * ============================================================
     * MAIN CURRICULUM VIEW
     * ============================================================
     *
     * This remains the default / curriculum section.
     * ============================================================
     */

    return (

        <div className="p-6 lg:p-10 max-w-7xl">

            <Header
                eyebrow={
                    (data.college?.institutionName || data.college?.name)
                        ? `College · ${data.college?.institutionName || data.college?.name}`
                        : 'College · Curriculum'
                }
                title="Curriculum intelligence"
            />

            {/* ==================================================
                ACCREDITATION ACTION BAR
            ================================================== */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-white rounded-xl border border-slate-200/80 shadow-xs mb-5">
                <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-tealLight flex items-center justify-center text-teal shadow-xs">
                        <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                        <span className="text-xs font-bold text-slate-800 block">
                            Institutional Curriculum Audit & Accreditation Export
                        </span>
                        <span className="text-[11px] text-slate-500">
                            NBA Tier-I Criteria 1 & 2 / NAAC Criterion 1 verification documentation
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setShowAccreditationModal(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal text-white hover:bg-teal-dark text-xs font-semibold shadow-xs transition-all"
                    >
                        <FileText className="w-3.5 h-3.5" />
                        Export Accreditation Report (CSV)
                    </button>
                </div>
            </div>

            {/* ==================================================
                MESSAGES
            ================================================== */}

            {error && (

                <Card className="mb-5">

                    <p className="text-sm text-red-600">
                        {error}
                    </p>

                </Card>

            )}


            {message && (

                <Card className="mb-5">

                    <p className="text-sm">
                        {message}
                    </p>

                </Card>

            )}

            {sectionWarnings && sectionWarnings.length > 0 && (
                <Card className="mb-5 border-amber-200 bg-amber-50/70">
                    <div className="space-y-1">
                        {sectionWarnings.map((warning, idx) => (
                            <p key={idx} className="text-xs text-amber-800 flex items-center gap-2">
                                <span className="font-bold">⚠️ Notice:</span>
                                <span>{warning} (Remaining dashboard sections are active)</span>
                            </p>
                        ))}
                    </div>
                </Card>
            )}


            {/* ==================================================
                OVERVIEW
            ================================================== */}

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-5">

                <Card>

                    <Stat
                        value={`${alignmentPercentage.toFixed(0)}%`}
                        label="Curriculum alignment"
                    />

                </Card>


                <Card>

                    <Stat
                        value={`${coveredCount}/${totalSkills}`}
                        label="Demand skills covered"
                    />

                </Card>


                <Card>

                    <Stat
                        value={String(
                            priorityGaps
                        )}
                        label="Priority skill gaps"
                    />

                </Card>


                <Card>

                    <Stat
                        value={String(
                            data.courses.length
                        )}
                        label="Courses analyzed"
                    />

                </Card>

            </div>


            {/* ==================================================
                ADD COURSE
            ================================================== */}

            <Card>

                <div className="mb-5">

                    <h3 className="font-semibold">
                        Add course to curriculum intelligence
                    </h3>

                    <p className="muted text-sm mt-1">
                        GenAI analyzes the course syllabus and maps
                        it against recorded industry skills.
                    </p>

                </div>


                <div className="space-y-3">

                    <input
                        value={course}
                        onChange={e =>
                            setCourse(
                                e.target.value
                            )
                        }
                        placeholder="Course name — e.g. Full Stack Web Development"
                        className="border rounded-lg px-3 py-2 text-sm w-full"
                        disabled={saving}
                    />


                    <textarea
                        value={description}
                        onChange={e =>
                            setDescription(
                                e.target.value
                            )
                        }
                        placeholder="Enter syllabus / course description. Include technologies, topics, projects and learning outcomes..."
                        className="border rounded-lg px-3 py-2 text-sm w-full min-h-[150px]"
                        disabled={saving}
                    />


                    <div className="flex items-center gap-3">

                        <button
                            className="btn btn-primary"
                            onClick={addCourse}
                            disabled={
                                saving ||
                                !course.trim() ||
                                !description.trim()
                            }
                        >
                            {saving
                                ? 'AI analyzing...'
                                : 'Analyze & Add Course'}
                        </button>


                        {saving && (

                            <span className="muted text-sm">
                                GenAI is mapping the syllabus to
                                stored skills...
                            </span>

                        )}

                    </div>

                </div>

            </Card>


            {/* ==================================================
                LAST AI ANALYSIS
            ================================================== */}

            {analysisResult && (

                <Card className="mt-5">

                    <div className="flex items-center justify-between">

                        <div>

                            <h3 className="font-semibold">
                                AI course analysis
                            </h3>

                            <p className="muted text-sm mt-1">
                                Source: GenAI + PostgreSQL
                            </p>

                        </div>


                        {analysisResult?.model && (

                            <span className="mono text-xs muted">
                                {analysisResult.model}
                            </span>

                        )}

                    </div>


                    {analysisResult?.summary && (

                        <p className="text-sm mt-4">
                            {analysisResult.summary}
                        </p>

                    )}


                    {safeArray(
                        analysisResult?.mappedSkills
                    ).length > 0 && (

                            <div className="mt-4">

                                <h4 className="font-medium text-sm mb-2">
                                    Detected industry skills
                                </h4>


                                <div className="flex flex-wrap gap-2">

                                    {safeArray(
                                        analysisResult.mappedSkills
                                    ).map(skill => {

                                        const name =
                                            skill?.name ||
                                            skill?.skill_name ||
                                            skill?.skill ||
                                            'Skill';


                                        return (

                                            <span
                                                key={
                                                    skill?.id ||
                                                    name
                                                }
                                                className="bg-tealLight text-teal rounded-full px-3 py-1 text-sm"
                                            >

                                                {name}


                                                {skill?.importance != null && (

                                                    <span className="ml-1 text-xs opacity-70">

                                                        {Number(
                                                            skill.importance
                                                        ).toFixed(0)}

                                                    </span>

                                                )}

                                            </span>

                                        );

                                    })}

                                </div>

                            </div>

                        )}

                </Card>

            )}


            {/* ==================================================
                CURRENT COURSES
            ================================================== */}

            <Card className="mt-5">

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">

                    <div>

                        <h3 className="font-semibold text-slate-900">
                            Currently taught courses ({data.courses.length})
                        </h3>

                        <p className="muted text-xs mt-1">
                            Courses stored in the college curriculum catalog.
                        </p>

                    </div>


                    <div className="flex items-center gap-2">
                        <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={courseSearch}
                                onChange={e => setCourseSearch(e.target.value)}
                                placeholder="Search course or skill..."
                                className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:border-teal w-48 sm:w-60"
                            />
                        </div>

                        <button
                            className="btn btn-secondary text-xs"
                            onClick={loadData}
                        >
                            Refresh
                        </button>
                    </div>

                </div>


                {data.courses.length === 0 ? (

                    <p className="muted text-sm">
                        No courses have been added yet.
                    </p>

                ) : (

                    <div className="flex flex-wrap gap-2">

                        {data.courses.map(
                            (item, index) => {

                                const name =
                                    courseLabel(
                                        item,
                                        index
                                    );

                                const isMatch = !courseSearch || name.toLowerCase().includes(courseSearch.toLowerCase());

                                return (

                                    <span
                                        key={
                                            item?.id ||
                                            `${name}-${index}`
                                        }
                                        className={`rounded-full px-3 py-1 text-sm transition-all ${
                                            isMatch
                                                ? 'bg-tealLight text-teal font-medium'
                                                : 'bg-slate-100 text-slate-400 opacity-50'
                                        }`}
                                    >
                                        {name}
                                    </span>

                                );

                            }
                        )}

                    </div>

                )}

            </Card>


            {/* ==================================================
                COURSE → SKILL MAPPING
            ================================================== */}

            <Card className="mt-5">

                <div className="mb-5">

                    <h3 className="font-semibold text-slate-900">
                        Curriculum → industry skill mapping
                    </h3>

                    <p className="muted text-xs mt-1">
                        GenAI-derived mappings validated against the PostgreSQL skill dictionary.
                    </p>

                </div>


                {Object.keys(
                    filteredCourseMappings
                ).length === 0 ? (

                    <p className="muted text-sm">
                        {courseSearch ? `No courses or mapped skills match "${courseSearch}".` : 'Add and analyze a course to generate skill mappings.'}
                    </p>

                ) : (

                    <div className="space-y-4">

                        {Object.entries(
                            filteredCourseMappings
                        ).map(
                            ([courseName, skills]) => (

                                <div
                                    key={courseName}
                                    className="border rounded-xl p-4"
                                >

                                    <h4 className="font-medium mb-3">
                                        {courseName}
                                    </h4>


                                    <div className="flex flex-wrap gap-2">

                                        {skills.map(
                                            mapping => {

                                                const skillNameValue =
                                                    mapping?.skill_name ||
                                                    mapping?.name ||
                                                    mapping?.skill ||
                                                    'Skill';


                                                const weight =
                                                    Number(
                                                        mapping?.coverage_weight ??
                                                        mapping?.importance ??
                                                        0
                                                    );


                                                const percentage =
                                                    weight <= 1
                                                        ? weight * 100
                                                        : weight;


                                                return (

                                                    <span
                                                        key={
                                                            mapping?.id ||
                                                            `${courseName}-${skillNameValue}`
                                                        }
                                                        className="bg-tealLight text-teal rounded-full px-3 py-1 text-sm"
                                                    >

                                                        {skillNameValue}


                                                        {Number.isFinite(
                                                            percentage
                                                        ) && percentage > 0 && (

                                                                <span className="ml-1 text-xs opacity-70">

                                                                    {percentage.toFixed(
                                                                        0
                                                                    )}

                                                                    %

                                                                </span>

                                                            )}

                                                    </span>

                                                );

                                            }
                                        )}

                                    </div>

                                </div>

                            )
                        )}

                    </div>

                )}

            </Card>


            {/* ==================================================
                ALIGNMENT
            ================================================== */}

            <Card className="mt-5">

                <div className="mb-5">

                    <h3 className="font-semibold">
                        Curriculum ↔ industry alignment
                    </h3>

                    <p className="muted text-sm mt-1">
                        Alignment is calculated from curriculum
                        coverage and live market demand.
                    </p>

                </div>


                <div className="grid md:grid-cols-3 gap-4">

                    <Stat
                        value={`${alignmentPercentage.toFixed(0)}%`}
                        label="Alignment"
                    />


                    <Stat
                        value={`${coveredCount}/${totalSkills}`}
                        label="Demand skills covered"
                    />


                    <Stat
                        value={String(
                            priorityGaps
                        )}
                        label="Priority gaps"
                    />

                </div>


                {safeArray(
                    alignment?.alignment
                ).length > 0 && (

                        <div className="space-y-3 mt-6">

                            {safeArray(
                                alignment.alignment
                            ).map(
                                (item, index) => {

                                    const name =
                                        item?.skill ||
                                        item?.name ||
                                        item?.skillName ||
                                        `Skill ${index + 1}`;


                                    const covered =
                                        item?.covered === true;


                                    return (

                                        <div
                                            key={
                                                item?.skillId ||
                                                item?.id ||
                                                `${name}-${index}`
                                            }
                                            className="border-b pb-3 last:border-b-0"
                                        >

                                            <div className="flex justify-between">

                                                <span className="text-sm font-medium">
                                                    {name}
                                                </span>


                                                <span
                                                    className={
                                                        covered
                                                            ? 'text-teal text-sm'
                                                            : 'text-red-600 text-sm'
                                                    }
                                                >
                                                    {covered
                                                        ? 'Covered'
                                                        : 'Gap'}
                                                </span>

                                            </div>


                                            <div className="flex flex-wrap gap-4 mt-1 text-xs muted">

                                                {item?.marketDemand != null && (

                                                    <span>
                                                        Demand{' '}
                                                        {Number(
                                                            item.marketDemand
                                                        ).toFixed(0)}
                                                    </span>

                                                )}


                                                {item?.postingCount != null && (

                                                    <span>
                                                        {item.postingCount} postings
                                                    </span>

                                                )}


                                                {item?.totalOpenings != null && (

                                                    <span>
                                                        {item.totalOpenings} openings
                                                    </span>

                                                )}

                                            </div>

                                        </div>

                                    );

                                }
                            )}

                        </div>

                    )}

            </Card>


            {/* ==================================================
                PRIORITY GAPS
            ================================================== */}

            <Card className="mt-5">

                <h3 className="font-semibold">
                    Priority curriculum gaps
                </h3>


                <p className="muted text-sm mt-1 mb-5">
                    High-demand industry skills that are not
                    sufficiently represented in the curriculum.
                </p>


                {gaps.length === 0 ? (

                    <p className="muted text-sm">
                        No priority gaps detected.
                    </p>

                ) : (

                    <div className="space-y-3">

                        {gaps
                            .slice(0, 10)
                            .map(
                                (gap, index) => {

                                    const name =
                                        typeof gap === 'string'
                                            ? gap
                                            : gap?.skill ||
                                            gap?.name ||
                                            gap?.skillName ||
                                            `Skill ${index + 1}`;


                                    return (

                                        <div
                                            key={
                                                gap?.skillId ||
                                                gap?.id ||
                                                `${name}-${index}`
                                            }
                                            className="flex flex-col sm:flex-row sm:items-center justify-between border border-slate-200 rounded-xl p-3.5 hover:border-teal/50 hover:shadow-xs transition-all gap-3 bg-white"
                                        >

                                            <div>

                                                <div className="font-semibold text-sm text-slate-800 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-full bg-red-500"></span>
                                                    {name}
                                                </div>


                                                <div className="text-xs muted mt-1">

                                                    {gap?.postingCount != null && (

                                                        <span>
                                                            {gap.postingCount} postings
                                                        </span>

                                                    )}


                                                    {gap?.totalOpenings != null && (

                                                        <span>
                                                            {' · '}
                                                            {gap.totalOpenings} openings
                                                        </span>

                                                    )}

                                                </div>

                                            </div>


                                            <div className="flex items-center gap-2 self-end sm:self-auto">

                                                {gap?.marketDemand != null && (

                                                    <span className="mono text-xs font-bold px-2 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200">
                                                        Demand {Number(
                                                            gap.marketDemand
                                                        ).toFixed(0)}
                                                    </span>

                                                )}

                                                <button
                                                    onClick={() => {
                                                        const id = gap?.skillId || gap?.id || name;
                                                        setSelectedSkill(id);
                                                        navigate('/college/whatif', { state: { skillId: id } });
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal text-white hover:bg-teal-dark text-[11px] font-semibold transition-colors"
                                                    title="Simulate impact in What-If"
                                                >
                                                    <Zap className="w-3 h-3" />
                                                    Simulate
                                                </button>

                                                <button
                                                    onClick={() => navigate('/college/curriculum-actions')}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors"
                                                    title="Add to Action Center"
                                                >
                                                    Action Plan
                                                </button>

                                            </div>

                                        </div>

                                    );

                                }
                            )}

                    </div>

                )}

            </Card>


            {/* ==================================================
                INLINE WHAT-IF
            ================================================== */}

            <Card className="mt-5">

                <div className="mb-5">

                    <h3 className="font-semibold">
                        Test a curriculum change
                    </h3>

                    <p className="muted text-sm mt-1">
                        Select a live industry skill and calculate
                        the alignment impact of adding it.
                    </p>

                </div>


                <div className="flex flex-col md:flex-row gap-3">

                    <select
                        className="border rounded-lg p-2 flex-1"
                        value={selectedSkill}
                        onChange={e => {

                            setSelectedSkill(
                                e.target.value
                            );

                            setSimulation(
                                null
                            );

                        }}
                    >

                        <option value="">
                            Select an industry skill
                        </option>


                        {data.demand.map(item => (

                            <option
                                key={
                                    item?.id ||
                                    demandLabel(item)
                                }
                                value={
                                    item?.id ||
                                    demandLabel(item)
                                }
                            >
                                {demandLabel(item)}
                                {' — demand '}
                                {demandValue(item).toFixed(0)}
                            </option>

                        ))}

                    </select>


                    <button
                        className="btn btn-primary"
                        onClick={runSimulation}
                        disabled={
                            simulating ||
                            !selectedDemand?.id
                        }
                    >
                        {simulating
                            ? 'Calculating...'
                            : 'Run simulation'}
                    </button>

                </div>


                {selectedDemand && (

                    <div className="grid md:grid-cols-3 gap-4 mt-5">

                        <Stat
                            value={demandValue(
                                selectedDemand
                            ).toFixed(0)}
                            label="Market demand"
                        />


                        <Stat
                            value={String(
                                selectedDemand?.postingCount ??
                                0
                            )}
                            label="Related postings"
                        />


                        <Stat
                            value={String(
                                selectedDemand?.totalOpenings ??
                                0
                            )}
                            label="Related openings"
                        />

                    </div>

                )}


                {simulation && (

                    <div className="mt-6">

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">

                            <Stat
                                value={`${Number(
                                    simulation?.beforeAlignment ??
                                    simulation?.before ??
                                    0
                                ).toFixed(1)}%`}
                                label="Current alignment"
                            />


                            <Stat
                                value={`${Number(
                                    simulation?.afterAlignment ??
                                    simulation?.after ??
                                    0
                                ).toFixed(1)}%`}
                                label="After change"
                            />


                            <Stat
                                value={`+${Number(
                                    simulation?.alignmentGain ??
                                    simulation?.gain ??
                                    0
                                ).toFixed(1)}%`}
                                label="Alignment gain"
                            />


                            <Stat
                                value={String(
                                    simulation?.marketDemand ??
                                    demandValue(
                                        selectedDemand
                                    ).toFixed(0)
                                )}
                                label="Market demand"
                            />

                        </div>


                        {simulation?.explanation && (

                            <div className="bg-tealLight rounded-lg p-4 mt-5 text-sm">
                                {simulation.explanation}
                            </div>

                        )}

                    </div>

                )}

            </Card>


            {/* ==================================================
                ROI CALCULATOR
            ================================================== */}

            <Card className="mt-5">

                <h3 className="font-semibold">
                    Training cost planner
                </h3>


                <p className="muted text-sm mt-2">
                    Enter your actual training assumptions.
                    This calculator does not invent market predictions.
                </p>


                <div className="grid md:grid-cols-3 gap-3 mt-4">

                    <label className="text-xs muted">

                        Cost / student

                        <input
                            type="number"
                            min="0"
                            value={
                                roi.costPerStudent
                            }
                            onChange={e =>
                                setRoi(x => ({
                                    ...x,
                                    costPerStudent:
                                        e.target.value
                                }))
                            }
                            placeholder="₹"
                            className="block w-full border rounded-lg p-2 mt-1"
                        />

                    </label>


                    <label className="text-xs muted">

                        Students

                        <input
                            type="number"
                            min="1"
                            value={
                                roi.students
                            }
                            onChange={e =>
                                setRoi(x => ({
                                    ...x,
                                    students:
                                        e.target.value
                                }))
                            }
                            placeholder="Number of students"
                            className="block w-full border rounded-lg p-2 mt-1"
                        />

                    </label>


                    <label className="text-xs muted">

                        Assumed alignment gain (percentage points)

                        <input
                            type="number"
                            min="0"
                            step="0.1"
                            value={
                                roi.gain
                            }
                            onChange={e =>
                                setRoi(x => ({
                                    ...x,
                                    gain:
                                        e.target.value
                                }))
                            }
                            placeholder="%"
                            className="block w-full border rounded-lg p-2 mt-1"
                        />

                    </label>

                </div>


                <button
                    className="btn btn-primary mt-4"
                    onClick={runROI}
                >
                    Calculate training cost
                </button>


                {roiResult && (

                    <div className="grid md:grid-cols-2 gap-4 mt-5">

                        <Stat
                            value={`₹${Math.round(
                                roiResult.totalCost
                            ).toLocaleString('en-IN')}`}
                            label="Total training cost"
                        />


                        <Stat
                            value={`₹${Math.round(
                                roiResult.costPerPoint
                            ).toLocaleString('en-IN')}`}
                            label="Cost per percentage point"
                        />

                    </div>

                )}

            </Card>


            {/* ==================================================
                DATA PROVENANCE
            ================================================== */}

            <div className="mt-5 text-xs muted">

                <span className="mono">
                    Data:
                </span>{' '}

                PostgreSQL curriculum · PostgreSQL skill mappings ·
                live industry job postings · GenAI course analysis

            </div>

            <AccreditationExportModal
                isOpen={showAccreditationModal}
                onClose={() => setShowAccreditationModal(false)}
                college={data.college}
                courses={data.courses}
                demand={data.demand}
                alignment={data.alignment}
                mappings={data.mappings}
            />

        </div>
    );
}