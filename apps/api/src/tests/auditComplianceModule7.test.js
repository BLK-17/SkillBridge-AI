import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query, pool } from '../services/db.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createAdminRouter } from '../routes/admin.js';
import { logAudit, sanitizeAuditDetails } from '../services/audit.js';
import { createTestFixtureContext } from './fixtures/dbTestFixtures.js';

function makeToken(userId, email, role) {
    return jwt.sign(
        { userId, email, role },
        process.env.JWT_SECRET || 'dev-secret-change-in-production',
        { expiresIn: '1h' }
    );
}

function fakeAuth(req, _res, next) {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) return next();
    try {
        req.user = jwt.verify(auth.slice(7), process.env.JWT_SECRET || 'dev-secret-change-in-production');
    } catch {
        return next();
    }
    return next();
}

test('Module 7 Unit — Secret, password, JWT, token, and header redaction in audit details', () => {
    const raw = {
        password: 'SuperSecretPassword!',
        accessToken: 'abc',
        refresh_token: 'xyz',
        signingSecret: 'sbwh_1234567890abcdef',
        authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiIxIn0.sig',
        safeNote: 'User updated profile with Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdef',
        nested: { apiKey: 'sk-live-secret', webhookSecret: 'whsec_test', keepMe: 'ok' }
    };
    const cleaned = sanitizeAuditDetails(raw);
    const serialized = JSON.stringify(cleaned);
    assert.ok(!serialized.includes('SuperSecretPassword!'));
    assert.ok(!serialized.includes('sk-live-secret'));
    assert.ok(!serialized.includes('whsec_test'));
    assert.ok(!serialized.includes('sbwh_1234567890abcdef'));
    assert.ok(!serialized.includes('eyJhbGciOiJIUzI1NiJ9'));
    assert.equal(cleaned.password, '[REDACTED]');
    assert.equal(cleaned.authorization, '[REDACTED]');
    assert.equal(cleaned.nested.keepMe, 'ok');
});

