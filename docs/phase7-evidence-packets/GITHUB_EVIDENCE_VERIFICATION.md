# SkillBridge AI — GitHub Evidence & Commit Integrity Verification

Implemented in `apps/api/src/services/githubService.js`, `apps/api/src/services/githubEvidenceService.js`, and `apps/api/src/routes/github.js`.

## 1. Verification Tiers & Honest Provenance

SkillBridge AI strictly distinguishes what GitHub metadata actually proves versus what it does **not** prove:

| Signal | What It Verifies | What It Does **NOT** Prove |
| :--- | :--- | :--- |
| `public_github_api` sync (`POST /api/github/sync`) | Existence and public metadata of the GitHub username, non-fork repositories, stars, forks, languages, topics, and `updated_at` at sync time. | Does not verify that the SkillBridge user controls the GitHub account or wrote the commits. |
| Commit SHA telemetry (`POST /api/github/commits/telemetry`) | Records validated 7–40 hex commit SHAs, repository identity, 90-day commit cadence, and active week counts (`integrity_score` = consistency metric only). | Does not cryptographically prove authorship, prevent third-party commits, or confirm GPG signing. |
| Webhook signature check (`verifyGitHubWebhookSignature`) | Verifies `X-Hub-Signature-256` using HMAC-SHA256 and `crypto.timingSafeEqual` when a webhook secret is configured. | Returns `false` whenever the secret or header is absent; never assumes verification. |

## 2. Safeguards Against Fabricated Evidence

- When `commits` is empty or GitHub API credentials/rate limits are unavailable, `computeCommitIntegrityTelemetry()` returns `commits90d: 0`, `activeWeeks90d: 0`, `integrityScore: null`, and `commitHashes: []` — **zero commits are fabricated**.
- Non-hex or malformed SHAs are filtered out before persistence or counting.
- Every packet's GitHub section carries the explicit `integrityNote` disclosing that API metadata confirms public repository state at sync time only and excludes private repository contents.
- Private GitHub repository contents and OAuth access tokens are never stored in `snapshot_payload` or exposed on `/evidence/:token`.
