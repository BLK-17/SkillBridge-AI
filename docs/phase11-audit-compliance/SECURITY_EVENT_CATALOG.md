# Security Event Catalog — Module 7

All events persist into `audit_log` with automatic secret/password/JWT/token redaction via `sanitizeAuditDetails()`.

| Module (`source_module`) | Action | Entity Type | Default Severity | Trigger |
| --- | --- | --- | --- | --- |
| `auth` | `LOGIN` | `session` | `info` | Successful password login |
| `auth` | `LOGIN_FAILED` | `session` | `warning` | Invalid email/password (does not reveal account existence) |
| `auth` | `LOGIN_SUSPENDED` | `session` | `warning` | Suspended account login blocked |
| `iam` | `USER_ACTIVATE` / `USER_SUSPEND` | `user_account` | `high` | Admin status toggle (`target_user_id` recorded) |
| `iam` | `CREATE` | `faculty_account` | `info` | Admin faculty provisioning |
| `placement` | `CREATE` / `UPDATE` | `placement_drive`, `placement_stage`, `placement_offer` | `info` | Drive, stage, and offer/PPO lifecycle |
| `evidence` | `CREATE` / `REVOKE` / `ROTATE` | `evidence_packet` | `info`/`warning` | Evidence sharing lifecycle (access attempts in `evidence_packet_access_logs`) |
| `faculty` | `CREATE` / `UPDATE` / `UPDATE_STATUS` / `REVIEW` | `faculty_feedback`, `mentor_annotation`, `remediation_task`, `office_hour_*` | `info` | Faculty reviews, annotations, tasks, bookings |
| `cohort_readiness` | `RUN_AUDIT`, `ACKNOWLEDGE`, `RESOLVE`, `ASSIGN` | `cohort_audit_run`, `cohort_drift_alert`, `curriculum_intervention` | `info` | Audits, alerts, interventions |
| `connectors` | `CREATE`, `UPDATE`, `DELETE`, `ROTATE_SECRET`, `RETRY`, `EXPORT`, `REVOKE` | `webhook_endpoint`, `webhook_delivery`, `placement_report`, `naac_nba_report`, `calendar_feed_token` | `info`/`warning` | Webhooks, exports, iCal feeds |
| `compliance` | `LEGAL_HOLD_SET`/`RELEASED`, `SECURITY_ALERT_*`, `RETENTION_POLICY_UPDATED`, `RETENTION_EXECUTE`, `EXPORT` | `audit_log`, `security_alert`, `data_retention_policy`, `audit_log_summary` | `warning`/`high` | Critical governance operations (`logCriticalAudit`) |

## Database Immutability Trigger

`trg_audit_log_immutable` rejects any SQL `UPDATE` that modifies `action`, `entity_type`, `entity_id`, `details`, `status`, `severity`, `source_module`, or `created_at` — raising `audit_log entries are immutable and cannot be modified.` Legal-hold toggles and foreign-key `ON DELETE SET NULL` updates on `user_id`/`target_user_id` remain supported.
