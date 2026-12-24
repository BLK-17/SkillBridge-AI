import { useCallback, useEffect, useState } from 'react';
import {
    Activity,
    Calendar,
    Download,
    FileSpreadsheet,
    FileText,
    KeyRound,
    PauseCircle,
    PlayCircle,
    RefreshCw,
    RotateCcw,
    Send,
    ShieldCheck,
    Trash2,
    Webhook
} from 'lucide-react';
import { api } from '../../lib/api';
import { downloadWithAuth } from '../../lib/exportClient';
import { Badge, Card, Header } from '../UI';
import { Tabs } from '../DesignSystem';

const CONNECTOR_TABS = [
    { key: 'webhooks', label: 'Webhooks' },
    { key: 'deliveries', label: 'Delivery Monitor' },
    { key: 'exports', label: 'Placement & NAAC/NBA Exports' },
    { key: 'calendar', label: 'iCal Calendar Feeds' }
];

const ALL_EVENTS = [
    { key: 'drive.created', label: 'Drive Created' },
    { key: 'candidate.shortlisted', label: 'Candidate Shortlisted' },
    { key: 'offer.accepted', label: 'Offer Accepted' },
    { key: 'drift.alert_raised', label: 'Drift Alert Raised' }
];

function fmtDate(v) {
    if (!v) return '—';
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

export default function WebhooksIntegrationsPanel() {
    const [tab, setTab] = useState('webhooks');
    const [endpoints, setEndpoints] = useState([]);
    const [deliveries, setDeliveries] = useState([]);
    const [deliveryStats, setDeliveryStats] = useState({});
    const [feeds, setFeeds] = useState([]);
    const [naacPreview, setNaacPreview] = useState(null);
    const [academicYear, setAcademicYear] = useState('');

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [oneTimeSecret, setOneTimeSecret] = useState(null);
    const [oneTimeFeedUrl, setOneTimeFeedUrl] = useState(null);
    const [expandedPayloadId, setExpandedPayloadId] = useState(null);

    const [epForm, setEpForm] = useState({
        name: '',
        url: '',
        events: ALL_EVENTS.map((e) => e.key),
        maxRetries: '5',
        timeoutMs: '10000'
    });
    const [feedForm, setFeedForm] = useState({ label: 'Placement Drives Calendar', expiryDays: '180' });
    const [delFilter, setDelFilter] = useState({ status: '', eventType: '' });

    const flash = (msg) => {
        setNotice(msg);
        setTimeout(() => setNotice(''), 4500);
    };

    const loadAll = useCallback(async () => {
        try {
            setLoading(true);
            setError('');
            const qs = new URLSearchParams();
            if (delFilter.status) qs.set('status', delFilter.status);
            if (delFilter.eventType) qs.set('eventType', delFilter.eventType);

            const [epRes, delRes, feedRes] = await Promise.all([
                api('/webhooks'),
                api(`/webhooks/deliveries?${qs.toString()}`),
                api('/calendar/feeds')
            ]);
            setEndpoints(epRes.endpoints || []);
            setDeliveries(delRes.deliveries || []);
            setDeliveryStats(delRes.stats || {});
            setFeeds(feedRes.feeds || []);
        } catch (err) {
            setError(err?.message || 'Unable to load integration connectors.');
        } finally {
            setLoading(false);
        }
    }, [delFilter.status, delFilter.eventType]);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const toggleEventSelection = (key) => {
        setEpForm((f) => ({
            ...f,
            events: f.events.includes(key) ? f.events.filter((e) => e !== key) : [...f.events, key]
        }));
    };

    const handleCreateEndpoint = async (e) => {
        e.preventDefault();
        try {
            setError('');
            const res = await api('/webhooks', {
                method: 'POST',
                body: JSON.stringify({
                    name: epForm.name,
                    url: epForm.url,
                    events: epForm.events,
                    maxRetries: Number(epForm.maxRetries) || 5,
                    timeoutMs: Number(epForm.timeoutMs) || 10000
                })
            });
            setOneTimeSecret({ label: res.endpoint.name, secret: res.signingSecret });
            setEpForm({ name: '', url: '', events: ALL_EVENTS.map((ev) => ev.key), maxRetries: '5', timeoutMs: '10000' });
            flash('Webhook endpoint registered.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Failed to register webhook endpoint.');
        }
    };

    const handleToggleActive = async (ep) => {
        try {
            setError('');
            await api(`/webhooks/${ep.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ isActive: !ep.is_active })
            });
            flash(ep.is_active ? 'Endpoint paused.' : 'Endpoint resumed.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to update endpoint status.');
        }
    };

    const handleRotateSecret = async (ep) => {
        try {
            setError('');
            const res = await api(`/webhooks/${ep.id}/rotate-secret`, { method: 'POST' });
            setOneTimeSecret({ label: `${ep.name} (Rotated)`, secret: res.signingSecret });
            flash('Signing secret rotated.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to rotate signing secret.');
        }
    };

    const handleTestPing = async (ep) => {
        try {
            setError('');
            const res = await api(`/webhooks/${ep.id}/test`, { method: 'POST' });
            flash(res.delivered
                ? `Test delivery succeeded (HTTP ${res.delivery?.http_status}).`
                : `Test delivery did not succeed: ${res.delivery?.error_message || 'See delivery monitor.'}`);
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to send test ping.');
        }
    };

    const handleDeleteEndpoint = async (id) => {
        try {
            setError('');
            await api(`/webhooks/${id}`, { method: 'DELETE' });
            flash('Webhook endpoint removed.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to delete endpoint.');
        }
    };

    const handleRetryDelivery = async (deliveryId) => {
        try {
            setError('');
            const res = await api(`/webhooks/deliveries/${deliveryId}/retry`, { method: 'POST' });
            flash(res.delivered ? 'Delivery retried and succeeded.' : `Retry result: ${res.delivery?.status}`);
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to retry delivery.');
        }
    };

    const handleCreateFeed = async (e) => {
        e.preventDefault();
        try {
            setError('');
            const res = await api('/calendar/feeds', {
                method: 'POST',
                body: JSON.stringify({
                    label: feedForm.label,
                    expiryDays: Number(feedForm.expiryDays) || 180
                })
            });
            setOneTimeFeedUrl({ label: res.feed.label, url: res.subscriptionUrl });
            flash('Calendar subscription feed created.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to create calendar feed.');
        }
    };

    const handleRotateFeed = async (feedId) => {
        try {
            setError('');
            const res = await api(`/calendar/feeds/${feedId}/rotate`, { method: 'POST' });
            setOneTimeFeedUrl({ label: `${res.feed.label} (Rotated)`, url: res.subscriptionUrl });
            flash('Calendar token rotated.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to rotate calendar token.');
        }
    };

    const handleRevokeFeed = async (feedId) => {
        try {
            setError('');
            await api(`/calendar/feeds/${feedId}`, { method: 'DELETE' });
            flash('Calendar feed revoked.');
            loadAll();
        } catch (err) {
            setError(err?.message || 'Unable to revoke calendar feed.');
        }
    };

    const handlePreviewNaac = async () => {
        try {
            setError('');
            const qs = academicYear ? `?academicYear=${encodeURIComponent(academicYear)}` : '';
            const res = await api(`/reports/college/naac-nba${qs}`);
            setNaacPreview(res);
        } catch (err) {
            setError(err?.message || 'Unable to load NAAC/NBA preview.');
        }
    };

    const handleExportDownload = async (endpointPath, filename) => {
        try {
            setError('');
            const qs = academicYear ? `?academicYear=${encodeURIComponent(academicYear)}` : '';
            await downloadWithAuth(`${endpointPath}${qs}`, filename);
            flash(`Downloaded ${filename}`);
        } catch (err) {
            setError(err?.message || 'Export failed.');
        }
    };

    return (
        <section className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
            <Header
                eyebrow="Module 6 · Enterprise Integrations"
                title="Webhooks, Exports & Calendar Connectors"
                description="Register HMAC-SHA256 signed outbound webhooks with SSRF protection, export verified placement & NAAC/NBA reports, and manage scoped RFC 5545 iCalendar subscriptions."
                action={(
                    <button
                        type="button"
                        onClick={loadAll}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-paper"
                    >
                        <RefreshCw size={14} /> Refresh
                    </button>
                )}
            />

            <Tabs items={CONNECTOR_TABS} activeKey={tab} onChange={setTab} ariaLabel="Integration connector sections" />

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

            {oneTimeSecret && (
                <Card className="border-amber/60 bg-amberLight/50 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                        <p className="font-bold text-ink flex items-center gap-1.5">
                            <KeyRound size={15} className="text-amber" /> One-Time Signing Secret — {oneTimeSecret.label}
                        </p>
                        <button type="button" onClick={() => setOneTimeSecret(null)} className="underline text-muted">Hide</button>
                    </div>
                    <p className="text-muted">Copy this secret now. For security, it is encrypted with AES-256-GCM and will never be shown again.</p>
                    <code className="block rounded-lg bg-white border border-border p-2 font-mono text-ink break-all">{oneTimeSecret.secret}</code>
                </Card>
            )}

            {oneTimeFeedUrl && (
                <Card className="border-teal/40 bg-tealLight/30 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                        <p className="font-bold text-ink flex items-center gap-1.5">
                            <Calendar size={15} className="text-teal" /> One-Time Calendar Subscription URL — {oneTimeFeedUrl.label}
                        </p>
                        <button type="button" onClick={() => setOneTimeFeedUrl(null)} className="underline text-muted">Hide</button>
                    </div>
                    <p className="text-muted">Only the SHA-256 hash of this feed token is persisted. Save this URL in your calendar app now.</p>
                    <code className="block rounded-lg bg-white border border-border p-2 font-mono text-ink break-all">{oneTimeFeedUrl.url}</code>
                </Card>
            )}

            {loading ? (
                <div className="h-44 rounded-2xl bg-paper animate-pulse border border-border" />
            ) : tab === 'webhooks' ? (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <Card>
                        <h2 className="text-sm font-bold text-ink flex items-center gap-2 mb-3">
                            <Webhook size={16} className="text-teal" /> Register Webhook Endpoint
                        </h2>
                        <form onSubmit={handleCreateEndpoint} className="space-y-3 text-xs">
                            <input
                                required
                                type="text"
                                placeholder="Integration name (e.g. Campus ERP Sync)"
                                value={epForm.name}
                                onChange={(e) => setEpForm((f) => ({ ...f, name: e.target.value }))}
                                className="w-full rounded-xl border border-border px-3 py-2"
                            />
                            <input
                                required
                                type="url"
                                placeholder="https://erp.example.edu/webhooks/skillbridge"
                                value={epForm.url}
                                onChange={(e) => setEpForm((f) => ({ ...f, url: e.target.value }))}
                                className="w-full rounded-xl border border-border px-3 py-2"
                            />
                            <div className="space-y-1.5">
                                <span className="text-muted font-semibold block">Subscribed Events</span>
                                {ALL_EVENTS.map((ev) => (
                                    <label key={ev.key} className="flex items-center gap-2">
                                        <input
                                            type="checkbox"
                                            checked={epForm.events.includes(ev.key)}
                                            onChange={() => toggleEventSelection(ev.key)}
                                        />
                                        <span>{ev.label} (<code className="text-[10px]">{ev.key}</code>)</span>
                                    </label>
                                ))}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <label className="block">
                                    <span className="text-muted block mb-1">Max Retries</span>
                                    <input type="number" min="1" max="10" value={epForm.maxRetries} onChange={(e) => setEpForm((f) => ({ ...f, maxRetries: e.target.value }))} className="w-full rounded-xl border border-border px-2.5 py-1.5" />
                                </label>
                                <label className="block">
                                    <span className="text-muted block mb-1">Timeout (ms)</span>
                                    <input type="number" min="1000" max="30000" step="500" value={epForm.timeoutMs} onChange={(e) => setEpForm((f) => ({ ...f, timeoutMs: e.target.value }))} className="w-full rounded-xl border border-border px-2.5 py-1.5" />
                                </label>
                            </div>
                            <p className="text-[11px] text-muted flex items-start gap-1.5">
                                <ShieldCheck size={14} className="text-teal shrink-0 mt-0.5" />
                                HTTPS required in production. Loopback, private IPs, metadata endpoints, and redirects are blocked.
                            </p>
                            <button type="submit" className="w-full rounded-xl bg-teal py-2.5 font-semibold text-white hover:bg-tealDark">
                                Create Endpoint
                            </button>
                        </form>
                    </Card>

                    <Card className="lg:col-span-2 space-y-3">
                        <h2 className="text-sm font-bold text-ink">Registered Endpoints ({endpoints.length})</h2>
                        {endpoints.length === 0 ? (
                            <p className="text-xs text-muted py-8 text-center">No webhook endpoints registered yet.</p>
                        ) : endpoints.map((ep) => (
                            <div key={ep.id} className="rounded-xl border border-border bg-paper p-4 text-xs space-y-2">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <p className="font-bold text-ink text-sm">{ep.name}</p>
                                        <p className="text-muted font-mono break-all">{ep.url}</p>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        <Badge variant={ep.is_active ? 'success' : 'amber'}>{ep.is_active ? 'active' : 'paused'}</Badge>
                                        <Badge variant={ep.last_status === 'success' ? 'teal' : ep.last_status === 'failed' ? 'error' : 'slate'}>{ep.last_status}</Badge>
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                    {(ep.events || []).map((ev) => <Badge key={ev} variant="slate">{ev}</Badge>)}
                                </div>
                                <p className="text-muted">
                                    Secret prefix: <code className="font-mono">{ep.secret_prefix || '—'}…</code> · Delivered: <strong>{ep.delivered_count ?? 0}</strong> · Failed: <strong>{ep.failed_count ?? 0}</strong> · Last sent: {fmtDate(ep.last_triggered_at)}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                    <button type="button" onClick={() => handleTestPing(ep)} className="inline-flex items-center gap-1 rounded-lg bg-teal px-2.5 py-1 font-semibold text-white hover:bg-tealDark"><Send size={12} /> Test Ping</button>
                                    <button type="button" onClick={() => handleToggleActive(ep)} className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-2.5 py-1 font-semibold text-ink">
                                        {ep.is_active ? <><PauseCircle size={12} /> Pause</> : <><PlayCircle size={12} /> Resume</>}
                                    </button>
                                    <button type="button" onClick={() => handleRotateSecret(ep)} className="inline-flex items-center gap-1 rounded-lg border border-amber/40 bg-amberLight px-2.5 py-1 font-semibold text-amber"><KeyRound size={12} /> Rotate Secret</button>
                                    <button type="button" onClick={() => handleDeleteEndpoint(ep.id)} className="inline-flex items-center gap-1 rounded-lg border border-coral/40 bg-coralLight px-2.5 py-1 font-semibold text-coral"><Trash2 size={12} /> Delete</button>
                                </div>
                            </div>
                        ))}
                    </Card>
                </div>
            ) : tab === 'deliveries' ? (
                <div className="space-y-5">
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
                        {[
                            { label: 'Total Events', value: deliveryStats.totalEvents ?? 0 },
                            { label: 'Delivered', value: deliveryStats.delivered ?? 0 },
                            { label: 'Pending', value: deliveryStats.pending ?? 0 },
                            { label: 'Retrying', value: deliveryStats.retrying ?? 0 },
                            { label: 'Dead Letter', value: deliveryStats.deadLetter ?? 0 },
                            { label: 'Success Rate', value: deliveryStats.successRatePct != null ? `${deliveryStats.successRatePct}%` : '—' }
                        ].map((k) => (
                            <Card key={k.label}>
                                <p className="text-[11px] text-muted">{k.label}</p>
                                <p className="text-lg font-bold text-ink mt-0.5">{k.value}</p>
                            </Card>
                        ))}
                    </div>

                    <Card className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <h2 className="text-sm font-bold text-ink flex items-center gap-2"><Activity size={16} className="text-teal" /> Delivery Attempts ({deliveries.length})</h2>
                            <div className="flex flex-wrap gap-2">
                                <select aria-label="Filter by event type" value={delFilter.eventType} onChange={(e) => setDelFilter((f) => ({ ...f, eventType: e.target.value }))} className="rounded-lg border border-border bg-white px-2.5 py-1.5">
                                    <option value="">All Events</option>
                                    {ALL_EVENTS.map((ev) => <option key={ev.key} value={ev.key}>{ev.key}</option>)}
                                    <option value="webhook.test">webhook.test</option>
                                </select>
                                <select aria-label="Filter by delivery status" value={delFilter.status} onChange={(e) => setDelFilter((f) => ({ ...f, status: e.target.value }))} className="rounded-lg border border-border bg-white px-2.5 py-1.5">
                                    <option value="">All Statuses</option>
                                    <option value="delivered">Delivered</option>
                                    <option value="retrying">Retrying</option>
                                    <option value="pending">Pending</option>
                                    <option value="failed">Failed</option>
                                    <option value="dead_letter">Dead Letter</option>
                                </select>
                            </div>
                        </div>

                        {deliveries.length === 0 ? (
                            <p className="text-xs text-muted py-6 text-center">No delivery attempts recorded yet.</p>
                        ) : deliveries.map((d) => (
                            <div key={d.id} className="rounded-xl border border-border bg-paper p-3 text-xs space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <span className="font-bold text-ink">{d.event_type}</span>
                                        <span className="text-muted"> → {d.endpoint_name} · Event ID: <code className="font-mono">{d.event_id || '—'}</code></span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        {d.http_status != null && <Badge variant="slate">HTTP {d.http_status}</Badge>}
                                        <Badge variant={d.status === 'delivered' ? 'success' : d.status === 'dead_letter' || d.status === 'failed' ? 'error' : 'amber'}>{d.status}</Badge>
                                    </div>
                                </div>
                                <p className="text-muted">
                                    Attempt {d.attempt_count} · {fmtDate(d.created_at)}{d.duration_ms != null ? ` · ${d.duration_ms} ms` : ''}{d.error_message ? ` · Error: ${d.error_message}` : ''}
                                </p>
                                <div className="flex items-center gap-3">
                                    <button type="button" onClick={() => setExpandedPayloadId(expandedPayloadId === d.id ? null : d.id)} className="text-teal font-semibold hover:underline">
                                        {expandedPayloadId === d.id ? 'Hide Payload' : 'Inspect Payload'}
                                    </button>
                                    {['failed', 'dead_letter', 'retrying', 'pending'].includes(d.status) && (
                                        <button type="button" onClick={() => handleRetryDelivery(d.id)} className="inline-flex items-center gap-1 text-amber font-semibold hover:underline">
                                            <RotateCcw size={12} /> Manual Retry
                                        </button>
                                    )}
                                </div>
                                {expandedPayloadId === d.id && (
                                    <pre className="rounded-lg bg-white border border-border p-2.5 text-[11px] overflow-x-auto">{JSON.stringify(d.payload || {}, null, 2)}</pre>
                                )}
                            </div>
                        ))}
                    </Card>
                </div>
            ) : tab === 'exports' ? (
                <div className="space-y-5">
                    <Card className="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2">
                            <label htmlFor="export-academic-year" className="font-semibold text-ink">Cohort / Academic Year Filter</label>
                            <input
                                id="export-academic-year"
                                type="number"
                                placeholder="All years (e.g. 2026)"
                                value={academicYear}
                                onChange={(e) => setAcademicYear(e.target.value)}
                                className="rounded-xl border border-border px-3 py-1.5 w-44"
                            />
                        </div>
                        <button type="button" onClick={handlePreviewNaac} className="rounded-xl border border-teal/40 bg-tealLight px-3.5 py-2 font-semibold text-tealDark">
                            Preview NAAC/NBA Summary
                        </button>
                    </Card>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <Card className="space-y-3 text-xs">
                            <h2 className="text-base font-bold text-ink">Placement Outcomes Export</h2>
                            <p className="text-muted">Drives, applications, shortlisting, interview pipeline, offers, PPOs, company & department statistics. CSV exports include formula-injection neutralization.</p>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={() => handleExportDownload('/reports/college/placements.pdf', 'skillbridge-placements.pdf')} className="inline-flex items-center gap-1.5 rounded-xl bg-teal px-3.5 py-2 font-semibold text-white hover:bg-tealDark"><FileText size={14} /> Download PDF</button>
                                <button type="button" onClick={() => handleExportDownload('/reports/college/placements.csv', 'skillbridge-placements.csv')} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 py-2 font-semibold text-ink hover:bg-paper"><FileSpreadsheet size={14} /> Download CSV</button>
                            </div>
                        </Card>

                        <Card className="space-y-3 text-xs">
                            <h2 className="text-base font-bold text-ink">NAAC / NBA Accreditation Summary</h2>
                            <p className="text-muted">Eligible vs placed totals, department summaries, CTC distributions, year comparisons, and calculation methodology. Supporting data only — verify with institutional templates.</p>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={() => handleExportDownload('/reports/college/naac-nba.pdf', 'skillbridge-naac-nba.pdf')} className="inline-flex items-center gap-1.5 rounded-xl bg-teal px-3.5 py-2 font-semibold text-white hover:bg-tealDark"><Download size={14} /> Download PDF</button>
                                <button type="button" onClick={() => handleExportDownload('/reports/college/naac-nba.csv', 'skillbridge-naac-nba.csv')} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 py-2 font-semibold text-ink hover:bg-paper"><FileSpreadsheet size={14} /> Download CSV</button>
                            </div>
                        </Card>
                    </div>

                    {naacPreview && (
                        <Card className="text-xs space-y-3">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-bold text-ink">{naacPreview.title}</h3>
                                <Badge variant="teal">Rate: {naacPreview.placementRatePct != null ? `${naacPreview.placementRatePct}%` : 'Insufficient data'}</Badge>
                            </div>
                            <p className="text-amber bg-amberLight rounded-lg px-3 py-2 font-medium">{naacPreview.disclaimer}</p>
                            <p className="text-muted">Source Period: {naacPreview.sourcePeriod} · Drives: {naacPreview.totals?.totalDrives ?? 0} · Offers Accepted: {naacPreview.totals?.offersAccepted ?? 0}</p>
                        </Card>
                    )}
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <Card>
                        <h2 className="text-sm font-bold text-ink flex items-center gap-2 mb-3"><Calendar size={16} className="text-teal" /> Create iCal Feed</h2>
                        <form onSubmit={handleCreateFeed} className="space-y-3 text-xs">
                            <input required type="text" placeholder="Feed label" value={feedForm.label} onChange={(e) => setFeedForm((f) => ({ ...f, label: e.target.value }))} className="w-full rounded-xl border border-border px-3 py-2" />
                            <label className="block">
                                <span className="text-muted block mb-1">Expiry (days, max 365)</span>
                                <input type="number" min="1" max="365" value={feedForm.expiryDays} onChange={(e) => setFeedForm((f) => ({ ...f, expiryDays: e.target.value }))} className="w-full rounded-xl border border-border px-3 py-2" />
                            </label>
                            <button type="submit" className="w-full rounded-xl bg-teal py-2.5 font-semibold text-white hover:bg-tealDark">Generate Subscription Feed</button>
                        </form>
                    </Card>

                    <Card className="lg:col-span-2 space-y-3">
                        <h2 className="text-sm font-bold text-ink">Active &amp; Historical Calendar Feeds ({feeds.length})</h2>
                        {feeds.length === 0 ? (
                            <p className="text-xs text-muted py-6 text-center">No iCalendar feed tokens created yet.</p>
                        ) : feeds.map((fd) => (
                            <div key={fd.id} className="rounded-xl border border-border bg-paper p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <p className="font-bold text-ink">{fd.label} <span className="font-normal text-muted">({fd.scope})</span></p>
                                    <p className="text-muted">Prefix: <code className="font-mono">{fd.token_prefix || '—'}…</code> · Pulls: {fd.access_count ?? 0} · Expires: {fmtDate(fd.expires_at)}</p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Badge variant={fd.revoked_at ? 'error' : 'success'}>{fd.revoked_at ? 'revoked' : 'active'}</Badge>
                                    {!fd.revoked_at && (
                                        <>
                                            <button type="button" onClick={() => handleRotateFeed(fd.id)} className="rounded-lg border border-amber/40 bg-amberLight px-2.5 py-1 font-semibold text-amber">Rotate</button>
                                            <button type="button" onClick={() => handleRevokeFeed(fd.id)} className="rounded-lg border border-coral/40 bg-coralLight px-2.5 py-1 font-semibold text-coral">Revoke</button>
                                        </>
                                    )}
                                </div>
                            </div>
                        ))}
                    </Card>
                </div>
            )}
        </section>
    );
}
