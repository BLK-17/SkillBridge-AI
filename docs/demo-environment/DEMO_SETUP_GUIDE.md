# SkillBridge AI — Demo Environment Setup Guide

## 1. Prerequisites

- Local PostgreSQL container running and healthy (`skillbridge-ai-postgres-1`, `127.0.0.1:15432`, database `skillbridge`).
- Local Redis container running and healthy (`skillbridge-ai-redis-1`, `127.0.0.1:16379`).
- All `47` migrations applied (`npm run db:init --workspace apps/api`).
- Local `.env` containing `WEBHOOK_ENCRYPTION_KEY` (required to encrypt demo webhook secrets with AES-256-GCM).

## 2. Running the Demo Seed

Demo seeding is **never** executed on application startup and fails closed unless all four safety checks pass:
1. `NODE_ENV` must **not** be `production`.
2. `DEMO_SEED_ENABLED` must equal `true`.
3. Database host must be local/approved (`127.0.0.1`, `localhost`, `::1`, or `postgres`).
4. Database name must be approved (`skillbridge`, `skillbridge_dev`, `skillbridge_demo`, or `skillbridge_test`).

Run from the repository root (PowerShell):
```powershell
$env:NODE_ENV='development'
$env:DB_NAME='skillbridge'
$env:DEMO_SEED_ENABLED='true'
npm run seed:demo --workspace apps/api
```

## 3. Idempotency & Reruns

Running `npm run seed:demo --workspace apps/api` repeatedly is completely safe:
- Existing users (`@demo.skillbridge.local`) and legacy users (`006_demo_users.sql`) are **never overwritten** and keep their existing passwords.
- Deterministic UUIDs (`skillbridge-demo-v1:*`) and `ON CONFLICT DO NOTHING` clauses prevent duplicate drives, offers, interviews, annotations, evidence packets, alerts, webhooks, audit logs, and jobs.
- First run created `16` new accounts; second run created `0` duplicates.

## 4. Credential Management & Git Safety

- Random per-account passwords and the sample evidence-packet passcode are saved locally to:
  `.local-runtime/demo-credentials.txt` (file mode `0600`).
- `.local-runtime/` and `.local-runtime/demo-credentials.txt` are explicitly excluded in `.gitignore`.
- Passwords are never printed to stdout, stderr, or application logs.
- Never copy `.local-runtime/demo-credentials.txt` to cloud storage, Render environment config, or GitHub.

## 5. Preventing Demo Data from Entering Production

- Render / production sets `NODE_ENV=production` and uses an external DB hostname — `seedDemoData.js` immediately aborts on both checks.
- Do not add `seed:demo` to Render build/start scripts or Docker entrypoints.
- `DEMO_SEED_ENABLED` must remain unset or `false` in all non-local environments.

## 6. Verified Test Results (2026-12-24)

| Verification Check | Result |
| --- | --- |
| Missing `DEMO_SEED_ENABLED` guard | **Refused (exit 1)** |
| `NODE_ENV=production` guard | **Refused (exit 1)** |
| Unapproved host (`render-db.example.com`) guard | **Refused (exit 1)** |
| Seed Run 1 / Seed Run 2 idempotency | **16 created / 0 duplicates (exit 0)** |
| All 16 demo account logins + `/api/auth/me` role match | **16/16 PASS** |
| Negative RBAC cross-role isolation (`403` probes) | **9/9 PASS** |
| Privacy checks (private faculty notes hidden; `student07` excluded from recruiter discovery) | **PASS** |
| Live dashboard probes across all 5 roles & 8 modules | **ALL `200` with populated data** |
