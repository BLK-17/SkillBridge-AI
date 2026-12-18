# SkillBridge AI — API Reference

All endpoints are served under `/api` (default local dev: `http://localhost:4000/api`). Protected routes require `Authorization: Bearer <jwt>`.

## 1. Health & Observability
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Basic service liveness check |
| `GET` | `/api/ready` | Public | PostgreSQL readiness & draining state |
| `GET` | `/api/health/metrics` | Public | DB pool stats (`getPoolStats()`), per-route latency, AI provider health snapshot |

## 2. Authentication & Enrollment
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register `student`, `college`, or `industry` (`admin` rejected) |
| `POST` | `/api/auth/login` | Public | Authenticate active account and issue 2h HS256 JWT |
| `GET` | `/api/auth/me` | Authenticated | Return current user profile |
| `POST` | `/api/auth/logout` | Authenticated | Revoke current JWT `jti` in PostgreSQL |
| `GET/POST/PATCH` | `/api/enrollment/*` | Student / Verified College | College-student consent-gated enrollment workflow |

## 3. Multi-Provider AI Engine
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/ai/engine/health` | Authenticated | Provider circuit states, cooldowns, latency, fallback models |
| `GET` | `/api/ai/engine/models` | Authenticated | Configured models & task routing table |
| `POST` | `/api/ai/engine/route-preview` | Authenticated | Preview selected provider/model & context compaction |
| `POST` | `/api/ai/engine/evaluate` | Authenticated | Evaluate response quality score (0–100) & grounding |
| `POST` | `/api/ai/stream` & `/api/ai/engine/stream` | Authenticated | Server-Sent Events (`start`, `chunk`, `done`, `error`) streaming |
| `GET` | `/api/ai/engine/usage` | Authenticated (`scope=global` Admin) | Token usage & latency telemetry |

## 4. Student Career, Roadmap, Resume & Interviews
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET/PUT/POST/DELETE` | `/api/students/me*`, `/api/roadmap/*` | Student | Profile, skills, skill graph, assessments, passport, adaptive roadmap |
| `GET/POST/PATCH/DELETE` | `/api/students/me/career/goals` | Student | Learning goals CRUD & milestone progress |
| `GET/POST` | `/api/students/me/career/recommendations*` | Student | Skill-gap-ranked course & project recommendations |
| `POST` | `/api/students/me/career/mentor/ask` | Student | Context-grounded AI Career Mentor with deterministic fallback |
| `GET/POST/PUT/DELETE` | `/api/resumes`, `/api/resumes/:id` | Student | Resume CRUD with automatic version snapshots |
| `POST` | `/api/resumes/parse` | Student | Parse raw resume text or PDF upload (`multipart/form-data`) |
| `GET/POST` | `/api/resumes/:id/versions*` | Student | List and restore historical resume versions |
| `POST` | `/api/resumes/:id/ats-analyze` | Student | Compute Estimated ATS Compatibility Score & JD keyword gaps |
| `GET` | `/api/resumes/:id/export?format=pdf` | Student | Download `%PDF-1.4` formatted resume |
| `POST/GET` | `/api/ai/mock-interview/*` | Student | Start, answer, evaluate, end, live state & session history |
| `GET` | `/api/interview-analytics/summary` | Student | Score trends, mode breakdown, top strengths & weaknesses |
| `GET` | `/api/interview-analytics/sessions/:id/report` | Student | Download `%PDF-1.4` interview transcript & rubric report |

## 5. Coding Arena, Jobs & GitHub
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/coding/problems`, `/api/coding/problems/:slug` | Authenticated | List coding problems & details |
| `POST` | `/api/coding/run`, `/api/coding/submit` | Authenticated / Student | Isolated JS VM & Python `-I` test evaluation |
| `POST` | `/api/coding/problems/:slug/hint` | Authenticated | AI hint with deterministic fallback |
| `GET/POST` | `/api/coding/submissions`, `/contests*`, `/leaderboard` | Authenticated | Submission history, contest enrollment & leaderboard |
| `GET` | `/api/jobs` | Authenticated | Paginated Job & Internship marketplace with skill match |
| `GET/POST` | `/api/jobs/my-applications`, `/api/jobs/:jobId/apply` | Student | Submit and track job/internship applications |
| `GET/PATCH` | `/api/jobs/recruiter/applications*` | Industry | Recruiter applicant pipeline & status updates |
| `GET/POST` | `/api/github/me`, `/api/github/sync`, `/api/github/portfolio` | Student | GitHub username sync, repo analysis & portfolio data |

## 6. College, Industry, Certificates, Gamification & Reports
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET/POST/PATCH` | `/api/college/drives*`, `/api/college/drives/companies` | College / Student | Placement drives, student registration & company partners |
| `GET` | `/api/workforce/analytics`, `/api/workforce/talent` | Industry / College | Demand/shortage heatmaps & opted-in talent discovery |
| `GET` | `/api/certificates/verify/:code` | **Public** | Sanitized QR verification (no email/PII returned) |
| `GET/POST` | `/api/certificates`, `/issue`, `/:id/pdf` | Student | Digital certificate issuance & `%PDF-1.4` download |
| `GET/POST` | `/api/gamification/me`, `/check-in`, `/challenges/:slug/progress`, `/leaderboard` | Student / Auth | XP, streaks, badges, challenges & leaderboard |
| `GET` | `/api/reports/templates`, `/student/career`, `/college/curriculum`, `/industry/workforce` | Role-scoped | Export reports in `pdf`, `csv`, or `xlsx` (`en\|te\|hi\|mr`) |

## 7. Admin, Notifications & Support
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET/PATCH/POST` | `/api/admin/overview`, `/users*`, `/colleges/:id/verify`, `/skills`, `/announcements`, `/ai-usage` | Admin | Super Admin governance & telemetry |
| `GET/POST/PATCH/PUT` | `/api/notifications*` | Authenticated | Notification feed, mark read & delivery preferences |
| `GET/POST/PATCH` | `/api/support/tickets*` | Authenticated / Admin | User support tickets & admin triage/notifications |
