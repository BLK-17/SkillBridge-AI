# Module 6 Report — Webhook & Export Connectors

## Phase 10 | SIH26134 | SkillBridge AI

### Executive Summary

Module 6 delivers enterprise **Webhook, Institutional Export, NAAC/NBA Summary, and RFC 5545 iCalendar Connectors** integrated directly into SkillBridge AI's existing React 19 + Express 5 + PostgreSQL 18.7 + Redis/BullMQ architecture using **zero additional npm dependencies** (pure Node.js `crypto`, `dns`, `http`, `https`, `net`, plus existing `pdfBuilder.js`, `exportBuilders.js`, and `bullmqAdapter.js`).

### What Was Delivered

1. **Additive, Idempotent Migration (`046_webhooks_exports_and_ical_connectors.sql`)**
   - Extended `webhook_endpoints` (`secret_encrypted`, `secret_prefix`, `secret_rotated_at`, `max_retries`, `timeout_ms`, `last_status`, `last_error`, `success_count`).
   - Extended `webhook_deliveries` (`owner_user_id`, `event_id`, `event_version`, `request_timestamp`, `duration_ms`, `error_message`, `background_job_id`, `manual_retry_count`, unique index `idx_webhook_deliveries_endpoint_event`, expanded `status` check adding `'retrying'` and `'cancelled'`).
   - Extended `calendar_feed_tokens` (`token_prefix`, `expires_at`, `access_count`, `rotated_at`, `updated_at` trigger).
   - Applied cleanly and idempotently to both `skillbridge_test` and `skillbridge` (`92` tables, `45` migrations, `3` users in each DB).
   - Generated local 32-byte `WEBHOOK_ENCRYPTION_KEY` inside `.env` (without printing secret values) and documented placeholders in `.env.example`.

2. **Backend Services**
   - [webhookSecurity.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/webhooks/webhookSecurity.js): AES-256-GCM secret encryption (`v1:iv:tag:ct`), HMAC-SHA256 signing & constant-time replay verification, fail-closed SSRF protection (blocks private IPv4/IPv6, loopback, link-local, cloud metadata, internal Docker hosts, non-HTTPS in production, credentials in URLs, DNS failures, and `3xx` redirects), and socket-level DNS pinning against TOCTOU DNS rebinding.
   - [webhookService.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/webhooks/webhookService.js): Endpoint CRUD (one-time signing secret display), 4 standardized events (`drive.created`, `candidate.shortlisted`, `offer.accepted`, `drift.alert_raised`), event subscription filtering, idempotent delivery ledger, exponential retry schedule (`0`, `1m`, `5m`, `15m`, `1h`) with dead-letter handling, BullMQ `webhooks-outbound` processor, test ping, secret rotation, sanitized error logs, and manual retry.
   - [placementAndNaacReports.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/reporting/placementAndNaacReports.js): Real PostgreSQL Placement Summary and NAAC/NBA Outcome Summary exports (JSON preview, RFC 4180 formula-safe CSV, PDF) with methodology, source period, and explicit non-accreditation disclaimer.
   - [icalFeedService.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/icalFeedService.js): SHA-256 hashed scoped feed tokens (`student`, `college`, `faculty`), RFC 5545 CRLF + 75-octet line folding + injection-safe escaping, expiry/revocation/rotation.

3. **Domain Event Hooks & Routers**
   - Hooked `drive.created`, `candidate.shortlisted`, and `offer.accepted` non-blockingly in [placementDriveService.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/placementDriveService.js).
   - Hooked `drift.alert_raised` non-blockingly in [cohortAuditWorker.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/services/cohortAuditWorker.js).
   - Created [webhooks.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/routes/webhooks.js) (`/api/webhooks`) and [calendarFeeds.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/routes/calendarFeeds.js) (`/api/calendar`), upgraded [reports.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/routes/reports.js), and wired routes in [server.js](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/api/src/server.js).

4. **Frontend UI**
   - Created [WebhooksIntegrationsPanel.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/components/college/WebhooksIntegrationsPanel.jsx) (`Webhooks`, `Delivery Monitor`, `Placement & NAAC/NBA Exports`, `iCal Calendar Feeds`) wired into [College.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/pages/College.jsx) and [Layout.jsx](file:///d:/aurora/2ND%20YEAR/2nd%20year%202%20term/SkillBridge-AI-main/apps/web/src/components/Layout.jsx).

### Bugs Caught & Fixed During Module 6

- `icalFeedService.js`: Fixed relative import path `'../../middleware/errorHandler.js'` → `'../middleware/errorHandler.js'`.
- `icalFeedService.js`: Selected `TO_CHAR(drive_date, 'YYYY-MM-DD') AS drive_date_iso` in SQL because `pg` returns JS `Date` objects for `DATE` columns (previously `String(d.drive_date).slice(0, 10)` yielded `'Tue Jan 08'`, causing `Invalid Date` and skipped `VEVENT` entries).

### Scope & Delivery Notes

- Zero new npm packages installed; all features built on Node.js 22 built-ins and existing workspace libraries.
- Modules 7–8 have **not** been started. No Git commits, pushes, or Render deployments were performed.
- **Delivery archive (`AGENTS.md`):** `../SkillBridge-AI-Complete.zip` is not present beside the checkout and requires an offline PostgreSQL snapshot stop to refresh.
