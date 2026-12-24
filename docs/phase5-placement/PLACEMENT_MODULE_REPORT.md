# SkillBridge AI — Phase 5 Module 1: Placement Drive & Offer Tracker Report

## 1. Summary

Module 1 (**Placement Drive & Offer Tracker**) from `SkillBridge-AI.pdf` (§2.1) is implemented end-to-end across PostgreSQL, Express 5, BullMQ/notifications, and React 19 + Vite, while preserving all existing APIs, security controls, and the PostgreSQL Coding Arena queue (`coding_judge_jobs`).

- **Module scope delivered:** Module 1 only (Modules 2–8 intentionally not started).
- **Database state:** Primary dev database `skillbridge` (verified empty prior to init) initialized through `schema.sql`–`041_placement_drive_offer_tracker.sql`; isolated test database `skillbridge_test` migrated identically (`86` tables, `40` migrations tracked in `skillbridge_migrations`). Zero `pgvector` extension migration added in Module 1.
- **Git / deployment policy:** No commits, no pushes, no branch/remote changes, no Render deployment.

---

## 2. Database Changes (`041_placement_drive_offer_tracker.sql`)

Registered in `apps/api/src/initDb.js` and applied idempotently to both `skillbridge_test` and `skillbridge`.

| Object | Change | Purpose |
| :--- | :--- | :--- |
| `placement_drives` | Added `job_description`, `location`, `employment_type` (`full_time`, `internship`, `ppo`, `contract`), `vacancies` (`NULL` or `> 0`), `selection_process` (JSONB), `allow_withdrawal_until_stage`, `published_at`. Expanded `placement_drives_status_check` to `('draft','planned','open','closed','completed','cancelled')`. Added indexes `idx_placement_drives_status_deadline` and `idx_placement_drives_tier`. | Full drive lifecycle, search/filter/sort pagination, and publication tracking. |
| `placement_offers` | Added `issue_date` (`DATE DEFAULT CURRENT_DATE`), `expiry_date` (`DATE`), `joining_date` (`DATE`), `remarks` (`TEXT`), and `placement_offers_expiry_after_issue_check` (`expiry_date IS NULL OR expiry_date >= issue_date`). | Offer lifecycle metadata, validity dates, and audit remarks. |
| `college_placement_policies` | New table keyed by `college_user_id` with `block_on_tier1_accept`, `block_on_dream_accept`, `allow_dream_upgrade_after_tier1`, `allow_ppo_block`, `withdrawal_cutoff_stage`, `min_ctc_upgrade_lpa`, timestamps, and `college_placement_policies_updated_at` trigger. | Configurable institutional offer-conflict & withdrawal rules (no hardcoded single-college policy). |

---

## 3. Files Created & Modified

### Created
- `apps/api/src/sql/041_placement_drive_offer_tracker.sql`
- `apps/api/src/services/placementEligibilityService.js`
- `apps/api/src/services/placementNotificationHelper.js`
- `apps/api/src/routes/studentDrives.js`
- `apps/web/src/components/student/PlacementDrivesHub.jsx`
- `apps/api/src/tests/placementModule1.test.js`
- `apps/web/src/tests/placement-drives-ui.test.js`

### Modified
- `apps/api/src/initDb.js` — Registered `041_placement_drive_offer_tracker.sql`.
- `apps/api/src/services/placementDriveService.js` — Added filtered list, KPI summary, drive update, placement policy CRUD, student drives/detail, transactional `applyToDrive` (advisory lock + `eligibility_snapshot` + stage event), transactional `withdrawApplication`, `listStudentApplications`, `listDriveApplicants`, transactional `transitionApplicantStage`, `createPlacementOffer`, `listCollegeOffers`, `updatePlacementOffer`, `listStudentOffers`, and transactional `respondToPlacementOffer` (advisory lock + `FOR UPDATE` + `tier1_placed = TRUE` + `placement_outcomes` LMI sync). Preserved existing `listCollegeCompanies`, `upsertCollegeCompany`, `listPlacementDrives`, and `createPlacementDrive` positional SQL params for backward compatibility.
- `apps/api/src/routes/collegeDrives.js` — Added static routes (`/summary`, `/policy`, `/offers`, `/offers/:offerId`) ahead of `/:driveId`, plus `GET /:driveId`, `PUT /:driveId`, `GET /:driveId/eligible-students`, `GET /:driveId/applicants`, `PATCH /:driveId/applicants/:studentId/stage`, `POST /:driveId/offers`, expanded `PATCH /:driveId/status` with audit & cohort publish notifications, and preserved legacy `POST /:driveId/register`.
- `apps/api/src/server.js` — Mounted `studentDrivesRouter` at `/api/student` ahead of `studentRouter` (no route collisions).
- `apps/web/src/components/college/PlacementDrivesCenter.jsx` — Upgraded TPO dashboard with live KPI cards, search/status/tier/sort/pagination, 17+ field Create/Edit Drive modal, status confirmation modal, Policy Rules modal, Drive Detail Drawer (Overview, Eligible Students, Applicants & 7-stage Pipeline with inline transitions + timeline modal + Extend Offer, Offers & PPO with revoke).
- `apps/web/src/pages/Student.jsx` — Wired lazy `PlacementDrivesHub` under section `'drives'`.
- `apps/web/src/components/Layout.jsx` — Added `['drives', 'Placement Drives', Building2]` navigation item for students.

