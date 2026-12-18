import { useCallback, useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { api } from '../lib/api';

export default function NotificationBell({ onOpenAll }) {
    const [unreadCount, setUnreadCount] = useState(0);
    const [items, setItems] = useState([]);
    const [open, setOpen] = useState(false);

    const load = useCallback(async () => {
        try {
            const res = await api('/notifications');
            setUnreadCount(Number(res?.unreadCount || 0));
            setItems(Array.isArray(res?.notifications) ? res.notifications.slice(0, 5) : []);
        } catch {
            // Silently ignore transient bell fetch errors
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const markAll = async () => {
        try {
            await api('/notifications/read-all', { method: 'POST' });
            setUnreadCount(0);
            setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
        } catch {
            // Ignore
        }
    };

    return (
        <div className="relative">
            <button
                type="button"
                aria-label={`Notifications (${unreadCount} unread)`}
                onClick={() => setOpen((o) => !o)}
                className="relative inline-flex items-center justify-center rounded-xl border border-border bg-white/90 p-2 text-ink hover:border-teal"
            >
                <Bell size={16} />
                {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold text-white">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </button>

            {open && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-border bg-white p-3 shadow-xl z-40 space-y-2">
                    <div className="flex items-center justify-between border-b border-border pb-2">
                        <span className="text-xs font-semibold text-ink">Notifications</span>
                        <button type="button" onClick={markAll} className="inline-flex items-center gap-1 text-[11px] text-teal hover:underline">
                            <Check size={12} /> Mark all read
                        </button>
                    </div>
                    {!items.length ? (
                        <p className="text-xs text-muted py-3 text-center">No notifications yet.</p>
                    ) : (
                        <div className="space-y-1.5 max-h-60 overflow-y-auto">
                            {items.map((n) => (
                                <div key={n.id} className={`rounded-lg p-2 text-xs ${n.is_read ? 'bg-paper/40' : 'bg-tealLight/40 border border-teal/20'}`}>
                                    <p className="font-semibold text-ink">{n.title}</p>
                                    <p className="text-[11px] text-muted mt-0.5">{n.message}</p>
                                </div>
                            ))}
                        </div>
                    )}
                    {onOpenAll && (
                        <button
                            type="button"
                            onClick={() => {
                                setOpen(false);
                                onOpenAll();
                            }}
                            className="w-full rounded-lg border border-border py-1.5 text-xs font-medium text-teal hover:bg-paper"
                        >
                            Open Notifications & Preferences
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
