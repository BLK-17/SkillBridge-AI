import { useCallback, useEffect, useState } from 'react';
import {
    BookmarkPlus,
    ChevronLeft,
    ChevronRight,
    Copy,
    Eye,
    GitCompare,
    Link2,
    Search,
    ShieldCheck,
    Users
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
    ToastBanner
} from '../UI';

const PACKET_SECTION_OPTIONS = [
    { key: 'skills', label: 'Verified Skills' },
    { key: 'projects', label: 'GitHub Projects' },
    { key: 'coding', label: 'Coding Assessments' },
    { key: 'interviews', label: 'Mock Interviews (AI-Assisted)' },
    { key: 'resume', label: 'Resume & ATS (Opt-in Only)' },
    { key: 'certificates', label: 'Certificates & Badges' },
    { key: 'placements', label: 'Placement Achievements' }
];

export default function TalentDiscoveryPanel() {
    const [candidates, setCandidates] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, limit: 12, total: 0, totalPages: 1 });
    const [filters, setFilters] = useState({
        q: '',
        skill: '',
        role: '',
        language: '',
        branch: '',
        minConfidence: '',
        minCodingSolved: '',
        minInterviewScore: '',
        hasCertificates: false,
        hasGithub: false,
        placementEligible: false,
        sortBy: 'confidence',
        page: 1
    });
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState(null);

    // Profile drawer, shortlists, compare & packet modal
    const [selectedEvidence, setSelectedEvidence] = useState(null);
    const [selectedCandidateId, setSelectedCandidateId] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const [compareIds, setCompareIds] = useState([]);
    const [compareOpen, setCompareOpen] = useState(false);

    const [shortlists, setShortlists] = useState([]);
    const [shortlistModal, setShortlistModal] = useState(null); // candidate object
    const [targetShortlistId, setTargetShortlistId] = useState('');
    const [newShortlistName, setNewShortlistName] = useState('');
    const [shortlistNotes, setShortlistNotes] = useState('');

    const [packetModal, setPacketModal] = useState(null); // candidate object
    const [packetTitle, setPacketTitle] = useState('Verified Candidate Evidence Packet');
    const [packetExpiryDays, setPacketExpiryDays] = useState(7);
    const [packetPasscode, setPacketPasscode] = useState('');
    const [packetSections, setPacketSections] = useState(['skills', 'projects', 'coding', 'interviews', 'certificates']);
    const [createdPacketResult, setCreatedPacketResult] = useState(null);
    const [busy, setBusy] = useState(false);

    const loadTalent = useCallback(async (activeFilters) => {
        setLoading(true);
        try {
            const qs = new URLSearchParams();
            if (activeFilters.q.trim()) qs.set('q', activeFilters.q.trim());
            if (activeFilters.skill.trim()) qs.set('skill', activeFilters.skill.trim());
            if (activeFilters.role.trim()) qs.set('role', activeFilters.role.trim());
            if (activeFilters.language.trim()) qs.set('language', activeFilters.language.trim());
            if (activeFilters.branch.trim()) qs.set('branch', activeFilters.branch.trim());
            if (activeFilters.minConfidence) qs.set('minConfidence', activeFilters.minConfidence);
            if (activeFilters.minCodingSolved) qs.set('minCodingSolved', activeFilters.minCodingSolved);
            if (activeFilters.minInterviewScore) qs.set('minInterviewScore', activeFilters.minInterviewScore);
            if (activeFilters.hasCertificates) qs.set('hasCertificates', 'true');
            if (activeFilters.hasGithub) qs.set('hasGithub', 'true');
            if (activeFilters.placementEligible) qs.set('placementEligible', 'true');
            qs.set('sortBy', activeFilters.sortBy || 'confidence');
            qs.set('page', String(activeFilters.page || 1));
            qs.set('limit', '12');

            let res;
            try {
                res = await api(`/industry/talent?${qs.toString()}`);
            } catch (err) {
                if (err?.status === 404) {
                    res = await api(`/workforce/talent?${qs.toString()}`);
                } else {
                    throw err;
                }
            }
            setCandidates(Array.isArray(res?.items) ? res.items : []);
            setPagination({
                page: res?.page || 1,
                limit: res?.limit || 12,
                total: res?.total || 0,
                totalPages: Math.max(1, Math.ceil((res?.total || 0) / (res?.limit || 12)))
            });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load visible talent pool.' });
        } finally {
            setLoading(false);
        }
    }, []);

    const loadShortlists = useCallback(async () => {
        try {
            const res = await api('/industry/shortlists');
            setShortlists(Array.isArray(res?.shortlists) ? res.shortlists : []);
        } catch {
            // Optional prefetch for modal
        }
    }, []);

    useEffect(() => {
        loadTalent(filters);
    }, [loadTalent, filters]);

    useEffect(() => {
        loadShortlists();
    }, [loadShortlists]);

    const openProfile = async (candidateId) => {
        setSelectedCandidateId(candidateId);
        setDetailLoading(true);
        setSelectedEvidence(null);
        try {
            const res = await api(`/industry/talent/${candidateId}`);
            setSelectedEvidence(res?.candidate || null);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not load candidate evidence profile.' });
            setSelectedCandidateId(null);
        } finally {
            setDetailLoading(false);
        }
    };

    const toggleCompare = (id) => {
        setCompareIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev));
    };

    const handleAddToShortlist = async (e) => {
        e.preventDefault();
        if (!shortlistModal || busy) return;
        setBusy(true);
        try {
            let sid = targetShortlistId;
            if (!sid && newShortlistName.trim()) {
                const created = await api('/industry/shortlists', {
                    method: 'POST',
                    body: { name: newShortlistName.trim(), targetRole: shortlistModal.target_role || '' }
                });
                sid = created?.shortlist?.id;
            }
            if (!sid) {
                setToast({ variant: 'warning', message: 'Select an existing shortlist or enter a new shortlist name.' });
                setBusy(false);
                return;
            }
            await api(`/industry/shortlists/${sid}/candidates`, {
                method: 'POST',
                body: {
                    studentId: shortlistModal.id,
                    assignedRole: shortlistModal.target_role || null,
                    internalNotes: shortlistNotes.trim() || null
                }
            });
            setToast({ variant: 'success', message: `${shortlistModal.name} added to shortlist.` });
            setShortlistModal(null);
            setShortlistNotes('');
            setNewShortlistName('');
            loadShortlists();
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to add candidate to shortlist.' });
        } finally {
            setBusy(false);
        }
    };

    const handleCreatePacket = async (e) => {
        e.preventDefault();
        if (!packetModal || busy) return;
        setBusy(true);
        setCreatedPacketResult(null);
        try {
            const res = await api('/evidence-packets', {
                method: 'POST',
                body: {
                    studentId: packetModal.id,
                    title: packetTitle.trim() || 'Verified Candidate Evidence Packet',
                    targetRole: packetModal.target_role || 'Software Engineer',
                    includedSections: packetSections,
                    expiryDays: Number(packetExpiryDays) || 7,
                    passcode: packetPasscode.trim() || null
                }
            });
            setCreatedPacketResult(res);
            setPacketPasscode('');
            setToast({ variant: 'success', message: 'Evidence packet link created! Copy the URL now — the raw token is shown only once.' });
            loadTalent(filters);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not create evidence packet.' });
        } finally {
            setBusy(false);
        }
    };

    const comparedCandidates = candidates.filter((c) => compareIds.includes(c.id));

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Verified Talent Discovery"
                title="Opted-In Candidate Discovery"
                description="Filter consented students using server-verified skills, accepted coding submissions, mock interview rubrics, GitHub activity, and digital certificates."
            >
                {compareIds.length >= 2 && (
                    <ActionButton type="button" variant="primary" size="sm" icon={GitCompare} onClick={() => setCompareOpen(true)}>
                        Compare ({compareIds.length})
                    </ActionButton>
                )}
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <Card className="space-y-3">
                <div className="grid gap-3 md:grid-cols-4">
                    <label className="relative flex items-center md:col-span-2">
                        <Search size={15} className="absolute left-3 text-muted" aria-hidden="true" />
                        <input
                            type="search"
                            aria-label="Search candidates"
                            value={filters.q}
                            onChange={(e) => setFilters((p) => ({ ...p, q: e.target.value, page: 1 }))}
                            placeholder="Search name, role, or branch…"
                            className="w-full rounded-xl border border-border bg-white pl-9 pr-3 py-2 text-sm"
                        />
                    </label>
                    <input
                        aria-label="Filter by skill"
                        value={filters.skill}
                        onChange={(e) => setFilters((p) => ({ ...p, skill: e.target.value, page: 1 }))}
                        placeholder="Skill (e.g. PostgreSQL)"
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    />
                    <input
                        aria-label="Filter by programming language"
                        value={filters.language}
                        onChange={(e) => setFilters((p) => ({ ...p, language: e.target.value, page: 1 }))}
                        placeholder="Language (e.g. python)"
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    />
                    <input
                        aria-label="Filter by target role"
                        value={filters.role}
                        onChange={(e) => setFilters((p) => ({ ...p, role: e.target.value, page: 1 }))}
                        placeholder="Target role (e.g. Backend)"
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    />
                    <input
                        aria-label="Filter by branch"
                        value={filters.branch}
                        onChange={(e) => setFilters((p) => ({ ...p, branch: e.target.value, page: 1 }))}
                        placeholder="Branch (e.g. Computer Science)"
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    />
                    <input
                        type="number"
                        min="0"
                        max="100"
                        aria-label="Minimum verified confidence"
                        value={filters.minConfidence}
                        onChange={(e) => setFilters((p) => ({ ...p, minConfidence: e.target.value, page: 1 }))}
                        placeholder="Min Confidence %"
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    />
                    <select
                        aria-label="Sort candidates"
                        value={filters.sortBy}
                        onChange={(e) => setFilters((p) => ({ ...p, sortBy: e.target.value, page: 1 }))}
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    >
                        <option value="confidence">Sort: Verified Confidence</option>
                        <option value="coding">Sort: Coding Problems Solved</option>
                        <option value="interview">Sort: Interview Rubric Avg</option>
                        <option value="cgpa">Sort: CGPA</option>
                        <option value="name">Sort: Name</option>
                    </select>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-ink-soft pt-1">
                    <label className="flex items-center gap-1.5"><input type="checkbox" checked={filters.hasCertificates} onChange={(e) => setFilters((p) => ({ ...p, hasCertificates: e.target.checked, page: 1 }))} /> Verified Certificates</label>
                    <label className="flex items-center gap-1.5"><input type="checkbox" checked={filters.hasGithub} onChange={(e) => setFilters((p) => ({ ...p, hasGithub: e.target.checked, page: 1 }))} /> GitHub Connected</label>
                    <label className="flex items-center gap-1.5"><input type="checkbox" checked={filters.placementEligible} onChange={(e) => setFilters((p) => ({ ...p, placementEligible: e.target.checked, page: 1 }))} /> Placement Eligible</label>
                </div>
            </Card>

            {loading ? (
                <div className="grid gap-4 md:grid-cols-2"><Card><SkeletonBlock lines={4} /></Card><Card><SkeletonBlock lines={4} /></Card></div>
            ) : !candidates.length ? (
                <EmptyState
                    icon={Users}
                    title="No matching consented candidates"
                    description="Only students who explicitly enable industry talent visibility appear here."
                />
            ) : (
                <>
                    <div className="grid gap-4 md:grid-cols-2">
                        {candidates.map((c) => {
                            const selectedForCompare = compareIds.includes(c.id);
                            return (
                                <Card key={c.id} className="space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h3 className="text-base font-semibold text-ink">{c.name}</h3>
                                            <p className="text-xs text-muted">{c.target_role || 'Engineering'} · {c.branch || 'Branch unset'}{c.cohort_year ? ` · ${c.cohort_year}` : ''}</p>
                                        </div>
                                        <Badge variant="default">Verified {c.verified_confidence ?? 0}%</Badge>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                                        <Badge variant="slate">{c.accepted_coding_count || 0} Coding Accepted</Badge>
                                        <Badge variant="slate">{c.certificates_count || 0} Certs</Badge>
                                        {c.avg_interview_score != null && <Badge variant="amber">Interview {c.avg_interview_score}% (AI)</Badge>}
                                        {c.github_username && <Badge variant="default">GitHub @{c.github_username}</Badge>}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {(c.skills || []).slice(0, 6).map((s) => (
                                            <Badge key={s.name} variant="slate">{s.name} ({s.level}%)</Badge>
                                        ))}
                                    </div>
                                    <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                                        <ActionButton type="button" size="sm" variant="primary" icon={Eye} onClick={() => openProfile(c.id)}>Evidence</ActionButton>
                                        <ActionButton type="button" size="sm" variant="outline" icon={BookmarkPlus} onClick={() => { setShortlistModal(c); setTargetShortlistId(shortlists[0]?.id || ''); }}>Shortlist</ActionButton>
                                        <ActionButton type="button" size="sm" variant="outline" icon={Link2} onClick={() => { setPacketModal(c); setCreatedPacketResult(null); setPacketTitle(`Evidence Packet — ${c.name}`); }}>Share Packet</ActionButton>
                                        <ActionButton type="button" size="sm" variant={selectedForCompare ? 'primary' : 'ghost'} onClick={() => toggleCompare(c.id)}>{selectedForCompare ? 'Comparing' : 'Compare'}</ActionButton>
                                    </div>
                                </Card>
                            );
                        })}
                    </div>

                    {pagination.totalPages > 1 && (
                        <div className="flex items-center justify-between text-xs text-muted">
                            <span>Page {pagination.page} of {pagination.totalPages} ({pagination.total} consented candidates)</span>
                            <div className="flex gap-2">
                                <ActionButton type="button" size="sm" variant="outline" icon={ChevronLeft} disabled={pagination.page <= 1} onClick={() => setFilters((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}>Prev</ActionButton>
                                <ActionButton type="button" size="sm" variant="outline" icon={ChevronRight} disabled={pagination.page >= pagination.totalPages} onClick={() => setFilters((p) => ({ ...p, page: p.page + 1 }))}>Next</ActionButton>
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* Candidate Evidence Drawer */}
            <Drawer open={Boolean(selectedCandidateId)} onClose={() => setSelectedCandidateId(null)} size="lg" title={selectedEvidence?.profile?.displayName || 'Candidate Evidence Profile'}>
                {detailLoading || !selectedEvidence ? (
                    <SkeletonBlock lines={6} />
                ) : (
                    <div className="space-y-4 text-xs">
                        <div className="flex flex-wrap gap-2">
                            <Badge variant="slate">{selectedEvidence.profile.candidateRef}</Badge>
                            <Badge variant="default">{selectedEvidence.summary.verifiedSkillsCount} Verified Skills</Badge>
                            <Badge variant="slate">{selectedEvidence.summary.acceptedCodingCount} Coding Accepted</Badge>
                            <Badge variant="amber">{selectedEvidence.summary.completedInterviewsCount} AI Interviews</Badge>
                        </div>
                        <div className="space-y-1.5">
                            <h4 className="font-semibold text-sm text-ink">Skills &amp; Verification Tier</h4>
                            {(selectedEvidence.profile.skills || []).map((s) => (
                                <div key={s.skillName} className="flex items-center justify-between rounded-lg border border-border p-2">
                                    <span className="font-medium text-ink">{s.skillName}</span>
                                    <Badge variant={s.verificationLevel === 'self_reported' ? 'slate' : 'default'}>
                                        {s.verificationLevel}{s.confidenceScore != null ? ` (${s.confidenceScore}%)` : ''}
                                    </Badge>
                                </div>
                            ))}
                        </div>
                        {selectedEvidence.profile.github && (
                            <div className="rounded-xl border border-border p-3 space-y-1">
                                <strong className="text-sm text-ink">GitHub @{selectedEvidence.profile.github.username}</strong>
                                <p className="text-muted">Public repos: {selectedEvidence.profile.github.publicRepos} · Commits (90d): {selectedEvidence.profile.github.commits90d} · Source: {selectedEvidence.profile.github.verificationSource}</p>
                            </div>
                        )}
                        {selectedEvidence.profile.resume && (
                            <div className="rounded-xl border border-border p-3 space-y-1">
                                <strong className="text-sm text-ink">Authorized Resume &amp; ATS</strong>
                                <p className="text-muted">v{selectedEvidence.profile.resume.version} · ATS {selectedEvidence.profile.resume.atsScore ?? '—'}%</p>
                            </div>
                        )}
                    </div>
                )}
            </Drawer>

            {/* Add to Shortlist Modal */}
            <Modal open={Boolean(shortlistModal)} onClose={() => setShortlistModal(null)} title={`Shortlist — ${shortlistModal?.name || ''}`}>
                <form onSubmit={handleAddToShortlist} className="space-y-3 text-sm">
                    {shortlists.length > 0 && (
                        <FormField id="sl-existing" label="Existing Shortlist">
                            <select id="sl-existing" value={targetShortlistId} onChange={(e) => setTargetShortlistId(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm">
                                <option value="">— Create new shortlist below —</option>
                                {shortlists.map((sl) => <option key={sl.id} value={sl.id}>{sl.name} ({sl.candidate_count})</option>)}
                            </select>
                        </FormField>
                    )}
                    {!targetShortlistId && (
                        <FormField id="sl-new" label="New Shortlist Name" required>
                            <input id="sl-new" value={newShortlistName} onChange={(e) => setNewShortlistName(e.target.value)} placeholder="e.g. Backend Hiring Q1" className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                    )}
                    <FormField id="sl-notes" label="Internal Notes (private to your organization)">
                        <textarea id="sl-notes" rows={3} value={shortlistNotes} onChange={(e) => setShortlistNotes(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <div className="flex justify-end gap-2">
                        <ActionButton type="button" variant="outline" onClick={() => setShortlistModal(null)}>Cancel</ActionButton>
                        <ActionButton type="submit" variant="primary" loading={busy}>Save to Shortlist</ActionButton>
                    </div>
                </form>
            </Modal>

            {/* Create Evidence Packet Modal */}
            <Modal open={Boolean(packetModal)} onClose={() => setPacketModal(null)} size="lg" title={`Create Secure Evidence Packet — ${packetModal?.name || ''}`}>
                {createdPacketResult ? (
                    <div className="space-y-4 text-sm">
                        <div className="rounded-xl border border-teal/30 bg-tealLight/60 p-4 space-y-2">
                            <div className="flex items-center gap-2 font-semibold text-tealDark"><ShieldCheck size={17} /> Shareable Read-Only Evidence Link Created</div>
                            <p className="text-xs text-ink-soft">Copy this link now. For security, only the SHA-256 hash of the token is stored — the raw token cannot be retrieved later.</p>
                            <div className="flex gap-2">
                                <input readOnly value={createdPacketResult.shareUrl} className="flex-1 rounded-lg border border-border bg-white px-3 py-2 mono text-xs" />
                                <ActionButton type="button" size="sm" variant="primary" icon={Copy} onClick={() => { navigator.clipboard?.writeText(createdPacketResult.shareUrl); setToast({ variant: 'success', message: 'Evidence URL copied.' }); }}>Copy</ActionButton>
                            </div>
                            <div className="text-xs text-muted">Expires: {String(createdPacketResult.packet.expires_at).slice(0, 10)} · Passcode Protected: {createdPacketResult.passcodeProtected ? 'Yes' : 'No'} · SHA-256 Digest: {String(createdPacketResult.packet.integrity_digest).slice(0, 16)}…</div>
                        </div>
                        <div className="flex justify-end"><ActionButton type="button" variant="primary" onClick={() => setPacketModal(null)}>Done</ActionButton></div>
                    </div>
                ) : (
                    <form onSubmit={handleCreatePacket} className="space-y-3 text-sm">
                        <FormField id="pk-title" label="Packet Title" required>
                            <input id="pk-title" required value={packetTitle} onChange={(e) => setPacketTitle(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <FormField id="pk-days" label="Expiry Validity (Days, default 7)">
                                <input id="pk-days" type="number" min="1" max="90" value={packetExpiryDays} onChange={(e) => setPacketExpiryDays(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                            </FormField>
                            <FormField id="pk-pass" label="Optional Passcode (min 4 chars)">
                                <input id="pk-pass" type="password" value={packetPasscode} onChange={(e) => setPacketPasscode(e.target.value)} placeholder="Leave blank for link-only access" className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                            </FormField>
                        </div>
                        <fieldset className="space-y-2">
                            <legend className="text-xs font-semibold text-ink">Included Evidence Categories</legend>
                            <div className="grid gap-2 sm:grid-cols-2 text-xs">
                                {PACKET_SECTION_OPTIONS.map((opt) => (
                                    <label key={opt.key} className="flex items-center gap-2 rounded-lg border border-border p-2">
                                        <input
                                            type="checkbox"
                                            checked={packetSections.includes(opt.key)}
                                            onChange={(e) => setPacketSections((prev) => e.target.checked ? [...prev, opt.key] : prev.filter((k) => k !== opt.key))}
                                        />
                                        <span>{opt.label}</span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <div className="flex justify-end gap-2 pt-2">
                            <ActionButton type="button" variant="outline" onClick={() => setPacketModal(null)}>Cancel</ActionButton>
                            <ActionButton type="submit" variant="primary" loading={busy}>Generate Secure Link</ActionButton>
                        </div>
                    </form>
                )}
            </Modal>

            {/* Compare Candidates Modal */}
            <Modal open={compareOpen} onClose={() => setCompareOpen(false)} size="xl" title="Compare Shortlisted Candidates">
                <div className="grid gap-4 md:grid-cols-3 text-xs">
                    {comparedCandidates.map((c) => (
                        <div key={c.id} className="rounded-xl border border-border p-3 space-y-2">
                            <strong className="text-sm text-ink block">{c.name}</strong>
                            <div className="text-muted">{c.target_role || 'Engineering'} · {c.branch || '—'}</div>
                            <div>Verified Confidence: <strong>{c.verified_confidence ?? 0}%</strong></div>
                            <div>Accepted Coding: <strong>{c.accepted_coding_count || 0}</strong></div>
                            <div>AI Interview Avg: <strong>{c.avg_interview_score != null ? `${c.avg_interview_score}%` : '—'}</strong></div>
                            <div>Certificates: <strong>{c.certificates_count || 0}</strong></div>
                            <div>GitHub: <strong>{c.github_username ? `@${c.github_username}` : 'Not linked'}</strong></div>
                        </div>
                    ))}
                </div>
            </Modal>
        </div>
    );
}
