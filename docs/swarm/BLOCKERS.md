# SkillBridge AI — Swarm Blockers, Limitations & Recovery Log

## 1. Subagent Quota Failure & Automatic Recovery (Section 11)
- **Failure Captured:** During Wave 1 / Increment 1 execution, three `invoke_subagent` calls (`92488055...`, `b5398b1f...`, `c8cc04ce...`) failed with `RESOURCE_EXHAUSTED (code 429): Individual quota reached`.
- **Recovery Executed:**
  1. Preserved all partial files already created by `AGENT-11` (`021_performance_indexes.sql`, `db.js`, `txHelper.js`, `pagination.js`, `cacheService.js`) and `AGENT-12` (`pdfBuilder.js`, `exportBuilders.js`, `reportTemplates.js`) in their isolated worktrees.
  2. Saved checkpoint and reassigned execution to dependency-aware parallel batches executed directly by the Master Orchestrator across the isolated Git worktrees without altering model settings unasked or inventing subagent logs.
  3. Kept all 12 dedicated `swarm/*` feature branches and commits cleanly separated before merging into `swarm/integration`.

## 2. Strict Owner-Managed Exclusions (Preserved Untouched)
- `.github/workflows/ci.yml` — Untouched (owner-managed CI remediation).
- `package.json`, `package-lock.json`, `apps/api/package*.json`, `apps/web/package*.json` — Untouched (owner-managed dependency security updates).
- `apps/api/src/middleware/rateLimiter.js`, `apps/api/src/services/sessionSecurity.js`, `apps/api/src/services/sharedSecurityStore.js` — Untouched.
- **Note on `authMiddleware.js`:** Added `'admin'` exclusively to `ALLOWED_ROLES` so operator-provisioned Super Admin JWTs are recognized while preserving JWT algorithm (`HS256`), expiry enforcement, session revocation checks, and keeping public `/api/auth/register` strictly restricted to `student | college | industry`.

## 3. Environmental & Live Provider Observations
- **Provider Keys:** In the local `.env`, OpenRouter is live (`HTTP 200`), whereas Groq (`401`), NVIDIA (`403`), and Gemini `gemini-2.5-flash` (`404`) failed live probes; all AI endpoints gracefully fail over or emit labeled deterministic fallbacks without breaking workflows.
- **Worktree `npm ls --all`:** Fails inside Git worktrees due to Windows directory junction links; passes on the main checkout.
- **Release Gate Pending:** Final merge to `main` and production publication remain held until the project owner's CI remediation is integrated and the combined tree passes CI.
