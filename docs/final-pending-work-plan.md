# Final pending-work plan — 24 October 2026

This plan is based on the current source, release report, Docker configuration and the state observed at the start of this pass. Browser, microphone, camera, visual and accessibility checks are deliberately excluded for user manual testing.

| Item | Severity | Current evidence | Planned action | Validation / expected evidence |
|---|---|---|---|---|
| Canonical archive current integrity | High | Previous ZIP receipt is verified, but the repository must be compared to it again. | Run the independent archive verifier against the retained stopped Docker snapshot. | Exit 0; CRC, exact members, hashes and configured-secret scan pass. |
| Docker runtime unavailable | Resolved | Docker Desktop named pipe was initially unavailable. | Docker Desktop later became ready; re-ran runtime checks. | Compose services healthy; web/API/AI health endpoints all returned 200. |
| Current setup documentation has stale wording | Medium | README opens with an older 23 October remediation reference despite newer stabilization/release evidence. | Update the introductory current-release pointer; add focused runtime/database instructions. | Source review plus release packaging/independent verification after documentation update. |
| Automated regressions | Medium | Last final run reports 237 distinct tests passing; no source changes to application behavior have been observed at plan creation. | Rerun checks that do not require unavailable Docker; record Docker-dependent checks accurately. | Node lint/build/audits, Python suites/audits, packaging tests pass; database/live API checks state exact Docker blocker if still unavailable. |
| Provider availability | Medium | Previous bounded probes were all HTTP 200, but live providers require the API/Docker runtime. | Preserve provider configuration; validate source/mocked provider regressions. Do not make external calls without runtime. | Provider tests pass; report prior live probe as historical, not current. |
| Native PostgreSQL / account import | Medium | Native accounts were intentionally not imported. Native startup remains unverified. | Preserve original native data and document limitation; do not start, reset or import it. | No native mutation; report stays explicit. |
| Credential-free ZIP release | High | Documentation and provider-option changes affect deliverable. | Prepare fresh stopped Docker snapshot, package atomically, then independently verify. | New same-path ZIP with exact size/hash/CRC receipt below 512 MB. |

## Confirmed non-pending work

- Existing interview retry race is fixed and final historical suite passed.
- Four provider adapters remain Groq, NVIDIA, OpenRouter and Gemini. Mistral has no active adapter/configuration.
- Existing ZIP was previously sealed at 337,048,414 bytes with SHA-256 `12a0f8285c9aa66f18853e671f8cfdc378245d4b66329fb609f8a0e5bdece526`.

## Guardrails

- No browser/device automation.
- No native database start, reset, import or user-data mutation.
- No Docker Desktop restart, image publish or external upload.
- No private environment files, credentials or Git history in the credential-free delivery.

## Current inventory — 27 October 2026

This table supersedes the historical plan above. Final statuses will be filled from executed checks.

| Item | Initial class and actual evidence | Root cause / planned resolution | Validation | Final status |
|---|---|---|---|---|
| Canonical ZIP | Passed receipt still valid: 337081934 bytes, SHA `3d3dcec994eb646b3a718dcf6f96b21f7f3bb511f3009d9751594ffdcdb191a4` | Preserve until repaired-environment release independently verifies | Existing packager, CRC/hash/secret checks, source/snapshot verifier | In progress |
| Docker runtime | Previously Not Verified; engine now 29.9.2 and services healthy | Documented startup helper retained volumes | Compose config/ps and three readiness probes exited 0 | Verified |
| Database/regression | Previously Blocked by Environment; Docker DB now available | Disposable fixtures only; migrations, roles, persistence, replay and backup checks | Existing isolated wrapper and verification scripts all exited 0; cleanup count 0 | Verified |
| Core Python | Failed: venv referenced missing Python 3.10.11 | Broken venv preserved outside checkout; recreated local Python 3.12.14 with existing requirements and recorded exact lock | Core/retrieval tests, pip check, security audit all exited 0 | Verified |
| Optional Python | Previous passing environment still exists | Validated without rewriting working packages | Optional tests, consistency and security audit exited 0 | Verified |
| Gemini | Previous 503 / upstream failure | One new bounded probe per provider; models and failover architecture preserved | Actual 200 in 1587 ms; all four provider checks passed; offline outage regressions passed | Individually Verified; no future-availability guarantee |
| Release snapshot | Original temporary copy missing | Fresh stopped Docker copy prepared; running DB promptly restored | Snapshot exit 0; 39 tables matched, clean shutdown, zero role passwords | Verified; archive seal receipt follows in completion report |
| Native database | Preserved / separate from Docker | No native reset, import or mutation requested | Preserve all native accounts/data | Preserved |
| Manual acceptance | Requires Manual Browser/Device Testing | User checks UI, speech, camera, mobile and accessibility | Completion-report checklist | Not Run — User Manual Testing Pending |
