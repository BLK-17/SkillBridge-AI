import { useCallback, useEffect, useState } from 'react';
import {
    AlertTriangle,
    Award,
    Building2,
    Calendar,
    CheckCircle2,
    Clock,
    Search,
    ShieldAlert,
    XCircle
} from 'lucide-react';
import { api } from '../../lib/api';
import {
    ActionButton,
    Badge,
    Card,
    Drawer,
    EmptyState,
    Header,
    Modal,
    SkeletonBlock,
    Stat,
    Tabs,
    ToastBanner
} from '../UI';

const STAGE_SEQUENCE = ['applied', 'shortlisted', 'oa', 'technical', 'hr', 'offer_extended', 'ppo_accepted'];
const STAGE_LABELS = {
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

function formatDate(v) {
    return v ? String(v).slice(0, 10) : 'TBD';
}

export default function PlacementDrivesHub() {
    const [activeTab, setActiveTab] = useState('browse');
    const [drives, setDrives] = useState([]);
    const [applications, setApplications] = useState([]);
    const [offers, setOffers] = useState([]);
    const [hasTier1Accepted, setHasTier1Accepted] = useState(false);
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState(null);

    // Search & Filters
    const [search, setSearch] = useState('');
    const [eligibilityFilter, setEligibilityFilter] = useState('all');
    const [minPackage, setMinPackage] = useState('');
    const [branchFilter, setBranchFilter] = useState('');
    const [deadlineBefore, setDeadlineBefore] = useState('');

    // Detail drawer & confirmations
    const [selectedDetail, setSelectedDetail] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [offerConfirm, setOfferConfirm] = useState(null);
    const [withdrawConfirm, setWithdrawConfirm] = useState(null);

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const qs = new URLSearchParams();
            if (search.trim()) qs.set('q', search.trim());
            if (eligibilityFilter !== 'all') qs.set('eligibility', eligibilityFilter);
            if (minPackage) qs.set('minPackage', minPackage);
            if (branchFilter.trim()) qs.set('branch', branchFilter.trim());
            if (deadlineBefore) qs.set('deadlineBefore', deadlineBefore);

            const [drivesRes, appsRes, offersRes] = await Promise.all([
                api(`/student/drives?${qs.toString()}`),
                api('/student/applications'),
                api('/student/offers')
            ]);
            setDrives(Array.isArray(drivesRes?.drives) ? drivesRes.drives : []);
            setApplications(Array.isArray(appsRes?.applications) ? appsRes.applications : []);
            setOffers(Array.isArray(offersRes?.offers) ? offersRes.offers : []);
            setHasTier1Accepted(Boolean(offersRes?.hasTier1Accepted));
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load placement drives.' });
        } finally {
            setLoading(false);
        }
    }, [search, eligibilityFilter, minPackage, branchFilter, deadlineBefore]);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const openDriveDetail = async (driveId) => {
        setDetailLoading(true);
        try {
            const detail = await api(`/student/drives/${driveId}`);
            setSelectedDetail(detail);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load drive details.' });
        } finally {
            setDetailLoading(false);
        }
    };

    const handleApply = async (driveId) => {
        if (submitting) return;
        setSubmitting(true);
        try {
            await api(`/student/drives/${driveId}/apply`, { method: 'POST' });
            setToast({ variant: 'success', message: 'Application submitted with verified eligibility snapshot.' });
            await Promise.all([loadAll(), openDriveDetail(driveId)]);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Application could not be submitted.' });
        } finally {
            setSubmitting(false);
        }
    };

    const handleWithdraw = async () => {
        if (!withdrawConfirm || submitting) return;
        setSubmitting(true);
        try {
            await api(`/student/drives/${withdrawConfirm.driveId}/withdraw`, {
                method: 'POST',
                body: { reason: 'Withdrawn by student' }
            });
            setToast({ variant: 'success', message: 'Application withdrawn.' });
            const closedId = withdrawConfirm.driveId;
            setWithdrawConfirm(null);
            await loadAll();
            if (selectedDetail?.drive?.id === closedId) await openDriveDetail(closedId);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to withdraw application.' });
        } finally {
            setSubmitting(false);
        }
    };

    const handleRespondOffer = async () => {
        if (!offerConfirm || submitting) return;
        setSubmitting(true);
        try {
            await api(`/student/offers/${offerConfirm.offer.id}/respond`, {
                method: 'POST',
                body: { action: offerConfirm.action }
            });
            setToast({
                variant: 'success',
                message: offerConfirm.action === 'accept'
                    ? 'Offer accepted! Placement outcome recorded.'
                    : 'Offer declined.'
            });
            setOfferConfirm(null);
            await loadAll();
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to respond to offer.' });
        } finally {
            setSubmitting(false);
        }
    };

    const eligibleCount = drives.filter((d) => d.eligibility?.eligible).length;

    return (
        <div className="p-4 sm:p-6 lg:p-8 max-w-6xl space-y-6">
            <Header
                eyebrow="Campus Recruitment"
                title="Placement Drives & Offers"
                description="Browse approved campus drives, check server-verified eligibility criteria, track your multi-stage pipeline, and respond to offers."
            />

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            {hasTier1Accepted && (
                <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
                    <ShieldAlert size={18} className="mt-0.5 shrink-0" />
                    <div>
                        <strong>Tier-1 / Dream Offer Accepted:</strong> Institutional placement policy may restrict applying to additional drives. Existing applications remain visible in My Applications.
                    </div>
                </div>
            )}

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Card className="p-4"><Stat value={drives.length} label="Available Drives" /></Card>
                <Card className="p-4"><Stat value={eligibleCount} label="Eligible Now" /></Card>
                <Card className="p-4"><Stat value={applications.filter((a) => a.status !== 'withdrawn').length} label="My Applications" /></Card>
                <Card className="p-4"><Stat value={offers.length} label="Offers / PPOs" /></Card>
            </div>

            <Tabs
                tabs={[
                    { id: 'browse', label: `Browse Drives (${drives.length})` },
                    { id: 'applications', label: `My Applications (${applications.length})` },
                    { id: 'offers', label: `Offers & PPO (${offers.length})` }
                ]}
                activeKey={activeTab}
                onChange={setActiveTab}
            />

            {activeTab === 'browse' && (
                <>
                    <Card className="p-4">
                        <div className="grid gap-3 md:grid-cols-5">
                            <label className="md:col-span-2 relative flex items-center">
                                <Search size={15} className="absolute left-3 text-muted" aria-hidden="true" />
                                <input
                                    type="search"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Search company, role, or location…"
                                    aria-label="Search placement drives"
                                    className="w-full rounded-xl border border-border bg-white pl-9 pr-3 py-2 text-sm"
                                />
                            </label>
                            <select
                                value={eligibilityFilter}
                                aria-label="Filter by eligibility"
                                onChange={(e) => setEligibilityFilter(e.target.value)}
                                className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                            >
                                <option value="all">All Drives</option>
                                <option value="eligible">Eligible Only</option>
                                <option value="ineligible">Not Eligible</option>
                            </select>
                            <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={minPackage}
                                onChange={(e) => setMinPackage(e.target.value)}
                                placeholder="Min LPA"
                                aria-label="Minimum package LPA"
                                className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                            />
                            <input
                                type="date"
                                value={deadlineBefore}
                                onChange={(e) => setDeadlineBefore(e.target.value)}
                                aria-label="Deadline before date"
                                className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                            />
                        </div>
                        <div className="mt-2">
                            <input
                                value={branchFilter}
                                onChange={(e) => setBranchFilter(e.target.value)}
                                placeholder="Filter by branch (e.g., Computer Science)"
                                aria-label="Filter by branch"
                                className="w-full md:w-64 rounded-xl border border-border bg-white px-3 py-1.5 text-xs"
                            />
                        </div>
                    </Card>

                    {loading ? (
                        <div className="grid gap-4 md:grid-cols-2"><Card><SkeletonBlock lines={4} /></Card><Card><SkeletonBlock lines={4} /></Card></div>
                    ) : !drives.length ? (
                        <EmptyState icon={Building2} title="No placement drives available" description="Once your approved college publishes open drives, they will appear here with live eligibility status." />
                    ) : (
                        <div className="grid gap-4 md:grid-cols-2">
                            {drives.map((drive) => (
                                <Card key={drive.id} className="space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap gap-1.5">
                                            <Badge variant={drive.eligibility?.eligible ? 'default' : 'coral'}>
                                                {drive.eligibility?.statusLabel || 'Checking'}
                                            </Badge>
                                            <Badge variant="slate">{String(drive.drive_tier || 'standard').replace('_', '-')}</Badge>
                                            {drive.registered && <Badge variant="amber">{STAGE_LABELS[drive.application_stage || drive.application_status] || 'Applied'}</Badge>}
                                        </div>
                                        {drive.package_lpa != null && <span className="mono text-sm font-semibold text-ink">₹{drive.package_lpa} LPA</span>}
                                    </div>
                                    <div>
                                        <h3 className="text-base font-semibold text-ink">{drive.company_name} — {drive.role_title}</h3>
                                        <p className="text-xs text-muted mt-1 flex flex-wrap items-center gap-2">
                                            <span className="inline-flex items-center gap-1"><Calendar size={12} /> {formatDate(drive.drive_date)}</span>
                                            {drive.application_deadline && <span className="inline-flex items-center gap-1"><Clock size={12} /> Apply by {formatDate(drive.application_deadline)}</span>}
                                            {drive.location && <span>· {drive.location}</span>}
                                        </p>
                                    </div>
                                    {!drive.eligibility?.eligible && drive.eligibility?.reasons?.length > 0 && (
                                        <p className="rounded-lg bg-coralLight px-3 py-2 text-xs text-coral border border-coral/25">
                                            {drive.eligibility.reasons[0]}
                                        </p>
                                    )}
                                    <div className="flex flex-wrap gap-1.5">
                                        {(drive.required_skills || []).map((s) => <Badge key={s} variant="slate">{s}</Badge>)}
                                    </div>
                                    <div className="flex gap-2 border-t border-border pt-3">
                                        <ActionButton type="button" size="sm" variant="outline" onClick={() => openDriveDetail(drive.id)}>
                                            View Details &amp; Eligibility
                                        </ActionButton>
                                        {!drive.registered && drive.eligibility?.eligible && (
                                            <ActionButton type="button" size="sm" variant="primary" loading={submitting} onClick={() => handleApply(drive.id)}>
                                                Apply Now
                                            </ActionButton>
                                        )}
                                    </div>
                                </Card>
                            ))}
                        </div>
                    )}
                </>
            )}

            {activeTab === 'applications' && (
                loading ? <Card><SkeletonBlock lines={4} /></Card> : !applications.length ? (
                    <EmptyState icon={Clock} title="No applications submitted yet" description="Apply to eligible drives under Browse Drives to track your interview stages here." />
                ) : (
                    <div className="space-y-4">
                        {applications.map((app) => {
                            const current = app.current_stage || app.status;
                            const activeIdx = STAGE_SEQUENCE.indexOf(current === 'registered' ? 'applied' : current === 'selected' ? 'ppo_accepted' : current);
                            return (
                                <Card key={app.id} className="space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h3 className="text-base font-semibold text-ink">{app.company_name} — {app.role_title}</h3>
                                            <p className="text-xs text-muted">{app.location || 'Location TBD'} · Drive {formatDate(app.drive_date)}</p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Badge variant={current === 'rejected' || current === 'withdrawn' ? 'coral' : 'default'}>{STAGE_LABELS[current] || current}</Badge>
                                            {!['withdrawn', 'rejected', 'selected', 'ppo_accepted'].includes(current) && (
                                                <ActionButton type="button" size="sm" variant="ghost" onClick={() => setWithdrawConfirm({ driveId: app.drive_id, companyName: app.company_name })}>Withdraw</ActionButton>
                                            )}
                                        </div>
                                    </div>
                                    {/* Stage Pipeline Progress Bar */}
                                    <div className="grid grid-cols-2 sm:grid-cols-7 gap-1.5 text-[11px]">
                                        {STAGE_SEQUENCE.map((st, idx) => {
                                            const reached = activeIdx >= idx;
                                            return (
                                                <div key={st} className={`rounded-lg border px-2 py-1.5 text-center ${reached ? 'border-teal bg-tealLight text-tealDark font-medium' : 'border-border bg-slate-50 text-muted'}`}>
                                                    {STAGE_LABELS[st]}
                                                </div>
                                            );
                                        })}
                                    </div>
                                    {app.timeline?.length > 0 && (
                                        <ol className="space-y-1.5 border-l-2 border-slate-200 pl-3 text-xs text-muted">
                                            {app.timeline.map((ev) => (
                                                <li key={ev.id}>
                                                    <strong className="text-ink">{STAGE_LABELS[ev.to_stage] || ev.to_stage}</strong> — {new Date(ev.created_at).toLocaleString()}
                                                    {ev.notes ? ` · ${ev.notes}` : ''}
                                                </li>
                                            ))}
                                        </ol>
                                    )}
                                </Card>
                            );
                        })}
                    </div>
                )
            )}

            {activeTab === 'offers' && (
                loading ? <Card><SkeletonBlock lines={4} /></Card> : !offers.length ? (
                    <EmptyState icon={Award} title="No offers received yet" description="When a college placement officer extends an offer or PPO, you can review and respond to it securely here." />
                ) : (
                    <div className="space-y-4">
                        {offers.map((offer) => (
                            <Card key={offer.id} className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h3 className="text-base font-semibold text-ink">{offer.company_name} — {offer.role_title}</h3>
                                        <p className="text-xs text-muted">
                                            {String(offer.tier).replace('_', '-').toUpperCase()} · {offer.offer_type.toUpperCase()}
                                            {offer.ctc_lpa != null ? ` · ₹${offer.ctc_lpa} LPA` : ''}
                                        </p>
                                    </div>
                                    <Badge variant={offer.status === 'accepted' ? 'default' : offer.status === 'declined' || offer.status === 'revoked' ? 'coral' : 'amber'}>{offer.status}</Badge>
                                </div>
                                <p className="text-xs text-muted">
                                    Issued: {formatDate(offer.issue_date)} · Expires: {formatDate(offer.expiry_date)} · Joining: {formatDate(offer.joining_date)}
                                </p>
                                {offer.remarks && <p className="text-xs text-slate-700">{offer.remarks}</p>}
                                {offer.status === 'extended' && (
                                    <div className="flex gap-2 border-t border-border pt-3">
                                        <ActionButton type="button" size="sm" variant="primary" icon={CheckCircle2} onClick={() => setOfferConfirm({ offer, action: 'accept' })}>Accept Offer</ActionButton>
                                        <ActionButton type="button" size="sm" variant="outline" icon={XCircle} onClick={() => setOfferConfirm({ offer, action: 'reject' })}>Decline</ActionButton>
                                    </div>
                                )}
                            </Card>
                        ))}
                    </div>
                )
            )}

            {/* Drive Detail & Eligibility Drawer */}
            <Drawer open={Boolean(selectedDetail) || detailLoading} onClose={() => setSelectedDetail(null)} size="lg" title={selectedDetail ? `${selectedDetail.drive.company_name} — ${selectedDetail.drive.role_title}` : 'Drive Details'}>
                {detailLoading || !selectedDetail ? <SkeletonBlock lines={6} /> : (
                    <div className="space-y-4 text-sm">
                        <div className="flex items-center justify-between gap-2">
                            <Badge variant={selectedDetail.eligibility?.eligible ? 'default' : 'coral'}>{selectedDetail.eligibility?.statusLabel}</Badge>
                            {selectedDetail.drive.package_lpa != null && <strong className="mono">₹{selectedDetail.drive.package_lpa} LPA</strong>}
                        </div>
                        <p className="text-muted whitespace-pre-wrap">{selectedDetail.drive.job_description || 'No description provided.'}</p>

                        <div className="space-y-2">
                            <h4 className="font-semibold text-ink">Server-Verified Eligibility Checklist</h4>
                            {Object.entries(selectedDetail.eligibility?.conditions || {})
                                .filter(([k]) => k !== 'skills')
                                .map(([key, c]) => (
                                    <div key={key} className="flex items-start gap-2 rounded-lg border border-border p-2.5 text-xs">
                                        {c.passed ? <CheckCircle2 size={15} className="text-tealDark shrink-0 mt-0.5" /> : <AlertTriangle size={15} className="text-coral shrink-0 mt-0.5" />}
                                        <div><strong className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</strong><div className="text-muted">{c.detail}</div></div>
                                    </div>
                                ))}
                        </div>

                        {selectedDetail.eligibility?.conditions?.skills?.details?.length > 0 && (
                            <div className="space-y-2">
                                <h4 className="font-semibold text-ink">Verified Skill Confidence</h4>
                                <p className="text-[11px] text-muted">Self-reported skills do not count toward verified confidence.</p>
                                {selectedDetail.eligibility.conditions.skills.details.map((s) => (
                                    <div key={s.skill} className="rounded-lg border border-border p-2.5 text-xs space-y-1">
                                        <div className="flex justify-between">
                                            <strong>{s.skill}</strong>
                                            <span className={s.passed ? 'text-tealDark font-medium' : 'text-coral font-medium'}>
                                                {s.actualVerifiedConfidence}% / {s.requiredConfidence}% verified
                                            </span>
                                        </div>
                                        <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                            <div className={`h-full rounded-full ${s.passed ? 'bg-teal' : 'bg-coral'}`} style={{ width: `${Math.min(100, s.actualVerifiedConfidence)}%` }} />
                                        </div>
                                        {s.recordedSelfReportedLevel != null && s.actualVerifiedConfidence === 0 && (
                                            <div className="text-[11px] text-amber-700">Self-reported level: {s.recordedSelfReportedLevel}% (unverified — complete a server assessment or reviewed project)</div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="flex gap-2 border-t border-border pt-3">
                            {!selectedDetail.application || selectedDetail.application.status === 'withdrawn' ? (
                                <ActionButton type="button" variant="primary" disabled={!selectedDetail.eligibility?.eligible} loading={submitting} onClick={() => handleApply(selectedDetail.drive.id)}>
                                    {selectedDetail.eligibility?.eligible ? 'Submit Application' : 'Not Eligible'}
                                </ActionButton>
                            ) : (
                                <ActionButton type="button" variant="outline" onClick={() => setWithdrawConfirm({ driveId: selectedDetail.drive.id, companyName: selectedDetail.drive.company_name })}>
                                    Withdraw Application
                                </ActionButton>
                            )}
                        </div>
                    </div>
                )}
            </Drawer>

            {/* Offer Respond Confirmation Modal */}
            <Modal open={Boolean(offerConfirm)} onClose={() => setOfferConfirm(null)} title={offerConfirm?.action === 'accept' ? 'Confirm Offer Acceptance' : 'Confirm Offer Decline'}>
                <p className="text-sm text-muted mb-4">
                    {offerConfirm?.action === 'accept'
                        ? `Accepting the ${String(offerConfirm.offer.tier).replace('_', '-')} offer from ${offerConfirm.offer.company_name} records your confirmed placement outcome and may restrict future campus applications under institutional policy.`
                        : `Are you sure you want to decline the offer from ${offerConfirm?.offer.company_name}? This cannot be undone.`}
                </p>
                <div className="flex justify-end gap-2">
                    <ActionButton type="button" variant="outline" onClick={() => setOfferConfirm(null)}>Cancel</ActionButton>
                    <ActionButton type="button" variant="primary" loading={submitting} onClick={handleRespondOffer}>Confirm</ActionButton>
                </div>
            </Modal>

            {/* Withdraw Confirmation Modal */}
            <Modal open={Boolean(withdrawConfirm)} onClose={() => setWithdrawConfirm(null)} title="Withdraw Application">
                <p className="text-sm text-muted mb-4">Withdraw your application from {withdrawConfirm?.companyName}? Withdrawal is only allowed before the institution cutoff stage.</p>
                <div className="flex justify-end gap-2">
                    <ActionButton type="button" variant="outline" onClick={() => setWithdrawConfirm(null)}>Cancel</ActionButton>
                    <ActionButton type="button" variant="primary" loading={submitting} onClick={handleWithdraw}>Confirm Withdraw</ActionButton>
                </div>
            </Modal>
        </div>
    );
}
