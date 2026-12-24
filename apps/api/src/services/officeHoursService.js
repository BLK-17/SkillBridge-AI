import { pool, query as defaultQuery } from './db.js';
import {
    AppError,
    AuthorizationError,
    ConflictError,
    NotFoundError,
    ValidationError
} from '../middleware/errorHandler.js';
import { getFacultyProfileContext } from './facultyReviewService.js';
import { dispatchPlacementNotification } from './placementNotificationHelper.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const DEFAULT_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';

function isUuid(val) {
    return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

function isValidTimezone(tz) {
    try {
        Intl.DateTimeFormat(undefined, { timeZone: tz });
        return true;
    } catch {
        return false;
    }
}

function sanitizeMeetingUrl(raw) {
    if (!raw || !String(raw).trim()) return null;
    try {
        const parsed = new URL(String(raw).trim());
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
    } catch {
        // invalid URL
    }
    throw new ValidationError('Meeting URL must be a valid http(s) URL.');
}

async function acquireFacultyLock(client, facultyId) {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`office_hours_faculty:${facultyId}`]);
}

function buildCalendarMeta(booking) {
    return {
        uid: booking.calendar_event_uid || `skillbridge-oh-${booking.id}@skillbridge.local`,
        summary: booking.slot_title || booking.topic || 'Mentoring Office Hours',
        startsAt: booking.starts_at || booking.slot_starts_at,
        endsAt: booking.ends_at || booking.slot_ends_at,
        timezone: booking.timezone || DEFAULT_TIMEZONE,
        meetingUrl: booking.meeting_url || null,
        status: booking.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'
    };
}

async function verifyStudentCollegeAccess(clientOrQuery, studentId, facultyId, collegeUserId) {
    const res = await clientOrQuery(
        `SELECT 1 FROM faculty_student_assignments
         WHERE faculty_id = $1 AND student_id = $2 AND college_user_id = $3 AND is_active = TRUE
         UNION ALL
         SELECT 1 FROM college_enrollments
         WHERE college_id = $3 AND student_id = $2 AND status = 'approved'
         LIMIT 1`,
        [facultyId, studentId, collegeUserId]
    );
    return Boolean(res.rows?.length);
}

export async function createOfficeHourSlot({ facultyUserId, payload = {} }) {
    const faculty = await getFacultyProfileContext(facultyUserId);
    if (!faculty || !faculty.college_user_id) {
        throw new AuthorizationError('Faculty profile must be linked to a college before publishing office hours.');
    }

    const startsAt = new Date(payload.startsAt);
    const endsAt = new Date(payload.endsAt);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
        throw new ValidationError('Valid startsAt and endsAt timestamps are required.');
    }
    if (endsAt.getTime() <= startsAt.getTime()) {
        throw new ValidationError('Slot end time must be after start time.');
    }
    if (startsAt.getTime() <= Date.now()) {
        throw new ValidationError('Office-hour slot must start in the future.');
    }

    const capacity = payload.capacity === undefined ? 1 : Number.parseInt(payload.capacity, 10);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) {
        throw new ValidationError('Capacity must be between 1 and 50.');
    }

    const timezone = String(payload.timezone || DEFAULT_TIMEZONE).trim();
    if (!isValidTimezone(timezone)) {
        throw new ValidationError('Invalid timezone identifier.');
    }

    const title = String(payload.title || 'Mentoring Office Hours').trim().slice(0, 180) || 'Mentoring Office Hours';
    const meetingUrl = sanitizeMeetingUrl(payload.meetingUrl);
    const isBlocked = Boolean(payload.isBlocked);
    const recurrenceRule = payload.recurrenceRule ? String(payload.recurrenceRule).trim().slice(0, 200) : null;

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await acquireFacultyLock(client, facultyUserId);

        const overlapRes = await client.query(
            `SELECT id, starts_at, ends_at FROM office_hour_slots
             WHERE faculty_id = $1
               AND status <> 'cancelled'
               AND starts_at < $3
               AND ends_at > $2
             LIMIT 1`,
            [facultyUserId, startsAt.toISOString(), endsAt.toISOString()]
        );
        if (overlapRes.rows.length) {
            throw new ConflictError('This time slot overlaps with an existing office-hour slot or blocked period.');
        }

        const insertRes = await client.query(
            `INSERT INTO office_hour_slots
                (faculty_id, college_user_id, title, starts_at, ends_at, meeting_url,
                 capacity, booked_count, timezone, is_blocked, recurrence_rule, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $9, $10, 'open')
             RETURNING *`,
            [
                facultyUserId,
                faculty.college_user_id,
                title,
                startsAt.toISOString(),
                endsAt.toISOString(),
                meetingUrl,
                capacity,
                timezone,
                isBlocked,
                recurrenceRule
            ]
        );
        await client.query('COMMIT');
        return insertRes.rows[0];
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

