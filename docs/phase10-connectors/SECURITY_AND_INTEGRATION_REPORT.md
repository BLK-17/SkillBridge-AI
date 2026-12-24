# Security & Integration Architecture Report — Module 6

## 1. Secret Management & HMAC-SHA256 Signing

- Each endpoint receives a unique `sbwh_<32-bytes>` signing secret.
- Stored encrypted at rest using **AES-256-GCM** (`v1:<iv>:<authTag>:<ciphertext>`) keyed strictly by `WEBHOOK_ENCRYPTION_KEY` (fails closed when unset; never falls back to a hardcoded secret). A SHA-256 `secret_hash` is also stored.
- Plaintext secrets are displayed **once** at creation/rotation and never returned from `GET` endpoints or persisted in delivery logs/errors (`sanitizeErrorMessage` redacts `sbwh_*`, `sha256=*`, and `Bearer *`).
- Outbound payloads are signed with `HMAC-SHA256(secret, "${unixTimestamp}.${exactRawBody}")` and verified with `crypto.timingSafeEqual` plus a default **300-second replay protection window**.

## 2. Fail-Closed SSRF & DNS Rebinding Protection

Validated both at endpoint registration/update AND immediately before every outbound delivery attempt:

- **Schemes:** Only `https:` allowed in production. `http:` is permitted solely when `NODE_ENV !== 'production' && WEBHOOK_ALLOW_LOCAL_HTTP === 'true'` (or explicitly passed by local test routers). Embedded credentials (`user:pass@`) are rejected.
- **Blocked IPs:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16` (cloud metadata / link-local), `172.16.0.0/12`, `192.168.0.0/16`, multicast `224.0.0.0/4`, reserved `240.0.0.0/4`, IPv6 `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, and IPv4-mapped IPv6 (`::ffff:127.0.0.1`, `::ffff:169.254.169.254`, hex-encoded forms).
- **Internal hostnames:** Blocks `postgres`, `redis`, `mongodb`, `mongo`, `metadata.google.internal`, `*.internal`, `*.local`, `*.localhost`.
- **DNS rebinding defense:** Resolves all A/AAAA records via `dns.lookup(..., { all: true, verbatim: true })`, rejects if any IP is blocked or resolution fails, and passes a **custom `lookup` callback** to `http.request`/`https.request` pinning the socket connection directly to the validated IP.
- **Redirects blocked:** `3xx` responses are never followed; they fail immediately with an explicit SSRF redirect-block error.
- **Resource bounds:** Request timeout clamped to `1000–30000 ms`; response excerpt capped at `4 KB`.

## 3. Delivery Semantics & Retry Policy

- Delivery guarantee: **At-least-once** HTTP delivery (never claims exactly-once). Downstream HRMS/ERP receivers must deduplicate on `X-SkillBridge-Event-Id`.
- Retry delays: Attempt 1 immediate, Attempt 2 `+1m`, Attempt 3 `+5m`, Attempt 4 `+15m`, Attempt 5 `+1h` (configurable `max_retries` `1–10`). Exhausted deliveries move to `dead_letter` and support manual retry once fixed.
- BullMQ queue: `QUEUE_NAMES.WEBHOOKS_OUTBOUND` (`'webhooks-outbound'`).
- Minimal event payloads exclude student emails, phone numbers, passwords, tokens, private faculty notes, and internal AI prompts.

## 4. Known External Integration Limitations

- Production outbound delivery requires valid HTTPS endpoints reachable from the deployed API/worker network and `WEBHOOK_ENCRYPTION_KEY` configured in the deployment environment.
- No production webhook calls were sent during development or testing; all delivery verification used an isolated loopback mock receiver.
- Temporary file-backed async export storage for massive multi-campus exports is not yet needed at current dataset scale (CSV/PDF stream directly in memory with `Cache-Control: no-store`).
