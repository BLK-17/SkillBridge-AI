# SkillBridge AI v5.0.0-rc.1 — Release Notes

**Branch:** `swarm/v5-integration` (Built cleanly atop `swarm/v4-integration` `68bed3c` / `main` `a1cf092`)  
**Date:** 2026-12-18

## Highlights
1. **Coding Arena Opening Hub Dashboard:** Default **Practice Hub** with real persisted student statistics (`Solved Progress`, `Earned Score`, `Difficulty Breakdown`, `Coding Streak`), 7-column problem matrix (`QUESTION | DIFFICULTY | TESTCASES PASSED | SCORE | STATUS | BOOKMARK | OPEN`) tracking Best vs Latest independently (`<= maxScore`), and persistent filters/search/sorting/pagination.
2. **PostgreSQL Drafts, Bookmarks, Feedback & Opt-in Public Submissions (`031_coding_v5_hub_bookmarks_drafts.sql`):** Cloud draft autosave & manual save (`Save` / `Ctrl+S`), duplicate-safe `Helpful` votes, structured problem feedback reporting, leaderboard scoring fix, and `Public Submissions` (author PII omitted).
3. **True 42/58 Side-by-Side Workspace & OpenAPI 3.1 Spec:** Verified desktop `1440x900` split workspace + unclipped table + `360x800` responsive mobile layout (`0` console/network errors), plus [`docs/openapi.coding-v5.yaml`](./openapi.coding-v5.yaml) and `@skillbridge/judge-client` V5 helpers.

## Post-Edit Verification Summary (`1f79e7b`)
- **Automated Tests:** **`392 / 392`** passed (`221/221` API across 42 files, `164/164` Web across 38 files, `5/5` npm packages, `2/2` Python SDK pytest), ESLint `0` warnings, API syntax `135/135`, contract typecheck Exit `0`, Vite build Exit `0`, `fixture-migrations` Exit `0` (`001`–`031`), `npm audit` Exit `0`.
- **Host & Infrastructure Limitations:** `C`, `C++`, `Java`, and 9 extended compilers return `infrastructure_unavailable` on this Windows host; Docker builds/GHCR (`com.docker.service` stopped / `~1 GB` free RAM), remote npm/PyPI publish, live Render/Netlify URLs, live SMTP, local `fastapi` deps, and numeric Lighthouse scores remain `BLOCKED`/`UNVERIFIED`. Owner-managed `.github/workflows/ci.yml`, `package*.json`, and security modules retain `EXCLUDED_DIFF_COUNT=0`.
