import { useCallback, useEffect, useState } from 'react';
import { Building2, Calendar, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, EmptyState, FormField, Header, Modal, ToastBanner } from '../UI';

const INITIAL_DRIVE = {
    companyName: '',
    roleTitle: '',
    driveDate: '',
    packageLpa: '6.5',
    minReadiness: '60',
    requiredSkills: 'Node.js, PostgreSQL, Git'
};

export default function PlacementDrivesCenter() {
    const [drives, setDrives] = useState([]);
    const [loading, setLoading] = useState(true);
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState(INITIAL_DRIVE);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const loadDrives = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api('/college/drives');
            setDrives(Array.isArray(res?.drives) ? res.drives : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load placement drives.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadDrives();
    }, [loadDrives]);

    const handleCreate = async (e) => {
        e.preventDefault();
        if (!form.companyName.trim() || !form.roleTitle.trim() || saving) return;
        setSaving(true);
        try {
            const res = await api('/college/drives', {
                method: 'POST',
                body: {
                    ...form,
                    packageLpa: Number(form.packageLpa || 0),
                    minReadiness: Number(form.minReadiness || 50),
                    requiredSkills: form.requiredSkills.split(',').map((s) => s.trim()).filter(Boolean)
                }
            });
            if (res?.drive) {
                setDrives((prev) => [res.drive, ...prev]);
                setForm(INITIAL_DRIVE);
                setOpen(false);
                setToast({ variant: 'success', message: 'Placement drive scheduled.' });
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to schedule drive.' });
        } finally {
            setSaving(false);
        }
    };

    const setStatus = async (driveId, status) => {
        try {
            const res = await api(`/college/drives/${driveId}/status`, {
                method: 'PATCH',
                body: { status }
            });
            if (res?.drive) {
                setDrives((prev) => prev.map((d) => (d.id === driveId ? { ...d, ...res.drive } : d)));
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to update drive status.' });
        }
    };

    return (
        <div className="p-6 lg:p-10 max-w-6xl space-y-6">
            <Header
                eyebrow="Campus Placement Management"
                title="Placement Drives & Campus Hiring"
                description="Schedule recruiting drives, set minimum readiness thresholds, and manage student registrations."
            >
                <ActionButton type="button" variant="primary" icon={Plus} onClick={() => setOpen(true)}>
                    Schedule Drive
                </ActionButton>
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            {loading ? (
                <Card><p className="text-sm text-muted">Loading campus placement drives…</p></Card>
            ) : !drives.length ? (
                <EmptyState
                    icon={Building2}
                    title="No placement drives scheduled"
                    description="Create a campus drive to notify enrolled students and track registrations."
                    action={{ label: 'Create Placement Drive', onClick: () => setOpen(true), variant: 'primary' }}
                />
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {drives.map((drive) => (
                        <Card key={drive.id} className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Badge variant={drive.status === 'open' ? 'default' : drive.status === 'completed' ? 'amber' : 'slate'}>
                                    {drive.status}
                                </Badge>
                                <span className="mono text-xs text-muted">
                                    {drive.registered_count || 0} registered
                                </span>
                            </div>
                            <div>
                                <h3 className="text-base font-semibold text-ink">{drive.company_name} — {drive.role_title}</h3>
                                <p className="text-xs text-muted mt-1 inline-flex items-center gap-1.5">
                                    <Calendar size={12} />
                                    {drive.drive_date ? String(drive.drive_date).slice(0, 10) : 'Date TBD'}
                                    {drive.package_lpa ? ` · ₹${drive.package_lpa} LPA` : ''}
                                    {` · Min Readiness ${drive.min_readiness}%`}
                                </p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {(drive.required_skills || []).map((s) => <Badge key={s} variant="slate">{s}</Badge>)}
                            </div>
                            <div className="flex gap-2 border-t border-border pt-3">
                                {drive.status !== 'completed' && (
                                    <ActionButton type="button" size="sm" variant="outline" onClick={() => setStatus(drive.id, 'completed')}>
                                        Mark Completed
                                    </ActionButton>
                                )}
                                {drive.status === 'open' && (
                                    <ActionButton type="button" size="sm" variant="ghost" onClick={() => setStatus(drive.id, 'cancelled')}>
                                        Cancel
                                    </ActionButton>
                                )}
                            </div>
                        </Card>
                    ))}
                </div>
            )}

            <Modal open={open} onClose={() => setOpen(false)} title="Schedule Placement Drive">
                <form onSubmit={handleCreate} className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="pd-company" label="Company Name" required>
                            <input id="pd-company" required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-role" label="Role Title" required>
                            <input id="pd-role" required value={form.roleTitle} onChange={(e) => setForm({ ...form, roleTitle: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <FormField id="pd-date" label="Drive Date">
                            <input id="pd-date" type="date" value={form.driveDate} onChange={(e) => setForm({ ...form, driveDate: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-lpa" label="Package (LPA)">
                            <input id="pd-lpa" type="number" step="0.5" value={form.packageLpa} onChange={(e) => setForm({ ...form, packageLpa: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="pd-min" label="Min Readiness %">
                            <input id="pd-min" type="number" min="0" max="100" value={form.minReadiness} onChange={(e) => setForm({ ...form, minReadiness: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                    </div>
                    <FormField id="pd-skills" label="Required Skills (comma separated)">
                        <input id="pd-skills" value={form.requiredSkills} onChange={(e) => setForm({ ...form, requiredSkills: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <div className="flex justify-end gap-2">
                        <ActionButton type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</ActionButton>
                        <ActionButton type="submit" variant="primary" loading={saving}>Save Drive</ActionButton>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
