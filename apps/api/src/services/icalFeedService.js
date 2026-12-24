import crypto from 'node:crypto';
import { query as defaultQuery } from './db.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';

function hashCalendarToken(rawToken) {
    return crypto.createHash('sha256').update(String(rawToken || ''), 'utf8').digest('hex');
}

function generateCalendarToken() {
    return `sbcal_${crypto.randomBytes(24).toString('base64url')}`;
}

function buildSubscriptionUrl(rawToken) {
    const base = String(process.env.PUBLIC_API_URL || process.env.API_BASE_URL || '')
        .trim()
        .replace(/\/+$/, '');
    return base ? `${base}/api/calendar/feeds/${rawToken}.ics` : `/api/calendar/feeds/${rawToken}.ics`;
}

/**
 * RFC 5545 text escaping + control-character stripping (prevents iCalendar injection!).
 */
export function escapeIcalText(value) {
    return String(value ?? '')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\n/g, '\\n');
}

/**
 * RFC 5545 line folding at 75 UTF-8 octets using CRLF + single space continuation.
 */
export function foldIcalLine(line) {
    const bytes = Buffer.from(String(line), 'utf8');
    if (bytes.length <= 75) return String(line);
    const parts = [];
    let current = '';
    let currentBytes = 0;
    for (const ch of String(line)) {
        const chBytes = Buffer.byteLength(ch, 'utf8');
        const limit = parts.length === 0 ? 75 : 74;
        if (currentBytes + chBytes > limit && current.length > 0) {
            parts.push(current);
            current = ch;
            currentBytes = chBytes;
        } else {
            current += ch;
            currentBytes += chBytes;
        }
    }
    if (current.length) parts.push(current);
    return parts.join('\r\n ');
}

export function formatIcalUtc(dateValue) {
    const d = dateValue instanceof Date ? dateValue : new Date(dateValue);
    if (Number.isNaN(d.getTime())) return null;
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

export function serializeIcsCalendar({ calendarName, events = [] }) {
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//SkillBridge AI//Placement & Mentoring Schedule//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        `X-WR-CALNAME:${escapeIcalText(calendarName || 'SkillBridge AI Schedule')}`
    ];

    const nowStamp = formatIcalUtc(new Date());
    for (const ev of events) {
        const dtStart = formatIcalUtc(ev.startsAt);
        if (!dtStart) continue;
        const dtEnd = formatIcalUtc(ev.endsAt || new Date(new Date(ev.startsAt).getTime() + 3600 * 1000));
        const dtStamp = formatIcalUtc(ev.updatedAt) || nowStamp;
        lines.push('BEGIN:VEVENT');
        lines.push(`UID:${escapeIcalText(ev.uid)}`);
        lines.push(`DTSTAMP:${dtStamp}`);
        lines.push(`DTSTART:${dtStart}`);
        lines.push(`DTEND:${dtEnd}`);
        lines.push(`SUMMARY:${escapeIcalText(ev.summary)}`);
        if (ev.location) lines.push(`LOCATION:${escapeIcalText(ev.location)}`);
        if (ev.description) lines.push(`DESCRIPTION:${escapeIcalText(ev.description)}`);
        if (ev.status) lines.push(`STATUS:${escapeIcalText(ev.status)}`);
        lines.push('END:VEVENT');
    }

    lines.push('END:VCALENDAR');
    return `${lines.map(foldIcalLine).join('\r\n')}\r\n`;
}

export async function createCalendarFeed({ userId, scope, label = null, expiryDays = 180, dbQuery = defaultQuery }) {
    if (!['student', 'college', 'faculty'].includes(scope)) {
        throw new ValidationError('Invalid calendar feed scope.');
    }
    const rawToken = generateCalendarToken();
    const tokenHash = hashCalendarToken(rawToken);
    const tokenPrefix = rawToken.slice(0, 10);
    const days = Math.max(1, Math.min(365, Number.parseInt(expiryDays, 10) || 180));
    const expiresAt = new Date(Date.now() + days * 86400 * 1000).toISOString();

    const res = await dbQuery(
        `INSERT INTO calendar_feed_tokens (user_id, token_hash, token_prefix, scope, label, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, user_id, token_prefix, scope, label, expires_at, revoked_at, last_accessed_at, access_count, created_at`,
        [userId, tokenHash, tokenPrefix, scope, label ? String(label).trim().slice(0, 120) : `${scope} placement feed`, expiresAt]
    );
    return {
        feed: res.rows[0],
        // Returned strictly ONCE upon creation — only SHA-256 hash is persisted!
        subscriptionToken: rawToken,
        subscriptionUrl: buildSubscriptionUrl(rawToken)
    };
}

export async function listCalendarFeeds(userId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT id, user_id, token_prefix, scope, label, expires_at, revoked_at,
                last_accessed_at, access_count, rotated_at, created_at
         FROM calendar_feed_tokens
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [userId]
    );
    return { feeds: res.rows };
}

export async function revokeCalendarFeed(userId, feedId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `UPDATE calendar_feed_tokens
         SET revoked_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING id, revoked_at`,
        [feedId, userId]
    );
    if (!res.rows.length) throw new NotFoundError('Calendar feed');
    return { revoked: true, feed: res.rows[0] };
}