---

## 4. Verification Fixes Applied During Phase 5 Testing

1. **Sequential transaction queries (eliminated `pg@9.0` deprecation warnings):**
   - Replaced `Promise.all` over `dbQuery` inside `loadStudentEligibilityContext` (`apps/api/src/services/placementEligibilityService.js`) and `respondToPlacementOffer` (`apps/api/src/services/placementDriveService.js`) with sequential `await` calls so transaction-bound `pg.Client` handles never overlap queries.
2. **UI design-system & Tailwind token alignment:**
   - Replaced unsupported `activeTab` prop with `activeKey` on `<Tabs>` in both `PlacementDrivesCenter.jsx` and `PlacementDrivesHub.jsx` so controlled drawer/tab switching works deterministically.
   - Replaced unsupported `Badge` variant `'rose'` (which fell back to teal in `UI.jsx`) with `'coral'`.
   - Replaced nonexistent Tailwind color scale classes (`teal-50/200/600/700/800/900`, which are shadowed by flat `teal: '#2F6F62'` in `apps/web/tailwind.config.js`) and `rose-*` classes with project tokens (`teal`, `tealDark`, `tealLight`, `coral`, `coralLight`).
   - Sized Drive Create/Edit modal and both Detail Drawers to `size="lg"`.
3. **Cross-college & draft drive read guard:**
   - Updated `getStudentDriveDetail` in `apps/api/src/services/placementDriveService.js` to return `404` when a student without an existing application requests a non-open drive (`draft`/`planned`/`closed`/`cancelled`) or a drive from a college where they do not hold approved enrollment.
4. **Status-publish notification & audit parity:**
   - Updated `PATCH /api/college/drives/:driveId/status` in `apps/api/src/routes/collegeDrives.js` to write an audit log and invoke `notifyEligibleCohortAsync` when transitioning a drive into `'open'` (outside mock mode).

---

## 5. Notifications & LMI Feedback Integration

- **Notifications (`placementNotificationHelper.js`):**
  - Dispatches asynchronously via `setImmediate` so HTTP requests never block on notification delivery.
  - Respects `notification_preferences` (`in_app_enabled`, `email_enabled`) and writes durable rows to `notifications` with `category = 'drives'`.
  - Calls `enqueueManagedJob` on BullMQ queue `notifications-email` **only when `process.env.SMTP_HOST` is configured** — preventing dead-letter / orphan email jobs when SMTP is absent.
  - Triggered for drive publication (`notifyEligibleCohortAsync`), application submission, stage transitions (`candidate_shortlisted` / `stage_updated`), offer extension, and offer accept/decline.
- **LMI Feedback Loop:**
  - When a student accepts an offer inside `respondToPlacementOffer`, the same PostgreSQL transaction sets `lmi_synced_at = NOW()` on `placement_offers`, updates `student_profiles.tier1_placed = TRUE` for `tier_1`/`dream` offers, advances the registration stage to `selected` (or `ppo_accepted` for PPO), appends a `placement_drive_stage_events` entry, and inserts a `placement_outcomes` record (`source: 'placement_offer'`, salary converted to INR from LPA).

---

## 6. Security & Integrity Controls

- Strict RBAC via `requireRole('college')` and `requireRole('student')`.
- College ownership enforced in SQL (`college_user_id = req.user.userId`) on every TPO read/write endpoint; cross-college access returns `404`.
- Students can read/respond only to their own applications and offers (`student_id = req.user.userId`).
- Eligibility is computed exclusively on the server and snapshotted in `placement_drive_registrations.eligibility_snapshot` on apply.
- `self_reported` skills and `self_reported` assessments contribute **0%** to verified skill confidence.
- Concurrent applications and offer acceptances for the same student serialize via `pg_advisory_xact_lock(hashtext('placement_student:' || $1))` + `FOR UPDATE` row locks + PostgreSQL unique constraint handling (`23505`).
- Audit events written via `logAudit` for drive create/update/status, application create/withdraw, stage transition, and offer create/update/response.

---

## 7. Known Gaps & Operational Notes

- **Delivery archive (`AGENTS.md`):** No `../SkillBridge-AI-Complete.zip` archive exists beside the checkout yet; refreshing it with a stopped-PostgreSQL offline snapshot via `scripts/package-full-project.py --db-snapshot <offline-copy>` was deferred during Phase 5 verification so running local databases stayed online until requested.
- **Deadline reminder scheduler:** `dispatchPlacementNotification` supports immediate event-driven notifications; periodic cron reminders for upcoming deadlines are left for Module 6/8 connector & worker scheduling.
- **SMTP email worker:** Outbound email delivery requires configuring `SMTP_HOST` and credentials; when unconfigured, email status is cleanly recorded as `'skipped'`.
- **Pre-existing warning outside Module 1:** Two pre-existing mock-interview tests emit a `pg@9.0` `DeprecationWarning` on overlapping `client.query()` calls; Module 1 emits zero deprecation warnings.

---

## 8. Approval Gate

Phase 5 **Module 1 (Placement Drive & Offer Tracker)** is complete, verified against live PostgreSQL `skillbridge_test` and Redis `7.4.12`, and ready for review. **Stopped before Module 2 (Mock Interview & Rubric Engine) awaiting explicit approval.**