export async function updateOfficeHourSlot({ facultyUserId, slotId, payload = {} }) {
    if (!isUuid(slotId)) throw new ValidationError('Invalid slot ID.');
    const client = await pool.connect();
    let cancelledBookings = [];
    try {
        await client.query('BEGIN');
        await acquireFacultyLock(client, facultyUserId);

        const existingRes = await client.query(
            'SELECT * FROM office_hour_slots WHERE id = $1 FOR UPDATE',
            [slotId]
        );
        const existing = existingRes.rows[0];
        if (!existing) throw new NotFoundError('Office-hour slot');
        if (existing.faculty_id !== facultyUserId) {
            throw new AuthorizationError('You can only modify your own office-hour slots.');
        }

        const nextTitle = payload.title !== undefined ? String(payload.title).trim().slice(0, 180) : existing.title;
        const nextMeetingUrl = payload.meetingUrl !== undefined ? sanitizeMeetingUrl(payload.meetingUrl) : existing.meeting_url;
        const nextBlocked = payload.isBlocked !== undefined ? Boolean(payload.isBlocked) : existing.is_blocked;
        const nextCapacity = payload.capacity !== undefined ? Number.parseInt(payload.capacity, 10) : existing.capacity;
        if (!Number.isInteger(nextCapacity) || nextCapacity < 1 || nextCapacity > 50) {
            throw new ValidationError('Capacity must be between 1 and 50.');
        }

        const activeCountRes = await client.query(
            "SELECT COUNT(*)::int AS cnt FROM office_hour_bookings WHERE slot_id = $1 AND status = 'booked'",
            [slotId]
        );
        const activeCount = Number(activeCountRes.rows[0]?.cnt || 0);
        if (nextCapacity < activeCount) {
            throw new ConflictError(`Capacity cannot be reduced below ${activeCount} existing active booking(s).`);
        }

        let nextStatus = payload.status !== undefined ? payload.status : existing.status;
        if (!['open', 'full', 'cancelled', 'completed'].includes(nextStatus)) {
            throw new ValidationError('Invalid slot status.');
        }
        if (nextStatus === 'open' && activeCount >= nextCapacity) {
            nextStatus = 'full';
        }

        const updatedRes = await client.query(
            `UPDATE office_hour_slots
             SET title = $2,
                 meeting_url = $3,
                 is_blocked = $4,
                 capacity = $5,
                 booked_count = CASE WHEN $6 = 'cancelled' THEN 0 ELSE $7 END,
                 status = $6,
                 updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [slotId, nextTitle || existing.title, nextMeetingUrl, nextBlocked, nextCapacity, nextStatus, activeCount]
        );

        if (nextStatus === 'cancelled' || nextBlocked) {
            const cRes = await client.query(
                `UPDATE office_hour_bookings
                 SET status = 'cancelled',
                     cancellation_reason = COALESCE(cancellation_reason, $2),
                     cancelled_at = NOW(),
                     updated_at = NOW()
                 WHERE slot_id = $1 AND status = 'booked'
                 RETURNING id, student_id, topic`,
                [slotId, nextStatus === 'cancelled' ? 'Faculty cancelled the slot.' : 'Faculty blocked this time period.']
            );
            cancelledBookings = cRes.rows;
            if (nextBlocked && nextStatus !== 'cancelled') {
                await client.query('UPDATE office_hour_slots SET booked_count = 0, updated_at = NOW() WHERE id = $1', [slotId]);
            }
        }

        await client.query('COMMIT');

        for (const cb of cancelledBookings) {
            dispatchPlacementNotification({
                userId: cb.student_id,
                title: 'Mentoring slot cancelled',
                message: `Your booked office-hour session (${cb.topic}) was cancelled by the faculty mentor.`,
                link: '/student/mentoring',
                category: 'mentoring',
                eventType: 'office_hour_cancelled',
                metadata: { bookingId: cb.id, slotId }
            });
        }

        return updatedRes.rows[0];
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

export async function listFacultyAvailability(facultyUserId, queryParams = {}, dbQuery = defaultQuery) {
    const params = [facultyUserId];
    const where = ['s.faculty_id = $1'];
    if (String(queryParams.includePast).toLowerCase() !== 'true') {
        where.push('s.ends_at >= NOW() - interval \'1 day\'');
    }

    const res = await dbQuery(
        `SELECT s.*,
                (SELECT COUNT(*)::int FROM office_hour_bookings b WHERE b.slot_id = s.id AND b.status = 'booked') AS active_bookings
         FROM office_hour_slots s
         WHERE ${where.join(' AND ')}
         ORDER BY s.starts_at ASC
         LIMIT 100`,
        params
    );

    return {
        timezone: DEFAULT_TIMEZONE,
        slots: res.rows.map((slot) => ({
            ...slot,
            availableSeats: slot.is_blocked || slot.status === 'cancelled' || slot.status === 'completed'
                ? 0
                : Math.max(0, Number(slot.capacity) - Number(slot.active_bookings))
        }))
    };
}

export async function listAvailableSlotsForStudent(studentId, queryParams = {}, dbQuery = defaultQuery) {
    const params = [studentId];
    const where = [
        's.is_blocked = FALSE',
        "s.status = 'open'",
        's.starts_at > NOW()',
        `(
            EXISTS (
                SELECT 1 FROM college_enrollments ce
                WHERE ce.college_id = s.college_user_id AND ce.student_id = $1 AND ce.status = 'approved'
            )
            OR EXISTS (
                SELECT 1 FROM faculty_student_assignments fsa
                WHERE fsa.faculty_id = s.faculty_id AND fsa.student_id = $1 AND fsa.is_active = TRUE
            )
        )`
    ];

    if (queryParams.facultyId && isUuid(queryParams.facultyId)) {
        params.push(queryParams.facultyId);
        where.push(`s.faculty_id = $${params.length}`);
    }

    const res = await dbQuery(
        `SELECT s.*, u.name AS faculty_name, fp.department AS faculty_department,
                fp.designation AS faculty_designation, fp.office_location,
                (SELECT COUNT(*)::int FROM office_hour_bookings b WHERE b.slot_id = s.id AND b.status = 'booked') AS active_bookings,
                EXISTS (
                    SELECT 1 FROM office_hour_bookings b2
                    WHERE b2.slot_id = s.id AND b2.student_id = $1 AND b2.status = 'booked'
                ) AS already_booked_by_me
         FROM office_hour_slots s
         INNER JOIN users u ON u.id = s.faculty_id
         LEFT JOIN faculty_profiles fp ON fp.user_id = s.faculty_id
         WHERE ${where.join(' AND ')}
         ORDER BY s.starts_at ASC
         LIMIT 60`,
        params
    );

    return {
        timezone: DEFAULT_TIMEZONE,
        slots: res.rows
            .map((slot) => ({
                ...slot,
                availableSeats: Math.max(0, Number(slot.capacity) - Number(slot.active_bookings))
            }))
            .filter((slot) => slot.availableSeats > 0 || slot.already_booked_by_me)
    };
}

/**
 * Concurrency-safe 1-on-1 booking using PostgreSQL transaction,
 * per-faculty advisory transaction lock, row-level FOR UPDATE lock,
 * capacity check, overlap guard, expired/blocked guard, and college boundary enforcement.
 */
export async function bookOfficeHourSlot({ studentId, slotId, topic, notes = null }) {
    if (!isUuid(slotId)) throw new ValidationError('Invalid slot ID.');
    const cleanTopic = String(topic || '').trim();
    if (!cleanTopic) throw new ValidationError('Booking topic is required.');

    const lookupRes = await pool.query(
        'SELECT faculty_id FROM office_hour_slots WHERE id = $1 LIMIT 1',
        [slotId]
    );
    if (!lookupRes.rows.length) {
        throw new NotFoundError('Office-hour slot');
    }
    const facultyId = lookupRes.rows[0].faculty_id;

    const client = await pool.connect();
    let booking;
    let slot;
    try {
        await client.query('BEGIN');
        await acquireFacultyLock(client, facultyId);

        const slotRes = await client.query(
            'SELECT * FROM office_hour_slots WHERE id = $1 FOR UPDATE',
            [slotId]
        );
        slot = slotRes.rows[0];
        if (!slot) throw new NotFoundError('Office-hour slot');

        const allowed = await verifyStudentCollegeAccess(
            (sql, params) => client.query(sql, params),
            studentId,
            slot.faculty_id,
            slot.college_user_id
        );
        if (!allowed) {
            throw new AuthorizationError('You are not authorized to book office hours outside your college.');
        }

        if (slot.is_blocked) {
            throw new ConflictError('This office-hour slot is blocked by the faculty mentor.');
        }
        if (slot.status === 'cancelled' || slot.status === 'completed') {
            throw new ConflictError('This office-hour slot is no longer available for booking.');
        }
        if (new Date(slot.starts_at).getTime() <= Date.now()) {
            throw new ConflictError('Cannot book an expired or already-started office-hour slot.');
        }

        const dupRes = await client.query(
            `SELECT id FROM office_hour_bookings
             WHERE slot_id = $1 AND student_id = $2 AND status IN ('booked', 'completed')
             LIMIT 1`,
            [slotId, studentId]
        );
        if (dupRes.rows.length) {
            throw new ConflictError('You already have a booking for this slot.');
        }

        const activeCountRes = await client.query(
            "SELECT COUNT(*)::int AS cnt FROM office_hour_bookings WHERE slot_id = $1 AND status = 'booked'",
            [slotId]
        );
        const activeCount = Number(activeCountRes.rows[0]?.cnt || 0);
        if (activeCount >= Number(slot.capacity)) {
            throw new ConflictError('This office-hour slot is already fully booked.');
        }

        // Prevent student from double-booking overlapping sessions
        const studentOverlapRes = await client.query(
            `SELECT b.id FROM office_hour_bookings b
             INNER JOIN office_hour_slots s2 ON s2.id = b.slot_id
             WHERE b.student_id = $1
               AND b.status = 'booked'
               AND COALESCE(b.starts_at, s2.starts_at) < $3
               AND COALESCE(b.ends_at, s2.ends_at) > $2
             LIMIT 1`,
            [studentId, slot.starts_at, slot.ends_at]
        );
        if (studentOverlapRes.rows.length) {
            throw new ConflictError('You already have another mentoring session booked during this time window.');
        }

        // Defensive faculty overlap check across other slots for 1-on-1 slots
        if (Number(slot.capacity) === 1) {
            const facOverlapRes = await client.query(
                `SELECT b.id FROM office_hour_bookings b
                 INNER JOIN office_hour_slots s2 ON s2.id = b.slot_id
                 WHERE s2.faculty_id = $1
                   AND s2.id <> $2
                   AND b.status = 'booked'
                   AND COALESCE(b.starts_at, s2.starts_at) < $4
                   AND COALESCE(b.ends_at, s2.ends_at) > $3
                 LIMIT 1`,
                [slot.faculty_id, slotId, slot.starts_at, slot.ends_at]
            );
            if (facOverlapRes.rows.length) {
                throw new ConflictError('Faculty mentor already has a conflicting session booked during this time window.');
            }
        }

        const insertRes = await client.query(
            `INSERT INTO office_hour_bookings
                (slot_id, student_id, college_user_id, topic, notes, starts_at, ends_at, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'booked')
             RETURNING *`,
            [
                slotId,
                studentId,
                slot.college_user_id,
                cleanTopic.slice(0, 200),
                notes ? String(notes).trim().slice(0, 2000) : null,
                slot.starts_at,
                slot.ends_at
            ]
        );
        booking = insertRes.rows[0];
        const calUid = `skillbridge-oh-${booking.id}@skillbridge.local`;
        const updUid = await client.query(
            'UPDATE office_hour_bookings SET calendar_event_uid = $2 WHERE id = $1 RETURNING *',
            [booking.id, calUid]
        );
        booking = updUid.rows[0];

        const nextCount = activeCount + 1;
        await client.query(
            `UPDATE office_hour_slots
             SET booked_count = $2,
                 status = CASE WHEN $2 >= capacity THEN 'full' ELSE 'open' END,
                 updated_at = NOW()
             WHERE id = $1`,
            [slotId, nextCount]
        );

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        if (err?.code === '23505') {
            throw new ConflictError('This slot was just booked or you already hold a booking for it.');
        }
        throw err;
    } finally {
        client.release();
    }

    dispatchPlacementNotification({
        userId: studentId,
        title: 'Office-hour session booked',
        message: `Your session "${cleanTopic}" is confirmed.`,
        link: '/student/mentoring',
        category: 'mentoring',
        eventType: 'office_hour_booked',
        metadata: { bookingId: booking.id, slotId }
    });
    dispatchPlacementNotification({
        userId: slot.faculty_id,
        title: 'New office-hour booking',
        message: `A student booked "${cleanTopic}".`,
        link: '/faculty/office-hours',
        category: 'mentoring',
        eventType: 'office_hour_booked_faculty',
        metadata: { bookingId: booking.id, slotId, studentId }
    });

    return {
        booking: {
            ...booking,
            slot_title: slot.title,
            timezone: slot.timezone || DEFAULT_TIMEZONE,
            meeting_url: slot.meeting_url,
            calendarEvent: buildCalendarMeta({ ...booking, slot_title: slot.title, timezone: slot.timezone, meeting_url: slot.meeting_url })
        }
    };
}

export async function cancelOfficeHourBooking({ actorUserId, actorRole, bookingId, reason = null }) {
    if (!isUuid(bookingId)) throw new ValidationError('Invalid booking ID.');
    const lookupRes = await pool.query(
        `SELECT b.id, s.faculty_id FROM office_hour_bookings b
         INNER JOIN office_hour_slots s ON s.id = b.slot_id
         WHERE b.id = $1 LIMIT 1`,
        [bookingId]
    );
    if (!lookupRes.rows.length) throw new NotFoundError('Booking');
    const facultyId = lookupRes.rows[0].faculty_id;

    const client = await pool.connect();
    let updated;
    let slot;
    try {
        await client.query('BEGIN');
        await acquireFacultyLock(client, facultyId);

        const bRes = await client.query(
            `SELECT b.*, s.faculty_id, s.starts_at AS slot_starts_at, s.capacity, s.status AS slot_status
             FROM office_hour_bookings b
             INNER JOIN office_hour_slots s ON s.id = b.slot_id
             WHERE b.id = $1 FOR UPDATE OF b, s`,
            [bookingId]
        );
        const existing = bRes.rows[0];
        if (!existing) throw new NotFoundError('Booking');

        const isOwnerStudent = actorRole === 'student' && existing.student_id === actorUserId;
        const isOwnerFaculty = actorRole === 'faculty' && existing.faculty_id === actorUserId;
        if (!isOwnerStudent && !isOwnerFaculty) {
            throw new AuthorizationError('You are not authorized to cancel this booking.');
        }
        if (existing.status !== 'booked') {
            throw new AppError('Only active booked sessions can be cancelled.', 409, 'INVALID_BOOKING_STATE');
        }

        const cRes = await client.query(
            `UPDATE office_hour_bookings
             SET status = 'cancelled',
                 cancellation_reason = $2,
                 cancelled_at = NOW(),
                 updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [bookingId, reason ? String(reason).trim().slice(0, 500) : null]
        );
        updated = cRes.rows[0];

        const activeCountRes = await client.query(
            "SELECT COUNT(*)::int AS cnt FROM office_hour_bookings WHERE slot_id = $1 AND status = 'booked'",
            [existing.slot_id]
        );
        const nextCount = Number(activeCountRes.rows[0]?.cnt || 0);
        const slotUpd = await client.query(
            `UPDATE office_hour_slots
             SET booked_count = $2,
                 status = CASE
                     WHEN status = 'full' AND starts_at > NOW() AND is_blocked = FALSE AND $2 < capacity THEN 'open'
                     ELSE status
                 END,
                 updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [existing.slot_id, nextCount]
        );
        slot = slotUpd.rows[0];
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }

    const notifyTarget = actorRole === 'student' ? slot.faculty_id : updated.student_id;
    dispatchPlacementNotification({
        userId: notifyTarget,
        title: 'Office-hour booking cancelled',
        message: `Session "${updated.topic}" has been cancelled.${reason ? ` Reason: ${reason}` : ''}`,
        link: actorRole === 'student' ? '/faculty/office-hours' : '/student/mentoring',
        category: 'mentoring',
        eventType: 'office_hour_cancelled',
        metadata: { bookingId, slotId: slot.id }
    });

    return { booking: updated };
}

export async function rescheduleOfficeHourBooking({ actorUserId, actorRole, bookingId, newSlotId, reason = null }) {
    if (!isUuid(bookingId) || !isUuid(newSlotId)) {
        throw new ValidationError('Valid bookingId and newSlotId are required.');
    }

    const lookupRes = await pool.query(
        `SELECT b.id, s1.faculty_id AS old_faculty_id, s2.faculty_id AS new_faculty_id
         FROM office_hour_bookings b
         INNER JOIN office_hour_slots s1 ON s1.id = b.slot_id
         LEFT JOIN office_hour_slots s2 ON s2.id = $2
         WHERE b.id = $1 LIMIT 1`,
        [bookingId, newSlotId]
    );
    const meta = lookupRes.rows[0];
    if (!meta) throw new NotFoundError('Booking');
    if (!meta.new_faculty_id) throw new NotFoundError('Target office-hour slot');

    // Lock faculty IDs in deterministic sorted order to prevent deadlocks
    const lockIds = [...new Set([meta.old_faculty_id, meta.new_faculty_id])].sort();
    const client = await pool.connect();
    let newBooking;
    let newSlot;
    let oldBooking;
    try {
        await client.query('BEGIN');
        for (const fid of lockIds) {
            await acquireFacultyLock(client, fid);
        }

        const oldRes = await client.query(
            `SELECT b.*, s.faculty_id, s.capacity AS old_capacity
             FROM office_hour_bookings b
             INNER JOIN office_hour_slots s ON s.id = b.slot_id
             WHERE b.id = $1 FOR UPDATE OF b, s`,
            [bookingId]
        );
        oldBooking = oldRes.rows[0];
        if (!oldBooking) throw new NotFoundError('Booking');

        const isOwnerStudent = actorRole === 'student' && oldBooking.student_id === actorUserId;
        const isOwnerFaculty = actorRole === 'faculty' && oldBooking.faculty_id === actorUserId;
        if (!isOwnerStudent && !isOwnerFaculty) {
            throw new AuthorizationError('You are not authorized to reschedule this booking.');
        }
        if (oldBooking.status !== 'booked') {
            throw new AppError('Only active booked sessions can be rescheduled.', 409, 'INVALID_BOOKING_STATE');
        }
        if (oldBooking.slot_id === newSlotId) {
            throw new ValidationError('Target slot must be different from the current slot.');
        }

        const targetRes = await client.query('SELECT * FROM office_hour_slots WHERE id = $1 FOR UPDATE', [newSlotId]);
        newSlot = targetRes.rows[0];
        if (!newSlot) throw new NotFoundError('Target office-hour slot');
        if (newSlot.is_blocked || newSlot.status === 'cancelled' || newSlot.status === 'completed') {
            throw new ConflictError('Target office-hour slot is not available.');
        }
        if (new Date(newSlot.starts_at).getTime() <= Date.now()) {
            throw new ConflictError('Cannot reschedule into an expired or past slot.');
        }
        const allowed = await verifyStudentCollegeAccess(
            (sql, params) => client.query(sql, params),
            oldBooking.student_id,
            newSlot.faculty_id,
            newSlot.college_user_id
        );
        if (!allowed) {
            throw new AuthorizationError('Cannot reschedule outside your authorized college.');
        }

        const cntRes = await client.query(
            "SELECT COUNT(*)::int AS cnt FROM office_hour_bookings WHERE slot_id = $1 AND status = 'booked'",
            [newSlotId]
        );
        const targetCount = Number(cntRes.rows[0]?.cnt || 0);
        if (targetCount >= Number(newSlot.capacity)) {
            throw new ConflictError('Target office-hour slot is already full.');
        }

        const studentOverlapRes = await client.query(
            `SELECT b.id FROM office_hour_bookings b
             INNER JOIN office_hour_slots s2 ON s2.id = b.slot_id
             WHERE b.student_id = $1
               AND b.id <> $2
               AND b.status = 'booked'
               AND COALESCE(b.starts_at, s2.starts_at) < $4
               AND COALESCE(b.ends_at, s2.ends_at) > $3
             LIMIT 1`,
            [oldBooking.student_id, bookingId, newSlot.starts_at, newSlot.ends_at]
        );
        if (studentOverlapRes.rows.length) {
            throw new ConflictError('Student already has another mentoring session booked during the target slot window.');
        }

        await client.query(
            `UPDATE office_hour_bookings
             SET status = 'cancelled',
                 reschedule_requested_slot_id = $2,
                 cancellation_reason = $3,
                 cancelled_at = NOW(),
                 updated_at = NOW()
             WHERE id = $1`,
            [bookingId, newSlotId, reason ? `Rescheduled: ${String(reason).trim().slice(0, 400)}` : 'Rescheduled to a new slot.']
        );

        const oldCntRes = await client.query(
            "SELECT COUNT(*)::int AS cnt FROM office_hour_bookings WHERE slot_id = $1 AND status = 'booked'",
            [oldBooking.slot_id]
        );
        const oldCount = Number(oldCntRes.rows[0]?.cnt || 0);
        await client.query(
            `UPDATE office_hour_slots
             SET booked_count = $2,
                 status = CASE WHEN status = 'full' AND starts_at > NOW() AND is_blocked = FALSE AND $2 < capacity THEN 'open' ELSE status END,
                 updated_at = NOW()
             WHERE id = $1`,
            [oldBooking.slot_id, oldCount]
        );

        const insRes = await client.query(
            `INSERT INTO office_hour_bookings
                (slot_id, student_id, college_user_id, topic, notes, starts_at, ends_at, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'booked')
             RETURNING *`,
            [
                newSlotId,
                oldBooking.student_id,
                newSlot.college_user_id,
                oldBooking.topic,
                oldBooking.notes,
                newSlot.starts_at,
                newSlot.ends_at
            ]
        );
        newBooking = insRes.rows[0];
        const calUid = `skillbridge-oh-${newBooking.id}@skillbridge.local`;
        const uidRes = await client.query(
            'UPDATE office_hour_bookings SET calendar_event_uid = $2 WHERE id = $1 RETURNING *',
            [newBooking.id, calUid]
        );
        newBooking = uidRes.rows[0];

        const nextTargetCount = targetCount + 1;
        await client.query(
            `UPDATE office_hour_slots
             SET booked_count = $2,
                 status = CASE WHEN $2 >= capacity THEN 'full' ELSE 'open' END,
                 updated_at = NOW()
             WHERE id = $1`,
            [newSlotId, nextTargetCount]
        );

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }

    const notifyTarget = actorRole === 'student' ? newSlot.faculty_id : oldBooking.student_id;
    dispatchPlacementNotification({
        userId: notifyTarget,
        title: 'Office-hour session rescheduled',
        message: `Session "${newBooking.topic}" has been moved to a new slot.`,
        link: actorRole === 'student' ? '/faculty/office-hours' : '/student/mentoring',
        category: 'mentoring',
        eventType: 'office_hour_rescheduled',
        metadata: { oldBookingId: bookingId, newBookingId: newBooking.id, newSlotId }
    });

    return {
        booking: {
            ...newBooking,
            calendarEvent: buildCalendarMeta({ ...newBooking, slot_title: newSlot.title, timezone: newSlot.timezone, meeting_url: newSlot.meeting_url })
        }
    };
}

export async function completeOfficeHourBooking({ facultyUserId, bookingId, facultyNotes = null, dbQuery = defaultQuery }) {
    if (!isUuid(bookingId)) throw new ValidationError('Invalid booking ID.');
    const existingRes = await dbQuery(
        `SELECT b.*, s.faculty_id FROM office_hour_bookings b
         INNER JOIN office_hour_slots s ON s.id = b.slot_id
         WHERE b.id = $1 LIMIT 1`,
        [bookingId]
    );
    const existing = existingRes.rows[0];
    if (!existing) throw new NotFoundError('Booking');
    if (existing.faculty_id !== facultyUserId) {
        throw new AuthorizationError('Only the hosting faculty member can complete this session.');
    }
    if (existing.status === 'cancelled') {
        throw new AppError('Cannot mark a cancelled booking as completed.', 409, 'INVALID_BOOKING_STATE');
    }

    const res = await dbQuery(
        `UPDATE office_hour_bookings
         SET status = 'completed',
             faculty_notes = COALESCE($2, faculty_notes),
             completed_at = NOW(),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [bookingId, facultyNotes ? String(facultyNotes).trim().slice(0, 3000) : null]
    );
    const updated = res.rows[0];

    dispatchPlacementNotification({
        userId: existing.student_id,
        title: 'Mentoring session completed',
        message: `Faculty marked "${existing.topic}" as completed${facultyNotes ? ' with session notes' : ''}.`,
        link: '/student/mentoring',
        category: 'mentoring',
        eventType: 'office_hour_completed',
        metadata: { bookingId },
        dbQuery
    });

    return { booking: updated };
}

export async function listOfficeHourBookings({ actorUserId, actorRole, queryParams = {}, dbQuery = defaultQuery }) {
    const params = [actorUserId];
    const where = [actorRole === 'faculty' ? 's.faculty_id = $1' : 'b.student_id = $1'];
    if (queryParams.status && ['booked', 'completed', 'cancelled', 'no_show'].includes(queryParams.status)) {
        params.push(queryParams.status);
        where.push(`b.status = $${params.length}`);
    }

    const res = await dbQuery(
        `SELECT b.*, s.faculty_id, s.title AS slot_title, s.starts_at AS slot_starts_at,
                s.ends_at AS slot_ends_at, s.timezone, s.meeting_url,
                st.name AS student_name, st.email AS student_email,
                fu.name AS faculty_name, fp.department AS faculty_department,
                fp.office_location
         FROM office_hour_bookings b
         INNER JOIN office_hour_slots s ON s.id = b.slot_id
         INNER JOIN users st ON st.id = b.student_id
         INNER JOIN users fu ON fu.id = s.faculty_id
         LEFT JOIN faculty_profiles fp ON fp.user_id = s.faculty_id
         WHERE ${where.join(' AND ')}
         ORDER BY COALESCE(b.starts_at, s.starts_at) DESC
         LIMIT 100`,
        params
    );

    return {
        timezone: DEFAULT_TIMEZONE,
        bookings: res.rows.map((row) => ({
            ...row,
            starts_at: row.starts_at || row.slot_starts_at,
            ends_at: row.ends_at || row.slot_ends_at,
            // Faculty internal notes visible only once completed or to faculty
            faculty_notes: actorRole === 'faculty' || row.status === 'completed' ? row.faculty_notes : null,
            calendarEvent: buildCalendarMeta(row)
        }))
    };
}