export async function rotateCalendarFeedToken(userId, feedId, dbQuery = defaultQuery) {
    const rawToken = generateCalendarToken();
    const tokenHash = hashCalendarToken(rawToken);
    const tokenPrefix = rawToken.slice(0, 10);
    const res = await dbQuery(
        `UPDATE calendar_feed_tokens
         SET token_hash = $3, token_prefix = $4, revoked_at = NULL, rotated_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING id, user_id, token_prefix, scope, label, expires_at, revoked_at, rotated_at`,
        [feedId, userId, tokenHash, tokenPrefix]
    );
    if (!res.rows.length) throw new NotFoundError('Calendar feed');
    return {
        feed: res.rows[0],
        subscriptionToken: rawToken,
        subscriptionUrl: buildSubscriptionUrl(rawToken)
    };
}

/**
 * Resolves a public `.ics` feed strictly from a hashed, non-revoked, non-expired token.
 * NEVER exposes student private application data in public calendar feeds!
 */
export async function resolveCalendarFeedIcs(rawToken, dbQuery = defaultQuery) {
    if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 16) {
        return { ok: false, httpStatus: 404, error: 'Calendar feed not found.' };
    }
    const tokenHash = hashCalendarToken(rawToken.trim());
    const tokRes = await dbQuery(
        'SELECT * FROM calendar_feed_tokens WHERE token_hash = $1 LIMIT 1',
        [tokenHash]
    );
    const feed = tokRes.rows[0];
    if (!feed) return { ok: false, httpStatus: 404, error: 'Calendar feed not found.' };
    if (feed.revoked_at) return { ok: false, httpStatus: 410, error: 'Calendar feed has been revoked.' };
    if (feed.expires_at && new Date(feed.expires_at).getTime() <= Date.now()) {
        return { ok: false, httpStatus: 410, error: 'Calendar feed token has expired.' };
    }

    await dbQuery(
        'UPDATE calendar_feed_tokens SET last_accessed_at = NOW(), access_count = access_count + 1 WHERE id = $1',
        [feed.id]
    ).catch(() => {});

    const events = [];
    if (feed.scope === 'college') {
        const dRes = await dbQuery(
            `SELECT id, company_name, role_title, location, job_description,
                    TO_CHAR(drive_date, 'YYYY-MM-DD') AS drive_date_iso, updated_at, status
             FROM placement_drives
             WHERE college_user_id = $1 AND status IN ('open', 'closed') AND drive_date IS NOT NULL
             ORDER BY drive_date ASC
             LIMIT 100`,
            [feed.user_id]
        );
        for (const d of dRes.rows) {
            const start = new Date(`${d.drive_date_iso}T09:00:00+05:30`);
            const end = new Date(`${d.drive_date_iso}T17:00:00+05:30`);
            events.push({
                uid: `drive-${d.id}@skillbridge.local`,
                summary: `${d.company_name} — ${d.role_title}`,
                location: d.location || 'Campus Placement Cell',
                description: `Placement drive schedule (${d.status}).`,
                startsAt: start,
                endsAt: end,
                updatedAt: d.updated_at,
                status: 'CONFIRMED'
            });
        }
    } else if (feed.scope === 'student') {
        const dRes = await dbQuery(
            `SELECT pd.id, pd.company_name, pd.role_title, pd.location,
                    TO_CHAR(pd.drive_date, 'YYYY-MM-DD') AS drive_date_iso, pd.updated_at
             FROM placement_drives pd
             INNER JOIN college_enrollments ce ON ce.college_id = pd.college_user_id AND ce.student_id = $1 AND ce.status = 'approved'
             WHERE pd.status = 'open' AND pd.drive_date IS NOT NULL
             ORDER BY pd.drive_date ASC
             LIMIT 100`,
            [feed.user_id]
        );
        for (const d of dRes.rows) {
            const start = new Date(`${d.drive_date_iso}T09:00:00+05:30`);
            const end = new Date(`${d.drive_date_iso}T17:00:00+05:30`);
            events.push({
                uid: `drive-${d.id}@skillbridge.local`,
                summary: `${d.company_name} — ${d.role_title}`,
                location: d.location || 'Campus Placement Cell',
                description: 'Upcoming placement drive.',
                startsAt: start,
                endsAt: end,
                updatedAt: d.updated_at,
                status: 'CONFIRMED'
            });
        }
    } else if (feed.scope === 'faculty') {
        const ohRes = await dbQuery(
            `SELECT b.id, b.calendar_event_uid, b.topic, COALESCE(b.starts_at, s.starts_at) AS starts_at,
                    COALESCE(b.ends_at, s.ends_at) AS ends_at, s.meeting_url, b.updated_at
             FROM office_hour_bookings b
             INNER JOIN office_hour_slots s ON s.id = b.slot_id
             WHERE s.faculty_id = $1 AND b.status = 'booked'
             ORDER BY starts_at ASC
             LIMIT 100`,
            [feed.user_id]
        );
        for (const b of ohRes.rows) {
            events.push({
                uid: b.calendar_event_uid || `oh-${b.id}@skillbridge.local`,
                summary: `Office Hours: ${b.topic}`,
                location: b.meeting_url || 'Faculty Office',
                description: 'Scheduled 1-on-1 mentoring session.',
                startsAt: b.starts_at,
                endsAt: b.ends_at,
                updatedAt: b.updated_at,
                status: 'CONFIRMED'
            });
        }
    }

    return {
        ok: true,
        httpStatus: 200,
        ics: serializeIcsCalendar({
            calendarName: feed.label || `SkillBridge ${feed.scope} Schedule`,
            events
        })
    };
}
