# SkillBridge AI — Swarm Blockers & Exclusions

## Strict Owner-Managed Exclusions (Do Not Modify)
- Existing CI failure diagnosis/remediation (`.github/workflows/ci.yml`)
- Dependency security updates (`package.json` / `package-lock.json` versions)
- Existing security controls (`authMiddleware.js`, `rateLimiter.js`, `sessionSecurity.js`, `sharedSecurityStore.js`)

## Active Environmental Notes
1. **Free RAM Constraint (~1.08 GB free at start):** Concurrency capped at 2–3 concurrent implementation subagents with shared `node_modules` directory junctions per worktree.
2. **AI Provider Keys in Uploaded `.env`:** OpenRouter key is live (HTTP 200). Gemini `gemini-2.5-flash` returned HTTP 404 MODEL_UNAVAILABLE; Groq/NVIDIA returned HTTP 401/403. Agent 01 will add Gemini model fallback routing and resilient provider failover tests.
3. **Native `/swarm` Board Gating:** Native `swarm` tool is gated on explicit `/swarm` slash command; real parallel orchestration uses `define_subagent` + `invoke_subagent` + Git worktrees.
