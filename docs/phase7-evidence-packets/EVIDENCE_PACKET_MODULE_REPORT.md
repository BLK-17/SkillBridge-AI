# SkillBridge AI — Phase 7 Module 3: Recruiter Shortlist & Verified Evidence Packets Report

## 1. Summary

Module 3 (**Recruiter Shortlist & Verified Evidence Packets**) from `SkillBridge-AI.pdf` (§2.3) is implemented end-to-end across PostgreSQL, Express 5, rate limiting, cryptographic token/manifest verification, and React 19 + Vite, while preserving all Modules 1 & 2 features and existing API contracts.

- **Scope delivered:** Module 3 only (Modules 4–8 intentionally not started).
- **Database state:** Migration `043_evidence_packets_shortlists_and_consent.sql` registered in `apps/api/src/initDb.js`, verified idempotently on `skillbridge_test`, and applied cleanly to local `skillbridge` (`88` tables, `42` migrations in `skillbridge_migrations`).
- **Git / deployment policy:** No commits, no pushes, no remote modifications, no Render deployment.

---

## 2. Database Changes (`043_evidence_packets_shortlists_and_consent.sql`)

| Object | Change | Purpose |
| :--- | :--- | :--- |
| `evidence_packets` (from `038`) | Added `token_hash` (unique partial index), `token_prefix`, `recruiter_org_id`, `manifest_version`, `integrity_manifest`, `integrity_digest`, `snapshot_payload`, `access_policy`, `consent_verified_at`, `failed_passcode_attempts`, `passcode_locked_until`, `renewed_at`. | Stores SHA-256 hashed tokens only, canonical integrity manifest/digest, and brute-force lockout state. |
| `evidence_packet_access_logs` (from `038`) | Added `attempt_type`, `passcode_status`, `is_expired`, `is_revoked`, `integrity_valid`, `metadata`. Expanded status check to include `'passcode_required'`, `'locked'`, `'not_found'`. | Full auditable access trail without storing raw tokens or passcodes. |
| `resumes` | Added `share_with_recruiters BOOLEAN NOT NULL DEFAULT FALSE`. | Explicit student opt-in before resume/ATS scores enter evidence packets. |
| `github_connections` | Added `oauth_authorized`, `commit_hashes`, `webhook_verified_at`, `verification_source`. | Honest GitHub commit SHA telemetry metadata. |
| `recruiter_shortlists` & `recruiter_shortlist_candidates` | New organization-scoped tables with `UNIQUE(shortlist_id, student_id)` and `review_status` check constraint. | Private cross-org isolated recruiter shortlists, notes, role assignments, and linked packets. |

---

## 3. Files Created & Modified

### Created
- `apps/api/src/sql/043_evidence_packets_shortlists_and_consent.sql`
- `apps/api/src/services/githubEvidenceService.js`
- `apps/api/src/services/evidencePacketService.js`
- `apps/api/src/services/recruiterTalentService.js`
- `apps/api/src/routes/evidencePackets.js`
- `apps/api/src/routes/industryTalent.js`
- `apps/web/src/pages/EvidencePacketView.jsx`
- `apps/api/src/tests/evidenceModule3.test.js`
- `apps/web/src/tests/evidence-module3-ui.test.js`

### Modified
- `apps/api/src/initDb.js` — Registered `043_evidence_packets_shortlists_and_consent.sql`.
- `apps/api/src/server.js` — Mounted `industryTalentRouter` at `/api/industry` (ahead of legacy `industryRouter`), `evidencePacketsRouter` at `/api/evidence-packets`, and `publicEvidenceRouter` at `/api/public/evidence`.
- `apps/api/src/routes/github.js` — Added `POST /api/github/commits/telemetry` delegating to `recordGitHubCommitTelemetry`.
- `apps/api/src/routes/resume.js` — Added `PATCH /api/resumes/:id/sharing` so students control `share_with_recruiters` opt-in.
- `apps/web/src/App.jsx` — Registered lazy public route `/evidence/:token` → `EvidencePacketView`.
- `apps/web/src/components/industry/TalentDiscoveryPanel.jsx` — Upgraded with real-DB multi-filter discovery (search, skill, language, role, branch, min confidence, certs, GitHub, placement eligibility, sort, pagination), Evidence Profile Drawer, Shortlist modal, Create Evidence Packet modal (displays raw URL once), and side-by-side Candidate Compare modal, preserving `/workforce/talent` fallback compatibility.
- `apps/web/src/components/industry/RecruiterPipeline.jsx` — Upgraded with 3 tabs (`Applications` preserving `/jobs/recruiter/applications`, `Shortlists`, and `Evidence Packets` with Revoke, Renew, and Access Logs modal).

---

## 4. Critical Bug Caught & Fixed During Verification

- **Canonical SHA-256 JSONB round-trip mismatch:** Initially `computeManifestDigest(profile)` hashed raw JS `Date` objects and `undefined` keys before `JSON.stringify` stripped/ISO-formatted them on insert into PostgreSQL `jsonb`, causing every freshly created packet to report `tampered`. Fixed in `apps/api/src/services/evidencePacketService.js` by normalizing `Date → ISOString()`, skipping `undefined` keys inside `canonicalize()`, and digesting the exact `JSON.parse(JSON.stringify(redactForPublicViewer(profile)))` snapshot persisted to PostgreSQL.

---

## 5. Known Gaps & Operational Notes

- **Live GitHub OAuth & webhook ingestion:** HMAC-SHA256 verification (`verifyGitHubWebhookSignature`) and commit telemetry storage are implemented; full live GitHub OAuth app handshake / webhook endpoint registration requires external GitHub OAuth credentials not present locally.
- **Background packet expiration notifications:** Sync creation/revocation/renewal events dispatch non-blocking notifications (`category = 'evidence'`, email skipped when `SMTP_HOST` is unset); scheduled cron reminders belong to Module 6/8 connector & worker scheduling.
- **Delivery archive (`AGENTS.md`):** `../SkillBridge-AI-Complete.zip` does not currently exist beside the checkout and was not built during this verification turn (requires stopping local PostgreSQL briefly for an offline snapshot).
- **Interactive browser walkthrough:** Not executed in this turn (verified via unit/integration/security tests, UI wiring tests, ESLint, and Vite production build).

---

## 6. Approval Gate

Phase 7 **Module 3 (Recruiter Shortlist & Verified Evidence Packets)** is complete, verified against live PostgreSQL `skillbridge_test` and Redis `7.4.12`, and stopped awaiting your approval before starting **Module 4: Faculty Review & Office Hours**.
