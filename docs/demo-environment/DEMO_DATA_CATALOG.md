# SkillBridge AI — Demo Data Catalog

All records created by `apps/api/src/seeds/seedDemoData.js` use deterministic SHA-256 UUIDs (`skillbridge-demo-v1:*`) and are explicitly marked as **DEMO / synthetic sample data**. They are never represented as externally verified GitHub records, proctored exams, live external job opportunities, real security incidents, or live worker executions.

## Verified Seeded Row Counts (`skillbridge`)

| Table / Module | Count | Labeling & Authenticity Guarantee |
| --- | --- | --- |
| `users` (`demo_users`) | `19` (`16` demo) | `@demo.skillbridge.local`, bcryptjs 12 rounds; 3 legacy `006_demo_users.sql` rows preserved |
| `college_profiles` / `faculty_profiles` / `industry_profiles` / `student_profiles` | `1` / `2` / `2` / `10` | Synthetic college (`DEMO-SIT-001`), reg numbers `DEMO-SIT-2026-001..010` |
| `college_enrollments` / `faculty_student_assignments` | `10` / `10` | `student07` has `sharing_consent = FALSE` and `talent_visible = FALSE` |
| `user_skills` / `assessments` | `72` / `72` | `server_verified` (`demo_seed_assessment`) vs `self_reported`; **zero** fabricated `proctored_verified` |
| `github_connections` | `6` | `oauth_authorized = FALSE`, `verification_source = 'simulated_demo'`, `example.invalid` URLs |
| `roadmaps` / `resumes` / `digital_certificates` / `coding_submissions` | `10` / `10` / `6` / `6` | Linked to real canonical `coding_problems`; `DEMO-CERT-*` verification codes |
| **Module 1:** `placement_drives` | `7` | Frontend, Backend, Full-Stack, MERN, Java, Python, AI/ML — all labeled `(DEMO)` |
| **Module 1:** `placement_drive_registrations` / `stage_events` | `12` / `44` | Covers `applied`, `shortlisted`, `oa`, `technical`, `hr`, `offer_extended`, `ppo_accepted` |
| **Module 1:** `placement_offers` / `placement_outcomes` | `4` / `1` | Tier-1 PPO accepted (`student10`), extended (`student01`, `student04`), declined (`student03`) |
| **Module 1:** `job_postings` | `17` (`5` new demo) | Demo postings tagged `source = 'demo_seed'`, `source_url = NULL` |
| **Module 2:** `interview_sessions` / `remediation_tasks` | `7` / `4` | `is_proctored = FALSE`, `assessment_verification_level = 'ai_assisted'` |
| **Module 3:** `recruiter_shortlists` / `evidence_packets` | `2` / `4` | Consent-verified only (`student01`, `02`, `04`, `10`); SHA-256 manifest digest + bcrypt passcode |
| **Module 4:** `faculty_feedback` / `mentor_annotations` | `4` / `4` | Published reviews vs private faculty notes/drafts verified hidden from students |
| **Module 4:** `office_hour_slots` / `office_hour_bookings` | `4` / `4` | Upcoming + completed mentoring slots (`example.invalid` demo meeting URL) |
| **Module 5:** `cohort_drift_alerts` / `curriculum_interventions` | `4` / `1` | `critical` (Docker), `moderate` (AWS), `low` (React), `insufficient_data` (Kubernetes); tagged `demoMarketIntelligence: true` |
| **Module 6:** `webhook_endpoints` / `webhook_deliveries` / `calendar_feed_tokens` | `2` / `3` / `2` | Local-only `127.0.0.1:4999` demo receiver URLs; AES-256-GCM encrypted random secrets; zero external calls |
| **Module 7:** `audit_log` (`demo-seed:*`) | `9` | Synthetic sample events (zero fabricated real security incidents in `security_alerts`) |
| **Module 8:** `background_jobs` / `worker_heartbeats` | `6` / `1` | `worker_id = 'demo-simulated-seed:0'` and `offline` placeholder worker `'demo-simulated-worker:0'` |

## Identifying Demo Records

- **Users:** Email ends with `@demo.skillbridge.local`; display name contains `(Demo)` or `DEMO`.
- **Entities:** Titles/descriptions contain `(DEMO)` or `DEMO DATA`.
- **JSON metadata:** `{ "demo": true }` / `syntheticSample: true` / `simulatedHistory: true` / `demoMarketIntelligence: true`.
- **Audit rows:** `idempotency_key` starts with `demo-seed:`.
- **External URLs:** Strictly `https://example.invalid/...` or `http://127.0.0.1:4999/...` so no demo workflow ever contacts a real third-party host.
