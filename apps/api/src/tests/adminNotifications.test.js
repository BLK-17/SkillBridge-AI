import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createAdminRouter } from '../routes/admin.js';
import { createNotificationsRouter } from '../routes/notifications.js';
import { createSupportRouter } from '../routes/support.js';

function signWithRole(role) {
    return jwt.sign({ userId: randomUUID(), role, email: `${role}@skillbridge.test`, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('adminRouter enforces admin role and notifications + support routers handle end-to-end flows', async (t) => {
    const notifications = [];
    const tickets = [];
    const announcements = [];

    const mockQuery = async (sql, params = []) => {
        if (sql.includes('FROM notifications WHERE user_id = $1 AND is_read = FALSE')) {
            return { rows: [{ unread: notifications.filter((n) => !n.is_read).length }] };
        }
        if (sql.includes('FROM notifications WHERE user_id = $1')) return { rows: notifications };
        if (sql.startsWith('INSERT INTO notifications')) {
            const n = { id: randomUUID(), user_id: params[0], title: params[1], message: params[2], is_read: false };
            notifications.push(n);
            return { rows: [n] };
        }
        if (sql.includes('FROM notification_preferences')) {
            return { rows: [{ user_id: params[0], in_app_enabled: true, email_enabled: false, digest_frequency: 'daily' }] };
        }
        if (sql.startsWith('INSERT INTO notification_preferences')) {
            return { rows: [{ user_id: params[0], in_app_enabled: params[1], email_enabled: params[2], digest_frequency: params[3] }] };
        }
        if (sql.startsWith('INSERT INTO support_tickets')) {
            const tk = { id: randomUUID(), user_id: params[0], subject: params[1], status: 'open', description: params[4] };
            tickets.push(tk);
            return { rows: [tk] };
        }
        if (sql.includes('FROM support_tickets')) return { rows: tickets };
        if (sql.startsWith('UPDATE support_tickets')) {
            const tk = tickets.find((item) => item.id === params[0]);
            if (tk) { tk.status = params[1]; tk.admin_reply = params[2]; }
            return { rows: tk ? [tk] : [] };
        }
        if (sql.startsWith('INSERT INTO platform_announcements')) {
            const a = { id: randomUUID(), title: params[1], body: params[2], target_role: params[3] };
            announcements.push(a);
            return { rows: [a] };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) req.user = jwt.verify(auth.slice(7), jwtSecret);
        next();
    });
    app.use('/api/admin', createAdminRouter({
        query: mockQuery,
        getAdminPlatformOverview: async () => ({ totalUsers: 5, announcements }),
        getAdminAiUsageReport: async () => ({ summary: { totalRequests: 12 } })
    }));
    app.use('/api/notifications', createNotificationsRouter({ query: mockQuery }));
    app.use('/api/support', createSupportRouter({ query: mockQuery }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const studentToken = signWithRole('student');
    const adminToken = signWithRole('admin');

    assert.equal((await fetch(`${base}/api/admin/overview`, { headers: { Authorization: `Bearer ${studentToken}` } })).status, 403);
    assert.equal((await fetch(`${base}/api/admin/overview`, { headers: { Authorization: `Bearer ${adminToken}` } })).status, 200);

    const tkRes = await fetch(`${base}/api/support/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ subject: 'Need help', description: 'Cannot download report' })
    });
    assert.equal(tkRes.status, 201);
    const ticketId = (await tkRes.json()).ticket.id;

    const resolveRes = await fetch(`${base}/api/support/tickets/${ticketId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'resolved', adminReply: 'Fixed!' })
    });
    assert.equal(resolveRes.status, 200);
    assert.equal(notifications.length, 1);
});
