import { useCallback, useEffect, useState } from 'react';
import {
    History,
    Link2,
    Plus,
    RefreshCw,
    ShieldOff,
    Trash2,
    Users
} from 'lucide-react';
import { api } from '../../lib/api';
import {
    ActionButton,
    Badge,
    Card,
    EmptyState,
    FormField,
    Header,
    Modal,
    Tabs,
    ToastBanner
} from '../UI';

export default function RecruiterPipeline() {
    const [activeTab, setActiveTab] = useState('applications');
    const [applications, setApplications] = useState([]);
    const [shortlists, setShortlists] = useState([]);
    const [packets, setPackets] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);
    const [toast, setToast] = useState(null);

    const [createListOpen, setCreateListOpen] = useState(false);
    const [newListName, setNewListName] = useState('');
    const [newListRole, setNewListRole] = useState('');

    const [logsModal, setLogsModal] = useState(null);
    const [accessLogs, setAccessLogs] = useState([]);

    const loadAll = useCallback(async () => {
        setLoading(true);
        try {
            const [appRes, slRes, pkRes] = await Promise.all([
                api('/jobs/recruiter/applications'),
                api('/industry/shortlists').catch(() => ({ shortlists: [] })),
                api('/evidence-packets').catch(() => ({ items: [] }))
            ]);
            setApplications(Array.isArray(appRes?.applications) ? appRes.applications : []);
            setShortlists(Array.isArray(slRes?.shortlists) ? slRes.shortlists : []);
            setPackets(Array.isArray(pkRes?.items) ? pkRes.items : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load recruiter pipeline.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const updateStatus = async (applicationId, status) => {
        setBusyId(applicationId);
        try {
            const res = await api(`/jobs/applications/${applicationId}/status`, {
                method: 'PATCH',
                body: { status }
            });
            if (res?.application) {
                setApplications((prev) => prev.map((a) => (a.id === applicationId ? { ...a, ...res.application } : a)));
                setToast({ variant: 'success', message: `Candidate moved to "${status}".` });
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to update status.' });
        } finally {
            setBusyId(null);
        }
    };

    const handleCreateShortlist = async (e) => {
        e.preventDefault();
        if (!newListName.trim()) return;
        try {
            await api('/industry/shortlists', {
                method: 'POST',
                body: { name: newListName.trim(), targetRole: newListRole.trim() || null }
            });
            setCreateListOpen(false);
            setNewListName('');
            setNewListRole('');
            setToast({ variant: 'success', message: 'Shortlist created.' });
            loadAll();
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to create shortlist.' });
        }
    };

    const handleRemoveCandidate = async (shortlistId, studentId) => {
        try {
            await api(`/industry/shortlists/${shortlistId}/candidates/${studentId}`, { method: 'DELETE' });
            setToast({ variant: 'success', message: 'Candidate removed from shortlist.' });
            loadAll();
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to remove candidate.' });
        }
    };

    const handleRevokePacket = async (packetId) => {
        try {
            await api(`/evidence-packets/${packetId}/revoke`, { method: 'POST' });
            setToast({ variant: 'success', message: 'Evidence packet revoked immediately.' });
            loadAll();
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to revoke packet.' });
        }
    };

    const handleRenewPacket = async (packetId) => {
        try {
            const res = await api(`/evidence-packets/${packetId}/renew`, { method: 'POST', body: { expiryDays: 7 } });
            setToast({ variant: 'success', message: `Packet renewed with new link token (prefix ${res?.packet?.token_prefix || ''}).` });
            loadAll();
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to renew packet.' });
        }
    };

    const openAccessLogs = async (pkt) => {
        setLogsModal(pkt);
        try {
            const res = await api(`/evidence-packets/${pkt.id}/access-logs`);
            setAccessLogs(Array.isArray(res?.items) ? res.items : []);
        } catch {
            setAccessLogs([]);
        }
    };

    return (
        <div className="p-6 lg:p-10 max-w-6xl space-y-6">
            <Header
                eyebrow="Recruiter Workflow"
                title="Applicant Pipeline & Shortlists"
                description="Review incoming applications, manage organization-private candidate shortlists, and govern shared evidence packets."
            >
                <ActionButton type="button" variant="primary" size="sm" icon={Plus} onClick={() => setCreateListOpen(true)}>
                    New Shortlist
                </ActionButton>
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <Tabs
                tabs={[
                    { id: 'applications', label: `Applications (${applications.length})` },
                    { id: 'shortlists', label: `Shortlists (${shortlists.length})` },
                    { id: 'packets', label: `Evidence Packets (${packets.length})` }
                ]}
                activeKey={activeTab}
                onChange={setActiveTab}
            />

            {loading ? (
                <Card><p className="text-sm text-muted">Loading candidate pipeline…</p></Card>
            ) : activeTab === 'applications' ? (
                !applications.length ? (
                    <EmptyState icon={Users} title="No incoming applications yet" description="Candidate applications for your posted jobs will appear here automatically." />
                ) : (
                    <div className="space-y-3">
                        {applications.map((app) => (
                            <Card key={app.id} className="flex flex-wrap items-center justify-between gap-4">
                                <div>
                                    <div className="flex items-center gap-2 mb-1">
                                        <h3 className="text-sm font-semibold text-ink">{app.student_name}</h3>
                                        <Badge variant="default">{app.status}</Badge>
                                        {app.match_score != null && (
                                            <Badge variant="amber">{Math.round(Number(app.match_score))}% Match</Badge>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted">Applied for <strong>{app.job_title}</strong> · {app.target_role || 'Candidate'}</p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {['shortlisted', 'interview', 'offered', 'rejected'].map((nextStatus) => (
                                        <ActionButton
                                            key={nextStatus}
                                            type="button"
                                            size="sm"
                                            variant={app.status === nextStatus ? 'primary' : 'outline'}
                                            disabled={busyId === app.id || app.status === nextStatus}
                                            onClick={() => updateStatus(app.id, nextStatus)}
                                        >
                                            {nextStatus}
                                        </ActionButton>
                                    ))}
                                </div>
                            </Card>
                        ))}
                    </div>
                )
            ) : activeTab === 'shortlists' ? (
                !shortlists.length ? (
                    <EmptyState icon={Users} title="No shortlists created yet" description="Create a private shortlist or add opted-in candidates from Talent Discovery." action={{ label: 'Create Shortlist', onClick: () => setCreateListOpen(true), variant: 'primary' }} />
                ) : (
                    <div className="space-y-4">
                        {shortlists.map((sl) => (
                            <Card key={sl.id} className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h3 className="text-base font-semibold text-ink">{sl.name}</h3>
                                        <p className="text-xs text-muted">{sl.target_role || 'General role'} · {sl.candidate_count} candidate(s)</p>
                                    </div>
                                </div>
                                {!(sl.candidates || []).length ? (
                                    <p className="text-xs text-muted">No candidates in this shortlist yet.</p>
                                ) : (
                                    <div className="space-y-2 text-xs">
                                        {sl.candidates.map((c) => (
                                            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 bg-paper/30">
                                                <div>
                                                    <strong className="text-sm text-ink">{c.student_name}</strong>
                                                    <div className="text-muted">
                                                        {c.assigned_role || c.target_role || 'Candidate'} · {c.accepted_coding_count || 0} coding · {c.certificates_count || 0} certs
                                                        {c.internal_notes ? ` · Note: ${c.internal_notes}` : ''}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Badge variant="default">{c.review_status}</Badge>
                                                    <ActionButton type="button" size="sm" variant="ghost" icon={Trash2} onClick={() => handleRemoveCandidate(sl.id, c.student_id)}>Remove</ActionButton>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </Card>
                        ))}
                    </div>
                )
            ) : (
                !packets.length ? (
                    <EmptyState icon={Link2} title="No evidence packets generated yet" description="Share a time-limited, passcode-optional evidence link directly from Talent Discovery." />
                ) : (
                    <div className="space-y-3">
                        {packets.map((pkt) => (
                            <Card key={pkt.id} className="flex flex-wrap items-center justify-between gap-3 text-xs">
                                <div>
                                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                        <strong className="text-sm text-ink">{pkt.title}</strong>
                                        <Badge variant={pkt.revoked_at ? 'coral' : new Date(pkt.expires_at).getTime() <= Date.now() ? 'amber' : 'default'}>
                                            {pkt.revoked_at ? 'revoked' : new Date(pkt.expires_at).getTime() <= Date.now() ? 'expired' : 'active'}
                                        </Badge>
                                        {pkt.passcode_protected && <Badge variant="slate">Passcode</Badge>}
                                    </div>
                                    <p className="text-muted">
                                        {pkt.student_name} · Token prefix: <span className="mono">{pkt.token_prefix}…</span> · Views: {pkt.view_count} · Expires {String(pkt.expires_at).slice(0, 10)}
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <ActionButton type="button" size="sm" variant="outline" icon={History} onClick={() => openAccessLogs(pkt)}>Logs</ActionButton>
                                    <ActionButton type="button" size="sm" variant="outline" icon={RefreshCw} onClick={() => handleRenewPacket(pkt.id)}>Renew</ActionButton>
                                    {!pkt.revoked_at && (
                                        <ActionButton type="button" size="sm" variant="ghost" icon={ShieldOff} onClick={() => handleRevokePacket(pkt.id)}>Revoke</ActionButton>
                                    )}
                                </div>
                            </Card>
                        ))}
                    </div>
                )
            )}

            <Modal open={createListOpen} onClose={() => setCreateListOpen(false)} title="Create Recruiter Shortlist">
                <form onSubmit={handleCreateShortlist} className="space-y-3 text-sm">
                    <FormField id="new-sl-name" label="Shortlist Name" required>
                        <input id="new-sl-name" required value={newListName} onChange={(e) => setNewListName(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <FormField id="new-sl-role" label="Target Role">
                        <input id="new-sl-role" value={newListRole} onChange={(e) => setNewListRole(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <div className="flex justify-end gap-2">
                        <ActionButton type="button" variant="outline" onClick={() => setCreateListOpen(false)}>Cancel</ActionButton>
                        <ActionButton type="submit" variant="primary">Create</ActionButton>
                    </div>
                </form>
            </Modal>

            <Modal open={Boolean(logsModal)} onClose={() => setLogsModal(null)} size="lg" title={`Access Logs — ${logsModal?.title || ''}`}>
                {!accessLogs.length ? (
                    <p className="text-xs text-muted">No access events recorded for this packet yet.</p>
                ) : (
                    <div className="space-y-2 text-xs">
                        {accessLogs.map((log) => (
                            <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2.5">
                                <div>
                                    <strong className="text-ink">{log.attempt_type}</strong> · {log.passcode_status || 'n/a'} · {new Date(log.accessed_at).toLocaleString()}
                                </div>
                                <Badge variant={log.status === 'granted' ? 'default' : log.status === 'invalid_passcode' || log.status === 'locked' || log.status === 'revoked' ? 'coral' : 'amber'}>
                                    {log.status}
                                </Badge>
                            </div>
                        ))}
                    </div>
                )}
            </Modal>
        </div>
    );
}
