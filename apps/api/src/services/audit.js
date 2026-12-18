/**
 * Audit Trail Service
 * Pattern: QuizHub AuditLog entity → adapted for SkillBridge PostgreSQL
 *
 * Logs important platform actions for institutional compliance:
 * - Course additions/deletions
 * - Job posting CRUD
 * - Skill updates
 * - Roadmap generation
 * - Login events
 * - Profile changes
 * - AI generation events
 */

import { query } from './db.js';

/**
 * Log an auditable action.
 * @param {Object} params
 * @param {string} params.userId - UUID of the acting user (null for system)
 * @param {string} params.userEmail - Email of the acting user
 * @param {string} params.userRole - Role of the acting user
 * @param {string} params.action - Action verb: CREATE, UPDATE, DELETE, LOGIN, AI_GENERATE, etc.
 * @param {string} params.entityType - Entity category: course, skill, job_posting, roadmap, profile, etc.
 * @param {string} [params.entityId] - ID of the affected entity
 * @param {Object} [params.details] - Additional context (before/after state, reason, etc.)
 * @param {string} [params.ipAddress] - Client IP address
 */
export async function logAudit({
  userId = null,
  userEmail = null,
  userRole = null,
  action,
  entityType,
  entityId = null,
  details = null,
  ipAddress = null,
}) {
  try {
    await query(
      `INSERT INTO audit_log (user_id, user_email, user_role, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        userId,
        userEmail,
        userRole,
        action,
        entityType,
        entityId,
        details ? JSON.stringify(details) : null,
        ipAddress,
      ]
    );
  } catch (err) {
    // Audit logging should never crash the main request
    console.error('[AUDIT] Failed to log audit entry:', err.message);
  }
}

/**
 * Express middleware to automatically audit all write operations.
 * Attach after auth middleware so req.user is available.
 */
export function auditMiddleware(action, entityType) {
  return (req, _res, next) => {
    // Store audit context for the route handler to use after success
    req.audit = {
      action,
      entityType,
      log: async (entityId, details) => {
        await logAudit({
          userId: req.user?.userId || req.user?.id,
          userEmail: req.user?.email,
          userRole: req.user?.role,
          action,
          entityType,
          entityId: entityId ? String(entityId) : null,
          details,
          ipAddress: req.ip || req.socket?.remoteAddress,
        });
      },
    };
    next();
  };
}

/**
 * Retrieve audit log entries with filtering.
 * @param {Object} filters
 * @param {string} [filters.action] - Filter by action type
 * @param {string} [filters.entityType] - Filter by entity type
 * @param {string} [filters.userId] - Filter by user
 * @param {number} [filters.limit] - Max results (default 100)
 * @param {number} [filters.offset] - Pagination offset (default 0)
 */
export async function getAuditLogs({ action, entityType, userId, limit = 100, offset = 0 } = {}) {
  let sql = `SELECT id, user_id, user_email, user_role, action, entity_type, entity_id, details, ip_address, created_at
             FROM audit_log WHERE 1=1`;
  const params = [];
  let paramIndex = 1;

  if (action) {
    sql += ` AND action = $${paramIndex++}`;
    params.push(action);
  }
  if (entityType) {
    sql += ` AND entity_type = $${paramIndex++}`;
    params.push(entityType);
  }
  if (userId) {
    sql += ` AND user_id = $${paramIndex++}`;
    params.push(userId);
  }

  sql += ` ORDER BY created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
  params.push(limit, offset);

  const result = await query(sql, params);
  return result.rows;
}
