import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import { createNotification } from '../services/notificationService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createSupportRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.get('/tickets', async (req, res, next) => {
        try {
            if (req.user.role === 'admin') {
                const rows = await dbQuery(
                    `SELECT st.*, u.name AS user_name, u.email AS user_email, u.role AS user_role
                     FROM support_tickets st
                     INNER JOIN users u ON u.id = st.user_id
                     ORDER BY CASE st.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, st.created_at DESC
                     LIMIT 50`
                );
                return res.json({ tickets: rows.rows });
            }
            const rows = await dbQuery(
                'SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30',
                [req.user.userId]
            );
            return res.json({ tickets: rows.rows });
        } catch (error) {
            return next(error);
        }
    });

    router.post('/tickets', async (req, res, next) => {
        try {
            const body = req.body || {};
            const subject = String(body.subject || '').trim().slice(0, 200);
            const description = String(body.description || '').trim().slice(0, 2500);
            const priority = ['low', 'medium', 'high', 'urgent'].includes(body.priority) ? body.priority : 'medium';
            const category = String(body.category || 'general').trim().slice(0, 80);

            if (!subject || !description) {
                throw new ValidationError('Ticket subject and description are required.');
            }
            const saved = await dbQuery(
                `INSERT INTO support_tickets (user_id, subject, category, priority, description)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING *`,
                [req.user.userId, subject, category, priority, description]
            );
            res.status(201).json({ ticket: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/tickets/:ticketId', requireRole('admin'), async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.ticketId)) throw new ValidationError('Invalid ticket identifier.');
            const body = req.body || {};
            const status = ['open', 'in_progress', 'resolved', 'closed'].includes(body.status) ? body.status : 'in_progress';
            const reply = body.adminReply !== undefined ? String(body.adminReply).trim().slice(0, 2000) : null;

            const updated = await dbQuery(
                `UPDATE support_tickets
                 SET status = $2,
                     admin_reply = COALESCE($3, admin_reply),
                     resolved_by = $4,
                     updated_at = NOW()
                 WHERE id = $1
                 RETURNING *`,
                [req.params.ticketId, status, reply, req.user.userId]
            );
            if (!updated.rows.length) throw new NotFoundError('Support ticket');
            const ticket = updated.rows[0];
            await createNotification({
                userId: ticket.user_id,
                title: `Support ticket updated: ${ticket.subject}`,
                message: `Status is now "${ticket.status}".${reply ? ` Reply: ${reply}` : ''}`,
                category: 'support',
                dbQuery
            }).catch(() => {});
            res.json({ ticket });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const supportRouter = createSupportRouter();
export default supportRouter;
