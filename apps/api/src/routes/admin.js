import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query as defaultQuery, getClient } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { NotFoundError, ValidationError, ConflictError } from '../middleware/errorHandler.js';
import { logAudit, logCriticalAudit } from '../services/audit.js';
import {
    getAdminAiUsageReport,
    getAdminPlatformOverview,
    listPlatformUsers
} from '../services/adminService.js';
import {
    executeApprovedRetentionCleanup,
    exportAuditSummaryCsv,
    getAuditLogDetail,
    getAuditSummary,
    getComplianceSystemHealth,
    getMaintenanceHistory,
    getQueuesHealth,
    getSecurityAlertDetail,
    getWorkersHealth,
    listRetentionHistory,
    listRetentionPolicies,
    listSecurityAlerts,
    previewRetentionCleanup,
    queryAuditLogs,
    scanAndDetectSecurityAlerts,
    setAuditLegalHold,
    updateRetentionPolicy,
    updateSecurityAlertState
} from '../services/complianceService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createAdminRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const overviewLoader = deps.getAdminPlatformOverview || getAdminPlatformOverview;
    const usersLoader = deps.listPlatformUsers || listPlatformUsers;
    const aiUsageLoader = deps.getAdminAiUsageReport || getAdminAiUsageReport;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });
    router.use(requireRole('admin'));

    router.get('/overview', async (_req, res, next) => {
        try {
            const overview = await overviewLoader(dbQuery);
            res.json({ ok: true, overview });
        } catch (error) {
            next(error);
        }
    });

    router.get('/users', async (req, res, next) => {
        try {
            const data = await usersLoader(req.query, dbQuery);
            res.json(data);
        } catch (error) {
            next(error);
        }
    });

    router.patch('/users/:userId/status', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.userId)) throw new ValidationError('Invalid user identifier.');
            if (req.params.userId === req.user.userId) {
                throw new ValidationError('Administrators cannot deactivate their own account.');
            }
            const isActive = Boolean(req.body?.isActive);
            const updated = await dbQuery(
                'UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1 RETURNING id, name, email, role, is_active',
                [req.params.userId, isActive]
            );
            if (!updated.rows.length) throw new NotFoundError('User');
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                targetUserId: req.params.userId,
                action: isActive ? 'USER_ACTIVATE' : 'USER_SUSPEND',
                entityType: 'user_account',
                entityId: req.params.userId,
                sourceModule: 'iam',
                severity: 'high',
                requestId: req.requestId || req.headers?.['x-request-id'] || null,
                ipAddress: req.ip || req.socket?.remoteAddress,
                userAgent: req.headers?.['user-agent'] || null,
                details: { newIsActive: isActive, targetRole: updated.rows[0].role },
                dbQuery
            });
            res.json({ user: updated.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/colleges/:collegeId/verify', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.collegeId)) throw new ValidationError('Invalid college identifier.');
            const ref = String(req.body?.reference || `admin-verified-${new Date().toISOString().slice(0, 10)}`).slice(0, 160);
            const saved = await dbQuery(
                `INSERT INTO college_verifications (college_id, verified_by, verification_reference)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (college_id) DO UPDATE SET verified_by = EXCLUDED.verified_by, verification_reference = EXCLUDED.verification_reference
                 RETURNING *`,
                [req.params.collegeId, req.user.email || 'admin', ref]
            );
            res.status(201).json({ verification: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.get('/audit-logs/summary', async (req, res, next) => {
        try {
            const summary = await getAuditSummary(req.query?.days || 30, dbQuery);
            res.json({ ok: true, ...summary });
        } catch (error) {
            next(error);
        }
    });

    router.get('/audit-logs/export.csv', async (req, res, next) => {
        try {
            const csv = await exportAuditSummaryCsv(req.query || {}, dbQuery);
            await logCriticalAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'EXPORT',
                entityType: 'audit_log_summary',
                sourceModule: 'compliance',
                severity: 'warning',
                requestId: req.requestId || null,
                ipAddress: req.ip || req.socket?.remoteAddress,
                details: { filters: req.query || {} },
                dbQuery
            }).catch(() => {});
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', 'attachment; filename="skillbridge-audit-summary.csv"');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.status(200).send(csv);
        } catch (error) {
            next(error);
        }
    });

    router.get('/audit-logs', async (req, res, next) => {
        try {
            const data = await queryAuditLogs(req.query || {}, dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/audit-logs/:id', async (req, res, next) => {
        try {
            const entry = await getAuditLogDetail(req.params.id, dbQuery);
            res.json({ ok: true, entry });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/audit-logs/:id/legal-hold', async (req, res, next) => {
        try {
            const entry = await setAuditLegalHold({
                auditId: req.params.id,
                legalHold: Boolean(req.body?.legalHold),
                actor: req.user,
                dbQuery
            });
            res.json({ ok: true, entry });
        } catch (error) {
            next(error);
        }
    });

    router.get('/security-alerts', async (req, res, next) => {
        try {
            const data = await listSecurityAlerts(req.query || {}, dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.post('/security-alerts/scan', async (_req, res, next) => {
        try {
            const data = await scanAndDetectSecurityAlerts({ dbQuery });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/security-alerts/:id', async (req, res, next) => {
        try {
            const data = await getSecurityAlertDetail(req.params.id, dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/security-alerts/:id/acknowledge', async (req, res, next) => {
        try {
            const data = await updateSecurityAlertState({
                alertId: req.params.id,
                status: 'acknowledged',
                actor: req.user,
                note: req.body?.note || null,
                dbQuery
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/security-alerts/:id/resolve', async (req, res, next) => {
        try {
            const data = await updateSecurityAlertState({
                alertId: req.params.id,
                status: 'resolved',
                actor: req.user,
                note: req.body?.note || null,
                dbQuery
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/security-alerts/:id/reopen', async (req, res, next) => {
        try {
            const data = await updateSecurityAlertState({
                alertId: req.params.id,
                status: 'reopened',
                actor: req.user,
                note: req.body?.note || null,
                dbQuery
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/compliance/retention/preview', async (req, res, next) => {
        try {
            const data = await previewRetentionCleanup({ policyKey: req.query?.policyKey || null, dbQuery });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/compliance/retention/history', async (_req, res, next) => {
        try {
            const data = await listRetentionHistory(dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/compliance/retention', async (_req, res, next) => {
        try {
            const data = await listRetentionPolicies(dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/compliance/retention/:policyKey', async (req, res, next) => {
        try {
            const data = await updateRetentionPolicy({
                policyKey: req.params.policyKey,
                retentionDays: req.body?.retentionDays,
                legalHoldEnabled: req.body?.legalHoldEnabled,
                actor: req.user,
                dbQuery
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.post('/compliance/retention/execute', async (req, res, next) => {
        try {
            const data = await executeApprovedRetentionCleanup({
                policyKey: req.body?.policyKey,
                approved: req.body?.approved,
                confirmationText: req.body?.confirmationText,
                actor: req.user
            });
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/compliance/health', async (_req, res, next) => {
        try {
            const data = await getComplianceSystemHealth(dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/workers/health', async (_req, res, next) => {
        try {
            const data = await getWorkersHealth(dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/queues/health', async (_req, res, next) => {
        try {
            const data = await getQueuesHealth(dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.get('/maintenance/history', async (_req, res, next) => {
        try {
            const data = await getMaintenanceHistory(dbQuery);
            res.json({ ok: true, ...data });
        } catch (error) {
            next(error);
        }
    });

    router.post('/skills', async (req, res, next) => {
        try {
            const name = String(req.body?.name || '').trim().slice(0, 100);
            const category = String(req.body?.category || 'Technical').trim().slice(0, 80);
            if (!name) throw new ValidationError('Skill name is required.');
            const saved = await dbQuery(
                `INSERT INTO skills (name, category, description)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (name) DO UPDATE SET category = EXCLUDED.category
                 RETURNING *`,
                [name, category, String(req.body?.description || '').slice(0, 400)]
            );
            res.status(201).json({ skill: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/announcements', async (req, res, next) => {
        try {
            const title = String(req.body?.title || '').trim().slice(0, 200);
            const body = String(req.body?.body || '').trim().slice(0, 2000);
            const targetRole = ['all', 'student', 'college', 'industry', 'faculty'].includes(req.body?.targetRole)
                ? req.body.targetRole
                : 'all';
            if (!title || !body) throw new ValidationError('Announcement title and body are required.');
            const saved = await dbQuery(
                `INSERT INTO platform_announcements (created_by, title, body, target_role)
                 VALUES ($1, $2, $3, $4)
                 RETURNING *`,
                [req.user.userId, title, body, targetRole]
            );
            res.status(201).json({ announcement: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/users/faculty', async (req, res, next) => {
        const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 200) : '';
        const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        const collegeUserId = req.body?.collegeUserId ? String(req.body.collegeUserId).trim() : null;
        const department = req.body?.department ? String(req.body.department).trim().slice(0, 120) : null;
        const designation = req.body?.designation ? String(req.body.designation).trim().slice(0, 120) : null;
        const employeeCode = req.body?.employeeCode ? String(req.body.employeeCode).trim().slice(0, 80) : null;
        const specialization = req.body?.specialization ? String(req.body.specialization).trim().slice(0, 160) : null;

        try {
            if (!name) throw new ValidationError('Faculty name is required.');
            if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
                throw new ValidationError('A valid email address is required.');
            }
            if (password.length < 10 || Buffer.byteLength(password, 'utf8') > 72) {
                throw new ValidationError('Faculty password must be between 10 and 72 bytes.');
            }
            if (collegeUserId && !UUID_RE.test(collegeUserId)) {
                throw new ValidationError('Invalid college user identifier.');
            }

            const existing = await dbQuery('SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1', [email]);
            if (existing.rows.length) {
                throw new ConflictError('An account with this email already exists.');
            }

            const passwordHash = await bcrypt.hash(password, 12);
            let created;
            if (deps.query) {
                const userRes = await dbQuery(
                    `INSERT INTO users (name, email, password_hash, role, is_active)
                     VALUES ($1, $2, $3, 'faculty', TRUE)
                     RETURNING id, name, email, role, is_active, created_at`,
                    [name, email, passwordHash]
                );
                created = userRes.rows[0];
                await dbQuery(
                    `INSERT INTO faculty_profiles (user_id, college_user_id, department, designation, employee_code, specialization)
                     VALUES ($1, $2, $3, $4, $5, $6)`,
                    [created.id, collegeUserId, department, designation, employeeCode, specialization]
                );
            } else {
                const client = await getClient();
                try {
                    await client.query('BEGIN');
                    const userRes = await client.query(
                        `INSERT INTO users (name, email, password_hash, role, is_active)
                         VALUES ($1, $2, $3, 'faculty', TRUE)
                         RETURNING id, name, email, role, is_active, created_at`,
                        [name, email, passwordHash]
                    );
                    created = userRes.rows[0];
                    await client.query(
                        `INSERT INTO faculty_profiles (user_id, college_user_id, department, designation, employee_code, specialization)
                         VALUES ($1, $2, $3, $4, $5, $6)`,
                        [created.id, collegeUserId, department, designation, employeeCode, specialization]
                    );
                    await client.query('COMMIT');
                } catch (txErr) {
                    await client.query('ROLLBACK');
                    if (txErr?.code === '23505') {
                        throw new ConflictError('An account with this email already exists.');
                    }
                    throw txErr;
                } finally {
                    client.release();
                }
            }

            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'faculty_account',
                entityId: created.id,
                details: { collegeUserId, department, designation },
                ipAddress: req.ip || req.socket?.remoteAddress
            });

            res.status(201).json({ user: created });
        } catch (error) {
            next(error);
        }
    });

    router.get('/ai-usage', async (req, res, next) => {
        try {
            const days = Math.max(1, Math.min(365, Math.round(Number(req.query?.days || 30))));
            const usage = await aiUsageLoader(days);
            res.json({ ok: true, ...usage });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const adminRouter = createAdminRouter();
export default adminRouter;
