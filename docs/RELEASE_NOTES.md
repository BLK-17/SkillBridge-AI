# SkillBridge AI v2.1.0-rc.1 — Release Notes

**Branch:** `swarm/integration` (Release Candidate — awaiting owner CI/dependency merge on `main`)  
**Date:** 2026-12-18

## Highlights
1. **Complete Multi-Portal Expansion:** Added dedicated modules across Students (Learning Goals, Recommendations, Resume & ATS Studio, Video Interview Analytics, Coding Arena, Job Marketplace, GitHub Portfolio, QR Certificates, Gamification), Colleges (Placement Drives, Company Partners), Industry (Recruiter Pipeline, Workforce Analytics, Talent Discovery), and Super Admin Governance.
2. **Fault-Tolerant AI & SSE Streaming:** Added task-based model routing across Groq, NVIDIA NIM, OpenRouter, and Gemini (with automatic fallback on `404 MODEL_UNAVAILABLE`), real-time SSE token streaming, context compaction, quality evaluation, and token telemetry.
3. **Zero-Dependency Exports & 4-Language Support:** Built native PDF 1.4, formula-safe CSV, and OOXML `.xlsx` report exporters alongside full UI & report localization in English (`en`), Telugu (`te`), Hindi (`hi`), and Marathi (`mr`).
4. **Database & Runtime Performance:** Added 25+ targeted PostgreSQL composite/partial indexes, `background_jobs` queue, transactional retry wrapper, LRU tag cache, HTTP latency headers, and Vite vendor chunking.

## Known Operational Notes / Pre-Release Gates
- **Owner-Managed Exclusions:** CI workflow definitions (`.github/workflows/ci.yml`) and dependency security updates (`package.json` / `package-lock.json`) were strictly untouched per project governance. Wait for owner CI remediation integration before merging to `main` or publishing production releases.
- **AI Provider Keys Check:** Live probe during QA verified OpenRouter (`nvidia/nemotron-3.5-super-vl:free`) returned HTTP 200 (1792ms); Groq (`401`), NVIDIA (`403`), and Gemini `gemini-2.5-flash` (`404`) failed in the local `.env` credential probe, exercising failover & fallback handling. Supply active keys in production `.env` for all desired providers.
