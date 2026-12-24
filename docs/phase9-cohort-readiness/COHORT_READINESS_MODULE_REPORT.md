# Module 5 Report — Cohort Readiness & Skill Drift Alerts

## Phase 9 | SIH26134 | SkillBridge AI

### Executive Summary

Module 5 delivers a database-driven **Cohort Readiness & Skill Drift Intelligence Engine** integrated directly into the existing SkillBridge AI React 19 + Express 5 + PostgreSQL 18.7 + Redis/BullMQ architecture. Existing Modules 1–4, `EarlyWarningSystem.jsx`'s legacy `/intelligence/early-warning` Market Warning Signals view, and the existing PostgreSQL Coding Arena queue remain completely preserved.

### What Was Delivered

1. **Additive, Idempotent Migration (`045_cohort_readiness_and_drift_intelligence.sql`)**
   - Extended `cohort_drift_alerts` (`cohort_id`, `department`, `target_role`, verified/below-threshold/insufficient-evidence counts, `avg_verified_confidence`, `alert_window_type`, `classification_reason`, `data_source_summary`, lifecycle fields `status`, `acknowledged_*`, `assigned_to`, `resolved_*`, `internal_notes`, `'insufficient_data'` severity).
   - Recreated `idx_cohort_drift_alerts_unique_week` to scope snapshots by `(college_user_id, cohort_branch, COALESCE(cohort_year, 0), COALESCE(target_role, ''), skill_id, snapshot_week)`.
   - Added `cohort_drift_alert_history` (immutable status/severity transition audit log).
   - Extended `curriculum_interventions` (`cohort_branch`, `cohort_year`, `target_role`, `priority`, `expected_hours`, `observed_demand_pct`, `approval_status`, `approved_*`, `scheduled_for`, `completion_evidence`, `completed_at`, `remediation_task_count`).
   - Added `cohort_audit_runs` (scheduled weekly and manual audit ledger with `idempotency_key` deduplication).
   - Applied cleanly and idempotently to both `skillbridge_test` and `skillbridge` (`92` tables, `44` migrations, `3` users in each DB).

2. **Backend Intelligence & Worker Services**
   - [cohortReadinessService.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/cohortReadinessService.js): Skill alias resolver (`skill_aliases` + fallback map), real DB market requirement aggregator (`job_postings`, `job_posting_skills`, `skill_demand_scores`, college-owned `placement_drives`), verified skill mastery engine (strictly excluding `self_reported` skills!), pure `classifyDriftSeverity()` implementing the PDF's six-week `> 40%` critical rule, college-isolated cohort discovery, alert lifecycle + history + reopening, curriculum intervention approval/assignment/remediation-task generation, and student-isolated skill-gap recommendations.
   - [cohortAuditWorker.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/cohortAuditWorker.js): Session-level advisory-locked cohort audit runner (`pg_try_advisory_lock` + `pg_advisory_unlock` in `finally`), BullMQ processor registration on existing `QUEUE_NAMES.COHORT_ANALYTICS` (`'cohort-analytics'`), timezone-aware weekly repeatable cron scheduler (`COHORT_AUDIT_CRON || '0 2 * * 1'`, `Asia/Kolkata`), and non-blocking drift notifications via `dispatchPlacementNotification` (`category: 'cohort_drift'`, SMTP-gated).

3. **Express API Routers**
   - Created [cohortReadiness.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/routes/cohortReadiness.js) mounted at `/api/college/me` ahead of `collegeRouter` (role: `college`, rate-limited audit trigger + `logAudit`).
   - Extended [faculty.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/routes/faculty.js) with `GET /api/faculty/drift-alerts`, `GET /api/faculty/interventions`, and `PATCH /api/faculty/interventions/:id`.
   - Extended [studentMentoring.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/routes/studentMentoring.js) with student-isolated `GET /api/students/me/skill-gaps` and `GET /api/students/me/learning-recommendations`.

4. **Frontend UI Upgrades**
   - Created [CohortReadinessPanel.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/components/college/CohortReadinessPanel.jsx) (`Readiness & Heatmap`, `Drift Alerts`, `Interventions`, `Audit Runs`) with data freshness disclosure, verified mastery heatmap, role readiness cards, emerging skills, alert acknowledge/resolve, intervention approval/faculty assignment/student task creation/evidence-backed completion, and audit history.
   - Upgraded [EarlyWarningSystem.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/components/college/EarlyWarningSystem.jsx) with top-level `<Tabs activeKey=...>` mounting `CohortReadinessPanel` while preserving the existing `Market Warning Signals` view.
   - Extended [Faculty.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/pages/Faculty.jsx) and [Layout.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/components/Layout.jsx) with a **Cohort Drift** tab.
   - Extended [TodayAction.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/components/student/TodayAction.jsx) with a personal readiness summary from `/api/students/me/skill-gaps`.

### Real Defects Caught & Fixed

- **`bullmqAdapter.js` line 177:** BullMQ `6.x` strictly rejects `:` inside custom `jobId` values (`Error: Custom Id cannot contain :`). Changed `${resolvedQueue}:${idempotencyKey}` to `${resolvedQueue}__${String(idempotencyKey).replaceAll(':', '_')}`.
- **`cohortAuditWorker.js`:** Switched from transaction-scoped `pg_try_advisory_xact_lock` (without open transaction) to session-scoped `pg_try_advisory_lock` with guaranteed `pg_advisory_unlock` in `finally`, preventing silent lock release and pool deadlocks.

### Data Source & Limitation Disclosure

- Local job market data currently uses the seeded `job_postings` (`12` rows, `source = 'industry_demo'`), `job_posting_skills`, and `skill_demand_scores` (`62` rows). External live job-board feeds/APIs are not configured; the API and UI explicitly disclose `marketFreshness.status = 'limited_demo'` whenever only local demo records are matched.
- Modules 6–8 have **not** been started. No Git commits, pushes, or Render deployments were performed.
- **Delivery archive (`AGENTS.md`):** `../SkillBridge-AI-Complete.zip` is not currently present beside the checkout and requires an offline PostgreSQL snapshot stop to refresh.
