# College enrollment email input and verification fix

Date: 24 October 2026, Asia/Calcutta.

## Root cause and reproduction

`EnrollmentCenter.jsx` put `disabled={busy || !verified}` on the controlled student-email input. `verified` was absent before the initial API response and false for an unverified institution. This deliberately disabled native editing; CSS, a broken `onChange` and an overlay were not the cause. The handler already updated local state correctly. College Demo is not automatically verified, so the disabled condition persisted for that account.

The unmodified, actual React component was server-rendered and its email input had `disabled=""`; the reproduction is recorded in `enrollment-input-baseline.txt`. This is actual component-render evidence, not a browser keyboard test. Other identified problems were shared verification/write gating, no email-validity gate on the submit button, no refresh progress or bounded timeout, stale overlapping refresh responses and reuse of old verification data after a failed refresh.

## Implementation

- The college email input is editable during unverified status, loading, refresh and error recovery. Only an active invitation-submission operation temporarily disables it. A separate observable form controller retains the current text; network responses never rewrite it.
- A labelled email field supports its normal native input behavior, includes accessible validation, a live error message, visible focus and disabled styling only on actually disabled controls. Submission trims surrounding whitespace and normalizes case to match the backend. Invalid values cannot submit; failed writes keep the text.
- The invitation button requires current backend role `college`, explicit `permissions.canInvite`, a verified, non-revoked attestation, valid email and no in-flight write. A synchronous submission lock prevents rapid double clicks. Success is shown only for a real, structurally valid invitation response. No automatic invitation retry or automatic enrollment is added.
- Status refresh bypasses caches, shows loading/error/retry states, cancels old requests, applies only the newest response and times out after 15 seconds. Loading and failed refreshes disable invitation creation while leaving the email editable. A late old verified response cannot overwrite a newer revoked response.
- Previously loaded student identity/progress is hidden while current college verification cannot be confirmed, including refresh, failure and revocation states. Enrollment status records and the email draft remain available.
- Enrollment GET now returns authenticated account role, explicit verification status and current invitation capability. It rejects a session whose role no longer matches the stored account. The router sets `Cache-Control: no-store`. Current persistence supports verified, unverified and revoked; pending is not fabricated or stored. The interface can display a future genuine pending status but never enables invitations for it.
- Existing invitation creation still rechecks verification and the stored college role inside a transaction, with a shared row lock against revocation. It validates email server-side, generates 32 random bytes, stores only SHA-256 token hashes, enforces 48-hour expiry and serializes same-college/email issuance. Reissuing intentionally revokes the previous code; concurrent requests leave one active secret.
- The addressed student must explicitly consent and submit acceptance, creating a pending enrollment. Only the owning verified college can approve it. The active-enrollment uniqueness constraint, expiration, revocation and cross-college privacy gates are preserved. No demo institution was verified and no real student was enrolled by this fix.

## Changed source files

| File | Change |
|---|---|
| `apps/web/src/components/EnrollmentCenter.jsx` | Editable email, independent verification/write controls, accessible status and errors |
| `apps/web/src/lib/enrollmentForm.js` | Input validation, stable state, refresh sequencing, timeouts and submit lock |
| `apps/web/src/tests/enrollment-form.test.js` | State/request lifecycle and security-gating tests |
| `apps/web/src/tests/enrollment-render.test.js` | Actual React component markup and student-consent regression |
| `apps/api/src/services/enrollmentService.js` | Explicit current role/status/capability in enrollment GET |
| `apps/api/src/routes/enrollment.js` | Private enrollment responses are not cached |
| `apps/api/src/tests/enrollmentInput.test.js` | Authorization, status refresh/revocation, email normalization, token, consent and concurrent-issuance tests |
| `scripts/package-full-project.py` | Require enrollment source/report in the single complete delivery |
| `apps/api/package.json`, `package-lock.json` | Compatible fixes for newly reported dependency vulnerabilities |

No new dependencies or migrations were introduced. Existing user changes and the preceding voice-interview upgrade are retained.

## Dependency findings during final validation

