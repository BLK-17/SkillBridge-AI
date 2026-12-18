import { query as defaultQuery } from './db.js';
import { enqueueJob } from './jobQueue.js';

export async function getNotificationPreferences(userId, dbQuery = defaultQuery) {
    await dbQuery(
        `INSERT INTO notification_preferences (user_id)
         VALUES ($1)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId]
    );
    const res = await dbQuery('SELECT * FROM notification_preferences WHERE user_id = $1 LIMIT 1', [userId]);
    return res.rows[0] || {
        user_id: userId,
        in_app_enabled: true,
        email_enabled: false,
        digest_frequency: 'daily',
        categories: { system: true, career: true, drives: true, support: true }
    };
}

export async function updateNotificationPreferences(userId, payload = {}, dbQuery = defaultQuery) {
    const current = await getNotificationPreferences(userId, dbQuery);
    const inApp = typeof payload.in_app_enabled === 'boolean'
        ? payload.in_app_enabled
        : (typeof payload.inAppEnabled === 'boolean' ? payload.inAppEnabled : current.in_app_enabled);
    const email = typeof payload.email_enabled === 'boolean'
        ? payload.email_enabled
        : (typeof payload.emailEnabled === 'boolean' ? payload.emailEnabled : current.email_enabled);
    const freqRaw = String(payload.digest_frequency || payload.digestFrequency || current.digest_frequency).toLowerCase();
    const digest = ['immediate', 'daily', 'weekly', 'off'].includes(freqRaw) ? freqRaw : current.digest_frequency;

    const updated = await dbQuery(
        `INSERT INTO notification_preferences (user_id, in_app_enabled, email_enabled, digest_frequency, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           in_app_enabled = EXCLUDED.in_app_enabled,
           email_enabled = EXCLUDED.email_enabled,
           digest_frequency = EXCLUDED.digest_frequency,
           updated_at = NOW()
         RETURNING *`,
        [userId, inApp, email, digest]
    );
    return updated.rows[0];
}

export async function createNotification({ userId, title, message, category = 'system', link = null, dbQuery = defaultQuery }) {
    const prefs = await getNotificationPreferences(userId, dbQuery).catch(() => ({ in_app_enabled: true, email_enabled: false }));
    if (prefs.in_app_enabled === false && prefs.email_enabled === false) {
        return null;
    }

    let emailStatus = 'skipped';
    if (prefs.email_enabled) {
        await enqueueJob('send_email_notification', {
            userId,
            title,
            category,
            smtpConfigured: Boolean(process.env.SMTP_HOST)
        }).catch(() => {});
        emailStatus = process.env.SMTP_HOST ? 'queued' : 'skipped';
    }

    const saved = await dbQuery(
        `INSERT INTO notifications (user_id, title, message, category, link, email_status)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [userId, String(title).slice(0, 200), String(message).slice(0, 1200), category, link, emailStatus]
    );
    return saved.rows[0];
}

export async function listUserNotifications(userId, dbQuery = defaultQuery) {
    const [itemsRes, unreadRes] = await Promise.all([
        dbQuery('SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40', [userId]),
        dbQuery('SELECT COUNT(*)::int AS unread FROM notifications WHERE user_id = $1 AND is_read = FALSE', [userId])
    ]);
    return {
        notifications: itemsRes.rows,
        unreadCount: Number(unreadRes.rows[0]?.unread || 0)
    };
}
