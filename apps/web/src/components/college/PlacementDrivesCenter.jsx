import { useCallback, useEffect, useState } from 'react';
import {
    Award,
    Building2,
    Calendar,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Edit3,
    Eye,
    Plus,
    Search,
    Settings,
    Users,
    XCircle
} from 'lucide-react';
import { api } from '../../lib/api';
import {
    ActionButton,
    Badge,
    Card,
    Drawer,
    EmptyState,
    FormField,
    Header,
    Modal,
    SkeletonBlock,
    Stat,
    Tabs,
    ToastBanner
} from '../UI';

const INITIAL_DRIVE = {
    companyName: '',
    roleTitle: '',
    jobDescription: '',
    location: '',
    employmentType: 'full_time',
    packageLpa: '6.5',
    minCgpa: '6.0',
    eligibleBranches: '',
    maxActiveBacklogs: '0',
    minSkillConfidence: '0',
    minReadiness: '50',
    requiredSkills: 'Node.js, PostgreSQL',
    applicationDeadline: '',
    driveDate: '',
    driveTier: 'standard',
    vacancies: '5',
    selectionProcess: 'applied, shortlisted, oa, technical, hr, offer_extended',
    isPpoEligible: false,
    status: 'draft'
};

const INITIAL_OFFER = {
    studentId: '',
    offerType: 'full_time',
    tier: 'standard',
    ctcLpa: '',
    issueDate: new Date().toISOString().slice(0, 10),
    expiryDate: '',
    joiningDate: '',
    isPpo: false,
    remarks: ''
};

const STATUS_BADGE = {
    draft: 'slate',
    planned: 'slate',
    open: 'default',
    closed: 'amber',
    completed: 'default',
    cancelled: 'coral'
};

const TIER_LABEL = {
    standard: 'Standard',
    tier_2: 'Tier-2',
    tier_1: 'Tier-1',
    dream: 'Dream',
    ppo: 'PPO'
};

const STAGE_LABEL = {
    registered: 'Applied',
    applied: 'Applied',
    shortlisted: 'Shortlisted',
    oa: 'OA',
    technical: 'Technical',
    hr: 'HR',
    offer_extended: 'Offer Extended',
    ppo_accepted: 'PPO Accepted',
    selected: 'Accepted',
    rejected: 'Rejected',
    withdrawn: 'Withdrawn'
};

const FUNNEL_STAGES = ['applied', 'shortlisted', 'oa', 'technical', 'hr', 'offer_extended', 'ppo_accepted'];

function formatDate(value) {
    return value ? String(value).slice(0, 10) : 'TBD';
}