The first fresh audit reported two production high-severity findings and three in the full tree. Official advisories identify fixes in [body-parser 2.4.0](https://github.com/advisories/GHSA-27r3-jxmh-p828), [multer 2.5.0](https://github.com/advisories/GHSA-q7qp-rjg7-q26m) and [Zod 4.6.6 or later](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). Compatible targeted updates installed body-parser 2.4.0, multer 2.5.0 and Zod 4.6.7; the resolved qs dependency also moved from 6.16.0 to 6.16.1. No major-version migration or advisory suppression was used. The API's multer minimum is now `^2.5.0`.

Initial findings are retained in `enrollment-input-initial-production-audit.json` and `enrollment-input-initial-full-audit.json`. The full regression, lint, production build, dependency consistency and audits are rerun after these updates; final results are taken from `enrollment-input-final-command-results.json`.

## Verification evidence

- `enrollment-input-frontend-tests.txt`: **13/13 passed** (11 controller tests and two actual component-render tests). Controller tests exercise the same state setter used by the React input for typing/paste/replacement/deletion values; they are not physical keyboard/browser evidence.
- `enrollment-input-api-tests.txt`: **18/18 passed** (seven new enrollment tests plus 11 existing enrollment/security regressions). They use disposable fixture accounts and fixture-only attestations, clean up afterwards and never attest College Demo.
- `enrollment-input-final-regression.txt`: **209/209 passed** (API 149, web 60), zero failures/skips. This includes the preceding voice-interview upgrade and enrollment/security tests; focused runs are not counted a second time.
- `enrollment-input-package-tests.txt`: **10/10 passed**, including corruption, exact hashes/member sets and failed-publication preservation. The fresh test total for this pass is **219 passed, zero failed/skipped**. Unchanged Python suites were not rerun for this enrollment-only fix; their preceding evidence remains historical.
- `enrollment-input-final-lint.txt`: passed, zero lint warnings; API syntax 71/71.
- `enrollment-input-final-build.txt`: production web build and API syntax build passed after dependency updates.
- `enrollment-input-final-production-audit.txt`, `enrollment-input-final-full-audit.txt`: both exited 0 with **zero findings** after targeted fixes. Dependency consistency also passed. The initial failed audit evidence is retained.
- The first render assertion incorrectly matched Tailwind `disabled:` CSS class names as a disabled HTML attribute. It was corrected to match actual attributes; the original diagnostic is retained in `enrollment-input-frontend-initial-assertion-failure.txt`.
- Commands and actual exit statuses are in `enrollment-input-final-command-results.json`. Final archive status is supplied only after publication and independent verification.

## Live browser verification

The actual `http://localhost:5173/college/enrollment` page was opened in the supported in-app browser and the public College Demo sign-in option was used. The genuine backend status was **Unverified**, with no enrollment records. Normal typing accepted an invalid address and showed the inline validation message; select-all and deletion cleared it; typing a valid test email removed the message. Pasting a valid test email into the cleared field worked. A status refresh showed Checking verification, kept the field enabled, returned to Unverified and preserved the pasted value. The invitation button remained disabled throughout. Keyboard Tab from Refresh status focused Student email. No invitation was submitted and no real student details were used.

Screenshot: `screenshots/enrollment-email-editable.png`. It shows the editable test address, genuine Unverified status, disabled invitation button and keyboard focus. The test address uses `example.invalid` and was not submitted.

A legitimately verified live institution was not available for browser-based invitation creation; College Demo was deliberately not attested. Verified issuance, same-token status refresh, revocation, consent/approval and concurrency were exercised through real API/database integration tests using clearly identified disposable fixtures. Full mobile/assistive-technology and genuine operator attestation acceptance remain manual checks; no such successes are claimed.

## Verification procedure and delivery

Institution identity is verified outside the application by an authorized deployment operator using the existing `scripts/verify-college.mjs` procedure, which records an attestation and audit event. This fix does not expose a self-verification control. A college refreshes status after the operator acts; no new login is required for the normal verification change. A changed account role still requires signing in again.

The canonical private delivery is `../SkillBridge-AI-Complete.zip`. Source, dependencies, hidden configuration, reports and the preceding updates stay together. A fresh database copy must be taken while stopped after the final database/browser checks; its prior running state must be restored. Packaging must verify every CRC, payload SHA-256, exact manifest/member set, required file and strict size below 512,000,000 bytes before replacing the previous valid ZIP. No dated archive or verification sidecar is created beside the checkout.
