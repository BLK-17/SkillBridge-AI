# SkillBridge AI — Module 3 Evidence, Talent & Shortlist API Documentation

Operational errors follow `{ error: { message, code, details? } }`.

## 1. Candidate Discovery & Shortlists (`/api/industry`)

Router: `apps/api/src/routes/industryTalent.js` (mounted ahead of `industryRouter`).

| Method | Path | Role | Behavior / Parameters | Status |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/industry/talent` | `industry`, `admin` | Queries strictly `u.role = 'student' AND COALESCE(sp.talent_visible, FALSE) = TRUE`. Filters: `q`, `skill`, `role`, `language`, `branch`, `minCgpa`, `minConfidence`, `minCodingSolved`, `minInterviewScore`, `hasCertificates`, `hasGithub`, `placementEligible`, `driveId`, `sortBy` (`confidence`, `coding`, `interview`, `cgpa`, `name`), `page`, `limit`. | `200` |
| `GET` | `/api/industry/talent/:studentId` | `industry`, `college`, `admin` | Returns aggregated evidence profile across all 7 categories. Enforces `talent_visible = TRUE` for `industry` (`403 CONSENT_REQUIRED`) and approved enrollment for `college` (`403 ENROLLMENT_REQUIRED`). | `200`, `403`, `404`, `422` |
| `GET` | `/api/industry/shortlists` | `industry` | Lists only caller's (`recruiter_user_id = req.user.userId`) shortlists and nested candidates with linked packet status. | `200` |
| `POST` | `/api/industry/shortlists` | `industry` | `{ name*, targetRole?, description?, driveId? }`. Logs audit event. | `201`, `422` |
| `POST` | `/api/industry/shortlists/:id/candidates` | `industry` | `{ studentId*, assignedRole?, reviewStatus?, internalNotes?, evidencePacketId? }`. Verifies shortlist ownership (`404`) and student consent (`403 CONSENT_REQUIRED`). | `201`, `403`, `404` |
| `DELETE` | `/api/industry/shortlists/:id/candidates/:studentId` | `industry` | Removes candidate from caller-owned shortlist. Cross-org returns `404`. | `200`, `404` |

## 2. Evidence Packets (`/api/evidence-packets`)

Router: `apps/api/src/routes/evidencePackets.js`. Requires JWT authentication. **Never returns `token_hash` or `passcode_hash`.**

| Method | Path | Role | Behavior | Status |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/evidence-packets` | `student`, `industry`, `college`, `admin` | `{ studentId?, title?, targetRole?, includedSections?, expiryDays? (1..90, default 7), passcode? (min 4 chars) }`. Enforces self-only for `student`, consent for `industry`, approved enrollment for `college`. Returns raw `shareToken` + `shareUrl` **once**. | `201`, `403`, `404`, `422` |
| `GET` | `/api/evidence-packets` | `student`, `industry`, `college`, `admin` | Paginated metadata list scoped to caller (`student_id` for students, `created_by` for industry/college, all for admin). | `200` |
| `GET` | `/api/evidence-packets/:id` | `student`, `industry`, `college`, `admin` | Ownership-checked packet detail + live `verifyPacketIntegrity()` result (`verified` / `source_changed` / `tampered`). | `200`, `404` |
| `POST` | `/api/evidence-packets/:id/revoke` | `student`, `industry`, `college`, `admin` | Immediate revocation (`revoked_at = NOW()`), logs `revoke` event + audit. | `200`, `404` |
| `POST` | `/api/evidence-packets/:id/renew` | `student`, `industry`, `college`, `admin` | Rotates cryptographic token (invalidating old link immediately), resets lockout, extends expiry (`expiryDays`, default 7), returns new `shareToken` + `shareUrl` once. | `200`, `404` |
| `GET` | `/api/evidence-packets/:id/access-logs` | `student`, `industry`, `college`, `admin` | Paginated, filterable (`?status=`, `?attemptType=`) access trail scoped to owner or `admin`. Contains zero raw tokens or passcodes. | `200`, `404` |

## 3. Public / Secure Read-Only Evidence Viewer (`/api/public/evidence`)

Rate-limited via existing PostgreSQL/memory `rateLimit` middleware (`prefix: 'evidence_pub:'`, default `30 req/min/IP`). `Cache-Control: no-store`.

| Method | Path | Behavior | Status Codes |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/public/evidence/:token` | Looks up SHA-256(`token`). Accepts optional header `x-evidence-passcode`. Validates revocation, expiry, brute-force lockout, passcode, and live SHA-256 manifest integrity. Logs every attempt. | `200`, `401 PASSCODE_REQUIRED`, `403 INVALID_PASSCODE`, `404 PACKET_NOT_FOUND`, `410 PACKET_EXPIRED / PACKET_REVOKED`, `429 PASSCODE_LOCKED / RATE_LIMITED` |
| `POST` | `/api/public/evidence/:token/verify` | `{ passcode }` in request body (never query string). Unlocks read-only PII-redacted packet + live integrity verification. | Same as above |

## 4. Supporting Student Endpoints

- `POST /api/github/commits/telemetry` (`student`) — stores validated commit SHA telemetry via `recordGitHubCommitTelemetry`.
- `PATCH /api/resumes/:id/sharing` (`student`) — toggles `share_with_recruiters` opt-in (`{ shareWithRecruiters: boolean }`).