test('Module 7 Integration — RBAC, immutability trigger, alerts, retention dry-run/approval/legal-hold & health', async (t) => {
    const runTag = `m7-${crypto.randomUUID().slice(0, 8)}`;
    const fixtures = createTestFixtureContext(query);
    const extraUserIds = [];
    const createdAuditIds = [];
    const createdAlertIds = [];

    const app = express();
    app.use(express.json());
    app.use('/api/admin', fakeAuth, createAdminRouter());
    app.use(errorHandler);
    const srv = http.createServer(app);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const baseUrl = `http://127.0.0.1:${srv.address().port}`;

    t.after(async () => {
        await new Promise((r) => srv.close(r));
        try {
            if (createdAlertIds.length) {
                await query('DELETE FROM security_alerts WHERE id = ANY($1::uuid[])', [createdAlertIds]).catch(() => {});
            }
            await query('DELETE FROM security_alerts WHERE reason LIKE $1', [`%198.51.100.%`]).catch(() => {});
            await query("DELETE FROM retention_cleanup_runs WHERE policy_key = 'audit_logs' AND details->>'retentionDays' = '45'").catch(() => {});
            await query("UPDATE data_retention_policies SET retention_days = NULL, is_configured = FALSE, status = 'unconfigured', last_cleanup_at = NULL WHERE policy_key = 'audit_logs'").catch(() => {});
            if (createdAuditIds.length) {
                await query('DELETE FROM audit_log WHERE id = ANY($1::uuid[])', [createdAuditIds]).catch(() => {});
            }
            await query('DELETE FROM audit_log WHERE request_id LIKE $1 OR ip_address LIKE $2', [`${runTag}%`, '198.51.100.%']).catch(() => {});
            if (extraUserIds.length) {
                await query('DELETE FROM audit_log WHERE user_id = ANY($1::uuid[])', [extraUserIds]).catch(() => {});
                await query('DELETE FROM users WHERE id = ANY($1::uuid[])', [extraUserIds]).catch(() => {});
            }
            await fixtures.cleanup();
        } finally {
            try {
                const { getBullMqManager } = await import('../services/queue/bullmqAdapter.js');
                await getBullMqManager().closeAll();
            } catch {}
            await pool.end().catch(() => {});
        }
    });

    const req = async (path, { method = 'GET', token = null, body = undefined } = {}) => {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`${baseUrl}${path}`, {
            method, headers, body: body !== undefined ? JSON.stringify(body) : undefined
        });
        const text = await res.text();
        let json = null;
        try { json = JSON.parse(text); } catch { json = null; }
        return { status: res.status, text, data: json };
    };

    const adminUser = (await query(
        `INSERT INTO users (name, email, password_hash, role, is_active)
         VALUES ($1, $2, 'hash', 'admin', TRUE) RETURNING id, email`,
        [`${runTag} Admin`, `${runTag}@admin.test`]
    )).rows[0];
    extraUserIds.push(adminUser.id);
    const student = await fixtures.createStudentFixture({ name: `${runTag} Student` });

    const tokAdmin = makeToken(adminUser.id, adminUser.email, 'admin');
    const tokStudent = makeToken(student.id, student.email, 'student');

    // 1. Strict admin-only RBAC
    assert.equal((await req('/api/admin/audit-logs')).status, 401);
    assert.equal((await req('/api/admin/audit-logs', { token: tokStudent })).status, 403);
    assert.equal((await req('/api/admin/security-alerts', { token: tokStudent })).status, 403);
    assert.equal((await req('/api/admin/compliance/retention', { token: tokStudent })).status, 403);
    assert.equal((await req('/api/admin/compliance/health', { token: tokStudent })).status, 403);

    // 2. Audit persistence + request_id propagation + DB immutability trigger
    await logAudit({
        userId: adminUser.id,
        userEmail: adminUser.email,
        userRole: 'admin',
        action: 'ROLE_CHANGE',
        entityType: 'user_account',
        sourceModule: 'iam',
        status: 'success',
        severity: 'high',
        requestId: `${runTag}-req-1`,
        details: { previousRole: 'student', newRole: 'faculty', password: 'LEAKED_PASSWORD_CHECK' }
    });

    const filtered = await req(`/api/admin/audit-logs?requestId=${runTag}-req-1`, { token: tokAdmin });
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.items.length, 1);
    const rowId = filtered.data.items[0].id;
    createdAuditIds.push(rowId);
    assert.ok(!JSON.stringify(filtered.data).includes('LEAKED_PASSWORD_CHECK'), 'Password must be redacted');

    // DB trigger MUST block mutating immutable audit fields
    await assert.rejects(
        () => query("UPDATE audit_log SET action = 'TAMPERED' WHERE id = $1", [rowId]),
        /immutable/i
    );

    // Summary & CSV export
    const sum = await req('/api/admin/audit-logs/summary?days=30', { token: tokAdmin });
    assert.equal(sum.status, 200);
    assert.ok(sum.data.totals.totalEvents >= 1);
    const csv = await req(`/api/admin/audit-logs/export.csv?requestId=${runTag}-req-1`, { token: tokAdmin });
    assert.equal(csv.status, 200);
    assert.ok(csv.text.includes('ROLE_CHANGE'));

    // 3. Repeated failed-login threshold detection + alert lifecycle
    const testIp = `198.51.100.${10 + Math.floor(Math.random() * 200)}`;
    for (let i = 0; i < 6; i += 1) {
        await query(
            `INSERT INTO audit_log (action, entity_type, source_module, status, severity, ip_address, request_id)
             VALUES ('LOGIN_FAILED', 'session', 'auth', 'failure', 'warning', $1, $2)`,
            [testIp, `${runTag}-fail-${i}`]
        );
    }
    const scan = await req('/api/admin/security-alerts/scan', { method: 'POST', token: tokAdmin });
    assert.equal(scan.status, 200);
    const matchedAlert = scan.data.alerts.find((a) => a.reason.includes(testIp));
    assert.ok(matchedAlert, 'Expected repeated_failed_logins alert for test IP');
    createdAlertIds.push(matchedAlert.id);

    const ack = await req(`/api/admin/security-alerts/${matchedAlert.id}/acknowledge`, { method: 'PATCH', token: tokAdmin, body: { note: 'Investigating' } });
    assert.equal(ack.data.alert.status, 'acknowledged');
    const resv = await req(`/api/admin/security-alerts/${matchedAlert.id}/resolve`, { method: 'PATCH', token: tokAdmin, body: { note: 'False alarm' } });
    assert.equal(resv.data.alert.status, 'resolved');
    const reop = await req(`/api/admin/security-alerts/${matchedAlert.id}/reopen`, { method: 'PATCH', token: tokAdmin, body: { note: 'New events' } });
    assert.equal(reop.data.alert.status, 'reopened');

    // 4. Retention safety: unconfigured default, approval required, legal-hold protection
    const retPols = await req('/api/admin/compliance/retention', { token: tokAdmin });
    assert.equal(retPols.status, 200);
    const auditPol = retPols.data.policies.find((p) => p.policy_key === 'audit_logs');
    assert.equal(auditPol.is_configured, false, 'Default audit retention must be explicitly unconfigured');

    // Reject execute without approval
    const noApproval = await req('/api/admin/compliance/retention/execute', {
        method: 'POST', token: tokAdmin, body: { policyKey: 'audit_logs', approved: false }
    });
    assert.equal(noApproval.status, 403);

    // Reject execute on unconfigured policy even with approval
    const unconfExec = await req('/api/admin/compliance/retention/execute', {
        method: 'POST', token: tokAdmin, body: { policyKey: 'audit_logs', approved: true, confirmationText: 'APPROVE_CLEANUP' }
    });
    assert.equal(unconfExec.status, 422);

    // Configure 45-day retention + insert 1 old held row & verify legal hold protects it!
    const oldHeldId = (await query(
        `INSERT INTO audit_log (action, entity_type, source_module, status, severity, request_id, legal_hold, created_at)
         VALUES ('OLD_HELD_EVENT', 'session', 'auth', 'success', 'info', $1, TRUE, NOW() - INTERVAL '90 days')
         RETURNING id`,
        [`${runTag}-held`]
    )).rows[0].id;
    createdAuditIds.push(oldHeldId);

    const setPol = await req('/api/admin/compliance/retention/audit_logs', {
        method: 'PATCH', token: tokAdmin, body: { retentionDays: 45 }
    });
    assert.equal(setPol.status, 200);

    const prev = await req('/api/admin/compliance/retention/preview?policyKey=audit_logs', { token: tokAdmin });
    assert.ok(prev.data.previews[0].protectedLegalHoldCount >= 1);

    const exec = await req('/api/admin/compliance/retention/execute', {
        method: 'POST', token: tokAdmin,
        body: { policyKey: 'audit_logs', approved: true, confirmationText: 'APPROVE_CLEANUP' }
    });
    assert.equal(exec.status, 200);
    assert.ok(exec.data.run.rows_protected_legal_hold >= 1);

    // Confirm held row still exists!
    const stillThere = await query('SELECT id FROM audit_log WHERE id = $1', [oldHeldId]);
    assert.equal(stillThere.rows.length, 1, 'Legal-hold audit row MUST NEVER be deleted by retention cleanup');

    // 5. Read-only System, Worker, Queue & Maintenance Health
    const health = await req('/api/admin/compliance/health', { token: tokAdmin });
    assert.equal(health.status, 200);
    assert.equal(health.data.readOnly, true);
    assert.equal(health.data.postgres.ok, true);
    assert.equal(health.data.redis.ok, true);
    assert.ok(health.data.migrations.count >= 46);
    assert.equal((await req('/api/admin/workers/health', { token: tokAdmin })).status, 200);
    assert.equal((await req('/api/admin/queues/health', { token: tokAdmin })).status, 200);
    assert.equal((await req('/api/admin/maintenance/history', { token: tokAdmin })).status, 200);
});
