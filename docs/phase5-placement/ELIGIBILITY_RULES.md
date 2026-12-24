# SkillBridge AI — Eligibility Rules & Offer Conflict Policy

Implemented in `apps/api/src/services/placementEligibilityService.js` and enforced transactionally in `apps/api/src/services/placementDriveService.js`.

## 1. Core Principles

- **Server-controlled only:** Frontend requests never supply eligibility booleans, scores, or verification levels.
- **No self-reported confidence:** `user_skills` rows and `assessments` with `verification_level = 'self_reported'` contribute **0%** toward verified skill confidence.
- **Auditable decision snapshots:** Every successful application writes the full evaluated payload into `placement_drive_registrations.eligibility_snapshot`.
- **Sequential DB safety:** `loadStudentEligibilityContext()` executes all 8 queries sequentially so transaction-bound `pg.Client` callers never overlap queries.

---

## 2. Evaluation Conditions (All Must Pass)

| Order | Condition | Rule | Status Label on Failure |
| :---: | :--- | :--- | :--- |
| 0 | Drive open & deadline | `drive.status === 'open'` and `application_deadline` is unset or in the future. | `BLOCKED (Closed)` |
| 1 | Approved enrollment | Latest `college_enrollments` row for `(college_id, student_id)` has `status = 'approved'`. | `BLOCKED (Enrollment)` |
| 2 | Offer / PPO policy | Checks accepted `placement_offers` for the college (and `student_profiles.tier1_placed`) against `college_placement_policies`. | `BLOCKED (Offer Policy)` |
| 3 | Profile status | `student_profiles.placement_eligible !== false`. | `BLOCKED (Profile)` |
| 4 | Minimum CGPA | If `min_cgpa > 0`, `student_profiles.cgpa` must be recorded and `>= min_cgpa` (boundary inclusive: `7.50 >= 7.50` passes; `7.49` fails). Missing CGPA is listed in `missingAcademicFields`. | `BLOCKED (CGPA)` |
| 5 | Branch eligibility | If `eligible_branches` is non-empty, `student_profiles.branch` must be recorded and match case-insensitively. Missing branch is listed in `missingAcademicFields`. | `BLOCKED (Branch)` |
| 6 | Active backlogs | If `max_active_backlogs` is set, `student_profiles.active_backlogs` must be recorded and `<= max_active_backlogs`. Missing count is listed in `missingAcademicFields`. | `BLOCKED (Backlogs)` |
| 7 | Verified skill confidence | Evaluated strictly from trusted evidence sources (below). | `BLOCKED (Skill)` |

---

## 3. Verified Skill Confidence Formula

Only these three evidence sources enter `computeVerifiedSkillMap()`:

| Source | Accepted Rows | Weight | Verification Level Tag |
| :--- | :--- | :---: | :--- |
| Proctored assessments | `assessments` with `verification_level = 'proctored_verified'` | `1.0` | `proctored_verified` |
| Server-verified assessments | `assessments` with `verification_level = 'server_verified'` | `0.85` | `server_verified` |
| Approved project reviews | `project_reviews.decision = 'approved'` joined with `project_review_skills` | `0.90` | `server_verified` |
| Accepted coding submissions | `coding_submissions.status = 'accepted'` (matched by `language` weight `0.85` and problem `category` weight `0.75`) | `0.85` / `0.75` | `server_verified` |

For each normalized skill key:

\[\text{confidence} = \operatorname{round}\!\left(\operatorname{clamp}_{[0,100]}\!\left(0.7 \times \text{weightedAvg} + 0.3 \times \text{bestScore}\right)\right)\]

Cutoff evaluation:
- If `required_skills` is non-empty and `min_skill_confidence > 0`, **every** required skill must satisfy `confidence >= min_skill_confidence`.
- If `required_skills` is non-empty and `min_skill_confidence === 0`, `min_readiness` (when `> 0`) is enforced against each required skill's verified confidence; otherwise skills are informational.
- If `required_skills` is empty and `min_skill_confidence > 0`, the average verified confidence across recorded verified skills must be `>= min_skill_confidence`.

When a skill fails with `recordedSelfReportedLevel != null && actualVerifiedConfidence === 0`, the UI explicitly informs the student that their self-reported level is unverified and does not count.

---

## 4. Configurable Institutional Placement Policy (`college_placement_policies`)

| Field | Default | Meaning |
| :--- | :---: | :--- |
| `block_on_tier1_accept` | `true` | Block new applications / acceptances once the student accepts a `tier_1` offer. |
| `block_on_dream_accept` | `true` | Block new applications / acceptances once the student accepts a `dream` offer. |
| `allow_dream_upgrade_after_tier1` | `false` | Permit applying to / accepting a `dream` offer after a `tier_1` acceptance. |
| `allow_ppo_block` | `true` | Block new applications / acceptances once the student accepts a PPO. |
| `withdrawal_cutoff_stage` | `'oa'` | Highest stage at which a student may self-withdraw (`applied`, `shortlisted`, `oa`, `technical`, `hr`, `offer_extended`). |
| `min_ctc_upgrade_lpa` | `null` | Optional minimum CTC (LPA) required when `allow_dream_upgrade_after_tier1 = true`. |

---

## 5. Concurrency & Race-Condition Protection

Both `applyToDrive` and `respondToPlacementOffer` execute inside a PostgreSQL transaction using:

1. `SELECT pg_advisory_xact_lock(hashtext('placement_student:' || $1))` — serializes all concurrent application and offer-acceptance calls for the same student across connections.
2. Row-level locks: `FOR SHARE` on `placement_drives`, `FOR UPDATE` on `placement_drive_registrations` and `placement_offers`.
3. Unique constraint fallback: PostgreSQL error code `23505` is mapped cleanly to HTTP `409 Conflict` (`OFFER_CONFLICT`).

Verified by concurrent `Promise.all` acceptance test in `apps/api/src/tests/placementModule1.test.js`, which asserts statuses sort strictly to `[200, 409]`, `acceptedCount === 1`, `student_profiles.tier1_placed === true`, and `placement_outcomes` contains exactly 1 synced row.
