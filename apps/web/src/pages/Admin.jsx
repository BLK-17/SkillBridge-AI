import { useCallback, useEffect, useState } from 'react';
import { Activity, Code2, Cpu, LifeBuoy, Megaphone, ShieldCheck, Users } from 'lucide-react';
import { api } from '../lib/api';
import { ActionButton, Badge, Card, DataTable, FormField, Header, MetricGrid, Tabs, ToastBanner } from '../components/UI';
import NotificationsCenter from '../components/NotificationsCenter';
import SupportTicketsPanel from '../components/SupportTicketsPanel';
import AdminCodingManager from '../components/admin/AdminCodingManager';
import AuditComplianceViewer from '../components/admin/AuditComplianceViewer';
import WorkerQueueDashboard from '../components/admin/WorkerQueueDashboard';

export default function Admin({ section = 'overview' }) {
    const [tab, setTab] = useState('overview');
    const [overview, setOverview] = useState(null);
    const [users, setUsers] = useState([]);
    const [aiUsage, setAiUsage] = useState(null);
    const [tickets, setTickets] = useState([]);
    const [annTitle, setAnnTitle] = useState('');
    const [annBody, setAnnBody] = useState('');
    const [toast, setToast] = useState(null);

    const loadAll = useCallback(async () => {
        try {
            const [ovRes, usersRes, aiRes, tickRes] = await Promise.all([
                api('/admin/overview'),
                api('/admin/users?limit=40'),
                api('/admin/ai-usage?days=30'),
                api('/support/tickets')
            ]);
            setOverview(ovRes?.overview || null);
            setUsers(Array.isArray(usersRes?.items) ? usersRes.items : []);
            setAiUsage(aiRes || null);
            setTickets(Array.isArray(tickRes?.tickets) ? tickRes.tickets : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load Super Admin telemetry.' });
        }
    }, []);

    useEffect(() => {
        if (section === 'overview') {
            loadAll();
        }
    }, [loadAll, section]);

    if (section === 'notifications') {
        return <NotificationsCenter />;
    }
    if (section === 'audit' || section === 'compliance') {
        return <AuditComplianceViewer />;
    }
    if (section === 'workers' || section === 'queues') {
        return <WorkerQueueDashboard />;
    }
    if (section === 'support') {
        return <SupportTicketsPanel />;
    }

    const toggleUser = async (userId, nextActive) => {
        try {
            await api(`/admin/users/${userId}/status`, { method: 'PATCH', body: { isActive: nextActive } });
            setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, is_active: nextActive } : u)));
            setToast({ variant: 'success', message: `User ${nextActive ? 'activated' : 'suspended'}.` });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to update user status.' });
        }
    };

    const verifyCollege = async (collegeId) => {
        try {
            await api(`/admin/colleges/${collegeId}/verify`, { method: 'POST', body: { reference: 'super-admin-portal' } });
            setUsers((prev) => prev.map((u) => (u.id === collegeId ? { ...u, college_verified: true } : u)));
            setToast({ variant: 'success', message: 'College account verified.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Verification failed.' });
        }
    };

    const postAnnouncement = async (e) => {
        e.preventDefault();
        if (!annTitle.trim() || !annBody.trim()) return;
        try {
            await api('/admin/announcements', { method: 'POST', body: { title: annTitle, body: annBody, targetRole: 'all' } });
            setAnnTitle('');
            setAnnBody('');
            await loadAll();
            setToast({ variant: 'success', message: 'Platform announcement published.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Announcement failed.' });
        }
    };

    const resolveTicket = async (ticketId) => {
        try {
            await api(`/support/tickets/${ticketId}`, {
                method: 'PATCH',
                body: { status: 'resolved', adminReply: 'Resolved by SkillBridge Super Admin.' }
            });
            await loadAll();
            setToast({ variant: 'success', message: 'Ticket resolved.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not resolve ticket.' });
        }
    };

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Super Admin Governance"
                title="Platform Control, AI Usage & Support"
                description="Manage users, verify institutions, publish content announcements, inspect AI provider telemetry, and resolve support tickets."
            />

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <MetricGrid
                columns={4}
                items={[
                    { label: 'Total Accounts', value: overview?.totalUsers ?? 0, icon: Users },
                    { label: 'Active Job Postings', value: overview?.totalJobPostings ?? 0, icon: Activity },
                    { label: 'Issued Certificates', value: overview?.totalCertificates ?? 0, icon: ShieldCheck },
                    { label: 'Open Support Tickets', value: overview?.openSupportTickets ?? 0, icon: LifeBuoy }
                ]}
            />

            <Tabs
                activeKey={tab}
                onChange={setTab}
                items={[
                    { key: 'overview', label: 'Platform & Content', icon: Megaphone },
                    { key: 'users', label: `Users (${users.length})`, icon: Users },
                    { key: 'coding', label: 'Coding Judge & Hidden Tests', icon: Code2 },
                    { key: 'ai', label: 'AI Usage Dashboard', icon: Cpu },
                    { key: 'tickets', label: `Support Tickets (${tickets.length})`, icon: LifeBuoy }
                ]}
            />

            {tab === 'overview' && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Card>
                        <h3 className="text-base font-semibold text-ink mb-3">Publish Platform Announcement</h3>
                        <form onSubmit={postAnnouncement} className="space-y-3">
                            <FormField id="adm-ann-t" label="Announcement Title" required>
                                <input id="adm-ann-t" required value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                            </FormField>
                            <FormField id="adm-ann-b" label="Message" required>
                                <textarea id="adm-ann-b" required rows={3} value={annBody} onChange={(e) => setAnnBody(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                            </FormField>
                            <ActionButton type="submit" variant="primary">Publish Announcement</ActionButton>
                        </form>
                    </Card>

                    <Card className="space-y-3">
                        <h3 className="text-base font-semibold text-ink">Recent Announcements</h3>
                        {(overview?.announcements || []).map((a) => (
                            <div key={a.id} className="rounded-xl border border-border p-3 bg-paper/40">
                                <div className="flex justify-between">
                                    <span className="text-xs font-semibold text-ink">{a.title}</span>
                                    <Badge variant="slate">{a.target_role}</Badge>
                                </div>
                                <p className="text-xs text-muted mt-1">{a.body}</p>
                            </div>
                        ))}
                    </Card>
                </div>
            )}

            {tab === 'users' && (
                <Card>
                    <DataTable
                        columns={[
                            { key: 'name', label: 'Name', sortable: true },
                            { key: 'email', label: 'Email' },
                            { key: 'role', label: 'Role', sortable: true },
                            {
                                key: 'is_active',
                                label: 'Status',
                                render: (val) => <Badge variant={val ? 'default' : 'coral'}>{val ? 'Active' : 'Suspended'}</Badge>
                            },
                            {
                                key: 'actions',
                                label: 'Actions',
                                render: (_v, row) => (
                                    <div className="flex gap-2">
                                        <ActionButton type="button" size="sm" variant="outline" onClick={() => toggleUser(row.id, !row.is_active)}>
                                            {row.is_active ? 'Suspend' : 'Activate'}
                                        </ActionButton>
                                        {row.role === 'college' && !row.college_verified && (
                                            <ActionButton type="button" size="sm" variant="secondary" onClick={() => verifyCollege(row.id)}>
                                                Verify College
                                            </ActionButton>
                                        )}
                                    </div>
                                )
                            }
                        ]}
                        rows={users}
                        keyField="id"
                    />
                </Card>
            )}

            {tab === 'coding' && <AdminCodingManager />}

            {tab === 'ai' && (
                <Card className="space-y-4">
                    <h3 className="text-base font-semibold text-ink">AI Engine Usage & Token Telemetry (30 Days)</h3>
                    <pre className="rounded-xl bg-paper p-4 mono text-xs overflow-x-auto">
                        {JSON.stringify(aiUsage?.summary || { totalRequests: 0 }, null, 2)}
                    </pre>
                </Card>
            )}

            {tab === 'tickets' && (
                <div className="space-y-3">
                    {tickets.map((t) => (
                        <Card key={t.id} className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2">
                                    <h3 className="text-sm font-semibold text-ink">{t.subject}</h3>
                                    <Badge variant="amber">{t.priority}</Badge>
                                    <Badge variant={t.status === 'resolved' ? 'default' : 'slate'}>{t.status}</Badge>
                                </div>
                                <p className="text-xs text-muted mt-1">{t.user_name} ({t.user_email}) · {t.description}</p>
                            </div>
                            {t.status !== 'resolved' && (
                                <ActionButton type="button" size="sm" variant="primary" onClick={() => resolveTicket(t.id)}>
                                    Resolve Ticket
                                </ActionButton>
                            )}
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