export default function PlacementDrivesCenter() {
    const [drives, setDrives] = useState([]);
    const [summary, setSummary] = useState(null);
    const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
    const [filters, setFilters] = useState({ q: '', status: '', tier: '', sortBy: 'drive_date', sortDir: 'asc', page: 1 });
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState(null);

    // Create / Edit modal
    const [driveModalOpen, setDriveModalOpen] = useState(false);
    const [editingDriveId, setEditingDriveId] = useState(null);
    const [form, setForm] = useState(INITIAL_DRIVE);
    const [formError, setFormError] = useState('');
    const [saving, setSaving] = useState(false);

    // Confirmation dialog for status actions
    const [confirmAction, setConfirmAction] = useState(null);

    // Policy modal
    const [policyOpen, setPolicyOpen] = useState(false);
    const [policy, setPolicy] = useState({
        blockOnTier1Accept: true,
        blockOnDreamAccept: true,
        allowDreamUpgradeAfterTier1: false,
        allowPpoBlock: true,
        withdrawalCutoffStage: 'oa',
        minCtcUpgradeLpa: ''
    });
    const [savingPolicy, setSavingPolicy] = useState(false);

    // Drive detail drawer
    const [selectedDrive, setSelectedDrive] = useState(null);
    const [drawerTab, setDrawerTab] = useState('overview');
    const [eligibleData, setEligibleData] = useState({ students: [], totalEvaluated: 0, eligibleCount: 0 });
    const [applicantsData, setApplicantsData] = useState([]);
    const [offersData, setOffersData] = useState([]);
    const [drawerLoading, setDrawerLoading] = useState(false);
    const [stageFilter, setStageFilter] = useState('');
    const [stageDraft, setStageDraft] = useState({});
    const [timelineStudent, setTimelineStudent] = useState(null);

    // Offer modal
    const [offerModalOpen, setOfferModalOpen] = useState(false);
    const [offerForm, setOfferForm] = useState(INITIAL_OFFER);
    const [savingOffer, setSavingOffer] = useState(false);

    const loadSummary = useCallback(async () => {
        try {
            const res = await api('/college/drives/summary');
            if (res?.summary) setSummary(res.summary);
        } catch {
            // Summary error surfaced softly; list still loads.
        }
    }, []);

    const loadDrives = useCallback(async () => {
        setLoading(true);
        try {
            const qs = new URLSearchParams();
            if (filters.q.trim()) qs.set('q', filters.q.trim());
            if (filters.status) qs.set('status', filters.status);
            if (filters.tier) qs.set('tier', filters.tier);
            qs.set('sortBy', filters.sortBy);
            qs.set('sortDir', filters.sortDir);
            qs.set('page', String(filters.page));
            qs.set('limit', '10');
            const res = await api(`/college/drives?${qs.toString()}`);
            setDrives(Array.isArray(res?.drives) ? res.drives : []);
            if (res?.pagination) setPagination(res.pagination);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load placement drives.' });
        } finally {
            setLoading(false);
        }
    }, [filters]);

    useEffect(() => {
        loadSummary();
    }, [loadSummary]);

    useEffect(() => {
        loadDrives();
    }, [loadDrives]);

    const loadDriveDetailData = useCallback(async (drive) => {
        if (!drive?.id) return;
        setDrawerLoading(true);
        try {
            const [eligRes, appRes, offersRes] = await Promise.all([
                api(`/college/drives/${drive.id}/eligible-students`),
                api(`/college/drives/${drive.id}/applicants`),
                api('/college/drives/offers')
            ]);
            setEligibleData(eligRes || { students: [], totalEvaluated: 0, eligibleCount: 0 });
            setApplicantsData(Array.isArray(appRes?.applicants) ? appRes.applicants : []);
            const allOffers = Array.isArray(offersRes?.offers) ? offersRes.offers : [];
            setOffersData(allOffers.filter((o) => o.drive_id === drive.id));
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load drive pipeline data.' });
        } finally {
            setDrawerLoading(false);
        }
    }, []);

    const openDriveDrawer = async (drive, tab = 'overview') => {
        setSelectedDrive(drive);
        setDrawerTab(tab);
        setStageFilter('');
        await loadDriveDetailData(drive);
    };

    const openCreateModal = () => {
        setEditingDriveId(null);
        setForm(INITIAL_DRIVE);
        setFormError('');
        setDriveModalOpen(true);
    };

    const openEditModal = (drive) => {
        setEditingDriveId(drive.id);
        setForm({
            companyName: drive.company_name || '',
            roleTitle: drive.role_title || '',
            jobDescription: drive.job_description || '',
            location: drive.location || '',
            employmentType: drive.employment_type || 'full_time',
            packageLpa: drive.package_lpa != null ? String(drive.package_lpa) : '',
            minCgpa: drive.min_cgpa != null ? String(drive.min_cgpa) : '',
            eligibleBranches: Array.isArray(drive.eligible_branches) ? drive.eligible_branches.join(', ') : '',
            maxActiveBacklogs: drive.max_active_backlogs != null ? String(drive.max_active_backlogs) : '',
            minSkillConfidence: drive.min_skill_confidence != null ? String(drive.min_skill_confidence) : '0',
            minReadiness: drive.min_readiness != null ? String(drive.min_readiness) : '50',
            requiredSkills: Array.isArray(drive.required_skills) ? drive.required_skills.join(', ') : '',
            applicationDeadline: drive.application_deadline ? String(drive.application_deadline).slice(0, 10) : '',
            driveDate: drive.drive_date ? String(drive.drive_date).slice(0, 10) : '',
            driveTier: drive.drive_tier || 'standard',
            vacancies: drive.vacancies != null ? String(drive.vacancies) : '',
            selectionProcess: Array.isArray(drive.selection_process) ? drive.selection_process.join(', ') : INITIAL_DRIVE.selectionProcess,
            isPpoEligible: Boolean(drive.is_ppo_eligible),
            status: drive.status || 'draft'
        });
        setFormError('');
        setDriveModalOpen(true);
    };

    const handleSaveDrive = async (e) => {
        e.preventDefault();
        if (saving) return;
        if (!form.companyName.trim() || !form.roleTitle.trim()) {
            setFormError('Company name and role title are required.');
            return;
        }
        const cgpaVal = form.minCgpa === '' ? null : Number(form.minCgpa);
        if (cgpaVal !== null && (!Number.isFinite(cgpaVal) || cgpaVal < 0 || cgpaVal > 10)) {
            setFormError('Minimum CGPA must be between 0 and 10.');
            return;
        }
        const backlogsVal = form.maxActiveBacklogs === '' ? null : Number(form.maxActiveBacklogs);
        if (backlogsVal !== null && (!Number.isFinite(backlogsVal) || backlogsVal < 0)) {
            setFormError('Maximum active backlogs must be 0 or greater.');
            return;
        }
        setFormError('');
        setSaving(true);
        const payload = {
            companyName: form.companyName.trim(),
            roleTitle: form.roleTitle.trim(),
            jobDescription: form.jobDescription.trim(),
            location: form.location.trim(),
            employmentType: form.employmentType,
            packageLpa: form.packageLpa === '' ? null : Number(form.packageLpa),
            minCgpa: cgpaVal,
            eligibleBranches: form.eligibleBranches.split(',').map((s) => s.trim()).filter(Boolean),
            maxActiveBacklogs: backlogsVal,
            minSkillConfidence: Number(form.minSkillConfidence || 0),
            minReadiness: Number(form.minReadiness || 0),
            requiredSkills: form.requiredSkills.split(',').map((s) => s.trim()).filter(Boolean),
            applicationDeadline: form.applicationDeadline ? `${form.applicationDeadline}T23:59:59Z` : null,
            driveDate: form.driveDate || null,
            driveTier: form.driveTier,
            vacancies: form.vacancies === '' ? null : Number(form.vacancies),
            selectionProcess: form.selectionProcess.split(',').map((s) => s.trim()).filter(Boolean),
            isPpoEligible: Boolean(form.isPpoEligible),
            status: form.status
        };
        try {
            if (editingDriveId) {
                const res = await api(`/college/drives/${editingDriveId}`, { method: 'PUT', body: payload });
                if (res?.drive && selectedDrive?.id === editingDriveId) setSelectedDrive(res.drive);
                setToast({ variant: 'success', message: 'Placement drive updated.' });
            } else {
                await api('/college/drives', { method: 'POST', body: payload });
                setToast({ variant: 'success', message: 'Placement drive created.' });
            }
            setDriveModalOpen(false);
            setEditingDriveId(null);
            await Promise.all([loadDrives(), loadSummary()]);
        } catch (err) {
            setFormError(err?.message || 'Unable to save placement drive.');
        } finally {
            setSaving(false);
        }
    };

    const executeStatusChange = async () => {
        if (!confirmAction) return;
        const { driveId, status } = confirmAction;
        try {
            const res = await api(`/college/drives/${driveId}/status`, { method: 'PATCH', body: { status } });
            if (res?.drive && selectedDrive?.id === driveId) setSelectedDrive(res.drive);
            setToast({ variant: 'success', message: `Drive marked as ${status}.` });
            await Promise.all([loadDrives(), loadSummary()]);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to update drive status.' });
        } finally {
            setConfirmAction(null);
        }
    };

    const openPolicyModal = async () => {
        try {
            const res = await api('/college/drives/policy');
            if (res?.policy) {
                setPolicy({
                    blockOnTier1Accept: Boolean(res.policy.block_on_tier1_accept),
                    blockOnDreamAccept: Boolean(res.policy.block_on_dream_accept),
                    allowDreamUpgradeAfterTier1: Boolean(res.policy.allow_dream_upgrade_after_tier1),
                    allowPpoBlock: Boolean(res.policy.allow_ppo_block),
                    withdrawalCutoffStage: res.policy.withdrawal_cutoff_stage || 'oa',
                    minCtcUpgradeLpa: res.policy.min_ctc_upgrade_lpa != null ? String(res.policy.min_ctc_upgrade_lpa) : ''
                });
            }
        } catch {
            // Retain defaults if first save
        }
        setPolicyOpen(true);
    };

    const handleSavePolicy = async (e) => {
        e.preventDefault();
        setSavingPolicy(true);
        try {
            await api('/college/drives/policy', {
                method: 'PUT',
                body: {
                    ...policy,
                    minCtcUpgradeLpa: policy.minCtcUpgradeLpa === '' ? null : Number(policy.minCtcUpgradeLpa)
                }
            });
            setPolicyOpen(false);
            setToast({ variant: 'success', message: 'Institutional placement policy saved.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to save placement policy.' });
        } finally {
            setSavingPolicy(false);
        }
    };

    const handleTransitionStage = async (applicant) => {
        const draft = stageDraft[applicant.student_id] || {};
        const nextStage = draft.stage || applicant.allowedNextStages?.[0];
        if (!nextStage || !selectedDrive) return;
        try {
            await api(`/college/drives/${selectedDrive.id}/applicants/${applicant.student_id}/stage`, {
                method: 'PATCH',
                body: { stage: nextStage, notes: draft.notes || '' }
            });
            setStageDraft((prev) => ({ ...prev, [applicant.student_id]: { stage: '', notes: '' } }));
            setToast({ variant: 'success', message: `${applicant.student_name} moved to ${STAGE_LABEL[nextStage] || nextStage}.` });
            await Promise.all([loadDriveDetailData(selectedDrive), loadSummary(), loadDrives()]);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to update candidate stage.' });
        }
    };

    const openExtendOfferModal = (applicant) => {
        setOfferForm({
            studentId: applicant.student_id,
            studentName: applicant.student_name,
            offerType: selectedDrive?.is_ppo_eligible ? 'ppo' : 'full_time',
            tier: selectedDrive?.drive_tier && ['standard', 'tier_2', 'tier_1', 'dream'].includes(selectedDrive.drive_tier)
                ? selectedDrive.drive_tier
                : 'standard',
            ctcLpa: selectedDrive?.package_lpa != null ? String(selectedDrive.package_lpa) : '',
            issueDate: new Date().toISOString().slice(0, 10),
            expiryDate: '',
            joiningDate: '',
            isPpo: Boolean(selectedDrive?.is_ppo_eligible),
            remarks: ''
        });
        setOfferModalOpen(true);
    };

    const handleCreateOffer = async (e) => {
        e.preventDefault();
        if (!selectedDrive || savingOffer) return;
        setSavingOffer(true);
        try {
            await api(`/college/drives/${selectedDrive.id}/offers`, {
                method: 'POST',
                body: {
                    studentId: offerForm.studentId,
                    offerType: offerForm.offerType,
                    tier: offerForm.tier,
                    ctcLpa: offerForm.ctcLpa === '' ? null : Number(offerForm.ctcLpa),
                    issueDate: offerForm.issueDate || null,
                    expiryDate: offerForm.expiryDate || null,
                    joiningDate: offerForm.joiningDate || null,
                    isPpo: Boolean(offerForm.isPpo) || offerForm.offerType === 'ppo',
                    remarks: offerForm.remarks.trim()
                }
            });
            setOfferModalOpen(false);
            setToast({ variant: 'success', message: 'Offer extended and candidate notified.' });
            await Promise.all([loadDriveDetailData(selectedDrive), loadSummary(), loadDrives()]);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to extend offer.' });
        } finally {
            setSavingOffer(false);
        }
    };

    const handleOfferStatusUpdate = async (offerId, status) => {
        try {
            await api(`/college/drives/offers/${offerId}`, { method: 'PATCH', body: { status } });
            setToast({ variant: 'success', message: `Offer updated to ${status}.` });
            await Promise.all([loadDriveDetailData(selectedDrive), loadSummary()]);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to update offer.' });
        }
    };

    const filteredApplicants = stageFilter
        ? applicantsData.filter((a) => (a.current_stage || a.status) === stageFilter)
        : applicantsData;

    const funnelCounts = FUNNEL_STAGES.map((stage) => ({
        stage,
        label: STAGE_LABEL[stage],
        count: applicantsData.filter((a) => {
            const st = a.current_stage || a.status;
            return stage === 'applied' ? ['registered', 'applied'].includes(st) : st === stage;
        }).length
    }));

    return (
        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl space-y-6">
            <Header
                eyebrow="Campus Placement Operations"
                title="Placement Drives & Offer Tracker"
                description="Manage recruiting drives, enforce verified academic and skill eligibility, track multi-stage pipelines, and govern Tier-1/PPO offers."
            >
                <div className="flex flex-wrap gap-2">
                    <ActionButton type="button" variant="outline" icon={Settings} onClick={openPolicyModal}>
                        Policy Rules
                    </ActionButton>
                    <ActionButton type="button" variant="primary" icon={Plus} onClick={openCreateModal}>
                        Schedule Drive
                    </ActionButton>
                </div>
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            {/* Real KPI Summary Strip */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                <Card className="p-4"><Stat value={summary?.totalDrives ?? 0} label="Total Drives" hint={`${summary?.activeDrives ?? 0} active`} /></Card>
                <Card className="p-4"><Stat value={summary?.upcomingDrives ?? 0} label="Upcoming" hint={`${summary?.completedDrives ?? 0} completed`} /></Card>
                <Card className="p-4"><Stat value={summary?.totalRegistered ?? 0} label="Registered" hint={`${summary?.enrolledStudents ?? 0} enrolled`} /></Card>
                <Card className="p-4"><Stat value={summary?.shortlistedStudents ?? 0} label="Shortlisted" /></Card>
                <Card className="p-4"><Stat value={summary?.studentsPlaced ?? 0} label="Students Placed" hint={`${summary?.acceptedOffers ?? 0} accepted`} /></Card>
                <Card className="p-4"><Stat value={`${summary?.conversionRatePct ?? 0}%`} label="Conversion" hint={`${summary?.totalOffers ?? 0} total offers`} /></Card>
            </div>

            {/* Search, Filter & Sort Controls */}
            <Card className="p-4">
                <div className="grid gap-3 md:grid-cols-5">
                    <label className="md:col-span-2 relative flex items-center">
                        <Search size={15} className="absolute left-3 text-muted" aria-hidden="true" />
                        <input
                            type="search"
                            value={filters.q}
                            onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value, page: 1 }))}
                            placeholder="Search company, role, or location…"
                            aria-label="Search placement drives"
                            className="w-full rounded-xl border border-border bg-white pl-9 pr-3 py-2 text-sm"
                        />
                    </label>
                    <select
                        value={filters.status}
                        aria-label="Filter by status"
                        onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value, page: 1 }))}
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    >
                        <option value="">All Statuses</option>
                        <option value="draft">Draft</option>
                        <option value="planned">Planned</option>
                        <option value="open">Open</option>
                        <option value="closed">Closed</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                    </select>
                    <select
                        value={filters.tier}
                        aria-label="Filter by tier"
                        onChange={(e) => setFilters((prev) => ({ ...prev, tier: e.target.value, page: 1 }))}
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    >
                        <option value="">All Tiers</option>
                        <option value="standard">Standard</option>
                        <option value="tier_2">Tier-2</option>
                        <option value="tier_1">Tier-1</option>
                        <option value="dream">Dream</option>
                        <option value="ppo">PPO</option>
                    </select>
                    <select
                        value={`${filters.sortBy}:${filters.sortDir}`}
                        aria-label="Sort drives"
                        onChange={(e) => {
                            const [sortBy, sortDir] = e.target.value.split(':');
                            setFilters((prev) => ({ ...prev, sortBy, sortDir, page: 1 }));
                        }}
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    >
                        <option value="drive_date:asc">Drive Date (Soonest)</option>
                        <option value="drive_date:desc">Drive Date (Latest)</option>
                        <option value="package_lpa:desc">CTC (Highest First)</option>
                        <option value="registered_count:desc">Most Applicants</option>
                        <option value="created_at:desc">Recently Created</option>
                    </select>
                </div>
            </Card>

            {/* Drives List */}
            {loading ? (
                <div className="grid gap-4 md:grid-cols-2">
                    <Card><SkeletonBlock lines={4} /></Card>
                    <Card><SkeletonBlock lines={4} /></Card>
                </div>
            ) : !drives.length ? (
                <EmptyState
                    icon={Building2}
                    title="No placement drives match your criteria"
                    description="Create a campus drive or clear filters to view recruiting schedules."
                    action={{ label: 'Create Placement Drive', onClick: openCreateModal, variant: 'primary' }}
                />
            ) : (
                <>
                    <div className="grid gap-4 md:grid-cols-2">
                        {drives.map((drive) => (
                            <Card key={drive.id} className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <Badge variant={STATUS_BADGE[drive.status] || 'slate'}>{drive.status}</Badge>
                                        <Badge variant={drive.drive_tier === 'dream' || drive.drive_tier === 'tier_1' ? 'amber' : 'slate'}>
                                            {TIER_LABEL[drive.drive_tier] || drive.drive_tier}
                                        </Badge>
                                        {drive.is_ppo_eligible && <Badge variant="default">PPO</Badge>}
                                    </div>
                                    <span className="mono text-xs text-muted">
                                        {drive.registered_count || 0} applied · {drive.offers_count || 0} offers
                                    </span>
                                </div>
                                <div>
                                    <h3 className="text-base font-semibold text-ink">{drive.company_name} — {drive.role_title}</h3>
                                    <p className="text-xs text-muted mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                                        <span className="inline-flex items-center gap-1"><Calendar size={12} /> {formatDate(drive.drive_date)}</span>
                                        {drive.location && <span>· {drive.location}</span>}
                                        {drive.package_lpa != null && <span>· ₹{drive.package_lpa} LPA</span>}
                                        {drive.min_cgpa != null && <span>· CGPA ≥ {drive.min_cgpa}</span>}
                                        {drive.max_active_backlogs != null && <span>· Max Backlogs {drive.max_active_backlogs}</span>}
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {(drive.eligible_branches || []).slice(0, 4).map((b) => <Badge key={b} variant="slate">{b}</Badge>)}
                                    {(drive.required_skills || []).slice(0, 4).map((s) => <Badge key={s} variant="default">{s}</Badge>)}
                                </div>
                                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                                    <ActionButton type="button" size="sm" variant="primary" icon={Eye} onClick={() => openDriveDrawer(drive, 'applicants')}>
                                        Pipeline
                                    </ActionButton>
                                    <ActionButton type="button" size="sm" variant="outline" icon={Edit3} onClick={() => openEditModal(drive)}>
                                        Edit
                                    </ActionButton>
                                    {(drive.status === 'draft' || drive.status === 'planned') && (
                                        <ActionButton type="button" size="sm" variant="outline" onClick={() => setConfirmAction({ driveId: drive.id, status: 'open', label: `Publish "${drive.company_name}" drive?` })}>
                                            Publish
                                        </ActionButton>
                                    )}
                                    {drive.status === 'open' && (
                                        <ActionButton type="button" size="sm" variant="outline" onClick={() => setConfirmAction({ driveId: drive.id, status: 'closed', label: `Close applications for "${drive.company_name}"?` })}>
                                            Close
                                        </ActionButton>
                                    )}
                                    {drive.status !== 'completed' && drive.status !== 'cancelled' && (
                                        <ActionButton type="button" size="sm" variant="ghost" onClick={() => setConfirmAction({ driveId: drive.id, status: 'completed', label: `Mark "${drive.company_name}" completed?` })}>
                                            Complete
                                        </ActionButton>
                                    )}
                                    {drive.status !== 'cancelled' && drive.status !== 'completed' && (
                                        <ActionButton type="button" size="sm" variant="ghost" onClick={() => setConfirmAction({ driveId: drive.id, status: 'cancelled', label: `Cancel "${drive.company_name}" drive?` })}>
                                            Cancel
                                        </ActionButton>
                                    )}
                                </div>
                            </Card>
                        ))}
                    </div>
                    {pagination.totalPages > 1 && (
                        <div className="flex items-center justify-between text-xs text-muted">
                            <span>Page {pagination.page} of {pagination.totalPages} ({pagination.total} drives)</span>
                            <div className="flex gap-2">
                                <ActionButton type="button" size="sm" variant="outline" icon={ChevronLeft} disabled={pagination.page <= 1} onClick={() => setFilters((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}>Prev</ActionButton>
                                <ActionButton type="button" size="sm" variant="outline" icon={ChevronRight} disabled={pagination.page >= pagination.totalPages} onClick={() => setFilters((p) => ({ ...p, page: p.page + 1 }))}>Next</ActionButton>
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* Create / Edit Drive Modal */}
            <Modal open={driveModalOpen} onClose={() => setDriveModalOpen(false)} size="lg" title={editingDriveId ? 'Edit Placement Drive' : 'Schedule Placement Drive'}>
                <form onSubmit={handleSaveDrive} className="space-y-3 max-h-[75vh] overflow-y-auto pr-1">
                    {formError && <p role="alert" className="rounded-xl bg-coralLight px-3 py-2 text-xs text-coral border border-coral/25">{formError}</p>}
                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="pd-company" label="Company Name" required>
                            <input id="pd-company" required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-role" label="Job Title" required>
                            <input id="pd-role" required value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                    </div>
                    <FormField id="pd-desc" label="Job Description">
                        <textarea id="pd-desc" rows={3} value={form.jobDescription} onChange={(e) => setForm({ ...form, jobDescription: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <FormField id="pd-location" label="Location">
                            <input id="pd-location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Pune / Hybrid" className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-emp" label="Employment Type">
                            <select id="pd-emp" value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm">
                                <option value="full_time">Full-time</option>
                                <option value="internship">Internship</option>
                                <option value="ppo">PPO</option>
                                <option value="contract">Contract</option>
                            </select>
                        </FormField>
                        <FormField id="pd-tier" label="Drive Tier">
                            <select id="pd-tier" value={form.driveTier} onChange={(e) => setForm({ ...form, driveTier: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm">
                                <option value="standard">Standard</option>
                                <option value="tier_2">Tier-2</option>
                                <option value="tier_1">Tier-1</option>
                                <option value="dream">Dream</option>
                                <option value="ppo">PPO</option>
                            </select>
                        </FormField>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-4">
                        <FormField id="pd-lpa" label="CTC (LPA)">
                            <input id="pd-lpa" type="number" step="0.1" min="0" value={form.packageLpa} onChange={(e) => setForm({ ...form, packageLpa: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-cgpa" label="Min CGPA">
                            <input id="pd-cgpa" type="number" step="0.01" min="0" max="10" value={form.minCgpa} onChange={(e) => setForm({ ...form, minCgpa: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-backlogs" label="Max Backlogs">
                            <input id="pd-backlogs" type="number" min="0" value={form.maxActiveBacklogs} onChange={(e) => setForm({ ...form, maxActiveBacklogs: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-vac" label="Vacancies">
                            <input id="pd-vac" type="number" min="1" value={form.vacancies} onChange={(e) => setForm({ ...form, vacancies: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <FormField id="pd-deadline" label="Application Deadline">
                            <input id="pd-deadline" type="date" value={form.applicationDeadline} onChange={(e) => setForm({ ...form, applicationDeadline: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-date" label="Drive Date">
                            <input id="pd-date" type="date" value={form.driveDate} onChange={(e) => setForm({ ...form, driveDate: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-status" label="Status">
                            <select id="pd-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm">
                                <option value="draft">Draft</option>
                                <option value="planned">Planned</option>
                                <option value="open">Open (Published)</option>
                                <option value="closed">Closed</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                            </select>
                        </FormField>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="pd-branches" label="Eligible Branches (comma separated)">
                            <input id="pd-branches" value={form.eligibleBranches} onChange={(e) => setForm({ ...form, eligibleBranches: e.target.value })} placeholder="Leave empty for all branches" className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-conf" label="Min Verified Skill Confidence %">
                            <input id="pd-conf" type="number" min="0" max="100" value={form.minSkillConfidence} onChange={(e) => setForm({ ...form, minSkillConfidence: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                    </div>
                    <FormField id="pd-skills" label="Required Skills (comma separated)">
                        <input id="pd-skills" value={form.requiredSkills} onChange={(e) => setForm({ ...form, requiredSkills: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <FormField id="pd-process" label="Selection Process Stages">
                        <input id="pd-process" value={form.selectionProcess} onChange={(e) => setForm({ ...form, selectionProcess: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <label className="flex items-center gap-2 text-sm text-ink">
                        <input type="checkbox" checked={form.isPpoEligible} onChange={(e) => setForm({ ...form, isPpoEligible: e.target.checked })} />
                        Eligible for Pre-Placement Offer (PPO)
                    </label>
                    <div className="flex justify-end gap-2 pt-2">
                        <ActionButton type="button" variant="outline" onClick={() => setDriveModalOpen(false)}>Cancel</ActionButton>
                        <ActionButton type="submit" variant="primary" loading={saving}>{editingDriveId ? 'Save Changes' : 'Create Drive'}</ActionButton>
                    </div>
                </form>
            </Modal>

            {/* Placement Policy Modal */}
            <Modal open={policyOpen} onClose={() => setPolicyOpen(false)} title="Institutional Placement Policy">
                <form onSubmit={handleSavePolicy} className="space-y-3 text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={policy.blockOnTier1Accept} onChange={(e) => setPolicy({ ...policy, blockOnTier1Accept: e.target.checked })} /> Block further drives after accepting a Tier-1 offer</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={policy.blockOnDreamAccept} onChange={(e) => setPolicy({ ...policy, blockOnDreamAccept: e.target.checked })} /> Block further drives after accepting a Dream offer</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={policy.allowDreamUpgradeAfterTier1} onChange={(e) => setPolicy({ ...policy, allowDreamUpgradeAfterTier1: e.target.checked })} /> Allow Dream-tier upgrade after accepting Tier-1 offer</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={policy.allowPpoBlock} onChange={(e) => setPolicy({ ...policy, allowPpoBlock: e.target.checked })} /> Block further drives after accepting a PPO</label>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="pol-cutoff" label="Withdrawal Cutoff Stage">
                            <select id="pol-cutoff" value={policy.withdrawalCutoffStage} onChange={(e) => setPolicy({ ...policy, withdrawalCutoffStage: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm">
                                <option value="applied">Applied</option>
                                <option value="shortlisted">Shortlisted</option>
                                <option value="oa">Online Assessment (OA)</option>
                                <option value="technical">Technical Interview</option>
                                <option value="hr">HR Round</option>
                            </select>
                        </FormField>
                        <FormField id="pol-upgrade" label="Min Upgrade CTC (LPA)">
                            <input id="pol-upgrade" type="number" step="0.5" min="0" value={policy.minCtcUpgradeLpa} onChange={(e) => setPolicy({ ...policy, minCtcUpgradeLpa: e.target.value })} placeholder="Optional" className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <ActionButton type="button" variant="outline" onClick={() => setPolicyOpen(false)}>Cancel</ActionButton>
                        <ActionButton type="submit" variant="primary" loading={savingPolicy}>Save Policy</ActionButton>
                    </div>
                </form>
            </Modal>

            {/* Confirm Status Modal */}
            <Modal open={Boolean(confirmAction)} onClose={() => setConfirmAction(null)} title="Confirm Drive Update">
                <p className="text-sm text-muted mb-4">{confirmAction?.label}</p>
                <div className="flex justify-end gap-2">
                    <ActionButton type="button" variant="outline" onClick={() => setConfirmAction(null)}>Cancel</ActionButton>
                    <ActionButton type="button" variant="primary" onClick={executeStatusChange}>Confirm</ActionButton>
                </div>
            </Modal>

            {/* Drive Detail & Pipeline Drawer */}
            <Drawer open={Boolean(selectedDrive)} onClose={() => setSelectedDrive(null)} size="lg" title={selectedDrive ? `${selectedDrive.company_name} — ${selectedDrive.role_title}` : 'Placement Drive'}>
                {selectedDrive && (
                    <div className="space-y-4">
                        <Tabs
                            tabs={[
                                { id: 'overview', label: 'Overview' },
                                { id: 'eligible', label: `Eligible (${eligibleData.eligibleCount}/${eligibleData.totalEvaluated})` },
                                { id: 'applicants', label: `Applicants (${applicantsData.length})` },
                                { id: 'offers', label: `Offers (${offersData.length})` }
                            ]}
                            activeKey={drawerTab}
                            onChange={setDrawerTab}
                        />

                        {drawerLoading ? (
                            <SkeletonBlock lines={5} />
                        ) : drawerTab === 'overview' ? (
                            <div className="space-y-3 text-sm">
                                <p className="text-muted whitespace-pre-wrap">{selectedDrive.job_description || 'No job description recorded.'}</p>
                                <div className="grid grid-cols-2 gap-3 rounded-xl border border-border p-3 text-xs">
                                    <div><span className="text-muted block">CTC</span><strong>{selectedDrive.package_lpa != null ? `₹${selectedDrive.package_lpa} LPA` : 'TBD'}</strong></div>
                                    <div><span className="text-muted block">Location</span><strong>{selectedDrive.location || 'TBD'}</strong></div>
                                    <div><span className="text-muted block">Min CGPA</span><strong>{selectedDrive.min_cgpa ?? 'None'}</strong></div>
                                    <div><span className="text-muted block">Max Backlogs</span><strong>{selectedDrive.max_active_backlogs ?? 'None'}</strong></div>
                                    <div><span className="text-muted block">Verified Skill Min</span><strong>{selectedDrive.min_skill_confidence ?? 0}%</strong></div>
                                    <div><span className="text-muted block">Vacancies</span><strong>{selectedDrive.vacancies ?? 'Open'}</strong></div>
                                </div>
                            </div>
                        ) : drawerTab === 'eligible' ? (
                            <div className="space-y-2">
                                {!eligibleData.students.length ? (
                                    <EmptyState icon={Users} title="No approved students found" description="Enroll and approve students to evaluate eligibility." />
                                ) : eligibleData.students.map((s) => (
                                    <div key={s.studentId} className="rounded-xl border border-border p-3 text-xs space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <strong className="text-sm text-ink">{s.name}</strong>
                                            <Badge variant={s.eligibility.eligible ? 'default' : 'coral'}>{s.eligibility.statusLabel}</Badge>
                                        </div>
                                        <p className="text-muted">{s.branch || 'Branch missing'} · CGPA {s.cgpa ?? '—'} · Backlogs {s.activeBacklogs ?? 0}</p>
                                        {!s.eligibility.eligible && s.eligibility.reasons?.length > 0 && (
                                            <p className="text-coral">{s.eligibility.reasons.join(' ')}</p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ) : drawerTab === 'applicants' ? (
                            <div className="space-y-4">
                                <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5 text-center">
                                    {funnelCounts.map((f) => (
                                        <button
                                            key={f.stage}
                                            type="button"
                                            onClick={() => setStageFilter(stageFilter === f.stage ? '' : f.stage)}
                                            className={`rounded-lg border px-1.5 py-2 text-[11px] ${stageFilter === f.stage ? 'border-teal bg-tealLight text-tealDark' : 'border-border bg-white text-muted'}`}
                                        >
                                            <div className="font-semibold text-sm text-ink">{f.count}</div>
                                            <div>{f.label}</div>
                                        </button>
                                    ))}
                                </div>
                                {!filteredApplicants.length ? (
                                    <EmptyState icon={Users} title="No applicants in this stage" description="Adjust stage filter or wait for eligible students to apply." />
                                ) : filteredApplicants.map((app) => {
                                    const current = app.current_stage || app.status;
                                    const nextOpts = app.allowedNextStages || [];
                                    const draft = stageDraft[app.student_id] || {};
                                    return (
                                        <div key={app.id} className="rounded-xl border border-border p-3 space-y-2 text-xs">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <strong className="text-sm text-ink">{app.student_name}</strong>
                                                    <span className="block text-muted">{app.branch || '—'} · CGPA {app.cgpa ?? '—'} · Backlogs {app.active_backlogs ?? 0}</span>
                                                </div>
                                                <Badge variant={current === 'rejected' || current === 'withdrawn' ? 'coral' : 'default'}>{STAGE_LABEL[current] || current}</Badge>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                {nextOpts.length > 0 && (
                                                    <>
                                                        <select
                                                            aria-label={`Next stage for ${app.student_name}`}
                                                            value={draft.stage || nextOpts[0]}
                                                            onChange={(e) => setStageDraft((p) => ({ ...p, [app.student_id]: { ...draft, stage: e.target.value } }))}
                                                            className="rounded-lg border border-border px-2 py-1 text-xs"
                                                        >
                                                            {nextOpts.map((st) => <option key={st} value={st}>{STAGE_LABEL[st] || st}</option>)}
                                                        </select>
                                                        <input
                                                            placeholder="Optional remarks"
                                                            value={draft.notes || ''}
                                                            onChange={(e) => setStageDraft((p) => ({ ...p, [app.student_id]: { ...draft, notes: e.target.value } }))}
                                                            className="rounded-lg border border-border px-2 py-1 text-xs flex-1 min-w-[120px]"
                                                        />
                                                        <ActionButton type="button" size="sm" variant="outline" onClick={() => handleTransitionStage(app)}>Update</ActionButton>
                                                    </>
                                                )}
                                                {!app.offer_id && current !== 'withdrawn' && (
                                                    <ActionButton type="button" size="sm" variant="primary" icon={Award} onClick={() => openExtendOfferModal(app)}>Extend Offer</ActionButton>
                                                )}
                                                <ActionButton type="button" size="sm" variant="ghost" onClick={() => setTimelineStudent(app)}>Timeline</ActionButton>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {!offersData.length ? (
                                    <EmptyState icon={Award} title="No offers extended yet" description="Extend an offer from the Applicants tab once a candidate clears interviews." />
                                ) : offersData.map((offer) => (
                                    <div key={offer.id} className="rounded-xl border border-border p-3 text-xs space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <strong className="text-sm text-ink">{offer.student_name}</strong>
                                            <div className="flex gap-1.5">
                                                <Badge variant={offer.status === 'accepted' ? 'default' : offer.status === 'declined' || offer.status === 'revoked' ? 'coral' : 'amber'}>{offer.status}</Badge>
                                                {offer.is_ppo && <Badge variant="default">PPO</Badge>}
                                            </div>
                                        </div>
                                        <p className="text-muted">
                                            {TIER_LABEL[offer.tier] || offer.tier} · ₹{offer.ctc_lpa ?? '—'} LPA · Issued {formatDate(offer.issue_date)}
                                            {offer.expiry_date ? ` · Expires ${formatDate(offer.expiry_date)}` : ''}
                                            {offer.joining_date ? ` · Joins ${formatDate(offer.joining_date)}` : ''}
                                        </p>
                                        {offer.status === 'extended' && (
                                            <div className="flex gap-2">
                                                <ActionButton type="button" size="sm" variant="ghost" icon={XCircle} onClick={() => handleOfferStatusUpdate(offer.id, 'revoked')}>Revoke</ActionButton>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </Drawer>

            {/* Offer Creation Modal */}
            <Modal open={offerModalOpen} onClose={() => setOfferModalOpen(false)} title={`Extend Offer — ${offerForm.studentName || 'Candidate'}`}>
                <form onSubmit={handleCreateOffer} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="of-type" label="Offer Type">
                            <select id="of-type" value={offerForm.offerType} onChange={(e) => setOfferForm({ ...offerForm, offerType: e.target.value, isPpo: e.target.value === 'ppo' ? true : offerForm.isPpo })} className="w-full rounded-xl border border-border px-3 py-2 text-sm">
                                <option value="full_time">Full-time</option>
                                <option value="ppo">PPO</option>
                                <option value="internship">Internship</option>
                            </select>
                        </FormField>
                        <FormField id="of-tier" label="Offer Tier">
                            <select id="of-tier" value={offerForm.tier} onChange={(e) => setOfferForm({ ...offerForm, tier: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm">
                                <option value="standard">Standard</option>
                                <option value="tier_2">Tier-2</option>
                                <option value="tier_1">Tier-1</option>
                                <option value="dream">Dream</option>
                            </select>
                        </FormField>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <FormField id="of-ctc" label="CTC (LPA)"><input id="of-ctc" type="number" step="0.1" min="0" value={offerForm.ctcLpa} onChange={(e) => setOfferForm({ ...offerForm, ctcLpa: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" /></FormField>
                        <FormField id="of-exp" label="Expiry Date"><input id="of-exp" type="date" value={offerForm.expiryDate} onChange={(e) => setOfferForm({ ...offerForm, expiryDate: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" /></FormField>
                        <FormField id="of-join" label="Joining Date"><input id="of-join" type="date" value={offerForm.joiningDate} onChange={(e) => setOfferForm({ ...offerForm, joiningDate: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" /></FormField>
                    </div>
                    <FormField id="of-rem" label="Remarks">
                        <textarea id="of-rem" rows={2} value={offerForm.remarks} onChange={(e) => setOfferForm({ ...offerForm, remarks: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <div className="flex justify-end gap-2">
                        <ActionButton type="button" variant="outline" onClick={() => setOfferModalOpen(false)}>Cancel</ActionButton>
                        <ActionButton type="submit" variant="primary" loading={savingOffer} icon={CheckCircle2}>Extend Offer</ActionButton>
                    </div>
                </form>
            </Modal>

            {/* Candidate Stage Timeline Modal */}
            <Modal open={Boolean(timelineStudent)} onClose={() => setTimelineStudent(null)} title={`Stage Timeline — ${timelineStudent?.student_name || ''}`}>
                <ol className="space-y-3 border-l-2 border-teal/30 pl-4 text-xs">
                    {(timelineStudent?.timeline || []).map((ev) => (
                        <li key={ev.id} className="space-y-0.5">
                            <div className="font-semibold text-ink">{ev.from_stage ? `${STAGE_LABEL[ev.from_stage] || ev.from_stage} → ` : ''}{STAGE_LABEL[ev.to_stage] || ev.to_stage}</div>
                            <div className="text-muted">{new Date(ev.created_at).toLocaleString()} · {ev.actor_name || ev.actor_role || 'System'}</div>
                            {ev.notes && <p className="text-slate-700">{ev.notes}</p>}
                        </li>
                    ))}
                </ol>
            </Modal>
        </div>
    );
}
