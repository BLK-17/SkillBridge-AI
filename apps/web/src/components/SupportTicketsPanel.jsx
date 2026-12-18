import { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { ActionButton, Badge, Card, EmptyState, FormField, Header, Modal, ToastBanner } from './UI';

export default function SupportTicketsPanel() {
    const [tickets, setTickets] = useState([]);
    const [open, setOpen] = useState(false);
    const [subject, setSubject] = useState('');
    const [category, setCategory] = useState('general');
    const [priority, setPriority] = useState('medium');
    const [description, setDescription] = useState('');
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        try {
            const res = await api('/support/tickets');
            setTickets(Array.isArray(res?.tickets) ? res.tickets : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load support tickets.' });
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!subject.trim() || !description.trim() || saving) return;
        setSaving(true);
        try {
            const res = await api('/support/tickets', {
                method: 'POST',
                body: { subject, category, priority, description }
            });
            if (res?.ticket) {
                setTickets((prev) => [res.ticket, ...prev]);
                setSubject('');
                setDescription('');
                setOpen(false);
                setToast({ variant: 'success', message: 'Support ticket submitted.' });
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to submit support ticket.' });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="p-6 lg:p-10 max-w-5xl space-y-6">
            <Header
                eyebrow="Help & Support"
                title="Support Ticket Center"
                description="Raise platform, verification, or technical issues and track admin responses."
            >
                <ActionButton type="button" variant="primary" icon={Plus} onClick={() => setOpen(true)}>
                    New Support Ticket
                </ActionButton>
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            {!tickets.length ? (
                <EmptyState
                    icon={LifeBuoy}
                    title="No support tickets submitted"
                    description="Submit a support request whenever you need account or workflow assistance."
                    action={{ label: 'Create Ticket', onClick: () => setOpen(true), variant: 'primary' }}
                />
            ) : (
                <div className="space-y-3">
                    {tickets.map((t) => (
                        <Card key={t.id} className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-sm font-semibold text-ink">{t.subject}</h3>
                                <div className="flex items-center gap-2">
                                    <Badge variant="amber">{t.priority}</Badge>
                                    <Badge variant={t.status === 'resolved' ? 'default' : 'slate'}>{t.status}</Badge>
                                </div>
                            </div>
                            <p className="text-xs text-ink-soft">{t.description}</p>
                            {t.admin_reply && (
                                <p className="text-xs text-teal bg-tealLight/50 rounded-lg p-2.5">
                                    Admin Reply: {t.admin_reply}
                                </p>
                            )}
                        </Card>
                    ))}
                </div>
            )}

            <Modal open={open} onClose={() => setOpen(false)} title="Submit Support Ticket">
                <form onSubmit={handleSubmit} className="space-y-4">
                    <FormField id="sup-subject" label="Subject" required>
                        <input id="sup-subject" required value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="sup-cat" label="Category">
                            <select id="sup-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm bg-white">
                                <option value="general">General</option>
                                <option value="verification">College Verification</option>
                                <option value="technical">Technical Issue</option>
                                <option value="certificates">Certificates</option>
                            </select>
                        </FormField>
                        <FormField id="sup-prio" label="Priority">
                            <select id="sup-prio" value={priority} onChange={(e) => setPriority(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm bg-white">
                                <option value="low">Low</option>
                                <option value="medium">Medium</option>
                                <option value="high">High</option>
                                <option value="urgent">Urgent</option>
                            </select>
                        </FormField>
                    </div>
                    <FormField id="sup-desc" label="Description" required>
                        <textarea id="sup-desc" required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-border px-3 py-2 text-sm" />
                    </FormField>
                    <div className="flex justify-end gap-2">
                        <ActionButton type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</ActionButton>
                        <ActionButton type="submit" variant="primary" loading={saving}>Submit Ticket</ActionButton>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
