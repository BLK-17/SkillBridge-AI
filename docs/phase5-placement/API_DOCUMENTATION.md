# SkillBridge AI — Module 1 API Documentation

All endpoints require an authenticated session (`Authorization: Bearer <jwt>` or session cookie) and return JSON. Errors follow the standard `errorHandler` envelope:

```json
{
  "error": {
    "message": "Human-readable message",
    "code": "ERROR_CODE",
    "details": {}
  }
}
```

---

## 1. College / TPO Endpoints (`/api/college/drives`)

Router: `apps/api/src/routes/collegeDrives.js` (role: `college`, ownership scoped to `college_user_id = req.user.userId`).

### Static Routes (mounted ahead of `/:driveId`)

| Method | Path | Purpose | Status |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/college/drives/companies` | List partner companies for the institution. | `200` |
| `POST` | `/api/college/drives/companies` | Upsert a partner company record. | `201` |
| `GET` | `/api/college/drives/summary` | Live KPI counts: `totalDrives`, `upcomingDrives`, `activeDrives`, `completedDrives`, `enrolledStudents`, `totalRegistered`, `shortlistedStudents`, `studentsPlaced`, `totalOffers`, `acceptedOffers`, `ppoCount`, `tier1DreamAccepted`, `conversionRatePct`. | `200` |
| `GET` | `/api/college/drives/policy` | Fetch institutional placement policy (falls back to `DEFAULT_PLACEMENT_POLICY` if not yet saved). | `200` |
| `PUT` | `/api/college/drives/policy` | Upsert `blockOnTier1Accept`, `blockOnDreamAccept`, `allowDreamUpgradeAfterTier1`, `allowPpoBlock`, `withdrawalCutoffStage`, `minCtcUpgradeLpa`. | `200` |
| `GET` | `/api/college/drives/offers` | List all offers issued by the college joined with drive and student metadata. | `200` |
| `PATCH` | `/api/college/drives/offers/:offerId` | Update offer `status` (`extended`, `accepted`, `declined`, `revoked`, `superseded`), `ctcLpa`, `tier`, `issueDate`, `expiryDate`, `joiningDate`, or `remarks`. Validates `expiryDate >= issueDate` and returns `409` on unique conflict (`23505`). | `200`, `400`, `404`, `409` |

### Drive Management

| Method | Path | Query / Body | Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/college/drives` | Optional filters: `q`/`search`, `status`, `tier`, `branch`, `sortBy` (`drive_date`, `package_lpa`, `created_at`, `registered_count`, `company_name`), `sortDir` (`asc`/`desc`), `page`, `limit` (max 100). Also accessible to `student` role (returns student's approved-college drives with live eligibility). | `{ drives, pagination? }` |
| `POST` | `/api/college/drives` | `companyName`*, `roleTitle`*, `jobDescription`, `location`, `employmentType`, `packageLpa`, `minCgpa`, `eligibleBranches`, `maxActiveBacklogs`, `minSkillConfidence`, `minReadiness`, `requiredSkills`, `applicationDeadline`, `driveDate`, `driveTier`, `vacancies`, `selectionProcess`, `isPpoEligible`, `status`, `companyId`. | `201 { drive }` |
| `GET` | `/api/college/drives/:driveId` | Fetch single college-owned drive. | `200 { drive }`, `400`, `404` |
| `PUT` | `/api/college/drives/:driveId` | Update any editable drive field; triggers cohort notification if transitioning from non-`open` to `open`. | `200 { drive }`, `400`, `404` |
| `PATCH` | `/api/college/drives/:driveId/status` | `{ status }` where `status ∈ {draft, planned, open, closed, completed, cancelled}`. Writes audit entry and notifies approved cohort when newly opened. | `200 { drive }`, `400`, `404` |

### Eligibility, Pipeline & Offers

| Method | Path | Query / Body | Response |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/college/drives/:driveId/eligible-students` | Optional `?onlyEligible=true`. Evaluates up to 250 approved active students server-side. | `200 { drive, totalEvaluated, eligibleCount, students }` |
| `GET` | `/api/college/drives/:driveId/applicants` | Optional `?stage=<stage>`. Returns applicants joined with profile, offer, `allowedNextStages`, and chronological `timeline`. | `200 { drive, applicants }` |
| `PATCH` | `/api/college/drives/:driveId/applicants/:studentId/stage` | `{ stage, notes? }`. Validates `ALLOWED_STAGE_TRANSITIONS` inside a transaction, appends `placement_drive_stage_events`, writes audit log, notifies student. | `200 { registration }`, `404`, `409` |
| `POST` | `/api/college/drives/:driveId/offers` | `{ studentId*, offerType, tier, ctcLpa, issueDate, expiryDate, joiningDate, isPpo, remarks }`. Requires active non-withdrawn registration, prevents duplicate offers per drive+student, advances registration to `offer_extended`, logs audit & notifies student. | `201 { offer }`, `400`, `404`, `409` |
| `POST` | `/api/college/drives/:driveId/register` | Legacy student registration endpoint preserved for backward compatibility and Phase 2 tests. | `201`, `403`, `409` |

---

## 2. Student Endpoints (`/api/student`)

Router: `apps/api/src/routes/studentDrives.js` (role: `student`, mounted ahead of `studentRouter` in `apps/api/src/server.js`).

| Method | Path | Query / Body | Response & Errors |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/student/drives` | Optional `q`/`search`, `eligibility` (`all`, `eligible`, `ineligible`), `minPackage`, `branch`, `deadlineBefore` (`YYYY-MM-DD`). Returns open drives from approved colleges (plus drives the student already applied to) annotated with live server-computed `eligibility`. | `200 { drives }` |
| `GET` | `/api/student/drives/:id` | Returns `{ drive, eligibility, application, timeline, offer }`. Returns `404` if the student has no registration and the drive is non-open or belongs to a college without approved enrollment. | `200`, `400`, `404` |
| `GET` | `/api/student/drives/:id/eligibility` | Returns server-side eligibility report without modifying state. | `200 { driveId, eligibility }`, `404` |
| `POST` | `/api/student/drives/:id/apply` | Transactional apply serialized by `pg_advisory_xact_lock('placement_student:' || studentId)`. Re-evaluates eligibility, stores `eligibility_snapshot`, inserts/re-opens registration (`withdrawn → applied`), logs stage event, audit, and notification. | `201 { registration, eligibility }`, `403 DRIVE_INELIGIBLE / ENROLLMENT_REQUIRED`, `409 ALREADY_REGISTERED / OFFER_CONFLICT` |
| `POST` | `/api/student/drives/:id/withdraw` | `{ reason? }`. Allowed only while current stage order `<=` policy `withdrawal_cutoff_stage` (default `'oa'`). | `200 { registration, companyName }`, `404`, `409 WITHDRAWAL_LOCKED` |
| `GET` | `/api/student/applications` | Returns all student applications with drive/offer summary and chronological `timeline`. | `200 { applications }` |
| `GET` | `/api/student/offers` | Returns `{ offers, hasTier1Accepted }` scoped to `req.user.userId`. | `200` |
| `POST` | `/api/student/offers/:id/respond` | `{ action: 'accept' \| 'reject' \| 'decline', remarks? }`. Transactional + advisory-locked. Validates expiry, enforces `college_placement_policies`, blocks conflicting Tier-1/Dream/PPO acceptances (`409 OFFER_CONFLICT`), sets `tier1_placed = TRUE` for `tier_1`/`dream`, advances registration to `selected`/`ppo_accepted`, logs stage event, writes `placement_outcomes` LMI row, logs audit & notifies college. | `200 { offer }`, `400`, `404`, `409` |

---

## 3. Allowed Stage Transition Matrix

Defined in `apps/api/src/services/placementDriveService.js` (`ALLOWED_STAGE_TRANSITIONS`):

| From Stage | Allowed Next Stages |
| :--- | :--- |
| `registered` / `applied` | `shortlisted`, `oa`, `rejected`, `withdrawn` |
| `shortlisted` | `oa`, `technical`, `rejected`, `withdrawn` |
| `oa` | `technical`, `hr`, `rejected`, `withdrawn` |
| `technical` | `hr`, `offer_extended`, `rejected`, `withdrawn` |
| `hr` | `offer_extended`, `rejected`, `withdrawn` |
| `offer_extended` | `ppo_accepted`, `selected`, `rejected`, `withdrawn` |
| `selected` / `ppo_accepted` | `withdrawn` |
| `rejected` | *(terminal — none)* |
| `withdrawn` | `applied` |
