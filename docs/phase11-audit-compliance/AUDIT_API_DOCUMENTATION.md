# Module 7 API Documentation — Audit, Security Alerts, Retention & Health

All endpoints are mounted under `/api/admin` and strictly protected by `authenticateToken` + `requireRole('admin')`. Non-admin roles receive `403`; unauthenticated calls receive `401`.

## 1. Audit Logs

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/audit-logs/summary?days=30` | Real DB KPIs (`totalEvents`, `successfulLogins`, `failedLogins`, `permissionChanges`, `documentExports`, `highSeverityEvents`, `evidenceAccessEvents`, `failedBackgroundJobs`, `openSecurityAlerts`, `maintenanceRuns`), module breakdown, and daily trend |
| `GET` | `/api/admin/audit-logs/export.csv` | Formula-safe RFC 4180 CSV summary export (capped at 100 rows; audited as `EXPORT`) |
| `GET` | `/api/admin/audit-logs` | Paginated search (`actor`, `targetUser`, `action`, `entityType`, `module`, `status`, `severity`, `requestId`, `fromDate`, `toDate`, `sort`, `page`, `limit`) |
| `GET` | `/api/admin/audit-logs/:id` | Single event record with sanitized `details` |
| `PATCH` | `/api/admin/audit-logs/:id/legal-hold` | Toggle `legal_hold` (`{ legalHold: boolean }`); logs critical audit event |

## 2. Security Alerts

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/security-alerts` | List alerts (`status`, `severity`) |
| `POST` | `/api/admin/security-alerts/scan` | Execute configurable threshold scan (failed logins, passcode failures, export bursts) |
| `GET` | `/api/admin/security-alerts/:id` | Single alert record with supporting event IDs |
| `PATCH` | `/api/admin/security-alerts/:id/acknowledge` | Transition to `acknowledged` + investigation note (critically audited) |
| `PATCH` | `/api/admin/security-alerts/:id/resolve` | Transition to `resolved` + note (critically audited) |
| `PATCH` | `/api/admin/security-alerts/:id/reopen` | Transition to `reopened` + note (critically audited) |

## 3. Data Retention Management

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/compliance/retention` | Lists policies (`is_configured = FALSE` by default) |
| `PATCH` | `/api/admin/compliance/retention/:policyKey` | Update `retentionDays` (`30–3650` or `null`) and `legalHoldEnabled` |
| `GET` | `/api/admin/compliance/retention/preview` | Dry-run preview returning `eligibleCount`, `protectedLegalHoldCount`, `retainedCount` (zero mutations) |
| `POST` | `/api/admin/compliance/retention/execute` | Requires `{ policyKey, approved: true, confirmationText: 'APPROVE_CLEANUP' }` + configured policy; batch-capped at `5000` rows; strictly preserves `legal_hold = TRUE` rows |
| `GET` | `/api/admin/compliance/retention/history` | Cleanup execution ledger |

## 4. Read-Only System, Worker, Queue & Maintenance Health

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/compliance/health` | Consolidated read-only PostgreSQL latency/pool, Redis health, migration version, queues, workers, and retention config count |
| `GET` | `/api/admin/workers/health` | Recorded `worker_heartbeats` liveness |
| `GET` | `/api/admin/queues/health` | Live BullMQ queue status + PostgreSQL `background_jobs` projection counts |
| `GET` | `/api/admin/maintenance/history` | Historical `system_maintenance_runs` entries |
