import { query as defaultQuery } from './db.js';
import { enqueueManagedJob } from './jobQueue.js';

/**
 * Non-blocking placement notification helper.
 * - Writes durable in-app notification row into `notifications`.
 * - Enqueues outbound email job ONLY when `SMTP_HOST` is configured
 *   (prevents dead-letter / orphan email jobs when SMTP is absent).
 * - Never rejects or blocks the calling HTTP response.
 */
export function dispatchPlacementNotification({
    userId,
    title,
    message,
    link = '/student/drives',
    category = 'drives',
    eventType = 'placement_update',
    metadata = {},
    dbQuery = defaultQuery
}) {
    if (!userId) return;
    setImmediate(async () => {
        try {
            const prefsRes = await dbQuery(
                'SELECT in_app_enabled, email_enabled FROM notification_preferences WHERE user_id = $1 LIMIT 1',
                [userId]
            ).catch(() => ({ rows: [] }));
            const prefs = prefsRes.rows[0] || { in_app_enabled: true, email_enabled: false };
            if (prefs.in_app_enabled === false && prefs.email_enabled === false) return;

            const smtpConfigured = Boolean(process.env.SMTP_HOST);
            let emailStatus = 'skipped';
            if (prefs.email_enabled && smtpConfigured) {
                emailStatus = 'queued';
                await enqueueManagedJob({
                    queueName: 'notifications-email',
                    jobType: 'send_email_notification',
                    userId,
                    entityType: 'placement_notification',
                    entityId: metadata?.driveId || metadata?.offerId || null,
                    payload: { userId, title, category, eventType, smtpConfigured: true }
                }).catch(() => {
                    emailStatus = 'failed';
                });
            }

            if (prefs.in_app_enabled !== false) {
                await dbQuery(
                    `INSERT INTO notifications (user_id, title, message, category, link, email_status)
                     VALUES ($1, $2, $3, $4, $5, $6)`,
                    [
                        userId,
                        String(title || 'Placement Update').slice(0, 200),
                        String(message || '').slice(0, 1200),
                        category,
                        link,
                        emailStatus
                    ]
                );
            }
        } catch (err) {
            console.warn('[PLACEMENT_NOTIFY] Non-blocking dispatch skipped:', err?.message || err);
        }
    });
}

export function notifyEligibleCohortAsync({ drive, dbQuery = defaultQuery }) {
    if (!drive?.id || !drive?.college_user_id || drive.status !== 'open') return;
    setImmediate(async () => {
        try {
            const students = await dbQuery(
                `SELECT ce.student_id
                 FROM college_enrollments ce
                 INNER JOIN users u ON u.id = ce.student_id
                 WHERE ce.college_id = $1 AND ce.status = 'approved' AND COALESCE(u.is_active, TRUE) = TRUE
                 LIMIT 200`,
                [drive.college_user_id]
            );
            for (const row of students.rows) {
                dispatchPlacementNotification({
                    userId: row.student_id,
                    title: `New Placement Drive: ${drive.company_name}`,
                    message: `${drive.role_title} drive is now open. Check your eligibility and apply before the deadline.`,
                    link: '/student/drives',
                    eventType: 'drive_published',
                    metadata: { driveId: drive.id },
                    dbQuery
                });
            }
        } catch (err) {
            console.warn('[PLACEMENT_NOTIFY] Cohort fanout skipped:', err?.message || err);
        }
    });
}
