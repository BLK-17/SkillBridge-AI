# iCalendar Integration Guide — Module 6

## Token Security Model

- Tokens are generated with `crypto.randomBytes(24).toString('base64url')` (`sbcal_<token>`).
- Only the **SHA-256 hash** (`token_hash`) and a short non-secret `token_prefix` are stored in `calendar_feed_tokens`.
- The full subscription URL (`/api/calendar/feeds/<token>.ics`) is returned strictly **once** upon creation or rotation.
- Configurable expiry (`1–365` days, default `180`). Unknown tokens return `404`; revoked or expired tokens return `410`.

## Scoped Feed Content (Zero Private Student Data)

- **`college` scope:** Open and closed placement drives with `drive_date` for that college (`company_name`, `role_title`, `location`, status).
- **`student` scope:** Open placement drives from the student's approved college enrollment. No peer or private application details.
- **`faculty` scope:** Faculty's own active booked office-hour sessions using the stable `calendar_event_uid` generated in Module 4.

## RFC 5545 Compliance & Injection Prevention

- `Content-Type: text/calendar; charset=utf-8`
- Strict `\r\n` (CRLF) line endings.
- UTF-8 octet-aware line folding at **75 octets** (`CRLF + ' '`).
- `escapeIcalText()` strips control characters (`\x00–\x08`, `\x0B`, `\x0C`, `\x0E–\x1F`, `\x7F`), normalizes `\r\n`/`\r`, and escapes `\`, `;`, `,`, and `\n` to prevent injecting fake `VEVENT` or `SUMMARY:` properties.
- Stable `UID` (`drive-<id>@skillbridge.local`, `oh-<bookingId>@skillbridge.local`) ensures calendar clients update events in place rather than duplicating them.
