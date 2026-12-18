import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, Mail } from 'lucide-react';
import { api } from '../lib/api';
import { ActionButton, Badge, Card, EmptyState, Header, ToastBanner } from './UI';

export default function NotificationsCenter() {
    const [notifications, setNotifications] = useState([]);
    const [prefs, setPrefs] = useState({ in_app_enabled: true, email_enabled: false, digest_frequency: 'daily' });
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        try {
            const [listRes, prefRes] = await Promise.all([
                api('/notifications'),
                api('/notifications/preferences')
            ]);
            setNotifications(Array.isArray(listRes?.notifications) ? listRes.notifications : []);
            if (prefRes?.preferences) setPrefs(prefRes.preferences);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load notifications.' });
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const savePrefs = async (next) => {
        setSaving(true);
        try {
            const res = await api('/notifications/preferences', { method: 'PUT', body: next });
            if (res?.preferences) setPrefs(res.preferences);
            setToast({ variant: 'success', message: 'Notification preferences updated.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not update preferences.' });
        } finally {
            setSaving(false);
        }
    };

    const markRead = async (id) => {
        try {
            await api(`/notifications/${id}/read`, { method: 'PATCH' });
            setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
        } catch {
            // Ignore
        }
    };

    return (
        <div className="p-6 lg:p-10 max-w-5xl space-y-6">
            <Header
                eyebrow="Communications"
                title="Notifications & Delivery Preferences"
                description="Manage in-app alerts, optional email digests, and notification history."
            />

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <Card className="space-y-4">
                <h3 className="text-base font-semibold text-ink">Delivery Preferences</h3>
                <div className="grid gap-4 sm:grid-cols-3">
                    <label className="flex items-center gap-2 text-sm text-ink">
                        <input
                            type="checkbox"
                            checked={Boolean(prefs.in_app_enabled)}
                            onChange={(e) => savePrefs({ ...prefs, in_app_enabled: e.target.checked })}
                            disabled={saving}
                        />
                        <Bell size={15} className="text-teal" /> In-App Notifications
                    </label>
                    <label className="flex items-center gap-2 text-sm text-ink">
                        <input
                            type="checkbox"
                            checked={Boolean(prefs.email_enabled)}
                            onChange={(e) => savePrefs({ ...prefs, email_enabled: e.target.checked })}
                            disabled={saving}
                        />
                        <Mail size={15} className="text-teal" /> Email Notifications
                    </label>
                    <select
                        aria-label="Digest frequency"
                        value={prefs.digest_frequency || 'daily'}
                        disabled={saving}
                        onChange={(e) => savePrefs({ ...prefs, digest_frequency: e.target.value })}
                        className="rounded-xl border border-border bg-white px-3 py-2 text-sm"
                    >
                        <option value="immediate">Immediate</option>
                        <option value="daily">Daily Digest</option>
                        <option value="weekly">Weekly Summary</option>
                        <option value="off">Paused</option>
                    </select>
                </div>
            </Card>

            {!notifications.length ? (
                <EmptyState
                    icon={Bell}
                    title="All caught up"
                    description="New enrollment, placement, and support ticket updates will appear here."
                />
            ) : (
                <div className="space-y-3">
                    {notifications.map((n) => (
                        <Card key={n.id} className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2">
                                    <h3 className="text-sm font-semibold text-ink">{n.title}</h3>
                                    <Badge variant={n.is_read ? 'slate' : 'default'}>{n.is_read ? 'Read' : 'New'}</Badge>
                                    <Badge variant="slate">{n.category}</Badge>
                                </div>
                                <p className="text-xs text-ink-soft mt-1">{n.message}</p>
                            </div>
                            {!n.is_read && (
                                <ActionButton type="button" size="sm" variant="outline" icon={CheckCircle2} onClick={() => markRead(n.id)}>
                                    Mark Read
                                </ActionButton>
                            )}
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
