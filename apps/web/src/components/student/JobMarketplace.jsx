import { useCallback, useEffect, useState } from 'react';
import { BriefcaseBusiness, CheckCircle2, MapPin, Search, Send } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, EmptyState, Header, Tabs, ToastBanner } from '../UI';

export default function JobMarketplace() {
    const [tab, setTab] = useState('jobs');
    const [jobs, setJobs] = useState([]);
    const [applications, setApplications] = useState([]);
    const [search, setSearch] = useState('');
    const [typeFilter, setTypeFilter] = useState('all');
    const [loading, setLoading] = useState(true);
    const [applyingId, setApplyingId] = useState(null);
    const [toast, setToast] = useState(null);

    const loadMarketplace = useCallback(async (q = '', type = 'all') => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ sort: 'match', limit: '24' });
            if (q.trim()) params.set('q', q.trim());
            if (type !== 'all') params.set('type', type);
            const [jobsRes, appsRes] = await Promise.all([
                api(`/jobs?${params.toString()}`),
                api('/jobs/my-applications').catch(() => ({ applications: [] }))
            ]);
            setJobs(Array.isArray(jobsRes?.items) ? jobsRes.items : []);
            setApplications(Array.isArray(appsRes?.applications) ? appsRes.applications : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load job marketplace.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadMarketplace('', 'all');
    }, [loadMarketplace]);

    const applyOrSave = async (jobId, status = 'applied') => {
        setApplyingId(jobId);
        try {
            await api(`/jobs/${jobId}/apply`, {
                method: 'POST',
                body: { status }
            });
            setToast({ variant: 'success', message: status === 'applied' ? 'Application submitted.' : 'Job saved.' });
            await loadMarketplace(search, typeFilter);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to update application.' });
        } finally {
            setApplyingId(null);
        }
    };

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Jobs & Internships"
                title="Job Marketplace & Application Tracker"
                description="Explore live employer openings and internships ranked by your verified SkillBridge skill match."
            />

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <Tabs
                activeKey={tab}
                onChange={setTab}
                items={[
                    { key: 'jobs', label: `Marketplace (${jobs.length})`, icon: BriefcaseBusiness },
                    { key: 'applications', label: `My Applications (${applications.length})`, icon: CheckCircle2 }
                ]}
            />

            {tab === 'jobs' && (
                <div className="space-y-4">
                    <Card>
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                loadMarketplace(search, typeFilter);
                            }}
                            className="flex flex-wrap gap-3 items-center"
                        >
                            <div className="relative flex-1 min-w-[220px]">
                                <Search size={15} className="absolute left-3 top-3 text-muted" />
                                <input
                                    type="search"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Search role title or company…"
                                    aria-label="Search jobs"
                                    className="w-full rounded-xl border border-border pl-9 pr-3 py-2 text-sm"
                                />
                            </div>
                            <select
                                aria-label="Employment type filter"
                                value={typeFilter}
                                onChange={(e) => {
                                    setTypeFilter(e.target.value);
                                    loadMarketplace(search, e.target.value);
                                }}
                                className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                            >
                                <option value="all">All Roles & Internships</option>
                                <option value="Internship">Internships</option>
                                <option value="Full-time">Full-time</option>
                            </select>
                            <ActionButton type="submit" variant="primary" size="sm">
                                Filter
                            </ActionButton>
                        </form>
                    </Card>

                    {loading ? (
                        <Card><p className="text-sm text-muted">Loading matched opportunities…</p></Card>
                    ) : !jobs.length ? (
                        <EmptyState
                            icon={BriefcaseBusiness}
                            title="No matching job postings found"
                            description="Clear your filters or check back as industry partners post new roles."
                        />
                    ) : (
                        <div className="grid gap-4 md:grid-cols-2">
                            {jobs.map((job) => (
                                <Card key={job.id} className="flex flex-col justify-between gap-4">
                                    <div>
                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                            <div className="flex items-center gap-2">
                                                <Badge variant="slate">{job.employment_type || 'Full-time'}</Badge>
                                                {job.district && (
                                                    <span className="inline-flex items-center gap-1 text-xs text-muted">
                                                        <MapPin size={12} /> {job.district}
                                                    </span>
                                                )}
                                            </div>
                                            {job.matchScore != null && (
                                                <Badge variant={job.matchScore >= 70 ? 'default' : 'amber'}>
                                                    {job.matchScore}% Skill Match
                                                </Badge>
                                            )}
                                        </div>
                                        <h3 className="text-base font-semibold text-ink">{job.title}</h3>
                                        <p className="text-xs text-muted mt-0.5">
                                            {job.company_name || 'Partner Employer'} · {job.openings || 1} openings
                                        </p>
                                        <div className="flex flex-wrap gap-1.5 mt-3">
                                            {(job.skills || []).map((s) => (
                                                <Badge key={s.id || s.name} variant="slate">{s.name}</Badge>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between border-t border-border pt-3">
                                        <span className="text-xs text-muted">
                                            {job.applicationStatus ? `Status: ${job.applicationStatus}` : 'Open for applications'}
                                        </span>
                                        <div className="flex gap-2">
                                            <ActionButton
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                disabled={applyingId === job.id || job.applicationStatus === 'applied'}
                                                onClick={() => applyOrSave(job.id, 'saved')}
                                            >
                                                Save
                                            </ActionButton>
                                            <ActionButton
                                                type="button"
                                                size="sm"
                                                variant="primary"
                                                icon={Send}
                                                loading={applyingId === job.id}
                                                disabled={job.applicationStatus === 'applied'}
                                                onClick={() => applyOrSave(job.id, 'applied')}
                                            >
                                                {job.applicationStatus === 'applied' ? 'Applied' : 'Apply Now'}
                                            </ActionButton>
                                        </div>
                                    </div>
                                </Card>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {tab === 'applications' && (
                <div className="space-y-3">
                    {!applications.length ? (
                        <EmptyState
                            icon={CheckCircle2}
                            title="No job applications recorded"
                            description="Apply to roles from the Marketplace tab to track recruiter review updates."
                        />
                    ) : (
                        applications.map((app) => (
                            <Card key={app.id} className="flex flex-wrap items-center justify-between gap-4">
                                <div>
                                    <h3 className="text-sm font-semibold text-ink">{app.job_title}</h3>
                                    <p className="text-xs text-muted">
                                        {app.company_name} · {app.employment_type || 'Full-time'} · {app.district || 'Maharashtra'}
                                    </p>
                                    {app.recruiter_notes && (
                                        <p className="text-xs text-ink-soft mt-1">Note: {app.recruiter_notes}</p>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    {app.match_score != null && (
                                        <Badge variant="slate">{Math.round(Number(app.match_score))}% Match</Badge>
                                    )}
                                    <Badge variant={app.status === 'rejected' ? 'coral' : 'default'}>
                                        {app.status}
                                    </Badge>
                                </div>
                            </Card>
                        ))
                    )}
                </div>
            )}
        </div>
    );
}
