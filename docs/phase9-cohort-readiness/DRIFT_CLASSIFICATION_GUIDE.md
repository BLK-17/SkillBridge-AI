# Skill Coverage Formulas & Drift Classification Guide — Module 5

## 1. Skill Normalization

`loadSkillResolver()` loads canonical `skills` and `skill_aliases` from PostgreSQL, plus a safe fallback alias map (`js→javascript`, `reactjs→react`, `nodejs→node.js`, `postgres→postgresql`, `ts→typescript`, `ml→machine learning`, `nlp→natural language processing`, `powerbi→power bi`, `genai→generative ai`). Naming variations resolve to a single canonical `skill_id` before counting or alerting.

## 2. Trusted Evidence Rules (Self-Reported Exclusion)

Only server-verified evidence contributes to verified mastery:

| Source | Inclusion | Weight |
| --- | --- | ---: |
| `assessments` (`verification_level = 'proctored_verified'`) | Included | `1.00` |
| `assessments` (`verification_level = 'server_verified'`) | Included | `0.85` |
| `coding_submissions` (`status`/`verdict = 'accepted'`, matched via `language` / `topic_tags`) | Included | `0.90` |
| `interview_sessions` (`status = 'completed'`, AI-assisted `dsa_score` / `system_design_score`) | Included | `0.70` |
| `user_skills` (`source IN ('manual', 'self_reported')`) | **Excluded** | — |
| `assessments` (`verification_level = 'self_reported'`) | **Excluded** | — |

Students lacking trusted evidence for a skill are counted under `insufficientEvidenceCount`, never as verified mastery and never silently mislabeled as verified failure.

## 3. Exact Skill Coverage Formulas

For a cohort of $N$ approved enrolled students (`college_enrollments.status = 'approved'`) and mastery threshold $T$ (default `70`, configurable via `COHORT_MASTERY_THRESHOLD` or query param `masteryThreshold`):

- `verifiedMasteryCount` ($M$): students with weighted verified score $\ge T$.
- `belowThresholdCount` ($B$): students with verified evidence and weighted score $< T$.
- `insufficientEvidenceCount` ($I$): students with no verified evidence ($M + B + I = N$).
- `coveragePct`: $\text{round}((M / N) \times 100, 1)$ (`null` if $N = 0$).
- `missingCohortPct`: $\text{round}(((N - M) / N) \times 100, 1)$.
- `avgVerifiedConfidence`: mean weighted verified score across the $M + B$ students with evidence (`null` if $M + B = 0$).

## 4. Drift Severity Classification Rules (`classifyDriftSeverity`)

Rules evaluate in strict priority order:

1. **`insufficient_data`** (`alert_window_type = 'insufficient_data'`): No market requirement, OR $N = 0$, OR $M + B = 0$ (zero verified evidence across the cohort). Never invents `low` readiness!
2. **`critical`** (`alert_window_type = 'six_week_drive_window'`): Core skill (`tier = 'core'`), upcoming drive within **6 weeks** (`0 <= daysToDrive <= 42`), **AND** `missingCohortPct > 40` (strictly greater than 40%, per SkillBridge-AI.pdf).
3. **`moderate`** (`alert_window_type = 'monitoring'`): `missingCohortPct > 40` outside the 6-week critical window (or no upcoming drive), OR `missingCohortPct >= 25`.
4. **`moderate`** (`alert_window_type = 'emerging_skill'`): Emerging skill (`growth_score >= 60` or `demand_score >= 65`) with `missingCohortPct >= 15`.
5. **`low`** (`alert_window_type = 'monitoring'`): Otherwise (high verified batch alignment).

## 5. Industry Data Freshness Status

- `fresh`: latest matched job posting or demand score is `<= 30` days old.
- `aging`: `31–90` days old.
- `stale`: `> 90` days old.
- `limited_demo`: derived strictly from seeded local `industry_demo` postings / `skill_demand_scores` when live external job feeds are not configured.
- `unavailable`: no dated records matched.
