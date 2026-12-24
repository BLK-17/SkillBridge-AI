import { Router } from 'express';
import { rateLimit } from '../middleware/rateLimiter.js';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { AppError, NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import { logAudit } from '../services/audit.js';
import { parsePagination, formatPaginated } from '../services/pagination.js';
import {
    createEvidencePacket,
    recordPacketAccessLog,
    renewEvidencePacket,
    resolvePublicPacketAccess,
    verifyPacketIntegrity
} from '../services/evidencePacketService.js';
import { dispatchPlacementNotification } from '../services/placementNotificationHelper.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertUuid(value, label = 'identifier') {
    if (typeof value !== 'string' || !UUID_RE.test(value)) {
        throw new ValidationError(`Invalid ${label}.`);
    }
    return value;
}

export function createEvidencePacketsRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.post('/', requireRole('student', 'industry', 'college', 'admin'), async (req, res, next) => {
        try {
            const body = req.body || {};
            const requestedStudentId = body.studentId || (req.user.role === 'student' ? req.user.userId : '');
            const studentId = assertUuid(String(requestedStudentId), 'student identifier');

            if (req.user.role === 'student' && studentId !== req.user.userId) {
                throw new AppError('Students can only generate evidence packets for their own profile.', 403, 'FORBIDDEN');
            }
            if (req.user.role === 'college') {
                const enrollCheck = await dbQuery(
                    `SELECT id FROM college_enrollments WHERE college_id = $1 AND student_id = $2 AND status = 'approved' LIMIT 1`,
                    [req.user.userId, studentId]
                );
                if (!enrollCheck.rows.length) {
                    throw new AppError('Student is not enrolled and approved at your institution.', 403, 'ENROLLMENT_REQUIRED');
                }
            }

            const result = await createEvidencePacket({
                studentId,
                createdByUserId: req.user.userId,
                creatorRole: req.user.role,
                title: body.title,
                targetRole: body.targetRole || null,
                includedSections: body.includedSections,
                expiryDays: body.expiryDays,
                passcode: body.passcode || null,
                dbQuery
            });

            logAudit({
                userId: req.user.userId,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'evidence_packet',
                entityId: result.packet.id,
                details: { studentId, passcodeProtected: result.passcodeProtected, expiresAt: result.packet.expires_at }
            });

            if (req.user.userId !== studentId) {
                dispatchPlacementNotification({
                    userId: studentId,
                    title: 'Evidence Packet Created',
                    message: `An authorized evidence packet ("${result.packet.title}") was created for your profile.`,
                    link: '/student/passport',
                    category: 'evidence',
                    eventType: 'evidence_packet_created',
                    metadata: { packetId: result.packet.id }
                });
            }

            res.status(201).json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get('/', requireRole('student', 'industry', 'college', 'admin'), async (req, res, next) => {
        try {
            const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 100 });
            const params = [];
            let whereSql = 'WHERE 1=1';

            if (req.user.role === 'student') {
                params.push(req.user.userId);
                whereSql = `WHERE ep.student_id = $${params.length}`;
            } else if (req.user.role === 'industry' || req.user.role === 'college') {
                params.push(req.user.userId);
                whereSql = `WHERE ep.created_by = $${params.length}`;
            }

            const countRes = await dbQuery(`SELECT COUNT(*)::int AS total FROM evidence_packets ep ${whereSql}`, params);
            const total = Number(countRes.rows?.[0]?.total || 0);

            const dataParams = [...params, limit, offset];
            const rowsRes = await dbQuery(
                `SELECT ep.id, ep.student_id, u.name AS student_name, ep.created_by, ep.title, ep.target_role,
                        ep.token_prefix, ep.included_sections, ep.evidence_summary, ep.manifest_version,
                        ep.integrity_digest, ep.access_policy, (ep.passcode_hash IS NOT NULL) AS passcode_protected,
                        ep.expires_at, ep.revoked_at, ep.view_count, ep.last_viewed_at, ep.created_at, ep.renewed_at
                 FROM evidence_packets ep
                 INNER JOIN users u ON u.id = ep.student_id
                 ${whereSql}
                 ORDER BY ep.created_at DESC
                 LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
                dataParams
            );

            res.json(formatPaginated(rowsRes.rows, total, { page, limit }));
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id', requireRole('student', 'industry', 'college', 'admin'), async (req, res, next) => {
        try {
            const id = assertUuid(req.params.id, 'packet identifier');
            const ownerClause = req.user.role === 'admin'
                ? ''
                : req.user.role === 'student'
                    ? 'AND ep.student_id = $2'
                    : 'AND ep.created_by = $2';
            const params = req.user.role === 'admin' ? [id] : [id, req.user.userId];
            const pktRes = await dbQuery(
                `SELECT ep.*, u.name AS student_name
                 FROM evidence_packets ep
                 INNER JOIN users u ON u.id = ep.student_id
                 WHERE ep.id = $1 ${ownerClause}
                 LIMIT 1`,
                params
            );
            const packet = pktRes.rows?.[0];
            if (!packet) throw new NotFoundError('Evidence packet');

            const integrity = await verifyPacketIntegrity(packet, dbQuery);
            res.json({
                packet: {
                    id: packet.id,
                    studentId: packet.student_id,
                    studentName: packet.student_name,
                    title: packet.title,
                    targetRole: packet.target_role,
                    tokenPrefix: packet.token_prefix,
                    includedSections: packet.included_sections,
                    evidenceSummary: packet.evidence_summary,
                    manifestVersion: packet.manifest_version,
                    integrityDigest: packet.integrity_digest,
                    accessPolicy: packet.access_policy,
                    passcodeProtected: Boolean(packet.passcode_hash),
                    expiresAt: packet.expires_at,
                    revokedAt: packet.revoked_at,
                    viewCount: packet.view_count,
                    lastViewedAt: packet.last_viewed_at,
                    createdAt: packet.created_at,
                    renewedAt: packet.renewed_at,
                    snapshotPayload: packet.snapshot_payload
                },
                integrity
            });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:id/revoke', requireRole('student', 'industry', 'college', 'admin'), async (req, res, next) => {
        try {
            const id = assertUuid(req.params.id, 'packet identifier');
            const ownerClause = req.user.role === 'admin'
                ? ''
                : 'AND (created_by = $2 OR student_id = $2)';
            const params = req.user.role === 'admin' ? [id] : [id, req.user.userId];
            const updated = await dbQuery(
                `UPDATE evidence_packets
                 SET revoked_at = COALESCE(revoked_at, NOW()), updated_at = NOW()
                 WHERE id = $1 ${ownerClause}
                 RETURNING id, title, revoked_at`,
                params
            );
            if (!updated.rows.length) throw new NotFoundError('Evidence packet');

            await recordPacketAccessLog({
                packetId: id,
                viewerUserId: req.user.userId,
                attemptType: 'revoke',
                status: 'revoked',
                isRevoked: true,
                dbQuery
            });
            logAudit({
                userId: req.user.userId,
                userRole: req.user.role,
                action: 'UPDATE',
                entityType: 'evidence_packet_revoke',
                entityId: id,
                details: { revokedAt: updated.rows[0].revoked_at }
            });
            res.json({ packet: updated.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:id/renew', requireRole('student', 'industry', 'college', 'admin'), async (req, res, next) => {
        try {
            const id = assertUuid(req.params.id, 'packet identifier');
            const result = await renewEvidencePacket({
                packetId: id,
                actorUserId: req.user.userId,
                actorRole: req.user.role,
                expiryDays: req.body?.expiryDays,
                dbQuery
            });
            logAudit({
                userId: req.user.userId,
                userRole: req.user.role,
                action: 'UPDATE',
                entityType: 'evidence_packet_renew',
                entityId: id,
                details: { expiresAt: result.packet.expires_at }
            });
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id/access-logs', requireRole('student', 'industry', 'college', 'admin'), async (req, res, next) => {
        try {
            const id = assertUuid(req.params.id, 'packet identifier');
            const ownerClause = req.user.role === 'admin'
                ? ''
                : req.user.role === 'student'
                    ? 'AND student_id = $2'
                    : 'AND created_by = $2';
            const ownerParams = req.user.role === 'admin' ? [id] : [id, req.user.userId];
            const ownCheck = await dbQuery(`SELECT id FROM evidence_packets WHERE id = $1 ${ownerClause} LIMIT 1`, ownerParams);
            if (!ownCheck.rows.length) throw new NotFoundError('Evidence packet');

            const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
            const params = [id];
            const where = ['packet_id = $1'];
            if (req.query.status) {
                params.push(String(req.query.status).trim().toLowerCase());
                where.push(`status = $${params.length}`);
            }
            if (req.query.attemptType) {
                params.push(String(req.query.attemptType).trim().toLowerCase());
                where.push(`attempt_type = $${params.length}`);
            }
            const whereSql = where.join(' AND ');
            const countRes = await dbQuery(`SELECT COUNT(*)::int AS total FROM evidence_packet_access_logs WHERE ${whereSql}`, params);
            const total = Number(countRes.rows?.[0]?.total || 0);

            const logsRes = await dbQuery(
                `SELECT id, packet_id, viewer_user_id, attempt_type, status, passcode_status,
                        is_expired, is_revoked, integrity_valid, ip_address, user_agent, metadata, accessed_at
                 FROM evidence_packet_access_logs
                 WHERE ${whereSql}
                 ORDER BY accessed_at DESC
                 LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
                [...params, limit, offset]
            );

            res.json(formatPaginated(logsRes.rows, total, { page, limit }));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export function createPublicEvidenceRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const limiter = rateLimit({
        windowMs: 60 * 1000,
        max: Number(deps.maxPerMinute || 30),
        keyBy: 'ip',
        prefix: 'evidence_pub:',
        ...(deps.rateLimitBackend ? { backend: deps.rateLimitBackend } : {})
    });

    router.use(limiter);

    router.get('/:token', async (req, res, next) => {
        try {
            const passcode = req.headers['x-evidence-passcode'] || null;
            const outcome = await resolvePublicPacketAccess({
                rawToken: req.params.token,
                passcode: passcode ? String(passcode) : null,
                viewerUser: req.user || null,
                ipAddress: req.ip || null,
                userAgent: req.headers['user-agent'] || null,
                attemptType: 'view',
                dbQuery
            });
            res.setHeader('Cache-Control', 'no-store');
            if (!outcome.ok) {
                return res.status(outcome.httpStatus).json({
                    error: { message: outcome.message, code: outcome.code },
                    passcodeRequired: Boolean(outcome.passcodeRequired),
                    meta: outcome.meta || null
                });
            }
            return res.json({ packet: outcome.packet });
        } catch (error) {
            return next(error);
        }
    });

    router.post('/:token/verify', async (req, res, next) => {
        try {
            const passcode = req.body?.passcode;
            const outcome = await resolvePublicPacketAccess({
                rawToken: req.params.token,
                passcode: passcode != null ? String(passcode) : null,
                viewerUser: req.user || null,
                ipAddress: req.ip || null,
                userAgent: req.headers['user-agent'] || null,
                attemptType: 'verify_passcode',
                dbQuery
            });
            res.setHeader('Cache-Control', 'no-store');
            if (!outcome.ok) {
                return res.status(outcome.httpStatus).json({
                    error: { message: outcome.message, code: outcome.code },
                    passcodeRequired: Boolean(outcome.passcodeRequired)
                });
            }
            return res.json({ packet: outcome.packet });
        } catch (error) {
            return next(error);
        }
    });

    return router;
}

export const evidencePacketsRouter = createEvidencePacketsRouter();
export const publicEvidenceRouter = createPublicEvidenceRouter();
export default evidencePacketsRouter;
