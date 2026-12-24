import { useCallback, useEffect, useState } from 'react';
import {
    Activity,
    AlertTriangle,
    Database,
    Download,
    Lock,
    RefreshCw,
    Search,
    Server,
    ShieldAlert,
    ShieldCheck,
    Trash2
} from 'lucide-react';
import { api } from '../../lib/api';
import { downloadWithAuth } from '../../lib/exportClient';
import { Badge, Card, Header } from '../UI';
import { Tabs } from '../DesignSystem';

const AUDIT_TABS = [
    { key: 'overview', label: 'Security Overview' },
    { key: 'logs', label: 'Audit Logs' },
    { key: 'alerts', label: 'Security Alerts' },
    { key: 'retention', label: 'Data Retention' },
    { key: 'health', label: 'System & Worker Health' }
];

const SEV_BADGE = {
    critical: 'error',
    high: 'coral',
    warning: 'amber',
    info: 'teal'
};

function fmtDate(v) {
    if (!v) return '—';
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

export default function AuditComplianceViewer() {
    const [tab, setTab] = useState('overview');
    const [summary, setSummary] = useState(null);
    const [logsData, setLogsData] = useState({ items: [], pagination: { page: 1, total: 0, totalPages: 0 } });
    const [selectedLog, setSelectedLog] = useState(null);
    const [alerts, setAlerts] = useState([]);
    const [policies, setPolicies] = useState([]);
    const [previews, setPreviews] = useState([]);
    const [retHistory, setRetHistory] = useState([]);
    const [health, setHealth] = useState(null);
    const [maintenance, setMaintenance] = useState([]);

    const [filters, setFilters] = useState({
        actor: '',
        module: '',
        action: '',
        status: '',
        severity: '',
        requestId: '',
        fromDate: '',
        toDate: '',
        page: 1
    });

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [policyDrafts, setPolicyDrafts] = useState({});
    const [execModal, setExecModal] = useState(null);
    const [execConfirmText, setExecConfirmText] = useState('');

    const flash = (msg) => {
        setNotice(msg);
        setTimeout(() => setNotice(''), 4500);
    };

    const loadSummary = useCallback(async () => {
        try {
            setLoading(true);
            setError('');
            const [sumRes, alRes] = await Promise.all([
                api('/admin/audit-logs/summary?days=30'),
                api('/admin/security-alerts')
            ]);
            setSummary(sumRes);
            setAlerts(alRes.alerts || []);
        } catch (err) {
            setError(err?.message || 'Unable to load compliance overview.');
        } finally {
            setLoading(false);
        }
    }, []);

    const loadLogs = useCallback(async () => {
        try {
            setError('');
            const qs = new URLSearchParams();
            Object.entries(filters).forEach(([k, v]) => {
                if (v !== '' && v !== null && v !== undefined) qs.set(k, String(v));
            });
            const res = await api(`/admin/audit-logs?${qs.toString()}`);
            setLogsData(res);
        } catch (err) {
            setError(err?.message || 'Unable to load audit logs.');
        }
    }, [filters]);

    const loadRetention = useCallback(async () => {
        try {
            setError('');
            const [pRes, prevRes, hRes] = await Promise.all([
                api('/admin/compliance/retention'),
                api('/admin/compliance/retention/preview'),
                api('/admin/compliance/retention/history')
            ]);
            setPolicies(pRes.policies || []);
            setPreviews(prevRes.previews || []);
            setRetHistory(hRes.history || []);
        } catch (err) {
            setError(err?.message || 'Unable to load retention policies.');
        }
    }, []);

    const loadHealth = useCallback(async () => {
        try {
            setError('');
            const [hlRes, mRes] = await Promise.all([
                api('/admin/compliance/health'),
                api('/admin/maintenance/history')
            ]);
            setHealth(hlRes);
            setMaintenance(mRes.runs || []);
        } catch (err) {
            setError(err?.message || 'Unable to load system health.');
        }
    }, []);

    useEffect(() => {
        loadSummary();
    }, [loadSummary]);

    useEffect(() => {
        if (tab === 'logs') loadLogs();
        if (tab === 'retention') loadRetention();
        if (tab === 'health') loadHealth();
    }, [tab, loadLogs, loadRetention, loadHealth]);

    const handleScanAlerts = async () => {
        try {
            setError('');
            const res = await api('/admin/security-alerts/scan', { method: 'POST' });
            flash(`Security scan complete: ${res.alertsDetected ?? 0} alert(s) detected or updated.`);
            loadSummary();
        } catch (err) {
            setError(err?.message || 'Security scan failed.');
        }
    };

    const handleAlertAction = async (alertId, action) => {
        try {
            setError('');
            await api(`/admin/security-alerts/${alertId}/${action}`, {
                method: 'PATCH',
                body: JSON.stringify({ note: `Updated via Audit & Compliance Console (${action}).` })
            });
            flash(`Security alert ${action}d.`);
            loadSummary();
        } catch (err) {
            setError(err?.message || 'Unable to update alert state.');
        }
    };

    const handleToggleLegalHold = async (log) => {
        try {
            setError('');
            await api(`/admin/audit-logs/${log.id}/legal-hold`, {
                method: 'PATCH',
                body: { legalHold: !log.legal_hold }
            });
            flash(!log.legal_hold ? 'Legal hold enabled.' : 'Legal hold released.');
            loadLogs();
            setSelectedLog((s) => (s && s.id === log.id ? { ...s, legal_hold: !log.legal_hold } : s));
        } catch (err) {
            setError(err?.message || 'Unable to update legal hold.');
        }
    };

    const handleExportCsv = async () => {
        try {
            setError('');
            const qs = new URLSearchParams();
            if (filters.module) qs.set('module', filters.module);
            if (filters.severity) qs.set('severity', filters.severity);
            if (filters.status) qs.set('status', filters.status);
            await downloadWithAuth(`/admin/audit-logs/export.csv?${qs.toString()}`, 'skillbridge-audit-summary.csv');
            flash('Audit summary exported (CSV).');
        } catch (err) {
            setError(err?.message || 'Audit export failed.');
        }
    };

    const handleSavePolicy = async (policyKey) => {
        const rawDays = policyDrafts[policyKey];
        try {
            setError('');
            await api(`/admin/compliance/retention/${policyKey}`, {
                method: 'PATCH',
                body: { retentionDays: rawDays === '' || rawDays === undefined ? null : Number(rawDays) }
            });
            flash('Retention policy updated.');
            loadRetention();
        } catch (err) {
            setError(err?.message || 'Unable to update retention policy.');
        }
    };

    const handleExecuteCleanup = async () => {
        if (!execModal) return;
        try {
            setError('');
            const res = await api('/admin/compliance/retention/execute', {
                method: 'POST',
                body: {
                    policyKey: execModal.policyKey,
                    approved: true,
                    confirmationText: execConfirmText
                }
            });
            setExecModal(null);
            setExecConfirmText('');
            flash(`Cleanup executed: ${res.run?.rows_deleted ?? 0} removed, ${res.run?.rows_protected_legal_hold ?? 0} protected by legal hold.`);
            loadRetention();
        } catch (err) {
            setError(err?.message || 'Cleanup rejected.');
        }
    };

    const t = summary?.totals || {};

    return (
        <section className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
            <Header
                eyebrow="Module 7 · Security & Governance"
                title="Audit & Compliance Log Viewer"
                description="Monitor immutable authentication, permission, data modification, export, and evidence-access events; manage security alerts, approval-controlled retention, and read-only system health."
                action={(
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={handleScanAlerts} className="inline-flex items-center gap-1.5 rounded-xl border border-amber/50 bg-amberLight px-3 py-2 text-xs font-semibold text-amber">
                            <ShieldAlert size={14} /> Run Alert Scan
                        </button>
                        <button type="button" onClick={loadSummary} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-paper">
                            <RefreshCw size={14} /> Refresh
                        </button>
                    </div>
                )}
            />

            <Tabs items={AUDIT_TABS} activeKey={tab} onChange={setTab} ariaLabel="Audit and compliance sections" />

            {error && (
                <div role="alert" className="rounded-xl border border-coral/40 bg-coralLight px-4 py-3 text-xs text-coral flex items-center justify-between gap-2">
                    <span>{error}</span>
                    <button type="button" onClick={() => setError('')} className="font-semibold underline">Dismiss</button>
                </div>
            )}

            {notice && (
                <div role="status" className="rounded-xl border border-teal/30 bg-tealLight px-4 py-3 text-xs text-tealDark">
                    {notice}
                </div>
            )}

            {tab === 'overview' && (
                <div className="space-y-6">
                    {loading ? (
                        <div className="h-32 rounded-2xl bg-paper animate-pulse border border-border" />
                    ) : (
                        <>
                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                                {[
                                    { label: 'Total Events (30d)', value: t.totalEvents ?? 0, icon: Activity, tone: 'text-teal bg-tealLight' },
                                    { label: 'Successful Logins', value: t.successfulLogins ?? 0, icon: ShieldCheck, tone: 'text-teal bg-tealLight' },
                                    { label: 'Failed Logins', value: t.failedLogins ?? 0, icon: AlertTriangle, tone: 'text-amber bg-amberLight' },
                                    { label: 'Permission Changes', value: t.permissionChanges ?? 0, icon: Lock, tone: 'text-coral bg-coralLight' },
                                    { label: 'Document Exports', value: t.documentExports ?? 0, icon: Download, tone: 'text-ink bg-paper' },
                                    { label: 'Evidence Access', value: t.evidenceAccessEvents ?? 0, icon: ShieldCheck, tone: 'text-teal bg-tealLight' },
                                    { label: 'High/Critical Events', value: t.highSeverityEvents ?? 0, icon: ShieldAlert, tone: 'text-coral bg-coralLight' },
                                    { label: 'Open Security Alerts', value: t.openSecurityAlerts ?? 0, icon: AlertTriangle, tone: 'text-amber bg-amberLight' },
                                    { label: 'Failed/DLQ Jobs', value: t.failedBackgroundJobs ?? 0, icon: Server, tone: 'text-coral bg-coralLight' },
                                    { label: 'Maintenance Runs', value: t.maintenanceRuns ?? 0, icon: Database, tone: 'text-ink bg-paper' }
                                ].map((k) => {
                                    const Icon = k.icon;
                                    return (
                                        <Card key={k.label} className="flex items-start justify-between gap-2">
                                            <div>
                                                <p className="text-[11px] text-muted">{k.label}</p>
                                                <p className="text-xl font-bold text-ink mt-0.5">{k.value}</p>
                                            </div>
                                            <span className={`p-2 rounded-lg shrink-0 ${k.tone}`}><Icon size={15} /></span>
                                        </Card>
                                    );
                                })}
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <Card>
                                    <h2 className="text-sm font-bold text-ink mb-3">Activity by Module (Last 30 Days)</h2>
                                    {(summary?.byModule || []).length === 0 ? (
                                        <p className="text-xs text-muted py-6 text-center">No audit events recorded yet.</p>
                                    ) : (
                                        <div className="space-y-2.5 text-xs">
                                            {summary.byModule.map((m) => {
                                                const pct = t.totalEvents > 0 ? Math.round((m.count / t.totalEvents) * 100) : 0;
                                                return (
                                                    <div key={m.source_module} className="space-y-1">
                                                        <div className="flex justify-between">
                                                            <span className="font-semibold text-ink capitalize">{String(m.source_module).replace('_', ' ')}</span>
                                                            <span className="text-muted">{m.count} ({pct}%)</span>
                                                        </div>
                                                        <div className="h-2 rounded-full bg-paper overflow-hidden">
                                                            <div className="h-full rounded-full bg-teal" style={{ width: `${Math.max(2, pct)}%` }} />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </Card>

                                <Card>
                                    <h2 className="text-sm font-bold text-ink mb-3">Recent Security Alerts ({alerts.length})</h2>
                                    {alerts.length === 0 ? (
                                        <p className="text-xs text-muted py-6 text-center">No threshold-based security alerts currently recorded.</p>
                                    ) : (
                                        <div className="space-y-2.5 text-xs">
                                            {alerts.slice(0, 5).map((a) => (
                                                <div key={a.id} className="rounded-xl border border-border bg-paper p-3 space-y-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-bold text-ink">{a.title}</span>
                                                        <Badge variant={SEV_BADGE[a.severity] || 'slate'}>{a.severity}</Badge>
                                                    </div>
                                                    <p className="text-muted">{a.reason}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </Card>
                            </div>
                        </>
                    )}
                </div>
            )}

            {tab === 'logs' && (
                <div className="space-y-4">
                    <Card className="grid grid-cols-1 md:grid-cols-6 gap-2.5 text-xs">
                        <div className="md:col-span-2 relative">
                            <Search size={14} className="absolute left-3 top-2.5 text-muted" />
                            <input
                                type="text"
                                aria-label="Search actor email or name"
                                placeholder="Actor email, name, or UUID..."
                                value={filters.actor}
                                onChange={(e) => setFilters((f) => ({ ...f, actor: e.target.value, page: 1 }))}
                                className="w-full rounded-xl border border-border bg-white pl-8 pr-3 py-2"
                            />
                        </div>
                        <select aria-label="Filter by module" value={filters.module} onChange={(e) => setFilters((f) => ({ ...f, module: e.target.value, page: 1 }))} className="rounded-xl border border-border bg-white px-2.5 py-2">
                            <option value="">All Modules</option>
                            {['auth', 'iam', 'placement', 'mock_interview', 'evidence', 'faculty', 'cohort_readiness', 'connectors', 'compliance', 'core'].map((m) => (
                                <option key={m} value={m}>{m}</option>
                            ))}
                        </select>
                        <select aria-label="Filter by severity" value={filters.severity} onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value, page: 1 }))} className="rounded-xl border border-border bg-white px-2.5 py-2">
                            <option value="">All Severities</option>
                            <option value="info">Info</option>
                            <option value="warning">Warning</option>
                            <option value="high">High</option>
                            <option value="critical">Critical</option>
                        </select>
                        <select aria-label="Filter by status" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))} className="rounded-xl border border-border bg-white px-2.5 py-2">
                            <option value="">All Outcomes</option>
                            <option value="success">Success</option>
                            <option value="failure">Failure</option>
                            <option value="denied">Denied</option>
                        </select>
                        <button type="button" onClick={handleExportCsv} className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal px-3 py-2 font-semibold text-white hover:bg-tealDark">
                            <Download size={14} /> Export CSV
                        </button>
                    </Card>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                        <Card className="lg:col-span-2 overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead>
                                    <tr className="border-b border-border text-muted uppercase tracking-wider">
                                        <th className="py-2 pr-3">Time</th>
                                        <th className="py-2 pr-3">Event</th>
                                        <th className="py-2 pr-3">Module</th>
                                        <th className="py-2 pr-3">Actor</th>
                                        <th className="py-2 pr-3">Status</th>
                                        <th className="py-2">Severity</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                    {(logsData.items || []).length === 0 ? (
                                        <tr><td colSpan={6} className="py-8 text-center text-muted">No matching audit entries found.</td></tr>
                                    ) : logsData.items.map((row) => (
                                        <tr key={row.id} onClick={() => setSelectedLog(row)} className="hover:bg-paper cursor-pointer">
                                            <td className="py-2.5 pr-3 whitespace-nowrap text-muted">{fmtDate(row.created_at)}</td>
                                            <td className="py-2.5 pr-3 font-mono font-semibold text-ink">{row.action}</td>
                                            <td className="py-2.5 pr-3">{row.source_module}</td>
                                            <td className="py-2.5 pr-3">{row.user_email || row.user_role || 'system'}</td>
                                            <td className="py-2.5 pr-3"><Badge variant={row.status === 'success' ? 'success' : 'coral'}>{row.status}</Badge></td>
                                            <td className="py-2.5"><Badge variant={SEV_BADGE[row.severity] || 'slate'}>{row.severity}</Badge></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>

                            {(logsData.pagination?.totalPages || 0) > 1 && (
                                <div className="flex items-center justify-end gap-2 pt-3 text-xs">
                                    <button type="button" disabled={filters.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))} className="rounded-lg border border-border px-2.5 py-1 disabled:opacity-40">Prev</button>
                                    <span className="text-muted">Page {logsData.pagination.page} / {logsData.pagination.totalPages}</span>
                                    <button type="button" disabled={filters.page >= logsData.pagination.totalPages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))} className="rounded-lg border border-border px-2.5 py-1 disabled:opacity-40">Next</button>
                                </div>
                            )}
                        </Card>

                        <Card className="space-y-3 text-xs">
                            <h3 className="text-sm font-bold text-ink">Event Detail Inspector</h3>
                            {!selectedLog ? (
                                <p className="text-muted">Click any audit event row to inspect its sanitized metadata and request correlation ID.</p>
                            ) : (
                                <>
                                    <div className="space-y-1">
                                        <p><strong>ID:</strong> <code className="font-mono">{selectedLog.id}</code></p>
                                        <p><strong>Action:</strong> {selectedLog.action} ({selectedLog.entity_type})</p>
                                        <p><strong>Request ID:</strong> <code className="font-mono">{selectedLog.request_id || '—'}</code></p>
                                        <p><strong>IP:</strong> {selectedLog.ip_address || '—'}</p>
                                        <p><strong>Legal Hold:</strong> <Badge variant={selectedLog.legal_hold ? 'coral' : 'slate'}>{selectedLog.legal_hold ? 'Protected' : 'Standard'}</Badge></p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleToggleLegalHold(selectedLog)}
                                        className="rounded-lg border border-amber/40 bg-amberLight px-3 py-1.5 font-semibold text-amber"
                                    >
                                        {selectedLog.legal_hold ? 'Release Legal Hold' : 'Set Legal Hold'}
                                    </button>
                                    <pre className="rounded-lg bg-paper border border-border p-2.5 text-[11px] overflow-x-auto">{JSON.stringify(selectedLog.details || {}, null, 2)}</pre>
                                </>
                            )}
                        </Card>
                    </div>
                </div>
            )}

            {tab === 'alerts' && (
                <Card className="space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-ink">Security Alerts ({alerts.length})</h2>
                        <button type="button" onClick={handleScanAlerts} className="rounded-lg bg-teal px-3 py-1.5 text-xs font-semibold text-white hover:bg-tealDark">Scan Now</button>
                    </div>
                    {alerts.length === 0 ? (
                        <p className="text-xs text-muted py-6 text-center">No security alerts triggered by configured thresholds.</p>
                    ) : alerts.map((a) => (
                        <div key={a.id} className="rounded-xl border border-border bg-paper p-3.5 text-xs space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-ink text-sm">{a.title}</span>
                                <div className="flex gap-1.5">
                                    <Badge variant={SEV_BADGE[a.severity] || 'slate'}>{a.severity}</Badge>
                                    <Badge variant={a.status === 'resolved' ? 'success' : 'amber'}>{a.status}</Badge>
                                </div>
                            </div>
                            <p className="text-ink">{a.reason}</p>
                            <p className="text-muted">Module: {a.source_module} · Supporting events: {a.event_count} · Detected: {fmtDate(a.created_at)}</p>
                            <div className="flex gap-2">
                                {['open', 'reopened'].includes(a.status) && (
                                    <button type="button" onClick={() => handleAlertAction(a.id, 'acknowledge')} className="rounded-lg border border-teal/40 bg-tealLight px-2.5 py-1 font-semibold text-tealDark">Acknowledge</button>
                                )}
                                {a.status !== 'resolved' ? (
                                    <button type="button" onClick={() => handleAlertAction(a.id, 'resolve')} className="rounded-lg bg-teal px-2.5 py-1 font-semibold text-white">Resolve</button>
                                ) : (
                                    <button type="button" onClick={() => handleAlertAction(a.id, 'reopen')} className="rounded-lg border border-amber/40 bg-amberLight px-2.5 py-1 font-semibold text-amber">Reopen</button>
                                )}
                            </div>
                        </div>
                    ))}
                </Card>
            )}

            {tab === 'retention' && (
                <div className="space-y-5">
                    {execModal && (
                        <Card className="border-coral/50 bg-coralLight space-y-3 text-xs">
                            <p className="font-bold text-coral flex items-center gap-1.5"><Trash2 size={14} /> Confirm Approved Retention Cleanup: {execModal.policyName}</p>
                            <p className="text-ink">Eligible records: <strong>{execModal.eligibleCount}</strong> · Protected by legal hold: <strong>{execModal.protectedLegalHoldCount}</strong>. Type <code>APPROVE_CLEANUP</code> to authorize.</p>
                            <div className="flex flex-wrap gap-2">
                                <input type="text" aria-label="Approval confirmation text" placeholder="APPROVE_CLEANUP" value={execConfirmText} onChange={(e) => setExecConfirmText(e.target.value)} className="rounded-lg border border-border bg-white px-3 py-1.5" />
                                <button type="button" onClick={handleExecuteCleanup} className="rounded-lg bg-coral px-3 py-1.5 font-semibold text-white">Execute Cleanup</button>
                                <button type="button" onClick={() => { setExecModal(null); setExecConfirmText(''); }} className="rounded-lg border border-border bg-white px-3 py-1.5">Cancel</button>
                            </div>
                        </Card>
                    )}

                    <Card className="space-y-3">
                        <h2 className="text-sm font-bold text-ink">Retention Policies (Unconfigured Until Explicitly Set)</h2>
                        <p className="text-xs text-muted">Audit logs are never deleted automatically. Legal retention periods are never invented by the platform.</p>
                        <div className="space-y-3 text-xs">
                            {policies.map((pol) => {
                                const prev = previews.find((p) => p.policyKey === pol.policy_key);
                                return (
                                    <div key={pol.id} className="rounded-xl border border-border bg-paper p-3.5 space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <p className="font-bold text-ink">{pol.policy_name}</p>
                                                <p className="text-muted">{pol.description}</p>
                                            </div>
                                            <Badge variant={pol.is_configured ? 'teal' : 'amber'}>{pol.is_configured ? `${pol.retention_days} days` : 'Not configured'}</Badge>
                                        </div>
                                        {prev && (
                                            <p className="text-muted">Dry-run preview: <strong>{prev.eligibleCount}</strong> eligible · <strong>{prev.protectedLegalHoldCount}</strong> legal-hold protected · <strong>{prev.retainedCount}</strong> retained</p>
                                        )}
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input
                                                type="number"
                                                min="30"
                                                max="3650"
                                                placeholder="Days (30-3650)"
                                                value={policyDrafts[pol.policy_key] ?? (pol.retention_days ?? '')}
                                                onChange={(e) => setPolicyDrafts((m) => ({ ...m, [pol.policy_key]: e.target.value }))}
                                                className="w-36 rounded-lg border border-border bg-white px-2.5 py-1"
                                            />
                                            <button type="button" onClick={() => handleSavePolicy(pol.policy_key)} className="rounded-lg border border-teal/40 bg-tealLight px-2.5 py-1 font-semibold text-tealDark">Save Policy</button>
                                            {pol.is_configured && prev && (
                                                <button type="button" onClick={() => setExecModal(prev)} className="rounded-lg border border-coral/40 bg-coralLight px-2.5 py-1 font-semibold text-coral">Run Approved Cleanup</button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </Card>

                    <Card className="space-y-2 text-xs">
                        <h3 className="text-sm font-bold text-ink">Retention Execution History ({retHistory.length})</h3>
                        {retHistory.length === 0 ? <p className="text-muted">No approved cleanup executions recorded yet.</p> : retHistory.map((r) => (
                            <div key={r.id} className="rounded-lg border border-border bg-paper p-2.5 flex justify-between gap-2">
                                <span>{r.policy_key} — deleted {r.rows_deleted}, protected {r.rows_protected_legal_hold} · by {r.approved_by_email || 'admin'}</span>
                                <span className="text-muted">{fmtDate(r.created_at)}</span>
                            </div>
                        ))}
                    </Card>
                </div>
            )}

            {tab === 'health' && (
                <div className="space-y-5 text-xs">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                        <Card>
                            <p className="text-muted">PostgreSQL</p>
                            <p className="text-base font-bold text-ink mt-1">{health?.postgres?.ok ? 'Healthy' : 'Unavailable'}</p>
                            <p className="text-muted">{health?.postgres?.latencyMs ?? '—'} ms · Pool {health?.postgres?.pool?.totalCount ?? 0}/{health?.postgres?.pool?.maxConnections ?? 0}</p>
                        </Card>
                        <Card>
                            <p className="text-muted">Redis</p>
                            <p className="text-base font-bold text-ink mt-1">{health?.redis?.ok ? 'Healthy' : 'Unavailable'}</p>
                            <p className="text-muted">{health?.redis?.latencyMs ?? '—'} ms</p>
                        </Card>
                        <Card>
                            <p className="text-muted">Schema Migrations</p>
                            <p className="text-base font-bold text-ink mt-1">{health?.migrations?.count ?? 0} applied</p>
                            <p className="text-muted truncate">{health?.migrations?.latest || '—'}</p>
                        </Card>
                        <Card>
                            <p className="text-muted">Registered Workers</p>
                            <p className="text-base font-bold text-ink mt-1">{health?.workers?.workers?.length ?? 0}</p>
                            <p className="text-muted">Read-only monitoring</p>
                        </Card>
                    </div>

                    <Card className="space-y-2">
                        <h3 className="text-sm font-bold text-ink">Queue Projection Breakdown</h3>
                        {(health?.queues?.projectionBreakdown || []).length === 0 ? (
                            <p className="text-muted">No background job rows recorded.</p>
                        ) : (
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                                {health.queues.projectionBreakdown.map((q, i) => (
                                    <div key={i} className="rounded-lg border border-border bg-paper p-2.5">
                                        <p className="font-semibold text-ink">{q.queue_name || 'default'}</p>
                                        <p className="text-muted">{q.status}: <strong>{q.count}</strong></p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>

                    <Card className="space-y-2">
                        <h3 className="text-sm font-bold text-ink">Database Maintenance History ({maintenance.length})</h3>
                        <p className="text-muted">Read-only view. VACUUM FULL, REINDEX, and destructive DDL are never triggered from the dashboard.</p>
                        {maintenance.length === 0 ? (
                            <p className="text-muted">No maintenance runs logged yet.</p>
                        ) : maintenance.map((m) => (
                            <div key={m.id} className="rounded-lg border border-border bg-paper p-2.5 flex justify-between gap-2">
                                <span><strong>{m.task_name}</strong> ({m.status}) · {m.rows_affected ?? 0} row(s)</span>
                                <span className="text-muted">{fmtDate(m.ran_at)}</span>
                            </div>
                        ))}
                    </Card>
                </div>
            )}
        </section>
    );
}
