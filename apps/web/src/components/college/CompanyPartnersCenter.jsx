import { useCallback, useEffect, useState } from 'react';
import { Building2, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, EmptyState, FormField, Header, Modal, ToastBanner } from '../UI';

const INITIAL_COMPANY = { companyName: '', industrySector: 'Software & Cloud', contactEmail: '', location: 'Pune', notes: '' };

export default function CompanyPartnersCenter() {
    const [companies, setCompanies] = useState([]);
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState(INITIAL_COMPANY);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        try {
            const res = await api('/college/drives/companies');
            setCompanies(Array.isArray(res?.companies) ? res.companies : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load company partners.' });
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const handleSave = async (e) => {
        e.preventDefault();
        if (!form.companyName.trim() || saving) return;
        setSaving(true);
        try {
            const res = await api('/college/drives/companies', { method: 'POST', body: form });
            if (res?.company) {
                await load();
                setForm(INITIAL_COMPANY);
                setOpen(false);
                setToast({ variant: 'success', message: 'Company partner saved.' });
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to save partner.' });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="p-6 lg:p-10 max-w-6xl space-y-6">
            <Header
                eyebrow="Employer Relations"
                title="Company Partner Directory"
                description="Manage campus recruiting employers, sector contacts, and active partnership status."
            >
                <ActionButton type="button" variant="primary" icon={Plus} onClick={() => setOpen(true)}>
                    Add Company Partner
                </ActionButton>
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            {!companies.length ? (
                <EmptyState
                    icon={Building2}
                    title="No partner companies added"
                    description="Register partner employers to link them directly with campus placement drives."
                    action={{ label: 'Add Partner', onClick: () => setOpen(true), variant: 'primary' }}
                />
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {companies.map((c) => (
                        <Card key={c.id} className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-base font-semibold text-ink">{c.company_name}</h3>
                                <Badge variant={c.partnership_status === 'active' ? 'default' : 'slate'}>{c.partnership_status}</Badge>
                            </div>
                            <p className="text-xs text-muted">{c.industry_sector || 'Technology'} · {c.location || 'Maharashtra'}</p>
                            {c.contact_email && <p className="mono text-xs text-ink-soft">{c.contact_email}</p>}
                            {c.notes && <p className="text-xs text-muted">{c.notes}</p>}
                        </Card>
                    ))}
                </div>
            )}

            <Modal open={open} onClose={() => setOpen(false)} title="Add Company Partner">
                <form onSubmit={handleSave} className="space-y-4">
                    <FormField id="cp-name" label="Company Name" required>
                        <input id="cp-name" required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="cp-sector" label="Industry Sector">
                            <input id="cp-sector" value={form.industrySector} onChange={(e) => setForm({ ...form, industrySector: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                        <FormField id="cp-loc" label="Location">
                            <input id="cp-loc" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                        </FormField>
                    </div>
                    <FormField id="cp-email" label="Recruiter Contact Email">
                        <input id="cp-email" type="email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <div className="flex justify-end gap-2">
                        <ActionButton type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</ActionButton>
                        <ActionButton type="submit" variant="primary" loading={saving}>Save Partner</ActionButton>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
