# Module 6 Verification & Test Results — Phase 10

## Environment

- **PostgreSQL:** `18.7` (`pgvector/pgvector:pg18`, container `skillbridge-ai-postgres-1`, `127.0.0.1:15432`)
- **Redis:** `7.4.12` (`redis:7.4-alpine`, container `skillbridge-ai-redis-1`, `127.0.0.1:16379`)
- **Queue Backend Tested:** `QUEUE_BACKEND=bullmq`
- **Node.js:** `22.23.2`
- **Database schema tested & initialized:** `skillbridge_test` and `skillbridge` (`92` tables, `45` migrations `schema.sql`–`046`)

## Summary Matrix

| Suite / Check | Executed | Passed | Failed | Skipped | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| Self-contained API batch (`49` files, incl. `webhooksConnectorsModule6.test.js` & Modules 1–5) | 244 | 244 | 0 | 0 | `QUEUE_BACKEND=bullmq` against `skillbridge_test` (`150.5s`) |
| Live-HTTP `api.test.js` (`TEST_API_URL=http://127.0.0.1:4099/api`) | 23 | 23 | 0 | 0 | Full `server.js` against `skillbridge_test` |
| Live-HTTP `swarmE2eAcceptance.test.js` (`TEST_API_URL=http://127.0.0.1:4099/api`) | 1 | 1 | 0 | 0 | Full Wave 1 & Wave 2 E2E acceptance (`2.8s`) |
| **Total API Tests** | **268** | **268** | **0** | **0** | **100% pass rate** |
| API syntax check (`npm --workspace apps/api run check`) | 179 | 179 | 0 | 0 | `scripts/check-api-syntax.mjs` |
| Contract typecheck (`npm run typecheck:contracts`) | — | Pass | 0 | 0 | `tsc -p tsconfig.contracts.json` |
| Web ESLint (`eslint . --max-warnings 0`) | — | Pass | 0 | 0 | `0` errors, `0` warnings |
| Web tests (`npm --workspace apps/web test`, incl. `webhooks-module6-ui.test.js`) | 173 | 173 | 0 | 0 | Design tokens, `activeKey`, API wiring, disclosures |
| Production Vite build (`npm --workspace apps/web run build`) | — | Pass | 0 | 0 | Built cleanly in `4.27s` |

## Live Unauthenticated Guard Probes (`http://127.0.0.1:4099`)

- `GET /api/webhooks` → `401`
- `GET /api/reports/college/placements` → `401`
- `GET /api/reports/college/naac-nba` → `401`
- `GET /api/calendar/feeds` → `401`
- `GET /api/calendar/feeds/invalid-unknown-token-123456.ics` → `404`
- Post-test listeners: `PORT_4099_LISTENERS=0`.

## Key Module 6 Assertions Verified (`webhooksConnectorsModule6.test.js`)

1. **AES-256-GCM Encryption & Redaction:** Secret encrypted to `v1:iv:tag:ct`; decrypts faithfully in memory; `GET /api/webhooks/:id` omits `secret_encrypted` and `secret_hash`; delivery logs never contain raw `sbwh_` secrets.
2. **HMAC-SHA256 Signing & Replay Window:** Local mock HTTP receiver verified `X-SkillBridge-Signature` over `${timestamp}.${rawBody}`; stale timestamps (`-600s`) and mutated bodies rejected.
3. **SSRF & DNS Rebinding Matrix:** Blocked `127.0.0.1`, `10.x`, `172.16.x`, `192.168.x`, `169.254.169.254`, `0.0.0.0`, `224.0.0.1`, `::1`, `::ffff:127.0.0.1`, `::ffff:169.254.169.254`, `fc00::1`, `fe80::1`, non-HTTPS in production, `file://`, URL credentials, `postgres`/`redis`/`metadata.google.internal`, DNS resolving to private IPs, DNS lookup failures (fail-closed), and live HTTP `302` redirect responses.
4. **Delivery Lifecycle & BullMQ Retry:** Event subscription filtering (`candidate.shortlisted` ignored on unsubscribed endpoint), duplicate `eventId` idempotency, `500` → `retrying` with live Redis `webhooks-outbound` BullMQ job enqueue (`job_enqueued`), manual retry succeeded (`200`), secret rotation returned new secret, cross-college access returned `404`.
5. **Placement & NAAC/NBA Exports:** JSON/CSV/PDF endpoints verified; formula injection (`=FORMULA_...`) neutralized with leading `'`; PDFs begin with `%PDF-`; NAAC/NBA JSON includes non-accreditation disclaimer; College B isolated (`0` drives).
6. **RFC 5545 iCalendar Feeds:** Control-char/newline injection escaped; long lines folded at 75 octets with CRLF+SPACE; `text/calendar; charset=utf-8` returned real `VEVENT` entries; rotating token invalidated prior URL (`404`); revoking token returned `410`.
7. **Audit Logging:** Verified entries written to `audit_log` across `webhook_endpoint`, `webhook_delivery`, `placement_report`, `naac_nba_report`, and `calendar_feed_token`.

## Migration Idempotency & DB Hygiene

- `046_webhooks_exports_and_ical_connectors.sql` applied via `initDb.js`, re-run via `psql -v ON_ERROR_STOP=1` with zero errors (idempotent), then applied to `skillbridge`.
- Post-test DB counts:
  - `skillbridge_test`: `92` tables | `45` migrations | `3` users | `0` leaked `m1-`–`m6-` rows
  - `skillbridge`: `92` tables | `45` migrations | `3` users | `0` leaked `m1-`–`m6-` rows
