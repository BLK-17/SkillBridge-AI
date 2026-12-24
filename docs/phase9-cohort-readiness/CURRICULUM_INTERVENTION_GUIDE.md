# Curriculum Intervention & Automated Audit Guide — Module 5

## 1. Automated Weekly Audits (BullMQ + Redis)

- Queue: existing `QUEUE_NAMES.COHORT_ANALYTICS` (`'cohort-analytics'`), `concurrency: 1`, `attempts: 2`, exponential backoff (`5000 ms`).
- Job type: `cohort_readiness_audit`.
- Repeatable schedule (`scheduleWeeklyCohortAudit`): default cron `0 2 * * 1` (`COHORT_AUDIT_CRON`), timezone `Asia/Kolkata` (`APP_TIMEZONE`).
- **Concurrency & Duplicate Protection:**
  - Session-level PostgreSQL advisory lock (`pg_try_advisory_lock` / `pg_advisory_unlock`) prevents overlapping audits for the same college/branch/year/role.
  - `cohort_audit_runs.idempotency_key` (`UNIQUE`) deduplicates repeated enqueue requests for the same week & trigger type.
  - BullMQ `jobId` uses `__` separator (`${resolvedQueue}__${idempotencyKey}`) because BullMQ `6.x` rejects `:` inside custom job IDs.
  - `cohort_drift_alerts` unique index prevents duplicate alert rows per `(college_user_id, cohort_branch, cohort_year, target_role, skill_id, snapshot_week)`.

## 2. Alert Lifecycle & History

- Newly detected alerts start as `status = 'open'` and write an entry in `cohort_drift_alert_history`.
- College admins can `acknowledge` (optionally assigning a same-college faculty mentor) and `resolve` alerts.
- Subsequent weekly/manual audits leave unchanged alerts untouched (no duplicate notifications). If a previously `resolved` alert still exhibits a `moderate` or `critical` gap on re-audit, it automatically transitions to `status = 'reopened'` and records a history row.

## 3. Curriculum Intervention Workflow

1. **Generation:** For each newly created `moderate` or `critical` drift alert, the audit worker creates a `planned` `curriculum_interventions` row linked to `drift_alert_id`, `skill_id`, cohort, target role, priority, expected duration, and observed demand score (e.g., *Docker Practical Deployment Workshop*, *Weekend AWS Cloud Architecture Workshop*, *React Performance Optimization Training*, *System Design Practice Programme*, *Backend API Security Workshop*).
2. **Admin Approval:** College admins review interventions in `EarlyWarningSystem.jsx` (`Interventions` tab) to approve, reject, edit, or schedule.
3. **Faculty Assignment & Module 4 Integration:** Assigning an intervention (`POST /api/college/me/interventions/:id/assign`) validates same-college faculty membership. When `createRemediationTasks: true`, deduplicated `remediation_tasks` (`source_type = 'drift_alert'`) are created for every student lacking verified mastery in that skill, surfacing directly in the student's `TodayAction.jsx` queue and Faculty portal (`Cohort Drift` & `Remediation` tabs).
4. **Evidence-Backed Completion:** Neither admins nor faculty can silently auto-complete an intervention — `PATCH` with `status: 'completed'` returns HTTP `422` unless `completionEvidence` (attendance log, workshop summary, deliverable link) is provided.

## 4. Notifications

Moderate/critical drift alerts, faculty intervention assignments, and new student skill recommendations dispatch non-blocking in-app notifications via `dispatchPlacementNotification(..., category: 'cohort_drift')`. Email jobs enqueue only when `SMTP_HOST` is configured.
