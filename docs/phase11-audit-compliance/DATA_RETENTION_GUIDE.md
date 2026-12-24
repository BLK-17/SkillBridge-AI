# Data Retention Guide — Module 7

## Core Principle: Zero Invented Legal Periods

All four seeded policies in `data_retention_policies` start **unconfigured**:

| `policy_key` | Target Table | Default Status | Default `retention_days` | Legal Hold Support |
| --- | --- | --- | --- | --- |
| `audit_logs` | `audit_log` | `unconfigured` | `NULL` | **Yes** (`legal_hold = TRUE` strictly preserved) |
| `webhook_deliveries` | `webhook_deliveries` | `unconfigured` | `NULL` | No |
| `evidence_access_logs` | `evidence_packet_access_logs` | `unconfigured` | `NULL` | No |
| `background_jobs_finished` | `background_jobs` (`completed`/`cancelled` only) | `unconfigured` | `NULL` | No |

## Safety Workflow

1. **Configure Policy (`PATCH /api/admin/compliance/retention/:policyKey`):** Authorized admin sets `retentionDays` (`30–3650`). Until set, cleanup is rejected with HTTP `422`.
2. **Dry-Run Preview (`GET /api/admin/compliance/retention/preview`):** Read-only scan returning `eligibleCount`, `protectedLegalHoldCount`, and `retainedCount`. Scheduled worker job `retention_eligibility_scan` runs previews only — **it never deletes rows**.
3. **Approval-Controlled Execution (`POST /api/admin/compliance/retention/execute`):**
   - Rejects with `403` unless `approved === true` AND `confirmationText === 'APPROVE_CLEANUP'`.
   - Executes inside a PostgreSQL transaction with `FOR UPDATE` policy lock and a hard `5000`-row batch cap.
   - Always filters `AND legal_hold = FALSE` on `audit_log`.
   - Persists execution outcome to `retention_cleanup_runs` AND writes a transactional `RETENTION_EXECUTE` event via `logCriticalAudit`.
