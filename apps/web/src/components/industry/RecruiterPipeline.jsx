import { useCallback, useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, EmptyState, Header, ToastBanner } from '../UI';

export default function RecruiterPipeline() {
    const [applications, setApplications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api('/jobs/recruiter/applications');
            setApplications(Array.isArray(res?.applications) ? res.applications : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load candidate applications.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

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

    return (
        <div className="p-6 lg:p-10 max-w-6xl space-y-6">
            <Header
                eyebrow="Recruiter Workflow"
                title="Applicant Review Pipeline"
                description="Review student applications submitted to your organization’s active job postings."
            />

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            {loading ? (
                <Card><p className="text-sm text-muted">Loading candidate pipeline…</p></Card>
            ) : !applications.length ? (
                <EmptyState
                    icon={Users}
                    title="No incoming applications yet"
                    description="Candidate applications for your posted jobs will appear here automatically."
                />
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
                                <p className="text-xs text-muted">
                                    Applied for <strong>{app.job_title}</strong> · {app.target_role || 'Candidate'}
                                </p>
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
            )}
        </div>
    );
}
