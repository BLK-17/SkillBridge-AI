# Module 6 API Documentation — Webhooks, Exports & Calendar Feeds

## 1. Webhooks API (`/api/webhooks` — roles: `college`, `admin`)

Strictly owner-isolated (`owner_user_id = req.user.userId`). Never returns `secret_encrypted` or `secret_hash`.

| Method | Path | Purpose | Audit Entity |
| --- | --- | --- | --- |
| `GET` | `/api/webhooks/events` | Lists supported events (`drive.created`, `candidate.shortlisted`, `offer.accepted`, `drift.alert_raised`) | — |
| `GET` | `/api/webhooks` | Lists endpoints with delivery counts and health status | — |
| `POST` | `/api/webhooks` | Registers endpoint; returns `signingSecret` strictly **once** | `webhook_endpoint` (`CREATE`) |
| `GET` | `/api/webhooks/:id` | Single redacted endpoint record | — |
| `PATCH` | `/api/webhooks/:id` | Update name, URL (SSRF re-validated), events, `isActive`, `maxRetries`, `timeoutMs` | `webhook_endpoint` (`UPDATE`) |
| `DELETE` | `/api/webhooks/:id` | Deletes endpoint and cascades deliveries | `webhook_endpoint` (`DELETE`) |
| `POST` | `/api/webhooks/:id/rotate-secret` | Generates new AES-256-GCM encrypted signing secret; returned once | `webhook_endpoint` (`ROTATE_SECRET`) |
| `POST` | `/api/webhooks/:id/test` | Rate-limited (`15/min`) signed `webhook.test` delivery | `webhook_endpoint` (`TEST_PING`) |
| `GET` | `/api/webhooks/deliveries` | Monitoring stats + filtered deliveries (`eventType`, `status`, `fromDate`, `toDate`) | — |
| `GET` | `/api/webhooks/:id/deliveries` | Endpoint-scoped delivery attempts & stats | — |
| `POST` | `/api/webhooks/deliveries/:id/retry` | Rate-limited manual retry for eligible `failed`, `dead_letter`, `retrying`, or `pending` deliveries | `webhook_delivery` (`RETRY`) |

### Outbound Signature Headers

- `X-SkillBridge-Event`: event type (e.g. `offer.accepted`)
- `X-SkillBridge-Event-Id`: stable idempotency ID (receiving systems must deduplicate on this ID — **at-least-once** delivery semantics!)
- `X-SkillBridge-Timestamp`: Unix epoch seconds
- `X-SkillBridge-Signature`: `sha256=<hex>` HMAC-SHA256 over `${timestamp}.${rawBody}`

## 2. College Placement & NAAC/NBA Exports (`/api/reports` — role: `college`)

| Method | Path | Format | Notes |
| --- | --- | --- | --- |
| `GET` | `/api/reports/college/placements` | JSON | Preview drives, department breakdown, pipeline totals |
| `GET` | `/api/reports/college/placements.csv` | CSV | RFC 4180 UTF-8 BOM + formula-injection neutralization (`EXPORT` audited) |
| `GET` | `/api/reports/college/placements.pdf` | PDF | Built via `pdfBuilder.js` (`EXPORT` audited) |
| `GET` | `/api/reports/college/naac-nba` | JSON | Methodology, cohort year comparisons, explicit non-accreditation disclaimer |
| `GET` | `/api/reports/college/naac-nba.csv` | CSV | Department placement summary (`EXPORT` audited) |
| `GET` | `/api/reports/college/naac-nba.pdf` | PDF | Full methodology + tables + disclaimer (`EXPORT` audited) |

Filters supported: `academicYear`, `branch`, `fromDate`, `toDate` (placements).

## 3. iCalendar Feeds (`/api/calendar`)

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/calendar/feeds` | JWT (`student`, `college`, `faculty`) | Creates feed token (SHA-256 hash stored); returns `subscriptionUrl` **once** |
| `GET` | `/api/calendar/feeds` | JWT | Lists active/revoked feed metadata (`token_prefix`, `access_count`, `expires_at`) |
| `POST` | `/api/calendar/feeds/:id/rotate` | JWT | Rotates token immediately invalidating previous URL |
| `DELETE` | `/api/calendar/feeds/:id` | JWT | Revokes feed token (`revoked_at = NOW()`) |
| `GET` | `/api/calendar/feeds/:token.ics` | Scoped feed token (`60/min`) | Public read-only RFC 5545 `text/calendar; charset=utf-8` feed (`404` unknown, `410` revoked/expired) |
