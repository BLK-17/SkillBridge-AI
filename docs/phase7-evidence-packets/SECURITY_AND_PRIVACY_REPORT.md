# SkillBridge AI — Module 3 Security & Privacy Report

## 1. Token, Passcode & Brute-Force Protection

| Control | Implementation |
| :--- | :--- |
| Share token generation | `crypto.randomBytes(32).toString('base64url')` (256-bit entropy). |
| Token storage | Only SHA-256 hex digest persisted (`evidence_packets.token_hash` and `'sha256:' || hash` in `verification_token`); raw token returned **once** on creation/renewal. |
| Passcode storage | `bcryptjs` hash (`10` rounds) in `passcode_hash`; minimum 4 characters; never logged or returned. |
| Passcode brute-force lockout | `5` failed passcode attempts lock the packet for `15` minutes (`passcode_locked_until`, HTTP `429 PASSCODE_LOCKED`). |
| Endpoint rate limiting | Reuses `apps/api/src/middleware/rateLimiter.js` (`prefix: 'evidence_pub:'`, default `30 req/min/IP`). |
| Expiration & revocation | Checked server-side on **every** access (`410 PACKET_EXPIRED` / `410 PACKET_REVOKED`). Default expiry is `7` days (range `1–90`). |
| Base URL safety | Constructed from `PUBLIC_APP_URL` / `CLIENT_ORIGIN` — never hardcodes a production hostname. |
| Token rotation | `POST /api/evidence-packets/:id/renew` rotates `token_hash`, immediately invalidating the previous URL, and clears lockout counters. |

## 2. Consent, RBAC & Cross-Organization Isolation

- **Candidate discovery & recruiter packet creation:** Strictly gated on `student_profiles.talent_visible = TRUE`; non-consenting candidates return `403 CONSENT_REQUIRED`.
- **Resume & ATS privacy:** Included **only** when `resumes.share_with_recruiters = TRUE` (defaults to `FALSE`).
- **Cross-organization isolation:** Every shortlist, packet detail, revoke, renew, and access-log query scopes to owner (`created_by` / `recruiter_user_id` / `student_id`); another organization receives `404`.
- **College scoping:** Institutions can inspect/create packets only for students holding `college_enrollments.status = 'approved'`.

## 3. PII Redaction & Verification Provenance

Public viewer responses (`redactForPublicViewer`) strip `email`, `phone`, `password_hash`, `cgpa`, `activeBacklogs`, and `placementEligible`, substitute an opaque `candidateRef` (`CAND-<10-hex>`), omit CTC/employer contacts from placement achievements, exclude hidden coding test cases, and return `Cache-Control: no-store`.

Verification tiers are strictly separated:
- Skills: `proctored_verified` / `server_verified` vs `self_reported` (never conflated).
- Coding Arena: `accepted` + `server_verified` submissions only.
- Mock Interviews: labeled `AI-Assisted Practice Assessment (Not Proctored)` (`isProctored: false`).

## 4. Integrity Manifest & Tamper Detection

- Every packet generates a canonical key-sorted JSON manifest (`manifestVersion: 'v1'`, `Date` → ISO string, `undefined` dropped) with `payloadDigest` and overall SHA-256 `integrity_digest`.
- On every access, `verifyPacketIntegrity()` recomputes both digests AND checks referenced `digital_certificates`, `coding_submissions`, and `interview_sessions` rows:
  - Digest mismatch → `tampered`
  - Deleted source record or revoked certificate → `source_changed`
  - Both intact → `verified`
- Explicit disclaimer: a SHA-256 digest detects post-creation tampering with the snapshot; it does **not** by itself verify the original authenticity of external unverified claims.
